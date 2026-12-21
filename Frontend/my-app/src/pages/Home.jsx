import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Check } from "lucide-react";
import api from "../api/axios";
import { createCollectionCache, collectionUrl } from "../api/homeCollections";
import Navbar from "../components/Navbar";
import HeroSection from "../components/HeroSection";
import ProductSection, { ProductSkeleton } from "../components/ProductSection";
import SimpleSection from "../components/textSection.jsx";
import ContactSection from "../components/ContactSection.jsx";
import FooterSection from "../components/FooterSection.jsx";

const cache = createCollectionCache(async targetGroup => {
  const { data } = await api.get("/products/home", { params: { targetGroup } });
  return data.sections;
});

function Collections({ audience }) {
  const [sections, setSections] = useState(() => cache.peek(audience));
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    cache.load(audience).then(
      result => { if (active) setSections(result); },
      () => { if (active) setError(true); }
    );
    return () => { active = false; };
  }, [audience, attempt]);

  if (error) return (
    <div role="alert" className="py-12 text-center">
      Unable to load this collection.
      <button className="ml-3 underline" onClick={() => { setError(false); setAttempt(attempt + 1); }}>Try again</button>
    </div>
  );
  if (!sections) return <ProductSkeleton />;
  return sections.map(section => {
    const url = collectionUrl(audience, section);
    return <ProductSection key={url} title={section.title} products={section.products} url={url} />;
  });
}

export default function Home() {
  const [params, setParams] = useSearchParams();
  const [lastAudience, setLastAudience] = useState(() => {
    try { return sessionStorage.getItem("shreeji-audience"); } catch { return null; }
  });
  const audience = (params.get("targetGroup") || lastAudience) === "Boys" ? "Boys" : "Men";
  useEffect(() => {
    try { sessionStorage.setItem("shreeji-audience", audience); } catch { /* URL still works. */ }
  }, [audience]);

  function select(group) {
    const next = new URLSearchParams(params);
    next.set("targetGroup", group);
    setLastAudience(group);
    setParams(next, { replace: true, preventScrollReset: true });
  }

  return (
    <>
      <Navbar />
      <main className="bg-[#FFFAF3] text-[#382A3A]">
        <HeroSection />
        <div id="collections" className="scroll-mt-24 max-w-7xl mx-auto px-4 md:px-12 py-10 md:py-16">
          <div className="mx-auto w-full max-w-sm text-center">
            <h2 id="audience-heading" className="text1 text-lg sm:text-xl font-semibold tracking-tight mb-3 sm:mb-4">
              Who are you shopping for?
            </h2>
            <div role="group" aria-labelledby="audience-heading"
              className="grid grid-cols-2 gap-1 rounded-full border border-black bg-white p-1">
              {["Men", "Boys"].map(group => (
                <button key={group} type="button" onClick={() => select(group)} aria-pressed={audience === group}
                  className="relative min-h-11 sm:min-h-13 rounded-full text1 text-base sm:text-lg font-bold cursor-pointer transition-colors aria-pressed:bg-[#382A3A] aria-pressed:text-[#FFFAF3] aria-pressed:shadow-sm aria-[pressed=false]:hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#382A3A]">
                  {group}
                  {audience === group && <Check aria-hidden="true" className="absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 size-4" />}
                </button>
              ))}
            </div>
          </div>
          <Collections key={audience} audience={audience} />
        </div>
      </main>
      <SimpleSection />
      <ContactSection />
      <FooterSection />
    </>
  );
}
