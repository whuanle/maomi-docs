"use client";
/* eslint-disable @next/next/no-img-element */

import type { CSSProperties, ImgHTMLAttributes } from "react";
import { useState } from "react";
import { X } from "lucide-react";
import { LOCALES, type Locale } from "@/lib/i18n";
import { useUi } from "@/lib/i18n-context";

interface ZoomableImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> {
  src?: string;
  basePath?: string;
}

export function ZoomableImage({
  src,
  alt,
  basePath,
  className,
  style,
  ...imgProps
}: ZoomableImageProps) {
  const [isZoomed, setIsZoomed] = useState(false);
  const ui = useUi();

  if (!src) return null;

  // 处理相对路径。basePath 是相对 docs 根的目录：语言树为 <locale>/<module>/...
  let imageSrc = src;
  if (!src.startsWith("http") && !src.startsWith("/") && basePath) {
    const parts = basePath.split("/").filter(Boolean);
    const localePrefix = parts.length >= 2 && (LOCALES as readonly string[]).includes(parts[0]);
    const base = localePrefix ? `/docs/${parts[0]}/${parts[1]}` : `/docs/${parts[0]}`;
    const rest = (localePrefix ? parts.slice(2) : parts.slice(1)).join("/");
    imageSrc = rest ? `${base}/${rest}/${src}` : `${base}/${src}`;
  }

  return (
    <>
      <img
        src={imageSrc}
        alt={alt || ui.imageAlt}
        className={className ?? "max-w-full rounded-md my-6 cursor-zoom-in border border-[var(--border-default)]"}
        style={style as CSSProperties | undefined}
        {...imgProps}
        onClick={() => setIsZoomed(true)}
      />

      {isZoomed && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          onClick={() => setIsZoomed(false)}
        >
          <button
            onClick={(e) => {
              e.stopPropagation();
              setIsZoomed(false);
            }}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors"
          >
            <X className="w-6 h-6 text-white" />
          </button>
          <img
            src={imageSrc}
            alt={alt || "图片"}
            className="max-w-full max-h-[90vh] object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </>
  );
}
