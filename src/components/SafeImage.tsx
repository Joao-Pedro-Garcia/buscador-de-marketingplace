"use client";
import Image from "next/image";
import { useState } from "react";

const ALLOWED = [/\.mlstatic\.com$/, /\.susercontent\.com$/, /\.shopee\.com\.br$/, /\.alicdn\.com$/, /\.aliexpress-media\.com$/];

/** next/image (otimizado) para CDNs conhecidas; <img> lazy para o resto; placeholder quando não há imagem. */
export function SafeImage({ src, alt, className }: { src: string | null; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className={`flex items-center justify-center bg-bg-2 text-[11px] text-muted ${className}`} aria-label="Imagem indisponível">
        sem imagem
      </div>
    );
  }
  let host = "";
  try {
    host = new URL(src).hostname;
  } catch {
    /* noop */
  }
  if (ALLOWED.some((r) => r.test(host))) {
    return (
      <div className={`relative overflow-hidden bg-white ${className}`}>
        <Image src={src} alt={alt} fill sizes="(max-width: 640px) 45vw, 240px" className="object-contain" onError={() => setFailed(true)} />
      </div>
    );
  }
  return (
    <div className={`relative overflow-hidden bg-white ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-contain" onError={() => setFailed(true)} />
    </div>
  );
}
