import { useState } from "react";
import { Heart, ShoppingBag, Shirt } from "lucide-react";
import { useNavigate } from "react-router-dom";
import {useDispatch, useSelector} from "react-redux";
import { toggleFavorite } from "../Redux/Slices/favoriteSlice.js";

const ProductCard = ({ product }) => {

  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { favorites } = useSelector((state) => state.favorite);
  const [failedImage, setFailedImage] = useState(null);

  const isFavorite = favorites.some((p) => p._id === product._id); 
  return (
    <div className="group min-w-0 space-y-4 cursor-pointer bg-[#FFFAF3] border border-[#A8C7F0]/30 rounded-xl shadow-sm p-2 sm:p-3" onClick={() => navigate(`/product/${product._id}`)} role="link" tabIndex={0} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); navigate(`/product/${product._id}`); } }}>
      <div className="relative aspect-[3/4] bg-[#FFFAF3] rounded-lg overflow-hidden">
        {product.image && failedImage !== product.image ? (
        <img
          loading="lazy"
          src={product.image}
          onError={() => setFailedImage(product.image)}
          alt={product.name}
          className="w-full h-full object-cover 
            group-hover:scale-105 
            group-hover:brightness-90 
            transition-all duration-300 ease-out"
        />
        ) : (
          <div className="h-full grid place-items-center bg-[#D8C9FF]/20 text-[#382A3A]/50" role="img" aria-label="Image unavailable">
            <Shirt size={40} strokeWidth={1.25} />
          </div>
        )}

        <button
          onClick={(event) => { event.stopPropagation(); dispatch(toggleFavorite(product)); }}
          className="absolute top-4 right-4 p-2.5 
            bg-[#FFFAF3]/40 backdrop-blur-md rounded-full 
            md:opacity-0 md:-translate-y-2 focus-visible:opacity-100
            group-hover:opacity-100 group-hover:translate-y-0 focus-visible:translate-y-0
            transition-all duration-300 hover:bg-[#FFFAF3]/80"
          aria-label="Add to wishlist"
        >
          <Heart className={`w-5 hover:cursor-pointer hover:text-red-500 hover:fill-red-500 h-5 transition ${isFavorite ? "fill-red-500 text-red-500 " : "text-[#382A3A]/60"}`} />
        </button>

        <button
          onClick={(event) => { event.stopPropagation(); navigate(`/product/${product._id}`); }}
          className="absolute bottom-0 left-0 right-0 py-5 bg-[#A8C7F0] text-[#382A3A] text-[10px] font-bold uppercase tracking-[0.3em] translate-y-full group-hover:translate-y-0 focus-visible:translate-y-0 transition-all duration-300 ease-in-out flex items-center justify-center gap-2 hover:bg-[#8FB8EC] transition-colors"
        >
          <ShoppingBag className="w-3.5 h-3.5" />
          <p className="font-bold text-sm" style={{fontFamily: 'Poppins, sans-serif'}}>Quick Buy</p>
        </button>
      </div>

      {/* Content */}
      <div className="space-y-2">
        <div className="flex flex-wrap justify-between items-baseline gap-2 [overflow-wrap:anywhere] font-serif">
          <h4 className="text-[11px] text1 uppercase tracking-[0.2em] leading-tight min-w-0 basis-20 grow text-[#382A3A]">
            {product.name}
          </h4>
          <p className="text-[12px] font-medium tracking-tighter">
            ₹{product.price}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <p className="text-[10px] text-[#382A3A]/60 uppercase tracking-[0.2em] font-medium [overflow-wrap:anywhere]">
            {product.subCategory || product.category}
          </p>
        </div>
      </div>
    </div>
  );
};

export default ProductCard;
