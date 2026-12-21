import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import ProductCard from "./ProductCard";

const grid = "grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-5 lg:gap-7";

export function ProductSkeleton() {
  return (
    <div className="py-10 motion-safe:animate-pulse" role="status">
      <span className="sr-only">Loading products…</span>
      <div className="h-8 mb-6 w-48 rounded bg-[#382A3A]/10" />
      <div className={grid}>
        {[1, 2, 3, 4].map(id => (
          <div key={id} className="p-3">
            <div className="aspect-[3/4] rounded-lg bg-[#382A3A]/10" />
            <div className="mt-4 h-4 w-3/4 rounded bg-[#382A3A]/10" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ProductSection({ title, products, url }) {
  if (!products?.length) return null;
  return (
    <section className="py-9 md:py-14 border-b last:border-none border-[#382A3A]/15" aria-label={title}>
      <div className="flex items-center justify-between gap-3 mb-5 md:mb-8">
        <h2 className="header uppercase text-2xl sm:text-4xl lg:text-5xl [overflow-wrap:anywhere]">{title}</h2>
        <Link to={url} aria-label={"View all " + title}
          className="text flex items-center shrink-0 gap-1 min-h-11 text-xs sm:text-sm font-semibold hover:underline underline-offset-4">
          View All <ArrowUpRight size={17} />
        </Link>
      </div>
      <div className={grid}>
        {products.map(product => <ProductCard key={product._id} product={product} />)}
      </div>
    </section>
  );
}
