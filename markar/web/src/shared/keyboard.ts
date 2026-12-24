import { useEffect, type RefObject } from "react";

const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const KEY = "markar.kb";

/**
 * Keeps a full-height page exactly on the part of the screen above the keyboard.
 * The iPhone neither shrinks the page for the keyboard nor leaves it in place: it slides the whole page up until the
 * field shows. So the page is shrunk as soon as a field is focused (nothing is hidden, nothing to slide), and if the
 * iPhone slid it anyway, it is moved back onto the visible part.
 * While the keyboard is up the element has the class `kb`.
 */
export function useAboveKeyboard(page: RefObject<HTMLElement | null>, onFit?: () => void) {
  useEffect(() => {
    const vv = window.visualViewport, el = page.current;
    if (!vv || !el) return;
    let wait = 0;
    const full = () => document.documentElement.clientHeight;
    const place = (height: number) => {
      const was = el.style.height;
      el.classList.add("kb");
      el.style.height = `${Math.round(height)}px`;
      el.style.transform = "";
      const off = Math.round(vv.offsetTop - el.getBoundingClientRect().top);
      if (off) el.style.transform = `translateY(${off}px)`;
      if (was !== el.style.height) onFit?.();
    };
    const clear = () => { el.classList.remove("kb"); el.style.height = ""; el.style.transform = ""; };
    const fit = () => {
      const kb = full() - vv.height;
      if (vv.scale !== 1) return;
      if (kb > 120) {
        try { localStorage.setItem(KEY, String(Math.round(kb))); } catch { /* private mode */ }
        if (window.scrollY) window.scrollTo(0, 0);
        place(vv.height);
      } else if (!wait && el.classList.contains("kb")) { clear(); window.scrollTo(0, 0); }
    };
    const focus = (e: FocusEvent) => {
      if (!IOS || !(e.target as HTMLElement).matches("textarea, input:not([type=file])") || full() - vv.height > 120) return;
      let kb = full() * 0.45;
      try { kb = Number(localStorage.getItem(KEY)) || kb; } catch { /* private mode */ }
      place(full() - Math.min(kb, full() * 0.6));
      clearTimeout(wait);
      wait = window.setTimeout(() => { wait = 0; fit(); }, 900); // no keyboard came (a hardware one is connected)
    };
    const settled = () => { if (full() - vv.height > 120) { clearTimeout(wait); wait = 0; } fit(); };
    vv.addEventListener("resize", settled);
    vv.addEventListener("scroll", settled);
    window.addEventListener("scroll", settled);
    el.addEventListener("focusin", focus);
    return () => {
      clearTimeout(wait);
      vv.removeEventListener("resize", settled); vv.removeEventListener("scroll", settled);
      window.removeEventListener("scroll", settled); el.removeEventListener("focusin", focus);
    };
  }, []);
}
