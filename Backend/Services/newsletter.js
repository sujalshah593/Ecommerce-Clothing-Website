import { createHash, createHmac, randomBytes } from "node:crypto";
import { Subscriber, Campaign } from "../Models/NewsletterSubscriber.js";
import Product from "../Models/Product.js";

export const hash = value => createHash("sha256").update(value).digest("hex");
export const normalize = value => typeof value === "string" ? value.trim().toLowerCase() : "";
export const validEmail = email => email.length <= 254 && !email.includes("..") &&
  /^[a-z0-9_+%-][a-z0-9._+%-]{0,63}(?<!\.)@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(email);
export const bad = message => Object.assign(new Error(message), { status: 400 });
export const day = 86400000;

export function token(version, purpose) {
  const key = process.env.NEWSLETTER_SECRET || process.env.JWT_SECRET;
  if (!key) throw new Error("Missing newsletter signing configuration");
  return createHmac("sha256", key).update("newsletter/" + purpose + "/" + version).digest("base64url");
}

export async function subscribe(body) {
  const email = normalize(body?.email);
  if (!validEmail(email) || body.consent !== true) throw bad("Enter a valid email and agree to receive marketing emails.");
  const now = new Date();
  const version = randomBytes(24).toString("hex");
  const fields = {
    email, status: "pending", consentAt: now, subscribedAt: now, version,
    subscriptionSource: body.source === "homepage" ? "homepage" : "newsletter",
    notice: "confirm", unsubscribeTokenHash: hash(token(version, "unsubscribe")),
  };
  // The unique index also handles simultaneous submissions. Keep an active
  // subscription untouched and never invalidate an unexpired confirmation.
  try {
    await Subscriber.updateOne({ email, $or: [
      { status: "unsubscribed" },
      { status: "pending", consentAt: { $lte: new Date(Date.now() - day) } },
    ] }, { $set: fields, $unset: { confirmedAt: 1, unsubscribedAt: 1 } }, { upsert: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
}

export async function confirm(value) {
  if (typeof value !== "string" || !/^[a-f0-9]{24}\.[\w-]{43}$/.test(value)) throw bad("Invalid confirmation link.");
  const [id, signature] = value.split(".");
  const sub = await Subscriber.findById(id).select("+version");
  if (!sub || token(sub.version, "confirm") !== signature || sub.status === "unsubscribed") throw bad("This link is no longer valid.");
  if (sub.status === "active") return;
  if (Date.now() - sub.consentAt.getTime() >= day) throw bad("This link expired. Please subscribe again.");
  await Subscriber.updateOne({ _id: id, status: "pending", version: sub.version },
    { $set: { status: "active", confirmedAt: new Date(), notice: "welcome" } });
}

export async function unsubscribe(value) {
  if (typeof value !== "string" || !/^[\w-]{43}$/.test(value)) throw bad("Invalid unsubscribe link.");
  await Subscriber.updateOne({ unsubscribeTokenHash: hash(value), status: { $ne: "unsubscribed" } },
    { $set: { status: "unsubscribed", unsubscribedAt: new Date() }, $unset: { notice: 1 } });
}

const date = value => {
  const parsed = new Date(value);
  if (!value || !Number.isFinite(parsed.getTime())) throw bad("Choose valid campaign dates.");
  return parsed;
};

export async function campaignData(body) {
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!title || title.length > 100 || /[\r\n]/.test(title) || message.length > 2000) throw bad("Check the campaign title and message.");
  const kind = body.kind;
  if (/\bearly[\s-]*access\b/i.test(title + " " + message)) throw bad("Use the early access date instead. The email will label eligible offers automatically.");
  if (kind === "announcement") {
    if (!message) throw bad("Enter your announcement.");
    return { kind, title, message, sendAt: body.sendAt ? date(body.sendAt) : new Date() };
  }
  if (kind !== "offer") throw bad("Unknown campaign type.");
  const code = normalize(body.code).toUpperCase();
  const discount = Number(body.discount);
  const startsAt = date(body.startsAt);
  const expiresAt = date(body.expiresAt);
  const sendAt = body.sendAt ? date(body.sendAt) : startsAt;
  if (!/^[A-Z0-9_-]{3,30}$/.test(code) || !Number.isInteger(discount) || discount < 1 || discount > 95)
    throw bad("Enter a unique code and a discount between 1 and 95 percent.");
  if (sendAt > startsAt || startsAt >= expiresAt || expiresAt <= new Date()) throw bad("Check the early access, start and expiry dates.");
  const products = body.products || [];
  if (!Array.isArray(products) || products.length > 20 || products.some(id => !/^[a-f0-9]{24}$/.test(id)) ||
    (products.length && await Product.countDocuments({ _id: { $in: products } }) !== products.length))
    throw bad("Select up to 20 existing products.");
  return { kind, title, message, code, discount, products: [...products].sort(), startsAt, expiresAt, sendAt };
}

export async function applyOffer(code, user, items) {
  const now = new Date();
  const offer = await Campaign.findOne({
    kind: "offer", code: normalize(code).toUpperCase(), sendAt: { $lte: now }, expiresAt: { $gt: now },
  }).lean();
  if (!offer || (now < offer.startsAt && (!user.isVerified ||
    !await Subscriber.exists({ email: normalize(user.email), status: "active" })))) {
    throw bad("This code is unavailable for your account.");
  }
  let applied = false;
  for (const item of items) {
    if (offer.products.length && !offer.products.some(id => id.equals(item.product))) continue;
    item.price = Math.round(item.price * (100 - offer.discount)) / 100;
    applied = true;
  }
  if (!applied) throw bad("This code does not apply to the products in your cart.");
}
