import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Api } from "../shared/api";
import { loadUntil } from "../shared/retry";
import { createSocket } from "../shared/socket";

export const api = new Api("admin");
export const sock = createSocket(api);

type Me = { id: string; name: string; email: string; role: string; role_name_ar: string; role_name_en: string; permissions: string[];
  branch_id?: number | null; branch_name_ar?: string | null; branch_name_en?: string | null; branch_status?: string | null };
const Ctx = createContext<{ me: Me | null; can: (p: string) => boolean; catalog: any; reloadCatalog: () => void }>({ me: null, can: () => false, catalog: null, reloadCatalog: () => {} });

export function AdminProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [catalog, setCatalog] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const reloadCatalog = () => { loadUntil(() => api.get("/catalog"), setCatalog); };
  useEffect(() => { api.get("/admin/me").then(setMe).catch((e) => setErr(e.message)); reloadCatalog(); }, []);
  // "branch.self": the account works for one branch (its «فرعي» page).
  const can = (p: string) => !!me && (p === "branch.self" ? !!me.branch_id : me.permissions.includes("*") || me.permissions.includes(p));
  if (err) return <div className="center" style={{ padding: 60 }}><p>{err}</p><button className="btn dark" onClick={() => api.setTokens(null)}>⟲</button></div>;
  if (!me) return <div style={{ display: "grid", placeItems: "center", minHeight: "100vh" }}><span className="spin" /></div>;
  return <Ctx.Provider value={{ me, can, catalog, reloadCatalog }}>{children}</Ctx.Provider>;
}
export const useAdmin = () => useContext(Ctx);
