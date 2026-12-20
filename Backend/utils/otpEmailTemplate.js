import { emailLayout } from "./emailLayout.js";

// Keep the code in a single text node so it copies without spaces.
export function otpEmailTemplate(code) {
  if (!/^[0-9]{6}$/.test(code)) throw new Error("Invalid verification code format");

  return emailLayout({
    title: "Verify your Shreeji account",
    preview: "Use your one-time code to verify your Shreeji account. It expires 10 minutes after you request it.",
    heading: "Verify your email",
    intro: "Enter this code on Shreeji to finish verifying your account.",
    body: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:336px;">
        <tr><td align="center" bgcolor="#EFF5FD" style="border:1px solid #A8C7F0;border-radius:12px;padding:18px 0;">
          <div style="font-size:11px;line-height:18px;font-weight:bold;letter-spacing:1.6px;color:#504461;">ONE-TIME CODE</div>
          <div dir="ltr" style="margin-top:4px;font:700 34px/44px 'Courier New',monospace;letter-spacing:6px;padding-left:6px;color:#382A3A;white-space:nowrap;">${code}</div>
        </td></tr>
      </table>
      <p style="margin:16px 0 0;font-size:14px;line-height:22px;color:#594F5D;">Your code expires <strong>10 minutes</strong> after you request it.</p>`,
    footer: `<strong style="color:#382A3A;">Never share this code with anyone.</strong><br>
      If you didn’t request it, you can ignore this email.`,
  });
}
