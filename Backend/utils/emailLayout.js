export const escapeHtml = value => String(value ?? "")
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#39;");

export function emailButton(label, url) {
  if (!/^https?:\/\//i.test(url)) return "";
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center">
    <tr><td bgcolor="#A8C7F0" style="border-radius:24px;text-align:center;">
      <a href="${escapeHtml(url)}" style="display:inline-block;padding:14px 24px;color:#382A3A;font:bold 16px/20px Poppins,Arial,sans-serif;text-decoration:none;">${escapeHtml(label)}</a>
    </td></tr>
  </table>`;
}

// The body and footer contain trusted template HTML. Escape dynamic values at the call site.
export function emailLayout({ title, preview, heading, intro, body, footer, logo }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#FFFAF3;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">
    ${escapeHtml(preview)}
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFAF3">
    <tr><td align="center" style="padding:32px 12px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF"
        style="max-width:520px;border:1px solid #E8E2EB;border-radius:18px;font-family:Poppins,Arial,sans-serif;color:#382A3A;table-layout:fixed;overflow-wrap:anywhere;">
        <tr>
          <td align="center" bgcolor="#382A3A" style="padding:22px 12px;border-radius:17px 17px 0 0;">
            ${logo ? `<img src="${escapeHtml(logo)}" width="132" alt="Shreeji" style="background:#FFFAF3;border-radius:10px;padding:8px;">` :
              `<span style="font-family:'Titan One','Arial Black',Arial,sans-serif;font-size:24px;font-weight:900;letter-spacing:3px;color:#FFFAF3;">SHREEJI</span>`}
          </td>
        </tr>
        <tr><td align="center" style="padding:32px 7% 26px;">
          <h1 style="margin:0 0 12px;font-size:26px;line-height:34px;color:#382A3A;">${escapeHtml(heading)}</h1>
          <p style="margin:0 0 24px;font-size:16px;line-height:25px;color:#594F5D;">${escapeHtml(intro)}</p>
          ${body}
        </td></tr>
        <tr><td align="center" style="padding:0 7% 26px;">
          <p style="border-top:1px solid #E8E2EB;margin:0;padding-top:20px;font-size:14px;line-height:22px;color:#594F5D;">
            ${footer}
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}
