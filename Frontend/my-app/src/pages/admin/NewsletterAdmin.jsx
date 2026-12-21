import { useEffect, useState } from "react";
import api from "../../api/axios";
import { toast } from "react-toastify";
import AdminDialog from "./AdminDialog";
import "./newsletter.css";

const root = "/admin/newsletter";
const initial = { kind: "announcement", title: "", message: "", sendAt: "", products: [] };
const date = value => new Date(value).toLocaleString();
const iso = value => value ? new Date(value).toISOString() : undefined;
const pending = counts => (counts.pending || 0) + (counts.sending || 0);
const failure = error => toast.error(error.response?.data?.message || error.userMessage || "Please try again.");

function Pager({ page, setPage, pages }) {
  if (pages <= 1) return null;
  return <div className="flex gap-3 items-center justify-center">
    <button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
    {page} / {pages}
    <button disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
  </div>;
}

export default function NewsletterAdmin() {
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [history, setHistory] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [revision, refresh] = useState(0);
  const [campaign, setCampaign] = useState(initial);
  const [products, setProducts] = useState([]);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState("");
  const offer = campaign.kind === "offer";
  const reload = () => refresh(n => n + 1);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api.get(root, { params: { page, history, search, status }, signal: controller.signal })
        .then(response => setData(response.data))
        .catch(error => { if (!controller.signal.aborted) failure(error); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [page, history, search, status, revision]);

  useEffect(() => {
    if (offer) api.get("/admin/products").then(response => setProducts(response.data)).catch(failure);
  }, [offer]);

  async function run(task) {
    if (busy) return;
    setBusy(true);
    try { await task(); reload(); } catch (error) { failure(error); }
    finally { setBusy(false); }
  }

  function submit(event) {
    event.preventDefault();
    const action = event.nativeEvent.submitter?.value;
    if (!action || (action === "campaigns" && !window.confirm(offer ?
      "Activate this offer and schedule notifications according to your automation settings?" :
      "Schedule this email for all active subscribers?"))) return;
    run(async () => {
      const payload = { ...campaign, sendAt: iso(campaign.sendAt), startsAt: iso(campaign.startsAt), expiresAt: iso(campaign.expiresAt) };
      const response = await api.post(root + "/" + action, payload);
      if (action === "preview") return setPreview(response.data.html);
      if (action === "test") return toast.success("Test queued for your admin email.");
      setCampaign(initial);
      toast.success("Campaign scheduled.");
    });
  }

  function field(name, label, type = "text", props = {}) {
    return <label>{label}
      <input type={type} value={campaign[name] || ""} onChange={e => setCampaign({ ...campaign, [name]: e.target.value })} {...props} />
    </label>;
  }

  async function exportCsv() {
    const response = await api.get(root + "/export", { params: { search, status }, responseType: "blob" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(response.data);
    link.download = "shreeji-subscribers.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  if (!data) return <div>Loading newsletter… <button onClick={reload}>Retry</button></div>;
  const { counts, delivery, flags } = data;
  const metrics = {
    Total: Object.values(counts).reduce((a, b) => a + b, 0), Active: counts.active,
    Pending: counts.pending, Unsubscribed: counts.unsubscribed,
    "Emails submitted": delivery.submitted, "Emails failed": delivery.failed, "Emails pending": pending(delivery),
  };
  return (
    <div className="admin-page newsletter-admin">
      <div className="flex flex-wrap justify-between gap-2"><h1>Newsletter</h1><button onClick={reload}>Refresh</button></div>
      {!data.configured && <p role="alert">Gmail is not configured. Delivery is paused.</p>}
      <div className="newsletter-stats">
        {Object.entries(metrics).map(([label, count]) => <div key={label}>{label}<strong>{count || 0}</strong></div>)}
      </div>
      <section>
        <h2>Automatic notifications</h2>
        {["products", "offers"].map(key => <label className="flex items-center gap-3" key={key}>
          <input type="checkbox" disabled={busy} checked={flags[key]} onChange={() => run(() =>
            api.put(root + "/settings", { products: flags.products, offers: flags.offers, [key]: !flags[key] }))} />
          {key === "products" ? "New product digests" : "Offer announcements"}
        </label>)}
        <button disabled={busy || !data.retryable} onClick={() => run(async () => {
          const response = await api.post(root + "/retry");
          toast.success(response.data.retried + " emails queued again.");
        })}>Retry eligible failures ({data.retryable})</button>
      </section>

      <form onSubmit={submit}>
        <h2>Create campaign</h2>
        <label>Campaign type
          <select value={campaign.kind} onChange={e => setCampaign({ ...initial, kind: e.target.value })}>
            <option value="announcement">Announcement</option><option value="offer">Offer or sale</option>
          </select>
        </label>
        {field("title", "Subject", "text", { required: true, maxLength: 100 })}
        <label>Message<textarea required={!offer} maxLength={2000} rows={4} value={campaign.message}
          onChange={e => setCampaign({ ...campaign, message: e.target.value })} /></label>
        {offer && <>
          <div className="newsletter-fields">
            {field("code", "Unique coupon code", "text", { required: true, pattern: "[a-zA-Z0-9_\\-]{3,30}" })}
            {field("discount", "Discount (%)", "number", { required: true, min: 1, max: 95 })}
            {field("startsAt", "Public start", "datetime-local", { required: true })}
            {field("expiresAt", "Expiry", "datetime-local", { required: true })}
          </div>
          <fieldset><legend>Eligible products (leave empty for all)</legend>
            {products.map(product => <label className="flex items-center gap-3" key={product._id}>
              <input type="checkbox" checked={campaign.products.includes(product._id)}
                onChange={e => setCampaign({ ...campaign, products: e.target.checked ?
                  [...campaign.products, product._id] : campaign.products.filter(id => id !== product._id) })} />
              {product.name}
            </label>)}
          </fieldset>
          <p>Only verified subscribers can redeem before the public start. Automatic offer emails are {flags.offers ? "on" : "off"}.</p>
        </>}
        {field("sendAt", offer ? "Subscriber early access (optional, before public start)" : "Send at (leave empty to send now)", "datetime-local")}
        <p>Times use your local time zone. Test emails go to your admin address.</p>
        <div className="flex flex-wrap gap-3">
          <button disabled={busy} value="preview">Preview</button>
          <button disabled={busy || !data.configured} value="test">Send test</button>
          <button disabled={busy} value="campaigns">{offer ? "Activate offer" : campaign.sendAt ? "Schedule" : "Send campaign"}</button>
        </div>
      </form>

      <section>
        <h2>Recent subscriptions</h2>
        <div className="newsletter-fields">
          <input aria-label="Search subscribers" placeholder="Search email" value={search} onChange={e => { setPage(1); setSearch(e.target.value); }} />
          <select aria-label="Subscription status" value={status} onChange={e => { setPage(1); setStatus(e.target.value); }}>
            <option value="">All subscribers</option><option>active</option><option>pending</option><option>unsubscribed</option>
          </select>
          <button disabled={busy} onClick={() => run(exportCsv)}>Export filtered CSV</button>
        </div>
        {data.subscribers.map(s => <article key={s._id}><strong>{s.email}</strong><span>{s.status} · {date(s.subscribedAt)}</span></article>)}
        {!data.matched && <p>No subscribers found.</p>}
        <Pager page={page} setPage={setPage} pages={Math.ceil(data.matched / 20)} />
      </section>
      <section>
        <h2>Campaign history</h2>
        {data.campaigns.map(c => <article key={c._id}>
          <div><strong>{c.title}</strong><p>{date(c.sendAt)} · {c.state}{c.code && " · " + c.code}</p></div>
          <span>{c.counts.submitted || 0} submitted · {pending(c.counts)} pending · {c.counts.failed || 0} failed · {c.counts.skipped || 0} skipped</span>
        </article>)}
        {!data.campaignCount && <p>No campaigns yet.</p>}
        <Pager page={history} setPage={setHistory} pages={Math.ceil(data.campaignCount / 10)} />
      </section>
      {preview && <AdminDialog label="Email preview" onDismiss={() => setPreview("")}>
        <div className="admin-dialog-panel w-full max-w-xl p-3">
          <button onClick={() => setPreview("")}>Close preview</button>
          <iframe title="Campaign preview" sandbox="" srcDoc={preview} className="w-full h-[70dvh]" />
        </div>
      </AdminDialog>}
    </div>
  );
}
