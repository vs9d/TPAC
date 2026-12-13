"use client";
import Image from "next/image";
import { useState } from "react";
import { cdn } from "@/lib/cdn";

/** Tries each picture in turn; if none loads, shows nothing (the box's background stays). */
export function FallbackImage({ srcs, alt = "", sizes, className }: { srcs: (string | null | undefined)[]; alt?: string; sizes?: string; className?: string }) {
  const list = [...new Set(srcs.filter(Boolean) as string[])];
  const [i, setI] = useState(0);
  const src = list[i];
  if (!src) return null;
  return <Image key={src} src={cdn(src)} alt={alt} fill sizes={sizes} className={className} unoptimized onError={() => setI((n) => n + 1)} />;
}
