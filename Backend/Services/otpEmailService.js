import { randomUUID } from "node:crypto";
import generateOTP from "../utils/generateOtp.js";
import { missingEmailConfig } from "../utils/sendEmail.js";
import { otpEmailTemplate } from "../utils/otpEmailTemplate.js";

export const OTP_JOB = "verification-otp";

// The shared BullMQ connection can wait indefinitely for Redis. A timed-out add
// may still succeed later, so invalidate only this issuance, never a newer code.
export async function issueOtp(user, queue, timeoutMs = 5000) {
  if (missingEmailConfig()) {
    console.error("[EmailQueue] Missing sender configuration");
    return false;
  }
  const issuance = randomUUID();
  user.otp = generateOTP();
  user.otpExpires = new Date(Date.now() + 10 * 60_000);
  user.otpIssuance = issuance;
  await user.save();

  let timer;
  try {
    await Promise.race([
      queue.add(OTP_JOB, { userId: String(user._id), issuance }, { removeOnFail: true }),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("OTP enqueue timeout")), timeoutMs);
      }),
    ]);
    return true;
  } catch {
    console.error("[EmailQueue] OTP enqueue failed");
    await user.constructor.updateOne(
      { _id: user._id, otpIssuance: issuance },
      { $unset: { otp: 1, otpExpires: 1, otpIssuance: 1 } },
    );
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function processEmail(job, { findUser, send }) {
  if (job.name === OTP_JOB) {
    const { userId, issuance } = job.data;
    if (!userId || !issuance) return;
    // Re-read on every BullMQ retry, immediately before handing off to the provider.
    const user = await findUser(userId);
    if (!user || user.isVerified || user.otpIssuance !== issuance ||
        !user.otp || !(user.otpExpires > Date.now())) return;
    return send({
      to: user.email,
      subject: "Verify your account - OTP",
      html: otpEmailTemplate(user.otp),
    });
  }

  const { to, subject, html } = job.data;
  // Old queued codes lack an issuance ID and cannot be safely retried.
  if (subject === "Verify your account - OTP" || subject === "Resend OTP") return;
  if (!to || !subject || !html) {
    const error = new Error("Malformed email job");
    error.name = "UnrecoverableError";
    throw error;
  }
  return send({ to, subject, html });
}
