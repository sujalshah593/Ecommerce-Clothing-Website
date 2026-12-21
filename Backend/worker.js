import dotenv from "dotenv";
dotenv.config({ path: new URL("./.env", import.meta.url) });
import mongoose from "mongoose";

import { createEmailWorker } from "./Queue/emailWorker.js";
import { createNewsletterWorker } from "./Queue/newsletterWorker.js";
import { missingEmailConfig } from "./utils/sendEmail.js";
import { createReservationExpiryWorker } from "./Queue/reservationExpiryWorker.js";
import { closeRedis } from "./Config/redis.js";
import { closeEmailQueue } from "./Queue/emailQueue.js";
import { closeReservationExpiryQueue } from "./Queue/reservationExpiryQueue.js";
import connectDB, { CONNECTION_ROLES } from "./Config/db.js";
import { recoverReservationExpiries } from "./Services/reservationExpiryRecoveryService.js";
import { recordReservationWorkerHeartbeat } from "./utils/workerHeartbeat.js";

let emailWorker;
let newsletterWorker;
let reservationWorker;
let recoveryTimer;
let recovery;

let shuttingDown = false;

const gracefulShutdown = async (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[Worker] Received ${signal}. Shutting down gracefully...`);
  if (recoveryTimer) clearInterval(recoveryTimer);
  process.send?.("unready");
  // Close workers first so no new jobs are picked up.
  await Promise.all([emailWorker?.close(), reservationWorker?.close(), newsletterWorker?.close()].filter(Boolean));
  await recovery?.catch(() => {});
  // Then close the queue producer connection
  await closeEmailQueue();
  await closeReservationExpiryQueue();
  // Finally close the shared Redis connection
  await closeRedis();
  await mongoose.disconnect();
  console.log("[Worker] Shutdown complete");
  process.exit(0);
};

const recoverAndReport = async () => {
  await recoverReservationExpiries();
  if (shuttingDown) return;
  if (mongoose.connection.readyState !== 1 ||
      [emailWorker, reservationWorker].some(worker => !worker.isRunning() || worker.isPaused())) {
    throw new Error("Worker dependencies unavailable");
  }
  await recordReservationWorkerHeartbeat();
  if (!shuttingDown) process.send?.("ready");
};

const start = async () => {
  await connectDB(CONNECTION_ROLES.WORKER);
  if (shuttingDown) return;
  console.log("[Worker] Starting email and reservation expiry workers...");
  if (missingEmailConfig()) {
    console.error("[Worker] Email unavailable. Check email provider and sender configuration.");
  }
  emailWorker = createEmailWorker();
  newsletterWorker = createNewsletterWorker();
  reservationWorker = createReservationExpiryWorker();
  for (const worker of [emailWorker, reservationWorker]) {
    worker.on("error", () => process.send?.("unready"));
  }
  mongoose.connection.on("disconnected", () => process.send?.("unready"));
  await Promise.all([emailWorker.waitUntilReady(), reservationWorker.waitUntilReady()]);
  if (shuttingDown) return;
  recovery = recoverAndReport();
  await recovery;
  recovery = null;
  if (shuttingDown) return;
  const intervalMs = Math.max(10_000, Number(process.env.RESERVATION_RECOVERY_INTERVAL_MS) || 60_000);
  recoveryTimer = setInterval(() => {
    if (recovery || shuttingDown) return;
    recovery = recoverAndReport().catch(() => {
      process.send?.("unready");
      console.error(JSON.stringify({ event: "reservation_recovery_interval_failed" }));
    }).finally(() => { recovery = null; });
  }, intervalMs);
  console.log("[Worker] Listening for email and reservation expiry jobs");
};

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));
const fatal = () => {
  console.error("[Worker] Fatal worker failure");
  process.exit(1);
};
process.on("uncaughtException", fatal);
process.on("unhandledRejection", fatal);
start().catch(fatal);
