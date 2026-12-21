import { Queue, Worker } from "bullmq";
import { connection } from "../Config/redis.js";
import { emailQueue } from "./emailQueue.js";
import { recoverNewsletter, deliverNext } from "../Services/newsletterDelivery.js";
import { gmailAccessToken } from "../utils/gmailApi.js";
import { missingEmailConfig, sendEmail } from "../utils/sendEmail.js";

export function createNewsletterWorker() {
  const queue = new Queue("newsletter", { connection });
  const warn = () => console.error("[Newsletter] Background processing unavailable");
  queue.on("error", warn);
  let lastRecovery = 0;
  const worker = new Worker("newsletter", async () => {
    if (Date.now() - lastRecovery >= 15000) {
      await recoverNewsletter();
      lastRecovery = Date.now();
    }
    if (process.env.EMAIL_PROVIDER !== "gmail" || missingEmailConfig()) return;
    await deliverNext({
      prepare: gmailAccessToken,
      send: sendEmail,
      busy: async () => {
        const counts = await emailQueue.getJobCounts("waiting", "prioritized", "active");
        return Object.values(counts).some(count => count > 0);
      },
      limit: Math.min(250, Math.max(1, Number(process.env.NEWSLETTER_DAILY_LIMIT) || 100)),
    });
  }, { connection, concurrency: 1, limiter: { max: 1, duration: 5000 } });
  worker.on("error", warn);
  worker.on("failed", warn);
  // Only one pump can be waiting or active, including during rolling deploys.
  const tick = () => {
    if (connection.status !== "ready") return;
    queue.add("dispatch", {}, {
      jobId: "newsletter-pump", removeOnComplete: true, removeOnFail: true,
      attempts: 3, backoff: { type: "exponential", delay: 5000 },
    }).catch(warn);
  };
  tick();
  const timer = setInterval(tick, 5000);
  return {
    async close() {
      clearInterval(timer);
      await worker.close();
      await queue.close();
    },
  };
}
