import express from "express";
import { randomUUID } from "node:crypto";
import { protect, isAdmin } from "../Middleware/authMiddleware.js";
import { newsletterLimiter, publicLimiter } from "../Middleware/rateLimiters.js";
import { Subscriber, Delivery, Campaign, Settings, settings } from "../Models/NewsletterSubscriber.js";
import { subscribe, confirm, unsubscribe, campaignData, hash, bad, validEmail, normalize } from "../Services/newsletter.js";
import { newsletterEmail } from "../utils/newsletterEmail.js";
import { missingEmailConfig } from "../utils/sendEmail.js";

export const newsletter = express.Router();
newsletter.post("/subscribe", newsletterLimiter, async (req, res) => {
  if (process.env.EMAIL_PROVIDER !== "gmail" || missingEmailConfig()) {
    return res.status(503).json({ message: "Subscriptions are temporarily unavailable." });
  }
  await subscribe(req.body);
  res.status(202).json({ message: "If you’re already subscribed, you’re all set. Otherwise, check your inbox for a confirmation link." });
});
newsletter.post("/confirm", publicLimiter, async (req, res) => {
  await confirm(req.body?.token);
  res.sendStatus(204);
});
newsletter.post("/unsubscribe", publicLimiter, async (req, res) => {
  await unsubscribe(req.body?.token);
  res.sendStatus(204);
});
// Gmail one-click unsubscribe is a POST. A link scanner's GET changes nothing.
newsletter.post("/unsubscribe/:token", async (req, res) => {
  await unsubscribe(req.params.token);
  res.sendStatus(204);
});

const admin = express.Router();
admin.use(protect, isAdmin);
admin.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

function filters(query) {
  const result = {};
  if (["active", "unsubscribed", "pending"].includes(query.status)) result.status = query.status;
  const text = normalize(query.search).slice(0, 100);
  if (text) result.email = { $regex: text.replace(/[.*+?^$\{}()|[\]\\]/g, "\\$&") };
  return result;
}
const pageOf = value => Math.max(1, parseInt(value, 10) || 1);
const fields = "email status subscribedAt confirmedAt unsubscribedAt consentAt subscriptionSource";
const tally = groups => Object.fromEntries(groups.map(row => [row._id, row.count]));
const totals = model => model.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]);

admin.get("/", async (req, res) => {
  const filter = filters(req.query);
  const [subscribers, matched, counts, delivery, flags, campaigns, campaignCount, retryable] = await Promise.all([
    Subscriber.find(filter).select(fields).sort({ subscribedAt: -1, _id: -1 })
      .skip((pageOf(req.query.page) - 1) * 20).limit(20).lean(),
    Subscriber.countDocuments(filter), totals(Subscriber), totals(Delivery), settings(),
    Campaign.find().sort({ createdAt: -1 }).skip((pageOf(req.query.history) - 1) * 10).limit(10).lean(),
    Campaign.countDocuments(),
    Delivery.countDocuments({ status: "failed", reason: { $ne: "unknown" } }),
  ]);
  const breakdown = await Delivery.aggregate([
    { $match: { campaign: { $in: campaigns.map(c => c._id) } } },
    { $group: { _id: { campaign: "$campaign", status: "$status" }, count: { $sum: 1 } } },
  ]);
  for (const c of campaigns) {
    c.counts = Object.fromEntries(breakdown.filter(row => row._id.campaign.equals(c._id))
      .map(row => [row._id.status, row.count]));
  }
  res.json({ subscribers, matched, counts: tally(counts), delivery: tally(delivery), flags,
    campaigns, campaignCount, retryable, configured: process.env.EMAIL_PROVIDER === "gmail" && !missingEmailConfig() });
});

admin.get("/export", async (req, res) => {
  res.attachment("shreeji-subscribers.csv").type("text/csv");
  res.write("Email,Status,Subscribed,Confirmed,Unsubscribed,Consent,Source\r\n");
  const cell = value => {
    const text = value instanceof Date ? value.toISOString() : String(value ?? "");
    return '"' + (/^[=+\-@\t\r]/.test(text) ? "'" : "") + text.replaceAll('"', '""') + '"';
  };
  for await (const s of Subscriber.find(filters(req.query)).select(fields).lean().cursor()) {
    if (res.destroyed) break;
    res.write([s.email, s.status, s.subscribedAt, s.confirmedAt, s.unsubscribedAt, s.consentAt,
      s.subscriptionSource].map(cell).join(",") + "\r\n");
  }
  res.end();
});

admin.put("/settings", async (req, res) => {
  const { products, offers } = req.body || {};
  if (typeof products !== "boolean" || typeof offers !== "boolean") throw bad("Invalid settings.");
  await Settings.updateOne({ _id: "automation" }, { products, offers }, { upsert: true });
  res.sendStatus(204);
});

admin.post("/preview", async (req, res) => {
  const campaign = await campaignData(req.body);
  const email = await newsletterEmail({ campaign });
  if (!email) throw bad("Check product availability.");
  res.json({ html: email.html });
});
admin.post("/test", async (req, res) => {
  const preview = await campaignData(req.body);
  const testEmail = normalize(req.user.email);
  if (!validEmail(testEmail)) throw bad("Invalid administrator email.");
  await Delivery.create({ key: randomUUID(), kind: "test", testEmail, preview, priority: 1, due: new Date() });
  res.sendStatus(202);
});

admin.post("/campaigns", async (req, res) => {
  const data = await campaignData(req.body);
  const key = data.kind === "offer" ? "offer-" + data.code :
    hash(JSON.stringify([data.title, data.message, req.body.sendAt || "immediate"]));
  try {
    await Campaign.create({ ...data, key });
  } catch (error) {
    if (error.code === 11000) throw bad("This campaign or offer code already exists.");
    throw error;
  }
  res.sendStatus(201);
});
admin.post("/retry", async (req, res) => {
  const { modifiedCount } = await Delivery.updateMany({ status: "failed", reason: { $ne: "unknown" } },
    { $set: { status: "pending", attempts: 0, due: new Date(), reason: "" } });
  res.json({ retried: modifiedCount });
});

export default admin;
