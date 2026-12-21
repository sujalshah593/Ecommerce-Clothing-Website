import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import api from "../api/axios";
import ContactSection from "../components/ContactSection";

export default function NewsletterPage() {
  const { action } = useParams();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState("");
  const confirm = action === "confirm";
  async function submit() {
    if (busy || done) return;
    setBusy(true);
    try {
      await api.post("/newsletter/" + action, { token: window.location.hash.slice(1) });
      setMessage(confirm ? "Thank you for subscribing to Shreeji! You're now on the list for exclusive offers, new arrivals and early access." :
        "You’ve unsubscribed from Shreeji marketing emails.");
      setDone(true);
      window.history.replaceState(window.history.state, "", window.location.pathname);
    } catch (error) {
      setMessage(error.response?.data?.message || "Unable to save your preference. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="min-h-screen bg-[#FFFAF3] text-[#382A3A] text-center text py-12 px-4">
      <Link to="/"><img src="/logo.png" alt="Shreeji" className="w-36 mx-auto mb-10" /></Link>
      {confirm || action === "unsubscribe" ? (
        <section className="max-w-md mx-auto space-y-6">
          <h1 className="header text-3xl">{confirm ? "Newsletter confirmation" : "Unsubscribe"}</h1>
          {!done && <button className="bg-[#A8C7F0] px-6 py-3 rounded-full font-semibold" disabled={busy} onClick={submit}>
            {busy ? "Saving..." : confirm ? "Confirm subscription" : "Stop marketing emails"}
          </button>}
          <p role="status">{message}</p>
          <Link to="/" className="inline-block underline">Explore Shreeji</Link>
        </section>
      ) : <ContactSection source="newsletter" />}
    </main>
  );
}
