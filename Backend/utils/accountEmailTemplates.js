import { emailButton, emailLayout, escapeHtml } from "./emailLayout.js";

export function welcomeEmailTemplate(name, loginUrl) {
  return emailLayout({
    title: "Welcome to Shreeji",
    preview: "Your account is ready. Sign in to verify your email and start shopping.",
    heading: "Welcome to Shreeji",
    intro: `Hi ${name}, your account is ready. Sign in and we’ll email you a one-time code to verify your address.`,
    body: emailButton("Sign in to Shreeji", loginUrl),
    footer: `Happy shopping!<br><strong style="color:#382A3A;">The Shreeji team</strong>`,
  });
}

export function passwordResetEmailTemplate(resetUrl) {
  return emailLayout({
    title: "Reset your Shreeji password",
    preview: "Your password reset link is valid for one hour. Keep it private.",
    heading: "Reset your password",
    intro: "We received a request to reset your Shreeji password. Use the button below to choose a new one.",
    body: `${emailButton("Reset password", resetUrl)}
      <p style="margin:18px 0 0;font-size:14px;line-height:22px;color:#594F5D;">This link expires <strong>1 hour</strong> after your request.</p>
      <p style="margin:20px 0 6px;font-size:13px;line-height:20px;color:#594F5D;">If the button doesn’t work, copy this link into your browser.</p>
      <div style="word-break:break-all;font-size:13px;line-height:20px;color:#504461;">${escapeHtml(resetUrl)}</div>`,
    footer: `<strong style="color:#382A3A;">Keep this link private.</strong><br>
      If you didn’t request a reset, ignore this email. Your password hasn’t changed.`,
  });
}
