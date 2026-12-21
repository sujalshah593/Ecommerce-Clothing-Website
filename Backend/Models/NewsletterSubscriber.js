import mongoose from "mongoose";

const { Schema, model } = mongoose;
const id = Schema.Types.ObjectId;
const subscriber = new Schema({
  email: { type: String, required: true, unique: true, trim: true, lowercase: true },
  status: { type: String, enum: ["pending", "active", "unsubscribed"], required: true },
  subscribedAt: Date, confirmedAt: Date, unsubscribedAt: Date, consentAt: Date,
  subscriptionSource: String,
  unsubscribeTokenHash: { type: String, unique: true, required: true, select: false },
  version: { type: String, required: true, select: false },
  notice: { type: String, enum: ["confirm", "welcome"] },
}, { timestamps: true });
subscriber.index({ status: 1, _id: 1 });
subscriber.index({ notice: 1 }, { sparse: true });
export const Subscriber = model("NewsletterSubscriber", subscriber);

const campaign = new Schema({
  key: { type: String, unique: true, required: true },
  kind: { type: String, enum: ["digest", "offer", "announcement"], required: true },
  title: String, message: String, products: [id],
  code: { type: String, unique: true, sparse: true },
  discount: Number, startsAt: Date, expiresAt: Date,
  sendAt: { type: Date, required: true },
  state: { type: String, default: "scheduled", enum: ["scheduled", "distributed", "disabled", "expired"] },
  cursor: id,
}, { timestamps: true });
campaign.index({ state: 1, sendAt: 1 });
export const Campaign = model("NewsletterCampaign", campaign);

const delivery = new Schema({
  key: { type: String, required: true, unique: true },
  kind: { type: String, enum: ["confirm", "welcome", "campaign", "test"], required: true },
  subscriber: id, version: String, campaign: id,
  testEmail: String, preview: Schema.Types.Mixed,
  status: { type: String, default: "pending", enum: ["pending", "sending", "submitted", "failed", "skipped"] },
  attempts: { type: Number, default: 0 }, priority: Number,
  due: Date, claimedAt: Date, submittedAt: Date, reason: String,
}, { timestamps: true });
delivery.index({ status: 1, priority: 1, due: 1 });
delivery.index({ campaign: 1, status: 1 });
delivery.index({ claimedAt: 1 });
delivery.index({ submittedAt: 1 }, { sparse: true });
export const Delivery = model("NewsletterDelivery", delivery);

export const Settings = model("NewsletterSettings", new Schema({
  _id: String, products: Boolean, offers: Boolean,
}));
export const settings = async () => ({
  products: true, offers: true, ...await Settings.findById("automation").lean(),
});
