import nodemailer from "nodemailer";

// Compose MIME locally. Only the Gmail HTTPS endpoint delivers the message.
const composer = nodemailer.createTransport({
  streamTransport: true,
  buffer: true,
  newline: "windows",
  disableFileAccess: true,
  disableUrlAccess: true,
});

let cached;
let pending;

async function refresh() {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({
      client_id: process.env.GMAIL_CLIENT_ID,
      client_secret: process.env.GMAIL_CLIENT_SECRET,
      refresh_token: process.env.GMAIL_REFRESH_TOKEN,
      grant_type: "refresh_token",
    }),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Email provider HTTP ${response.status}`);
  }
  const data = await response.json();
  if (!data.access_token || !(data.expires_in > 0)) throw new Error("Invalid Gmail token response");
  cached = { token: data.access_token, until: Date.now() + data.expires_in * 1000 - 60_000 };
  return cached.token;
}

// All concurrent jobs in this worker share one sender and one refresh request.
export async function gmailAccessToken() {
  if (cached?.until > Date.now()) return cached.token;
  pending ??= refresh().finally(() => { pending = undefined; });
  return pending;
}

export async function sendGmail({ sender, to, subject, html, headers }) {
  if (typeof to !== "string" || !/^[^\s,;<>@]+@[^\s,;<>@]+$/.test(to)) {
    throw new Error("Invalid email recipient");
  }
  const { message } = await composer.sendMail({
    from: { name: "Shreeji", address: sender },
    to: { address: to },
    subject,
    html,
    headers,
  });
  const token = await gmailAccessToken();
  const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: message.toString("base64url") }),
  });
  if (response.status === 401 && cached?.token === token) cached = undefined;
  await response.body?.cancel();
  if (!response.ok) throw new Error(`Email provider HTTP ${response.status}`);
}
