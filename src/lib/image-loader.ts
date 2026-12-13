"use client";
import { cdn } from "./cdn";

/** next/image loader: no image transformations (they cost per image), storage photos through the CDN. */
export default function imageLoader({ src }: { src: string; width: number; quality?: number }): string {
  return cdn(src);
}
