import { test } from "node:test";
import assert from "node:assert/strict";
import { issueOtp, processEmail, OTP_JOB } from "../Services/otpEmailService.js";
import { sendEmail } from "../utils/sendEmail.js";

// Keep these tests independent of the host's sender settings.
process.env.RENDER = "false";
delete process.env.EMAIL_PROVIDER;

function fixture() {
  const jobs = [];
  const sent = [];
  const invalidations = [];
  class Account {
    _id = "customer";
    email = "customer@example.com";
    async save() {}
    static async updateOne(filter) { invalidations.push(filter); }
  }
  const user = new Account();
  const queue = { async add(name, data) { jobs.push({ name, data }); } };
  const deliver = job => processEmail(job, {
    findUser: async () => user,
    send: async message => { sent.push(message); },
  });
  return { user, queue, jobs, sent, deliver, invalidations };
}

test("OTP jobs contain only identifiers and only the current issuance sends", async () => {
  const { user, queue, jobs, sent, deliver } = fixture();
  assert.equal(await issueOtp(user, queue), true);
  assert.equal(jobs[0].name, OTP_JOB);
  assert.deepEqual(Object.keys(jobs[0].data).sort(), ["issuance", "userId"]);
  await issueOtp(user, queue);
  await deliver(jobs[0]);
  assert.equal(sent.length, 0);
  await deliver(jobs[1]);
  assert.equal(sent.length, 1);
  const { html } = sent[0];
  assert.equal(html.split(user.otp).length, 2);
  assert.ok(html.includes(`>${user.otp}<`));
  assert.match(html, /SHREEJI/);
  assert.match(html, /10 minutes/);
  assert.match(html, /Never share/);
  assert.doesNotMatch(html, /<script|<img|https?:\/\//i);
});

test("expired, verified and legacy OTP jobs skip delivery, normal mail passes", async () => {
  const { user, queue, jobs, sent, deliver } = fixture();
  await issueOtp(user, queue);
  user.otpExpires = new Date(Date.now() - 1);
  await deliver(jobs[0]);
  await issueOtp(user, queue);
  user.isVerified = true;
  await deliver(jobs[1]);
  for (const subject of ["Resend OTP", "Verify your account - OTP"]) {
    await deliver({ name: "emailJob", data: { subject, html: "old", to: user.email } });
  }
  assert.equal(sent.length, 0);
  await deliver({ name: "emailJob", data: { subject: "Welcome", html: "welcome", to: user.email } });
  assert.equal(sent.length, 1);
});

test("enqueue failure and timeout return failure and invalidate only the failed issuance", async () => {
  const { user, invalidations } = fixture();
  for (const add of [async () => { throw new Error("queue offline"); }, () => new Promise(() => {})]) {
    assert.equal(await issueOtp(user, { add }, 10), false);
    assert.deepEqual(invalidations.at(-1), { _id: user._id, otpIssuance: user.otpIssuance });
  }
});

test("missing Render sender config prevents issuing an undeliverable code", async t => {
  const env = process.env;
  process.env = { RENDER: "true" };
  t.after(() => { process.env = env; });
  const { user, queue, jobs } = fixture();
  assert.equal(await issueOtp(user, queue), false);
  assert.equal(jobs.length, 0);
  assert.ok(!user.otp);
});

test("Brevo HTTPS transport uses the configured sender, masks errors and never falls back on Render", async t => {
  const env = process.env;
  process.env = { EMAIL_USER: "sender@example.com", BREVO_API_KEY: "fixture", RENDER: "true" };
  t.after(() => { process.env = env; });
  let status = 201;
  const request = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.brevo.com/v3/smtp/email");
    assert.equal(options.method, "POST");
    assert.equal(options.headers["api-key"], "fixture");
    assert.equal(JSON.parse(options.body).to[0].email, "customer@example.com");
    assert.equal(JSON.parse(options.body).sender.email, "sender@example.com");
    return new Response("sensitive provider detail", { status });
  });
  const message = { to: "customer@example.com", subject: "Test", html: "test" };
  await sendEmail(message);
  status = 429;
  await assert.rejects(sendEmail(message), { message: "Email provider HTTP 429" });
  delete process.env.BREVO_API_KEY;
  await assert.rejects(sendEmail(message), /Missing Render email configuration/);
  assert.equal(request.mock.callCount(), 2);
});
