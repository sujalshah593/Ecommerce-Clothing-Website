import { test } from "node:test";
import assert from "node:assert/strict";
import { welcomeEmailTemplate, passwordResetEmailTemplate } from "../utils/accountEmailTemplates.js";
import orderEmailTemplate from "../utils/orderEmailTemplate.js";
import { otpEmailTemplate } from "../utils/otpEmailTemplate.js";

const user = { name: "Jay & <Sam>" };
const order = {
  _id: "order-42",
  paymentMethod: "COD",
  isPaid: false,
  totalPrice: 2198,
  orderItems: [{ name: "Cotton <shirt>", qty: 2, price: 999 }],
};

test("all customer emails use the same responsive Shreeji frame", () => {
  for (const html of [
    otpEmailTemplate("123456"), welcomeEmailTemplate(user.name, "https://example.com/login"),
    passwordResetEmailTemplate("https://example.com/login?resetToken=test"), orderEmailTemplate({ user, order }),
  ]) {
    assert.match(html, /width=device-width/);
    assert.match(html, /max-width:520px/);
    assert.match(html, /bgcolor="#382A3A"/);
    assert.match(html, />SHREEJI</);
    assert.doesNotMatch(html, /<script|<img|<link /i);
  }
});

test("welcome escapes the name and links to the store login", () => {
  const html = welcomeEmailTemplate(user.name, "https://shop.example/login");
  assert.match(html, /Jay &amp; &lt;Sam&gt;/);
  assert.ok(html.includes('href="https://shop.example/login"'));
  assert.doesNotMatch(welcomeEmailTemplate("Jay", "javascript:void(0)"), /href=/);
});

test("reset button and copyable fallback preserve the link and one-hour expiry", () => {
  const html = passwordResetEmailTemplate("https://shop.example/login?resetToken=demo%2Btest&lang=en");
  const link = "https://shop.example/login?resetToken=demo%2Btest&amp;lang=en";
  assert.ok(html.includes('href="' + link + '"'));
  assert.ok(html.includes(">" + link + "</div>"));
  assert.match(html, /1 hour/);
  assert.doesNotMatch(html.split('<table')[0], /resetToken/);
});

test("confirmation preserves the stored total, quantities and payment state", () => {
  const html = orderEmailTemplate({ user, order });
  for (const value of ["order-42", "Cotton &lt;shirt&gt;", "Qty 2 &times; ₹999", "₹1,998", "₹2,198", "Cash on delivery"]) {
    assert.ok(html.includes(value));
  }
  const online = { ...order, paymentMethod: "RAZORPAY" };
  assert.match(orderEmailTemplate({ user, order: online }), /Payment pending/);
  assert.match(orderEmailTemplate({ user, order: { ...online, isPaid: true } }), />Paid</);
});
