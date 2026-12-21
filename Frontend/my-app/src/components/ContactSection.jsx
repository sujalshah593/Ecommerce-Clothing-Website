import { useState } from "react";
import { ChevronRight } from "lucide-react";
import api from "../api/axios";

const ContactSection = ({ source = "homepage" }) => {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);

  async function subscribe(event) {
    event.preventDefault();
    if (loading || done) return;
    const form = new FormData(event.currentTarget);
    const email = form.get("email").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setMessage("Enter a valid email address.");
    setLoading(true);
    setMessage("");
    try {
      const { data } = await api.post("/newsletter/subscribe", { email, consent: form.has("consent"), source });
      setDone(true);
      setMessage(data.message);
    } catch (error) {
      setMessage(error.response?.data?.message || error.userMessage || "Unable to subscribe. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
    <section className="bg-[#FFFAF3] py-32 border-y border-[#EAEAEA]">
          <div className="px-6 md:px-12 max-w-3xl mx-auto text-center space-y-8 font-serif">
            <span className="text-[10px] text1 font-bold uppercase tracking-[0.5em] text-[#A8C7F0]">Newsletter</span>
            <h2 className="text-4xl md:text-6xl header uppercase">Stay Informed</h2>
            <p className="text-muted-foreground leading-relaxed text md:text-base">
              Be the first to hear about new collection launches, exclusive events, and the latest from the 
              Journal.
            </p>
            <form onSubmit={subscribe}>
              <div className="flex flex-col md:flex-row gap-0 pt-4 max-w-xl mx-auto border-b border-primary">
              <input
                type="email" name="email" autoComplete="email" aria-label="Email address" maxLength={254} required disabled={loading} onChange={() => { setDone(false); setMessage(""); }}
                placeholder="EMAIL ADDRESS"
                className="min-w-0 flex-1 bg-transparent py-4 text-[10px] text tracking-[0.2em] uppercase focus:outline-none"
              />
              <button type="submit" disabled={loading || done} className="disabled:opacity-70 py-4 md:px-8 text-[10px] text1 font-bold uppercase tracking-[0.2em] flex items-center justify-center gap-2 group bg-[#A8C7F0] text-[#382A3A] rounded-full hover:bg-[#A8C7F0] transition-colors">
                {loading ? "Subscribing..." : done ? "Requested" : "Subscribe"} <ChevronRight className="w-3 h-3 group-hover:translate-x-1 transition-transform" />
              </button>
              </div>
              <label className="mt-5 flex items-start text-left gap-3 text-xs text leading-5 max-w-xl mx-auto">
                <input className="mt-0.5 size-4 shrink-0" type="checkbox" required name="consent" disabled={loading} />
                I agree to receive marketing emails from Shreeji about new products, offers and sales. I can unsubscribe at any time.
              </label>
              <p role="status" className="mt-4 text-sm text">{message}</p>
            </form>
          </div>
        </section>

    </>
  )
}

export default ContactSection
