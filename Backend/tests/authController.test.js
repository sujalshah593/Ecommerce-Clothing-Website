import assert from "node:assert/strict";
import { register } from "node:module";
import { test } from "node:test";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../Models/User.js";

// Substitute the queue before importing the controller so Redis never starts.
// Keep Passport's dotenv initialization away from the developer's credentials.
register("data:text/javascript," + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === "../Queue/emailQueue.js") {
      const mock = "export const jobs = []; export const emailQueue = { add: async (name, data) => jobs.push({name, data}) }; export const enqueueEmail = emailQueue.add;";
      return { url: "data:text/javascript," + encodeURIComponent(mock), shortCircuit: true };
    }
    if (specifier === "dotenv") {
      return { url: "data:text/javascript,export default {config(){}}", shortCircuit: true };
    }
    return next(specifier, context);
  }
`));

Object.assign(process.env, {
  RENDER: "false", EMAIL_PROVIDER: "", JWT_SECRET: "test-only",
  GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret",
});
const { jobs } = await import("../Queue/emailQueue.js");
const { registerUser, loginUser, verifyOtp, resendOtp } = await import("../Controller/authController.js");
const { default: passport } = await import("../Config/passport.js");

const email = "test@example.invalid";
const credentials = { name: "Original", email, password: "fixture-original" };
const replacement = { name: "Changed", email, password: "fixture-replacement" };
const hash = await bcrypt.hash(credentials.password, 4);

async function request(handler, body) {
  const result = { status: 200 };
  await handler({ body }, {
    status(code) { result.status = code; return this; },
    json(data) { result.body = data; },
  });
  return result;
}

function fixture(t, fields = {}) {
  jobs.length = 0;
  const user = new User({ ...credentials, password: hash, ...fields });
  t.mock.method(User, "findOne", async query => query.email === email ? user : null);
  t.mock.method(User, "exists", async () => ({ _id: user._id }));
  t.mock.method(user, "save", async () => user);
  return user;
}

test("duplicate registration leaves unverified, verified and Google accounts untouched", async t => {
  const user = fixture(t);
  const create = t.mock.method(User, "create", () => assert.fail("unexpected account creation"));
  await request(loginUser, credentials);
  const issuance = user.otpIssuance;
  for (const fields of [{}, { isVerified: true }, { googleId: "google-user" }]) {
    Object.assign(user, fields);
    const response = await request(registerUser, replacement);
    assert.equal(response.status, 201);
    assert.equal(response.body.requiresOtp, undefined);
    assert.equal(user.name, credentials.name);
    assert.ok(user.password === hash && user.otpIssuance === issuance);
  }
  assert.equal(create.mock.callCount(), 0);
  assert.equal(user.save.mock.callCount(), 1);
  assert.equal(jobs.length, 1);
});

test("only successful new registration sends a welcome, including a concurrent duplicate", async t => {
  const user = fixture(t);
  User.exists.mock.mockImplementation(async () => null);
  let created = false;
  t.mock.method(User, "create", async () => {
    if (created) throw Object.assign(new Error("duplicate"), { code: 11000, keyPattern: { email: 1 } });
    created = true;
    return user;
  });
  const [first, second] = await Promise.all([request(registerUser, credentials), request(registerUser, replacement)]);
  assert.equal(first.status, 201);
  assert.deepEqual(first, second);
  assert.equal(jobs.length, 1);
  assert.match(jobs[0].data.subject, /Welcome/);
});

test("invalid login cannot issue or rotate an OTP or disclose verification state", async t => {
  const user = fixture(t);
  const unknown = await request(loginUser, { ...credentials, email: "unknown@example.invalid" });
  assert.equal(unknown.status, 401);
  for (const isVerified of [false, true]) {
    user.isVerified = isVerified;
    for (const password of [undefined, null, "", {}, 123, replacement.password]) {
      assert.deepEqual(await request(loginUser, { email, password }), unknown);
    }
  }
  assert.equal(user.save.mock.callCount(), 0);
  assert.equal(jobs.length, 0);
});

test("correct password starts verification, resend replaces code, verified login returns JWT", async t => {
  const user = fixture(t);
  const login = await request(loginUser, credentials);
  assert.equal(login.status, 403);
  assert.equal(login.body.requiresOtp, true);
  assert.equal(login.body.token, undefined);
  assert.equal(jobs.length, 1);
  const issuance = user.otpIssuance;
  assert.equal((await request(resendOtp, { email })).status, 200);
  assert.notEqual(user.otpIssuance, issuance);
  assert.equal(jobs.length, 2);
  t.mock.method(User, "updateOne", async (query, update) => {
    assert.ok(query.otp === user.otp && query.otpExpires.$gt < user.otpExpires);
    assert.equal(query.isVerified, false);
    user.isVerified = update.$set.isVerified;
    return { matchedCount: 1 };
  });
  const verified = await request(verifyOtp, { userId: String(login.body.userId), otp: user.otp });
  assert.equal(verified.status, 200);
  const result = await request(loginUser, credentials);
  assert.equal(result.status, 200);
  assert.equal(jwt.verify(result.body.token, process.env.JWT_SECRET).id, String(user._id));
  assert.equal(jobs.length, 2);
});

test("Google account stays Google-only and Passport accepts the matching profile", async t => {
  const user = fixture(t, { googleId: "google-user", isVerified: true });
  assert.equal((await request(loginUser, credentials)).status, 401);
  const profile = { id: user.googleId, emails: [{ value: email }] };
  const authenticated = await new Promise((resolve, reject) => {
    passport._strategy("google")._verify("", "", profile, (error, account) =>
      error ? reject(error) : resolve(account));
  });
  assert.equal(authenticated, user);
  assert.equal(jobs.length, 0);
});
