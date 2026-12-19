import { useEffect, useState } from "react";

const SPLASH_KEY = "markar.splash.seen";

/** Opening screen, once per app session, on mrcar yellow (the same as the launch screen): the letters of "mrcar" arrive one by
 *  one and gather into the word, then the smile draws itself underneath — then it fades into the home page. Tap to skip. */
export function Splash({ tag }: { tag?: string }) {
  const [phase, setPhase] = useState<"in" | "out" | "gone">(() => (sessionStorage.getItem(SPLASH_KEY) ? "gone" : "in"));
  useEffect(() => {
    if (phase !== "in") return;
    sessionStorage.setItem(SPLASH_KEY, "1");
    document.documentElement.classList.add("seen");
    const a = setTimeout(() => setPhase("out"), 3000);
    return () => clearTimeout(a);
  }, []);
  useEffect(() => {
    if (phase !== "out") return;
    const b = setTimeout(() => setPhase("gone"), 400);
    return () => clearTimeout(b);
  }, [phase]);
  if (phase === "gone") return null;
  return (
    <div className={`splash ${phase === "out" ? "out" : ""}`} aria-hidden onClick={() => setPhase("out")}>
      <div className="splash-wm" dir="ltr">
        {["m", "r1", "c", "a", "r2"].map((n, i) => <img key={n} className={`l l${i}`} src={`/img/wm/${n}.png`} alt="" />)}
        <img className="smile" src="/img/wm/smile.png" alt="" />
      </div>
      {tag && <div className="splash-tag" dir="ltr">{tag}</div>}
    </div>
  );
}

