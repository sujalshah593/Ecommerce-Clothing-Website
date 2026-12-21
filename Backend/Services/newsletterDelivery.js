import { Subscriber, Delivery, Campaign, settings } from "../Models/NewsletterSubscriber.js";
import Product from "../Models/Product.js";
import { day } from "./newsletter.js";
import { newsletterEmail } from "../utils/newsletterEmail.js";

const insert = (key, data) => ({
  updateOne: {
    filter: { key }, upsert: true,
    update: { $setOnInsert: { key, status: "pending", attempts: 0, due: new Date(), ...data } },
  },
});

async function notices() {
  const rows = await Subscriber.find({ notice: { $exists: true } }).select("+version").limit(100).lean();
  if (!rows.length) return;
  await Delivery.bulkWrite(rows.map(s => insert(s.notice + "-" + s.version, {
    kind: s.notice, subscriber: s._id, version: s.version, priority: 1,
  })));
  await Subscriber.bulkWrite(rows.map(s => ({ updateOne: {
    filter: { _id: s._id, version: s.version, notice: s.notice },
    update: { $unset: { notice: 1 } },
  } })));
}

async function digest(enabled) {
  const rows = await Product.find({ newsletterAt: { $type: "date" } })
    .sort({ newsletterAt: 1, _id: 1 }).limit(8).select("_id newsletterAt").lean();
  if (!rows.length) return;
  if (enabled && rows[0].newsletterAt.getTime() > Date.now() - 15 * 60000) return;
  // The first product is a stable retry key if shutdown occurs after insertion.
  const key = "digest-" + rows[0]._id;
  const data = {
    key, kind: "digest", title: "New arrivals at Shreeji", sendAt: new Date(),
    products: rows.map(p => p._id), state: enabled ? "scheduled" : "disabled",
  };
  const campaign = await Campaign.findOneAndUpdate({ key }, { $setOnInsert: data }, { upsert: true, new: true });
  await Product.updateMany({ _id: { $in: campaign.products } }, { $unset: { newsletterAt: 1 } });
}

export async function recoverNewsletter() {
  await notices();
  const flags = await settings();
  await digest(flags.products);
  // Never blindly repeat a request that Gmail might already have accepted.
  await Delivery.updateMany({ status: "sending", claimedAt: { $lt: new Date(Date.now() - 5 * 60000) } },
    { $set: { status: "failed", reason: "unknown" } });
  const campaigns = await Campaign.find({ state: "scheduled", sendAt: { $lte: new Date() } })
    .sort({ sendAt: 1 }).limit(10).lean();
  for (const c of campaigns) {
    const disabled = (c.kind === "offer" && !flags.offers) || (c.kind === "digest" && !flags.products);
    if (disabled || c.expiresAt <= new Date()) {
      await Campaign.updateOne({ _id: c._id }, { state: disabled ? "disabled" : "expired" });
      continue;
    }
    const filter = { status: "active", confirmedAt: { $lte: c.sendAt } };
    if (c.cursor) filter._id = { $gt: c.cursor };
    const rows = await Subscriber.find(filter).sort({ _id: 1 }).limit(100).select("_id +version").lean();
    if (rows.length) {
      await Delivery.bulkWrite(rows.map(s => insert(c._id + "-" + s._id, {
        kind: "campaign", subscriber: s._id, version: s.version, campaign: c._id, priority: 2,
      })));
    }
    await Campaign.updateOne({ _id: c._id }, rows.length < 100 ?
      { state: "distributed" } : { $max: { cursor: rows.at(-1)._id } });
  }
}

// BullMQ serializes the pump across deployments. MongoDB retains the delivery
// ledger and next attempt time even if Redis is emptied or a worker restarts.
export async function deliverNext({ send, busy, prepare, limit = 100 }) {
  const now = new Date();
  if (!await Delivery.exists({ status: "pending", due: { $lte: now } }) || await busy()) return;
  // A claim can be deferred, rejected or skipped. Only provider acceptance
  // consumes the rolling budget. Ambiguous sends remain held for review.
  const recent = await Delivery.countDocuments({
    status: "submitted", submittedAt: { $gt: new Date(now.getTime() - day) },
  });
  if (recent >= limit) return;
  const job = await Delivery.findOneAndUpdate({ status: "pending", due: { $lte: now } },
    { $set: { status: "sending", claimedAt: now }, $inc: { attempts: 1 } },
    { sort: { priority: 1, due: 1 }, new: true }).lean();
  if (!job) return;
  const finish = (status, extra = {}) => Delivery.updateOne({ _id: job._id, status: "sending" },
    { $set: { status, ...extra } });
  let sending = false;
  try {
    const campaign = job.preview || (job.campaign && await Campaign.findById(job.campaign).lean());
    if (job.campaign) {
      const flags = await settings();
      if (!campaign || campaign.expiresAt <= now || campaign.state === "disabled" ||
          (campaign.kind === "offer" && !flags.offers) || (campaign.kind === "digest" && !flags.products))
        return finish("skipped");
    }
    const identity = { _id: job.subscriber, version: job.version, status: job.kind === "confirm" ? "pending" : "active" };
    if (job.kind === "confirm") identity.consentAt = { $gt: new Date(Date.now() - day) };
    const subscriber = job.testEmail ? null : await Subscriber.findOne(identity).select("+version").lean();
    if (!subscriber && !job.testEmail) return finish("skipped");
    const message = await newsletterEmail({ kind: job.kind, subscriber, campaign });
    if (!message) return finish("skipped");
    await prepare();
    if (await busy()) {
      return finish("pending", { due: new Date(Date.now() + 10000), attempts: job.attempts - 1 });
    }
    if ((campaign?.expiresAt && new Date(campaign.expiresAt) <= new Date()) ||
        (subscriber && !await Subscriber.exists(identity))) return finish("skipped");
    sending = true;
    await send({ ...message, to: job.testEmail || subscriber.email });
    return finish("submitted", { submittedAt: new Date(), reason: "" });
  } catch (error) {
    const http = /^Email provider HTTP (\d{3})$/.exec(error.message)?.[1];
    if (sending && !http) return finish("failed", { reason: "unknown" });
    const delay = (http === "429" ? 900000 : 60000) * 2 ** (job.attempts - 1);
    return finish(job.attempts >= 4 ? "failed" : "pending", {
      due: new Date(Date.now() + delay), reason: http || "provider",
    });
  }
}
