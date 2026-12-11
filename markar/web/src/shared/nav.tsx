import { useEffect, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Plus } from "lucide-react";
import { L } from "./i18n";

/** Floating labelled bottom navigation (yellow active pill) with an optional round action button — shared by the customer and captain apps. */
export function PillNav({ items, onFab, fabLabel, fabIcon }: { items: { to: string; end?: boolean; icon: ReactNode; label: string; dot?: boolean }[]; onFab?: () => void; fabLabel?: string; fabIcon?: ReactNode }) {
  return (
    <div className="pnav">
      <div className="pnav-inner">
        <nav className="pill" aria-label={L("التنقل", "Navigation")}>
          {items.map((i) => <NavLink key={i.to} to={i.to} end={i.end} aria-label={i.label} title={i.label}><span className="ic">{i.icon}</span><span className="lbl">{i.label}</span>{i.dot && <span className="nb" />}</NavLink>)}
        </nav>
        {onFab && <button className="fab" onClick={onFab} aria-label={fabLabel} title={fabLabel}>{fabIcon ?? <Plus size={28} strokeWidth={2.4} />}</button>}
      </div>
    </div>
  );
}

/** Starts every screen at the top (SPA navigation would otherwise keep the previous scroll position). */
export function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}
