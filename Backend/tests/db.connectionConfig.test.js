import assert from "node:assert/strict";
import { test } from "node:test";
import mongoose from "mongoose";
import { CONNECTION_ROLES, connectionFailureDetails, connectWithRetry, getMongoConnectionOptions } from "../Config/db.js";

const connectionVariableNames = [
  "MONGO_ADDRESS_ATTEMPT_TIMEOUT_MS",
  "MONGO_API_MAX_POOL_SIZE",
  "MONGO_WORKER_MAX_POOL_SIZE",
  "MONGO_MAX_IDLE_TIME_MS",
  "MONGO_WAIT_QUEUE_TIMEOUT_MS",
];

test("startup retries transient failures only when enabled and stops after three retries", async t => {
  const old = process.env.MONGO_STARTUP_RETRY;
  t.after(() => {
    if (old === undefined) delete process.env.MONGO_STARTUP_RETRY;
    else process.env.MONGO_STARTUP_RETRY = old;
  });
  const delays = [];
  const pause = async ms => delays.push(ms);
  const offline = () => { throw Object.assign(new Error("offline"), { name: "MongoNetworkError" }); };
  delete process.env.MONGO_STARTUP_RETRY;
  await assert.rejects(connectWithRetry(offline, pause), /offline/);
  process.env.MONGO_STARTUP_RETRY = "true";
  await assert.rejects(connectWithRetry(() => { throw new Error("authentication"); }, pause), /authentication/);
  assert.deepEqual(delays, []);
  await assert.rejects(connectWithRetry(offline, pause), /offline/);
  assert.deepEqual(delays, [2000, 4000, 8000]);
  let calls = 0;
  assert.equal(await connectWithRetry(() => ++calls === 1 ? offline() : "connected", pause), "connected");
  assert.equal(calls, 2);
});

const withEnvironment = (values, operation) => {
  const previous = Object.fromEntries(connectionVariableNames.map((name) => [name, process.env[name]]));
  try {
    for (const name of connectionVariableNames) {
      if (Object.hasOwn(values, name)) process.env[name] = values[name];
      else delete process.env[name];
    }
    operation();
  } finally {
    for (const name of connectionVariableNames) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
};

test("both roles pass the address timeout to the driver without forcing IPv4", () => {
  withEnvironment({ MONGO_ADDRESS_ATTEMPT_TIMEOUT_MS: "2000" }, () => {
    for (const role of Object.values(CONNECTION_ROLES)) {
      const options = getMongoConnectionOptions(role);
      const client = new mongoose.mongo.MongoClient("mongodb://localhost:27017/test", options);
      assert.equal(client.options.autoSelectFamilyAttemptTimeout, 2000);
      assert.equal(client.options.autoSelectFamily, true);
      assert.equal(options.serverSelectionTimeoutMS, undefined);
    }
  });
});

test("invalid address timeouts leave the driver default intact", () => {
  for (const value of ["invalid", "9", "100.5", "30001"]) {
    withEnvironment({ MONGO_ADDRESS_ATTEMPT_TIMEOUT_MS: value }, () => {
      assert.equal(getMongoConnectionOptions().autoSelectFamilyAttemptTimeout, undefined);
    });
  }
});

test("connection diagnostics omit messages, addresses and unknown codes", () => {
  const cause = { code: "ETIMEDOUT", errors: [
    { code: "ETIMEDOUT" }, { code: "ENETUNREACH", address: "private" }, { code: "unknown" },
  ] };
  assert.deepEqual(connectionFailureDetails(new Error("private", { cause })), {
    type: "Error", codes: ["ETIMEDOUT", "ENETUNREACH"],
  });
  assert.deepEqual(connectionFailureDetails(new Error("private", { cause: { errors: {} } })), { type: "Error" });
});

test("uses bounded, role-specific MongoDB pools with idle and wait-queue limits", () => {
  withEnvironment({}, () => {
    assert.deepEqual(getMongoConnectionOptions(CONNECTION_ROLES.API), {
      maxPoolSize: 30,
      minPoolSize: 0,
      maxIdleTimeMS: 60_000,
      waitQueueTimeoutMS: 10_000,
    });
    assert.equal(getMongoConnectionOptions(CONNECTION_ROLES.WORKER).maxPoolSize, 15);
  });
});

test("accepts only positive integer MongoDB connection overrides", () => {
  withEnvironment({
    MONGO_API_MAX_POOL_SIZE: "40",
    MONGO_WORKER_MAX_POOL_SIZE: "not-a-number",
    MONGO_MAX_IDLE_TIME_MS: "45000",
    MONGO_WAIT_QUEUE_TIMEOUT_MS: "0",
  }, () => {
    const api = getMongoConnectionOptions(CONNECTION_ROLES.API);
    const worker = getMongoConnectionOptions(CONNECTION_ROLES.WORKER);
    assert.equal(api.maxPoolSize, 40);
    assert.equal(api.maxIdleTimeMS, 45_000);
    assert.equal(api.waitQueueTimeoutMS, 10_000);
    assert.equal(worker.maxPoolSize, 15);
  });
});
