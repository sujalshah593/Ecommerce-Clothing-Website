import dotenv from "dotenv";
dotenv.config({ path: new URL("../.env", import.meta.url) });

import mongoose from "mongoose";
import Redis from "ioredis";
import { verifyWorkerHealth } from "../Services/workerHealthService.js";

const redisUrl = process.env.REDIS_URL || "redis://127.0.0.1:6379";
let redis;

try {
  await mongoose.connect(process.env.MONGO_URL, { serverSelectionTimeoutMS: 5000 });
  redis = new Redis(redisUrl, { maxRetriesPerRequest: 0, connectTimeout: 5000, enableReadyCheck: false });
  redis.on("error", () => console.error("worker Redis connection failed"));
  await verifyWorkerHealth({ mongoAdmin: mongoose.connection.db.admin(), redis });
  console.log("worker dependencies and reservation recovery heartbeat are healthy");
} catch {
  console.error("worker health check failed");
  process.exitCode = 1;
} finally {
  redis?.disconnect();
  await mongoose.disconnect();
}
