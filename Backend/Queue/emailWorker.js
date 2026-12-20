import { Worker, UnrecoverableError } from "bullmq";
import { connection } from "../Config/redis.js";
import User from "../Models/User.js";
import { OTP_JOB, processEmail } from "../Services/otpEmailService.js";
import { missingEmailConfig, sendEmail } from "../utils/sendEmail.js";
import { gmailAccessToken } from "../utils/gmailApi.js";

const processEmailJob = async (job) => {
  try {
    // Finish any slow OAuth refresh before checking the current OTP in MongoDB.
    if (job.name === OTP_JOB && process.env.EMAIL_PROVIDER === "gmail" && !missingEmailConfig()) {
      await gmailAccessToken();
    }
    await processEmail(job, {
      findUser: id => User.findById(id).select("email otp otpExpires isVerified +otpIssuance").lean(),
      send: sendEmail,
    });
  } catch (error) {
    // BullMQ persists failed reasons. Never forward raw provider or database errors.
    if (error.name === "UnrecoverableError") throw new UnrecoverableError("Malformed email job");
    if (/^Email provider HTTP \d{3}$/.test(error.message)) throw new Error(error.message);
    throw new Error("Email processing failed");
  }
};

export const createEmailWorker = () => {
  const worker = new Worker("emailQueue", processEmailJob, {
    connection,
    concurrency: 5,
  });
  worker.on("completed", () => console.info("[Worker] Email job processed"));
  worker.on("failed", (job, error) => {
    const status = /^Email provider HTTP (\d{3})$/.exec(error.message)?.[1];
    console.error("[Worker] Email job failed", { attempt: job?.attemptsMade, status });
  });
  worker.on("error", () => console.error("[Worker] Email worker error"));
  return worker;
};
