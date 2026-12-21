import test from "node:test";
import assert from "node:assert/strict";
import { isolatedMongo } from "./isolatedMongo.js";
import { Subscriber, Delivery, Campaign, Settings } from "../Models/NewsletterSubscriber.js";
import { subscribe, confirm, unsubscribe, token, applyOffer, campaignData } from "../Services/newsletter.js";
import { deliverNext, recoverNewsletter } from "../Services/newsletterDelivery.js";
import { createProduct } from "../Controller/adminController.js";
import Product from "../Models/Product.js";

process.env.NEWSLETTER_SECRET = "isolated-fixture";
process.env.FRONTEND_URL = "https://shop.example";
process.env.BACKEND_URL = "https://api.example";
const signup = { email: " Shopper@Example.org ", consent: true };
const fake = { busy: async () => false, prepare: async () => {} };

test("the rolling newsletter limit counts submissions and leaves room for a rejected confirmation to retry", async t => {
  if (!await isolatedMongo(t)) return;
  await Promise.all([Subscriber.init(), Delivery.init(), Campaign.init(), Product.init()]);
  const start = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now: start });
  const advanceTo = offset => t.mock.timers.tick(start + offset - Date.now());
  for (let i = 0; i < 100; i++) {
    await subscribe({ ...signup, email: `subscriber${i}@example.org` });
  }
  await recoverNewsletter();

  const submitted = [];
  let rejected;
  const send = async ({ to }) => {
    if (!rejected) {
      rejected = to;
      throw new Error("Email provider HTTP 429");
    }
    submitted.push(to);
  };
  const pump = () => deliverNext({ ...fake, send });
  for (let i = 0; i < 100; i++) {
    await pump();
    t.mock.timers.tick(5000);
  }
  assert.equal(submitted.length, 99);
  assert.equal(await Delivery.countDocuments({ status: "pending", reason: "429" }), 1);

  advanceTo(15 * 60_000 - 1);
  await pump();
  assert.equal(submitted.length, 99);
  t.mock.timers.tick(1);
  await pump();
  assert.equal(submitted[99], rejected);
  assert.equal(new Set(submitted).size, 100);
  assert.equal(await Delivery.countDocuments({ status: "submitted", attempts: 2 }), 1);

  await subscribe({ ...signup, email: "next@example.org" });
  await recoverNewsletter();
  await pump();
  assert.equal(submitted.length, 100);
  // The first successful submission was five seconds after the rejected attempt.
  advanceTo(24 * 60 * 60_000);
  await pump();
  assert.equal(submitted.length, 100);
  t.mock.timers.tick(5000);
  await pump();
  assert.equal(submitted[100], "next@example.org");
});

test("newsletter consent, delivery, eligibility, digest and suppression", async t => {
  if (!await isolatedMongo(t)) return;
  await Promise.all([Subscriber.init(), Delivery.init(), Campaign.init(), Product.init()]);
  await assert.rejects(subscribe({ ...signup, consent: false }));
  await assert.rejects(subscribe({ ...signup, email: "bad@example.org\nBcc: other" }));
  await Promise.all([subscribe(signup), subscribe(signup)]);
  const get = () => Subscriber.findOne().select("+version +unsubscribeTokenHash").lean();
  const s = await get();
  assert.equal(s.email, "shopper@example.org");
  assert.equal(await Subscriber.countDocuments(), 1);
  assert.equal(s.status, "pending");
  const emails = [];
  const pump = options => deliverNext({ ...fake, send: async msg => emails.push(msg), ...options });
  await recoverNewsletter();
  await pump({ busy: async () => true });
  assert.equal(emails.length, 0);
  await pump();
  assert.equal(emails[0].to, s.email);
  const link = emails[0].html.match(/confirm#([^"]+)/)[1];
  await assert.rejects(confirm(link + "bad"));
  await Promise.all([confirm(link), confirm(link)]);
  await recoverNewsletter();
  await recoverNewsletter();
  await pump();
  assert.equal(emails.length, 2);
  assert.equal(emails[1].subject, "Welcome to Shreeji — You're on the list!");
  assert.ok(emails[1].headers["List-Unsubscribe"].includes("https://api.example"));
  assert.ok(!emails[1].html.includes(s.unsubscribeTokenHash));
  await subscribe(signup);
  assert.equal((await get()).status, "active");

  const product = { name: "Blue <Shirt>", category: "Apparel", subCategory: "Shirts", targetGroup: "Men",
    description: "Blue", countInStock: 1, price: 80, originalPrice: 100, image: "https://example.org/item.png" };
  const res = { status(n) { assert.equal(n, 201); return this; }, json() {} };
  await createProduct({ body: product }, res);
  await createProduct({ body: { ...product, name: "Green" } }, res);
  await createProduct({ body: { ...product, status: "draft" } }, res);
  await Product.updateMany({ newsletterAt: { $exists: true } }, { newsletterAt: new Date(Date.now() - 960000) });
  await recoverNewsletter();
  await pump();
  assert.ok(emails[2].html.includes("Blue &lt;Shirt&gt;"));
  assert.ok(emails[2].html.includes("Green"));
  assert.ok(emails[2].html.includes("20% off"));
  assert.equal((await Campaign.findOne()).products.length, 2);
  await recoverNewsletter();
  assert.equal(await Campaign.countDocuments(), 1);

  const offer = await campaignData({ title: "Summer", kind: "offer", discount: 15, code: "SUMMER",
    startsAt: new Date(Date.now()+60000), sendAt: new Date(), expiresAt: new Date(Date.now()+120000) });
  await Campaign.create({ ...offer, key: "summer" });
  await assert.rejects(Campaign.create({ ...offer, key: "summer" }));
  const shopper = { email: s.email, isVerified: true };
  await assert.rejects(applyOffer("SUMMER", { ...shopper, isVerified: false }, [{ price: 100 }]));
  const items = [{ price: 100 }];
  await applyOffer("summer", shopper, items);
  assert.equal(items[0].price, 85);
  await recoverNewsletter();
  await pump({ limit: 1 });
  assert.equal(emails.length, 3);
  await pump({ send: async () => { throw new Error("Email provider HTTP 429"); } });
  assert.equal(await Delivery.countDocuments({ status: "pending", reason: "429" }), 1);
  await Delivery.updateOne({ status: "pending" }, { due: new Date() });
  const remove = () => unsubscribe(token(s.version, "unsubscribe"));
  await pump({ prepare: remove });
  assert.equal(await Delivery.countDocuments({ status: "skipped" }), 1);
  await assert.rejects(applyOffer("summer", shopper, items));
  await subscribe(signup);
  await assert.rejects(confirm(link));
  const next = await get();
  assert.notEqual(next.version, s.version);
  assert.equal(next.status, "pending");
  await remove();
  assert.equal((await get()).status, "pending");
  await Settings.create({ _id: "automation", products: false, offers: false });
  await createProduct({ body: product }, res);
  assert.equal(await Product.countDocuments({ newsletterAt: { $exists: true } }), 0);
  const scheduled = await Campaign.create({ key: "future", kind: "announcement", title: "Future",
    message: "Later", sendAt: new Date(Date.now() + 60000) });
  await recoverNewsletter();
  assert.equal((await Campaign.findById(scheduled._id)).state, "scheduled");
  await Campaign.updateOne({ code: "SUMMER" }, { expiresAt: new Date(Date.now() - 1000) });
  await assert.rejects(applyOffer("summer", shopper, items));
  const selected = await Product.findOne();
  await Campaign.create({ key: "specific", ...offer, code: "SPECIFIC", products: [selected._id],
    startsAt: new Date(), sendAt: new Date() });
  const basket = [{ product: selected._id, price: 80 }, { product: s._id, price: 80 }];
  await applyOffer("specific", { isVerified: false }, basket);
  assert.deepEqual(basket.map(item => item.price), [68, 80]);
  await recoverNewsletter();
  assert.equal((await Campaign.findOne({ code: "SPECIFIC" })).state, "disabled");
  await pump({ send: async () => { throw new Error("network timeout"); } });
  assert.equal(await Delivery.countDocuments({ status: "failed", reason: "unknown" }), 1);
});
