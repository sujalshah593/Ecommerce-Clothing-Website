import { test } from "node:test";
import assert from "node:assert/strict";
import { sendEmail, missingEmailConfig } from "../utils/sendEmail.js";
import { issueOtp } from "../Services/otpEmailService.js";

// Isolated node:test process. Never use host credentials.
Object.assign(process.env, {
  EMAIL_PROVIDER: "gmail", RENDER: "true", EMAIL_USER: "sender@example.com",
  GMAIL_CLIENT_ID: "fixture-id", GMAIL_CLIENT_SECRET: "fixture-secret",
  GMAIL_REFRESH_TOKEN: "fixture-refresh",
});
const message = { to: "customer@example.com", subject: "Order confirmation", html: "<p>Thanks</p>" };

test("Gmail requires its own credentials and never falls through to Brevo", async t => {
  const env = process.env;
  process.env = { ...env, GMAIL_REFRESH_TOKEN: "", BREVO_API_KEY: "fixture" };
  t.after(() => { process.env = env; });
  const request = t.mock.method(globalThis, "fetch", async () => assert.fail("Unexpected request"));
  assert.equal(await issueOtp({}, {}), false);
  await assert.rejects(sendEmail(message), /configuration/);
  assert.equal(request.mock.callCount(), 0);
});

test("Gmail works without Brevo, shares refresh and invalidates rejected tokens", async t => {
  assert.equal(missingEmailConfig(), false);
  let refreshes = 0;
  let sends = 0;
  let status = 200;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.method, "POST");
    assert.equal(options.redirect, "error");
    if (url === "https://oauth2.googleapis.com/token") {
      refreshes++;
      assert.equal(options.body.get("grant_type"), "refresh_token");
      assert.equal(options.body.get("refresh_token"), "fixture-refresh");
      await new Promise(resolve => setTimeout(resolve, 20));
      return Response.json({ access_token: "fixture-token", expires_in: 3600 });
    }
    assert.equal(url, "https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
    assert.equal(options.headers.Authorization, "Bearer fixture-token");
    const { raw } = JSON.parse(options.body);
    assert.match(raw, /^[a-zA-Z0-9_-]+$/);
    const mime = Buffer.from(raw, "base64url").toString();
    assert.match(mime, /From: Shreeji <sender@example.com>/);
    assert.match(mime, /To: customer@example.com/);
    assert.ok(mime.includes(message.subject) && mime.includes(message.html));
    sends++;
    return new Response("private response", { status });
  });
  await Promise.all([sendEmail(message), sendEmail(message)]);
  assert.equal(refreshes, 1);
  status = 401;
  await assert.rejects(sendEmail(message), { message: "Email provider HTTP 401" });
  assert.equal(sends, 3);
  status = 200;
  await sendEmail(message);
  assert.equal(refreshes, 2);
});

test("Gmail refuses multiple recipients for a single customer job", async () => {
  await assert.rejects(sendEmail({ ...message, to: "a@example.com,b@example.com" }), /recipient/);
});
