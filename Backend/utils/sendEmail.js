import nodemailer from "nodemailer";
import { sendGmail } from "./gmailApi.js";

export function missingEmailConfig() {
    const env = process.env;
    if (env.EMAIL_PROVIDER === "gmail") {
        return !env.EMAIL_USER || !env.GMAIL_CLIENT_ID || !env.GMAIL_CLIENT_SECRET || !env.GMAIL_REFRESH_TOKEN;
    }
    if (env.EMAIL_PROVIDER && env.EMAIL_PROVIDER !== "brevo") return true;
    return (env.RENDER === "true" || env.EMAIL_PROVIDER === "brevo") && (!env.BREVO_API_KEY || !env.EMAIL_USER);
}

export const sendEmail = async ({ to, subject, html, headers }) => {
    const sender = process.env.EMAIL_USER;
    const apiKey = process.env.BREVO_API_KEY;
    if (process.env.EMAIL_PROVIDER) {
        if (missingEmailConfig()) throw new Error("Invalid email provider configuration");
        if (process.env.EMAIL_PROVIDER === "gmail") return sendGmail({ sender, to, subject, html, headers });
    }
    if (!sender) throw new Error("Missing sender configuration");
    if (apiKey) {
        const response = await fetch("https://api.brevo.com/v3/smtp/email", {
            method: "POST",
            redirect: "error",
            signal: AbortSignal.timeout(10_000),
            headers: { "api-key": apiKey, "content-type": "application/json" },
            body: JSON.stringify({
                sender: { name: "Shreeji", email: sender },
                to: [{ email: to }],
                subject,
                htmlContent: html,
            }),
        });
        await response.body?.cancel();
        if (!response.ok) throw new Error(`Email provider HTTP ${response.status}`);
        return;
    }
    if (process.env.RENDER === "true") throw new Error("Missing Render email configuration");
    if (process.env.NODE_ENV === "production") throw new Error("Missing production email configuration");
    const transporter = nodemailer.createTransport({
        host: "smtp.gmail.com",
        port: 587,
        secure: false,
        auth: {
            user: sender,
            pass: process.env.EMAIL_PASS,
        },
    });

    await transporter.sendMail({
        from : `"Shreeji Cloth Store" <${sender}>`,
        to,
        subject,
        html,
    });
}
