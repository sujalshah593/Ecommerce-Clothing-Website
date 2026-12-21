import test from "node:test";
import assert from "node:assert/strict";
import { collectionUrl, createCollectionCache } from "./homeCollections.js";

test("rapid switches share requests and isolate late results", async () => {
  const pending = {};
  const calls = [];
  const cache = createCollectionCache(group => new Promise(resolve => {
    calls.push(group);
    pending[group] = resolve;
  }));
  const men = cache.load("Men");
  const boys = cache.load("Boys");
  assert.equal(cache.load("Men"), men);
  pending.Men(["Men"]);
  await men;
  pending.Boys(["Boys"]);
  await boys;
  assert.deepEqual(await cache.load("Men"), ["Men"]);
  assert.deepEqual(cache.peek("Boys"), ["Boys"]);
  assert.deepEqual(calls, ["Men", "Boys"]);
});

test("failed and expired requests can be retried", async () => {
  let count = 0;
  const cache = createCollectionCache(async () => {
    if (++count === 1) throw new Error("offline");
    return [];
  }, 0);
  await assert.rejects(cache.load("Men"), /offline/);
  await cache.load("Men");
  await cache.load("Men");
  assert.equal(count, 3);
});

test("View All preserves filters and encodes category names", () => {
  const link = collectionUrl("Boys", { category: "Apparel", subCategory: "Shirts & Tees", sort: "newest" });
  const url = new URL(link, "https://example.org");
  assert.equal(url.pathname, "/Boys");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    targetGroup: "Boys", category: "Apparel", subCategory: "Shirts & Tees", sort: "newest", inStock: "1",
  });
  assert.equal(collectionUrl("Men", { sort: "bestSellers" }), "/Mens?targetGroup=Men&sort=bestSellers&inStock=1");
});
