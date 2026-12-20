import { emailLayout, escapeHtml } from "./emailLayout.js";

const money = new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2,
});

export default function orderEmailTemplate({ user, order }) {
  const payment = order.isPaid ? "Paid" : order.paymentMethod === "COD" ? "Cash on delivery" : "Payment pending";
  const rows = order.orderItems.map(item => `
    <tr>
      <td style="padding:14px 8px 14px 0;border-top:1px solid #E8E2EB;overflow-wrap:anywhere;">
        <strong>${escapeHtml(item.name)}</strong>
        <div style="font-size:13px;line-height:21px;color:#594F5D;">Qty ${escapeHtml(item.qty)} &times; ${money.format(item.price)}</div>
      </td>
      <td align="right" style="padding:14px 0;border-top:1px solid #E8E2EB;">${money.format(item.price * item.qty)}</td>
    </tr>`).join("");

  return emailLayout({
    title: "Shreeji order confirmation",
    preview: "Your order is confirmed. Find your order number and payment details inside.",
    heading: "Order confirmed",
    intro: user.name ? `Thank you for shopping with us, ${user.name}!` : "Thank you for shopping with us!",
    body: `<div style="padding:16px 8px;background-color:#EFF5FD;border:1px solid #A8C7F0;border-radius:12px;">
        <div style="font-size:11px;line-height:18px;font-weight:bold;letter-spacing:1.6px;color:#504461;">ORDER NUMBER</div>
        <div style="font:700 14px/22px 'Courier New',monospace;word-break:break-all;">${escapeHtml(order._id)}</div>
      </div>
      <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:22px;border-collapse:collapse;table-layout:fixed;color:#382A3A;font:15px/22px Poppins,Arial,sans-serif;text-align:left;">
        <thead><tr>
          <th scope="col" align="left" width="62%" style="padding-bottom:10px;">Items</th>
          <th scope="col" align="right" style="padding-bottom:10px;">Amount</th>
        </tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr>
          <th scope="row" align="left" style="border-top:1px solid #D8C9FF;padding-top:16px;font-size:17px;">Order total</th>
          <td align="right" style="border-top:1px solid #D8C9FF;padding-top:16px;font-size:18px;font-weight:bold;">${money.format(order.totalPrice)}</td>
        </tr></tfoot>
      </table>
      <p style="margin:6px 0 0;text-align:left;color:#594F5D;font-size:14px;line-height:22px;">Includes tax &middot; <strong>${payment}</strong></p>`,
    footer: `<strong style="color:#382A3A;">Questions about your order?</strong><br>Reply to this email and include your order number.`,
  });
}
