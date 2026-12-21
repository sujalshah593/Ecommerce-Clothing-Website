import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { isolatedMongo } from "./isolatedMongo.js";
import Product from "../Models/Product.js";
import Order from "../Models/Order.js";
import { homepage, listProducts } from "../Services/storefront.js";
import { getHomepage, getProducts } from "../Controller/productController.js";

test("public filters reject invalid audiences and sort expressions", async () => {
  const res = { status(code) { this.code = code; return this; }, json() {} };
  await getHomepage({ query: { targetGroup: "all" } }, res);
  assert.equal(res.code, 400);
  res.code = null;
  await getProducts({ query: { sort: "constructor" } }, res);
  assert.equal(res.code, 400);
});

// Never use the application's MONGO_URL, even when it is configured locally.
test("storefront queries against an isolated local MongoDB", async t => {
  if (!await isolatedMongo(t)) return;
  assert.deepEqual(await homepage("Men"), []);
  const products = Array.from({ length: 34 }, (_, i) => ({
    _id: new mongoose.Types.ObjectId(), name: "Style " + i, price: i + 1,
    createdAt: new Date(2025, 0, i + 1), category: "Apparel",
    subCategory: ["Shirts", "Denim", "Tees"][i % 3],
    targetGroup: i === 33 ? "Boys" : "Men", countInStock: i === 32 ? 0 : 1,
  }));
  await Product.collection.insertMany(products);
  const boys = await homepage("Boys");
  assert.deepEqual(boys.map(section => section.title), ["New Arrivals", "Shirts"]);
  const sale = (i, qty, item = {}, order = {}) => ({
    paymentMethod: "RAZORPAY", status: "Delivered", isPaid: true, paymentStatus: "paid",
    orderItems: [{ product: products[i]._id, qty, ...item }], ...order,
  });
  await Order.collection.insertMany([
    sale(0, 7, { returnedQty: 3, cancelledQty: 2 }), sale(1, 3), sale(1, 1),
    sale(2, 1, {}, { paymentMethod: "COD", paymentStatus: "pending", isPaid: false }),
    sale(3, 30, { returnedQty: 30 }), sale(4, 30, {}, { status: "Cancelled" }),
    sale(5, 30, {}, { status: "Placed" }), sale(6, 30, {}, { paymentStatus: "refunded" }),
    sale(7, 30, { status: "Returned" }), sale(8, 30, {}, { paymentStatus: "failed" }),
    sale(32, 100), sale(33, 200),
  ]);
  const sections = await homepage("Men");
  assert.equal(sections.length, 5);
  assert.equal(sections[0].products[0].name, "Style 31");
  assert.deepEqual(sections[1].products.map(p => p.name), ["Style 1", "Style 0", "Style 2"]);
  assert.ok(sections.every(s => s.products.length <= 4 && s.products.length > 0));
  const items = sections.flatMap(s => s.products);
  assert.ok(items.every(p => p.targetGroup === "Men" && p.countInStock > 0));
  assert.equal(new Set(items.map(p => p.name)).size, items.length);
  for (const section of sections.slice(2)) {
    assert.ok(section.products.every(p => p.subCategory === section.title));
  }
  const filter = { targetGroup: "Men", countInStock: { $gt: 0 } };
  const page = await listProducts(filter, "bestSellers", 2, 2);
  assert.equal(page.total, 3);
  assert.equal(page.products[0].name, "Style 2");
  const shirts = await listProducts({ ...filter, subCategory: "Shirts" }, "priceAsc", 1, 2);
  assert.deepEqual(shirts.products.map(p => p.price), [1, 4]);
  await Order.collection.insertMany([sale(31, 90), sale(30, 80), sale(29, 70), sale(28, 60)]);
  const [newest, best] = await homepage("Men");
  const ranked = [...newest.products, ...best.products].map(p => p.name);
  assert.deepEqual(ranked.sort(), ["Style 28", "Style 29", "Style 30", "Style 31"]);
  assert.equal(best.products[0].name, "Style 31");
});
