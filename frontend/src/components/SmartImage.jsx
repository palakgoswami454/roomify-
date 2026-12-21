import { useState } from "react";
import FurnitureGlyph from "./FurnitureGlyph";

/**
 * <img> that fades in when loaded and falls back to a drawn placeholder if the
 * photo fails (offline, blocked or a removed stock image).
 */
export default function SmartImage({ src, alt, category = "room", className = "", imgClassName = "", eager = false }) {
  const [status, setStatus] = useState(src ? "loading" : "error");

  return (
    <div className={`relative overflow-hidden bg-linen ${className}`}>
      {status !== "error" && (
        <img
          src={src}
          alt={alt}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          onLoad={() => setStatus("loaded")}
          onError={() => setStatus("error")}
          className={`h-full w-full object-cover transition-opacity duration-700 ${
            status === "loaded" ? "opacity-100" : "opacity-0"
          } ${imgClassName}`}
        />
      )}
      {status !== "loaded" && (
        <div className="absolute inset-0 flex items-center justify-center bg-linen text-sage-deep/70">
          <FurnitureGlyph category={category} className={`w-2/5 max-w-40 ${status === "loading" ? "animate-pulse" : ""}`} />
        </div>
      )}
    </div>
  );
}
