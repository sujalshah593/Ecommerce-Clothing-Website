import { Package } from "lucide-react";
import { useState } from "react";

export default function AdminProductImage({ src, className }) {
  const [failed, setFailed] = useState(null);
  if (!src || failed === src) {
    return <span aria-hidden="true" className={"admin-image-placeholder " + className}><Package size={20} /></span>;
  }
  return <img src={src} className={className} alt="" onError={() => setFailed(src)} />;
}
