import test from "node:test";
import assert from "node:assert/strict";
import { createConnection } from "node:net";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import express from "express";
import jwt from "jsonwebtoken";
import User from "../Models/User.js";
import { Subscriber, Delivery } from "../Models/NewsletterSubscriber.js";
import { isolatedMongo } from "./isolatedMongo.js";
import { token } from "../Services/newsletter.js";

const port = process.env.NEWSLETTER_TEST_REDIS_PORT;
test("public routes, admin authorization and BullMQ to mocked Gmail", {
  skip: !port && "Provide a dedicated, empty local Redis port", timeout: 45000,
}, async t => {
  assert.match(port, /^\d{2,5}$/);
  const socket = createConnection(Number(port), "127.0.0.1");
  try {
    await once(socket, "connect", { signal: AbortSignal.timeout(3000) });
  } finally {
    socket.destroy();
  }
  if (!await isolatedMongo(t)) return;
  Object.assign(process.env, {
    REDIS_URL: "redis://127.0.0.1:" + port, EMAIL_PROVIDER: "gmail", EMAIL_USER: "sender@example.org",
    GMAIL_CLIENT_ID: "fixture", GMAIL_CLIENT_SECRET: "fixture", GMAIL_REFRESH_TOKEN: "fixture",
    JWT_SECRET: "isolated-test", NEWSLETTER_SECRET: "fixture", BACKEND_URL: "https://api.example.org",
  });
  const sent = [];
  const localFetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url === "https://oauth2.googleapis.com/token") {
      return Response.json({ access_token: "test-only", expires_in: 3600 });
    }
    assert.equal(url, "https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
    sent.push(Buffer.from(JSON.parse(options.body).raw, "base64url").toString());
    return Response.json({});
  });
  const { closeRedis, connection } = await import("../Config/redis.js");
  const { closeEmailQueue } = await import("../Queue/emailQueue.js");
  let worker;
  const app = express();
  let server;
  try {
    assert.equal(await connection.dbsize(), 0, "Use a fresh dedicated Redis instance");
    const { newsletter, default: admin } = await import("../Routes/newsletterRoutes.js");
    app.use(express.json());
    app.use("/api/newsletter", newsletter);
    app.use("/api/admin/newsletter", admin);
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const request = (path, body, auth) => localFetch("http://127.0.0.1:" + server.address().port + "/api/" + path, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", Authorization: auth ? "Bearer " + auth : "" },
      body: JSON.stringify(body),
    });
    const user = await User.create({ name: "Tester", email: "test@example.org", password: "fixture" });
    const auth = jwt.sign({ id: user.id }, process.env.JWT_SECRET);
    assert.equal((await request("admin/newsletter")).status, 401);
    assert.equal((await request("admin/newsletter", undefined, auth)).status, 403);
    await User.updateOne({ _id: user._id }, { isAdmin: true });
    assert.equal((await request("admin/newsletter", undefined, auth)).status, 200);
    assert.equal((await request("newsletter/subscribe", { email: user.email, consent: true })).status, 202);
    const { createNewsletterWorker } = await import("../Queue/newsletterWorker.js");
    worker = createNewsletterWorker();
    for (let n = 0; n < 80 && !sent.length; n++) await wait(200);
    assert.equal(sent.length, 1);
    assert.match(sent[0], /List-Unsubscribe-Post: List-Unsubscribe=One-Click/i);
    const sub = await Subscriber.findOne().select("+version");
    assert.equal((await request("newsletter/confirm", { token: sub.id + "." + token(sub.version, "confirm") })).status, 204);
    const announcement = { kind: "announcement", title: "New season", message: "Thank you" };
    assert.equal((await request("admin/newsletter/preview", announcement, auth)).status, 200);
    assert.equal((await request("admin/newsletter/campaigns", announcement, auth)).status, 201);
    const csv = await (await request("admin/newsletter/export", undefined, auth)).text();
    assert.ok(csv.includes(user.email) && !csv.includes(sub.version));
    assert.equal((await request("newsletter/unsubscribe/" + token(sub.version, "unsubscribe"), {})).status, 204);
    assert.equal((await Subscriber.findById(sub.id)).status, "unsubscribed");
    assert.equal(await Delivery.countDocuments({ status: "submitted" }), 1);
  } finally {
    server?.close();
    await worker?.close();
    await closeEmailQueue();
    await closeRedis();
  }
});
