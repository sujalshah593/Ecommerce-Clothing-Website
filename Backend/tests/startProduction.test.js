import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { supervise } from "../startProduction.js";

function harness(t, options = {}) {
  const children = [];
  const exits = [];
  const messages = [];
  const stop = supervise({
    backoff: 2, deadline: 15, readyTimeout: 2000,
    launch(file) {
      const child = Object.assign(new EventEmitter(), {
        file, connected: true, signals: [],
        kill(signal) { this.signals.push(signal); },
        send(message) { messages.push(message); },
      });
      children.push(child);
      return child;
    },
    finish: code => exits.push(code),
    ...options,
  });
  t.after(() => {
    stop();
    for (const child of children) child.emit("close", 0);
  });
  return { children, exits, messages, stop };
}

test("readiness requires this worker and clears on recovery failure or exit", t => {
  const { children: [api, worker], messages } = harness(t);
  api.emit("message", "listening");
  assert.equal(messages.at(-1).workerReadyUntil, 0);
  worker.emit("message", "ready");
  assert.ok(messages.at(-1).workerReadyUntil > Date.now());
  worker.emit("message", "unready");
  assert.equal(messages.at(-1).workerReadyUntil, 0);
  worker.emit("message", "ready");
  worker.emit("close", 1);
  assert.equal(messages.at(-1).workerReadyUntil, 0);
});

test("signal forwarding is idempotent and shutdown waits for both children", t => {
  const { children, exits, stop } = harness(t);
  stop("SIGINT");
  stop();
  for (const child of children) assert.deepEqual(child.signals, ["SIGINT"]);
  children[0].emit("close", 0);
  assert.deepEqual(exits, []);
  children[1].emit("close", 0);
  assert.deepEqual(exits, [0]);
});

test("shutdown deadline forces stuck children and reports failure", async t => {
  const { children, exits, stop } = harness(t);
  stop();
  await wait(40);
  for (const child of children) {
    assert.deepEqual(child.signals, ["SIGTERM", "SIGKILL"]);
    child.emit("close", null);
  }
  assert.deepEqual(exits, [1]);
});

test("stalled readiness triggers worker termination without stopping API", async t => {
  const { children: [api, worker] } = harness(t, { readyTimeout: 10 });
  api.emit("message", "listening");
  await wait(35);
  assert.equal(worker.signals[0], "SIGTERM");
  assert.deepEqual(api.signals, []);
});

test("five restarts exhaust the budget and shut down the sibling", async t => {
  const { children, exits } = harness(t);
  for (let i = 1; i <= 6; i++) {
    assert.equal(children[i].file, "worker.js");
    const started = Date.now();
    children[i].emit("close", 1);
    if (i < 6) {
      while (!children[i + 1] && Date.now() - started < 1000) await wait(1);
      assert.ok(Date.now() - started >= 2 ** i - 2);
    }
  }
  assert.equal(children.length, 7);
  assert.deepEqual(children[0].signals, ["SIGTERM"]);
  children[0].emit("close", 0);
  assert.deepEqual(exits, [1]);
});

test("real isolated child processes exchange readiness over IPC", { timeout: 8000 }, async t => {
  const children = [];
  let finish;
  const done = new Promise(resolve => { finish = resolve; });
  const stop = supervise({
    launch(file) {
      const code = file === "index.js"
        ? "process.on('message', m => { if (m.workerReadyUntil > Date.now()) process.send('observed') }); process.send('listening')"
        : "process.send('ready'); setInterval(() => {}, 1000)";
      const child = spawn(process.execPath, ["-e", code], {
        stdio: ["ignore", "ignore", "ignore", "ipc"], env: {},
      });
      children.push(child);
      return child;
    },
    finish,
  });
  t.after(() => { stop(); children.forEach(child => child.kill()); });
  await new Promise(resolve => children[0].on("message", m => { if (m === "observed") resolve(); }));
  assert.equal(children.length, 2);
  stop();
  await done;
});
