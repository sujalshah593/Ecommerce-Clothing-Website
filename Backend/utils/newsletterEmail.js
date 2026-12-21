import { emailButton, emailLayout, escapeHtml as esc } from "./emailLayout.js";
import { token } from "../Services/newsletter.js";
import Product from "../Models/Product.js";

const when = date => new Date(date).toLocaleString("en-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
}) + " IST";

export async function newsletterEmail({ kind, subscriber, campaign }) {
  const site = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");
  const backend = (process.env.BACKEND_URL || "http://localhost:5000").replace(/\/$/, "");
  const shop = site + "/#collections";
  const test = !subscriber;
  const unsubscribe = test ? "" : token(subscriber.version, "unsubscribe");
  const headers = !test && backend.startsWith("https://") ? {
    "List-Unsubscribe": "<" + backend + "/api/newsletter/unsubscribe/" + unsubscribe + ">",
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  } : undefined;
  const footer = test ? "Preview only. No subscription has been changed." :
    'You requested Shreeji updates. <a href="' + esc(site + "/newsletter/unsubscribe#" + unsubscribe) + '">Unsubscribe</a>';
  let subject, heading, intro, body;
  if (kind === "confirm") {
    subject = heading = "Confirm your Shreeji subscription";
    intro = "Confirm your email to receive new arrivals and offers. This link expires in 24 hours.";
    body = emailButton("Confirm subscription", site + "/newsletter/confirm#" + subscriber._id + "." +
      token(subscriber.version, "confirm")) + "<p>If you didn’t sign up, ignore this email.</p>";
  } else if (kind === "welcome") {
    subject = "Welcome to Shreeji — You're on the list!";
    heading = "Thank you for subscribing to Shreeji!";
    intro = "You'll be among the first to discover our latest collections, exclusive offers, upcoming sales and early-access deals.";
    body = "<p>Stay stylish. Stay informed.</p>" + emailButton("Explore Collection", shop);
  } else {
    subject = heading = campaign.title;
    intro = campaign.message || "";
    const ids = campaign.products || [];
    const products = ids.length ? await Product.find({ _id: { $in: ids } }).lean() : [];
    if (ids.length && !products.length) return null;
    if (campaign.kind === "digest") {
      body = products.map(p => {
        const image = /^https?:\/\//i.test(p.image) ? p.image : site + "/" + String(p.image || "").replace(/^\/+/, "");
        const saving = p.originalPrice > p.price ?
          " <del>₹" + p.originalPrice + "</del> (" + Math.round(100 * (1 - p.price / p.originalPrice)) + "% off)" : "";
        const url = site + "/product/" + p._id;
        return '<a href="' + esc(url) + '"><img width="260" style="max-width:100%;border-radius:12px" src="' +
          esc(image) + '" alt="' + esc(p.name) + '"></a><h2>' + esc(p.name) + "</h2><p>₹" + p.price +
          saving + "</p>" + emailButton("Shop Now", url) + "<br>";
      }).join("");
    } else {
      body = "";
      if (campaign.kind === "offer") {
        if (new Date(campaign.sendAt) < new Date(campaign.startsAt) && Date.now() < new Date(campaign.startsAt).getTime()) {
          body += "<p>Subscriber early access from " + when(campaign.sendAt) +
            ". Sign in with your verified subscriber email.</p>";
        }
        body += "<h2>" + campaign.discount + "% off</h2><p>Use code <strong>" + esc(campaign.code) +
          "</strong> at checkout.</p><p>Public sale starts " + when(campaign.startsAt) +
          "<br>Ends " + when(campaign.expiresAt) + "</p><p>Applies to " +
          (products.length ? products.map(p => '<a href="' + esc(site + "/product/" + p._id) + '">' +
            esc(p.name) + "</a>").join(", ") : "all products") + "</p>";
      }
      body += emailButton("Shop Now", products.length === 1 ? site + "/product/" + products[0]._id : shop);
    }
  }
  const html = emailLayout({ title: subject, preview: intro, heading, intro, body, footer, logo: site + "/logo.png" });
  return { subject: test ? "[Test] " + subject : subject, html, headers };
}
