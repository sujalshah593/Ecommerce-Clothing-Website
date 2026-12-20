import { fork } from "node:child_process";
import { pathToFileURL } from "node:url";
import { RESERVATION_WORKER_HEARTBEAT_TTL_MS as heartbeatTTL } from "./Config/workerHealth.js";

export function supervise({
  launch = (file) => fork(new URL(file, import.meta.url), [], {
    stdio: "inherit",
    env: { ...process.env, SHREEJI_SUPERVISED: "1" },
  }),
  finish = (code) => process.exit(code),
  backoff = 1000,
  deadline = 25_000,
  readyTimeout = heartbeatTTL,
} = {}) {
  const api = { file: "index.js" };
  const worker = { file: "worker.js" };
  const roles = [api, worker];
  let stopping = false;
  let exitCode = 0;
  let shutdownTimer;

  function checkStopped() {
    if (stopping && roles.every(role => !role.child)) {
      clearTimeout(shutdownTimer);
      finish(exitCode);
    }
  }

  function shutdown(signal = "SIGTERM", code = 0) {
    if (stopping) return;
    stopping = true;
    exitCode = code;
    shutdownTimer = setTimeout(() => {
      exitCode = 1;
      for (const role of roles) role.child?.kill("SIGKILL");
    }, deadline);
    for (const role of roles) {
      clearTimeout(role.retry);
      clearTimeout(role.watchdog);
      clearTimeout(role.force);
      role.child?.kill(signal);
    }
    checkStopped();
  }

  function reportWorker() {
    if (api.child?.connected && api.ready && !stopping) {
      api.child.send({ workerReadyUntil: worker.until || 0 }, (error) => {
        if (error && !stopping) console.error("[Supervisor] Readiness notification failed");
      });
    }
  }

  function restart(role) {
    if (stopping) return checkStopped();
    const now = Date.now();
    role.failures = (role.failures || []).filter(time => now - time < 300_000);
    if (role.failures.length >= 5) {
      console.error("[Supervisor] Restart budget exhausted", role.file);
      return shutdown("SIGTERM", 1);
    }
    const delay = backoff * 2 ** role.failures.length;
    role.failures.push(now);
    console.warn("[Supervisor] Restart scheduled", role.file, delay);
    role.retry = setTimeout(() => start(role), delay);
  }

  function start(role) {
    if (stopping) return;
    let child;
    try {
      child = launch(role.file);
    } catch {
      return restart(role);
    }
    role.child = child;
    let terminating = false;
    function watch() {
      clearTimeout(role.watchdog);
      role.watchdog = setTimeout(() => {
        terminating = true;
        console.error("[Supervisor] Readiness timed out", role.file);
        child.kill("SIGTERM");
        role.force = setTimeout(() => child.kill("SIGKILL"), deadline);
      }, readyTimeout);
    }
    watch();
    child.on("message", message => {
      if (stopping || terminating || child !== role.child) return;
      if (role === api && message === "listening") {
        clearTimeout(role.watchdog);
        api.ready = true;
      } else if (role === worker && message === "ready") {
        worker.until = Date.now() + readyTimeout;
        watch();
      } else if (role === worker && message === "unready") {
        worker.until = 0;
      } else return;
      reportWorker();
    });
    child.on("error", () => console.error("[Supervisor] Child process error", role.file));
    // close also fires after a failed spawn, unlike exit.
    child.once("close", code => {
      clearTimeout(role.watchdog);
      clearTimeout(role.force);
      role.child = null;
      role.ready = false;
      if (role === worker) {
        worker.until = 0;
        reportWorker();
      }
      if (stopping && code !== 0) exitCode = 1;
      restart(role);
    });
  }

  roles.forEach(start);
  return shutdown;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const shutdown = supervise();
  for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => shutdown(signal));
}
