import mongoose from "mongoose";
import { setTimeout as sleep } from "node:timers/promises";

const CONNECTION_ROLES = Object.freeze({ API: "api", WORKER: "worker" });
const DEFAULT_MAX_POOL_SIZE = Object.freeze({
  [CONNECTION_ROLES.API]: 30,
  [CONNECTION_ROLES.WORKER]: 15,
});
const DEFAULT_MAX_IDLE_TIME_MS = 60_000;
const DEFAULT_WAIT_QUEUE_TIMEOUT_MS = 10_000;

const positiveIntegerFromEnv = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
};

export const getMongoConnectionOptions = (role = CONNECTION_ROLES.API) => {
  const normalizedRole = role === CONNECTION_ROLES.WORKER
    ? CONNECTION_ROLES.WORKER
    : CONNECTION_ROLES.API;
  const poolVariable = normalizedRole === CONNECTION_ROLES.WORKER
    ? "MONGO_WORKER_MAX_POOL_SIZE"
    : "MONGO_API_MAX_POOL_SIZE";

  // This controls a single address attempt, not server selection or query timeouts.
  const addressTimeout = positiveIntegerFromEnv("MONGO_ADDRESS_ATTEMPT_TIMEOUT_MS", 0);
  return {
    ...(addressTimeout >= 10 && addressTimeout <= 30_000
      ? { autoSelectFamilyAttemptTimeout: addressTimeout }
      : {}),
    maxPoolSize: positiveIntegerFromEnv(poolVariable, DEFAULT_MAX_POOL_SIZE[normalizedRole]),
    minPoolSize: 0,
    maxIdleTimeMS: positiveIntegerFromEnv("MONGO_MAX_IDLE_TIME_MS", DEFAULT_MAX_IDLE_TIME_MS),
    waitQueueTimeoutMS: positiveIntegerFromEnv("MONGO_WAIT_QUEUE_TIMEOUT_MS", DEFAULT_WAIT_QUEUE_TIMEOUT_MS),
  };
};

let lifecycleLoggingRegistered = false;

// Driver exceptions can include hosts and connection strings. Only log known codes.
const networkCodes = new Set([
  "ETIMEDOUT", "ENETUNREACH", "EHOSTUNREACH", "ECONNRESET", "ECONNREFUSED",
  "EAI_AGAIN", "ENOTFOUND", "ECONNABORTED", "EPIPE",
]);

export function connectionFailureDetails(error) {
  const nested = error?.cause?.errors;
  const causes = [error, error?.cause, ...(Array.isArray(nested) ? nested : [])];
  const codes = [...new Set(causes.map(cause => cause?.code).filter(code => networkCodes.has(code)))];
  return { type: error?.name ?? "Error", ...(codes.length && { codes }) };
}

const registerLifecycleLogging = () => {
  if (lifecycleLoggingRegistered) return;
  lifecycleLoggingRegistered = true;

  mongoose.connection.on("connected", () => console.info("[MongoDB] Connected"));
  mongoose.connection.on("disconnected", () => console.warn("[MongoDB] Disconnected"));
  mongoose.connection.on("reconnected", () => console.info("[MongoDB] Reconnected"));
  mongoose.connection.on("error", (error) => console.error("[MongoDB] Connection error", connectionFailureDetails(error)));
};

// Development Compose runs the API under node --watch, which can stay alive
// after a failed startup. Retry the connection before giving up on that process.
export async function connectWithRetry(connect, pause = sleep) {
  const maxRetries = process.env.MONGO_STARTUP_RETRY === "true" ? 3 : 0;
  for (let attempt = 0; ; attempt++) {
    try {
      return await connect();
    } catch (error) {
      const transient = ["MongoNetworkError", "MongoNetworkTimeoutError",
        "MongoServerSelectionError", "MongooseServerSelectionError"].includes(error.name)
        || ["EAI_AGAIN", "ETIMEDOUT", "ECONNRESET"].includes(error.code);
      if (!transient || attempt >= maxRetries) throw error;
      const delay = 2000 * 2 ** attempt;
      console.warn("[MongoDB] Retrying initial connection", { retry: attempt + 1, delay });
      await pause(delay);
    }
  }
}

const connectDB = async (role = CONNECTION_ROLES.API) => {
  try {
    registerLifecycleLogging();
    await connectWithRetry(() => mongoose.connect(process.env.MONGO_URL, getMongoConnectionOptions(role)));
  } catch (err) {
    console.error("[MongoDB] Initial connection failed", connectionFailureDetails(err));
    process.exit(1);
  }
};

export { CONNECTION_ROLES };
export default connectDB;
