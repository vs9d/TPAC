import { useEffect, useRef } from "react";
import L from "leaflet";

export type LatLng = { lat: number; lng: number };
export type MapMarker = {
  id: string;
  lat: number;
  lng: number;
  kind: "captain" | "customer" | "me" | "order" | "booking";
  state?: "available" | "busy" | "offline" | "offer" | "stale";
  heading?: number | null;
  title?: string;
  /** A booking's tag: its text and colour, faded or picked, and its place in the pile when several share one address. */
  tag?: { text: string; color: string; dim?: boolean; on?: boolean; pile?: number };
  onClick?: () => void;
};
export type MapLine = { id: string; points: [number, number][]; color?: string; dashed?: boolean; weight?: number };
export type MapPolygon = { id: string | number; points: [number, number][]; color?: string; blocked?: boolean; label?: string; onClick?: () => void };

/** A zone's shapes on the map: its boundary and any areas added to it. */
export const zoneShapes = (z: { id?: string | number; polygon: [number, number][]; areas?: { polygon: [number, number][] }[] | null }, look: Omit<MapPolygon, "id" | "points">): MapPolygon[] =>
  [z.polygon, ...(z.areas ?? []).map((a) => a.polygon)].map((points, i) => ({ ...look, id: i ? `${z.id}-${i}` : z.id!, points }));

const TILE_URL = import.meta.env.VITE_TILE_URL || "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_ATTR = import.meta.env.VITE_TILE_ATTRIBUTION || "&copy; OpenStreetMap";

// The map provider can also come from the server (MAP_TILE_URL on Render), so changing it needs no rebuild.
let tiles = { url: TILE_URL, attr: TILE_ATTR };
let tilesLoaded: Promise<void> | null = null;
const loadTiles = () => (tilesLoaded ??= fetch("/api/config")
  .then((r) => r.json())
  .then((c) => { if (c?.map?.tile_url) tiles = { url: c.map.tile_url, attr: c.map.attribution || TILE_ATTR }; })
  .catch(() => {}));
export const BAGHDAD: LatLng = { lat: 33.3152, lng: 44.3661 };

const carSvg = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 L19 20 L12 16 L5 20 Z" fill="white"/></svg>`;

function icon(m: MapMarker) {
  if (m.kind === "captain") {
    const rot = m.heading == null ? 0 : m.heading;
    return L.divIcon({ className: "", iconSize: [44, 44], iconAnchor: [22, 22],
      html: `<div class="mk-captain ${m.state ?? ""}"><div class="car" style="transform:rotate(${rot}deg)">${carSvg}</div></div>` });
  }
  if (m.kind === "booking" && m.tag) {
    const t = m.tag, box = document.createElement("div");
    box.className = `mk-book ${t.dim ? "dim" : ""} ${t.on ? "on" : ""} ${t.pile ? "piled" : ""}`;
    box.style.setProperty("--c", t.color);
    box.style.bottom = `${(t.pile ?? 0) * 27}px`;
    box.textContent = t.text;
    return L.divIcon({ className: "", iconSize: [0, 0], iconAnchor: [0, 0], html: box });
  }
  if (m.kind === "me") return L.divIcon({ className: "", iconSize: [20, 20], iconAnchor: [10, 10], html: `<div class="mk-pulse"></div>` });
  const color = m.kind === "order" ? (m.state === "offer" ? "#d98a00" : "#e0464c") : "#151517";
  return L.divIcon({ className: "", iconSize: [34, 44], iconAnchor: [17, 42],
    html: `<svg class="mk-pin" viewBox="0 0 34 44"><path d="M17 1C8.2 1 1 8 1 16.7 1 28.5 17 43 17 43s16-14.5 16-26.3C33 8 25.8 1 17 1z" fill="${color}" stroke="white" stroke-width="2"/><circle cx="17" cy="16.5" r="6" fill="white"/></svg>` });
}

/** Animates a marker to a new position (so live tracking glides instead of jumping). */
function glide(marker: L.Marker, to: L.LatLng, ms = 900) {
  const from = marker.getLatLng();
  if (from.distanceTo(to) > 3000 || from.equals(to)) { marker.setLatLng(to); return; }
  const start = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - start) / ms);
    marker.setLatLng([from.lat + (to.lat - from.lat) * k, from.lng + (to.lng - from.lng) * k]);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function MapView({
  center = BAGHDAD, zoom = 13, markers = [], lines = [], polygons = [], fit, fitKey, onMove, onMapClick, interactive = true, style, className, mapRef,
}: {
  center?: LatLng; zoom?: number; markers?: MapMarker[]; lines?: MapLine[]; polygons?: MapPolygon[]; fit?: boolean; fitKey?: string;
  onMove?: (c: LatLng) => void; onMapClick?: (c: LatLng) => void; interactive?: boolean; style?: React.CSSProperties; className?: string;
  mapRef?: React.MutableRefObject<L.Map | null>;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layers = useRef({ markers: new Map<string, L.Marker>(), lines: new Map<string, L.Polyline>(), polys: new Map<string, L.Polygon>() });
  const cb = useRef({ onMove, onMapClick });
  cb.current = { onMove, onMapClick };

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: false, attributionControl: true, dragging: interactive, scrollWheelZoom: interactive, touchZoom: interactive, doubleClickZoom: interactive })
      .setView([center.lat, center.lng], zoom);
    let gone = false;
    void loadTiles().then(() => { if (!gone) L.tileLayer(tiles.url, { maxZoom: 19, attribution: tiles.attr, subdomains: "abc" }).addTo(m); });
    if (interactive) L.control.zoom({ position: document.dir === "rtl" ? "topleft" : "topright" }).addTo(m);
    // Only a move by the person counts: laying out the map also fires "moveend", and would put the pin back on the
    // starting point just after the phone's own location arrived.
    let resizing = false;
    m.on("moveend", () => { if (gone || resizing) return; const c = m.getCenter(); cb.current.onMove?.({ lat: c.lat, lng: c.lng }); });
    m.on("click", (e: L.LeafletMouseEvent) => cb.current.onMapClick?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
    map.current = m;
    if (mapRef) mapRef.current = m;
    const ro = new ResizeObserver(() => { resizing = true; try { m.invalidateSize(); } finally { resizing = false; } });
    ro.observe(el.current);
    return () => { gone = true; ro.disconnect(); m.remove(); map.current = null; layers.current.markers.clear(); layers.current.lines.clear(); layers.current.polys.clear(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // markers
  useEffect(() => {
    const m = map.current; if (!m) return;
    const seen = new Set<string>();
    for (const mk of markers) {
      if (mk.lat == null || mk.lng == null) continue;
      seen.add(mk.id);
      const existing = layers.current.markers.get(mk.id);
      const ll = L.latLng(mk.lat, mk.lng);
      if (existing) {
        glide(existing, ll);
        existing.setIcon(icon(mk));
        existing.off("click");
        if (mk.onClick) existing.on("click", mk.onClick);
      } else {
        const marker = L.marker(ll, { icon: icon(mk), title: mk.title, zIndexOffset: mk.kind === "captain" ? 500 : 0 }).addTo(m);
        if (mk.onClick) marker.on("click", mk.onClick);
        layers.current.markers.set(mk.id, marker);
      }
    }
    for (const [id, mk] of layers.current.markers) if (!seen.has(id)) { mk.remove(); layers.current.markers.delete(id); }
  }, [markers]);

  // polylines
  useEffect(() => {
    const m = map.current; if (!m) return;
    const seen = new Set<string>();
    for (const ln of lines) {
      if (ln.points.length < 2) continue;
      seen.add(ln.id);
      const ex = layers.current.lines.get(ln.id);
      if (ex) ex.setLatLngs(ln.points);
      else layers.current.lines.set(ln.id, L.polyline(ln.points, { color: ln.color ?? "#05a4b5", weight: ln.weight ?? 5, opacity: 0.9, dashArray: ln.dashed ? "6 10" : undefined, lineCap: "round" }).addTo(m));
    }
    for (const [id, l] of layers.current.lines) if (!seen.has(id)) { l.remove(); layers.current.lines.delete(id); }
  }, [lines]);

  // polygons (coverage zones)
  useEffect(() => {
    const m = map.current; if (!m) return;
    for (const p of layers.current.polys.values()) p.remove();
    layers.current.polys.clear();
    for (const z of polygons) {
      if (z.points.length < 3) continue;
      const color = z.blocked ? "#e0464c" : z.color ?? "#05a4b5";
      const poly = L.polygon(z.points, { color, weight: 2, fillOpacity: z.blocked ? 0.18 : 0.08, dashArray: z.blocked ? "5 6" : undefined }).addTo(m);
      if (z.label) poly.bindTooltip(z.label, { sticky: true });
      if (z.onClick) poly.on("click", z.onClick);
      layers.current.polys.set(String(z.id), poly);
    }
  }, [polygons]);

  // fit to content when asked (and when the fitKey changes)
  useEffect(() => {
    const m = map.current; if (!m || !fit) return;
    const pts: L.LatLngExpression[] = [...markers.filter((x) => x.lat != null).map((x) => [x.lat, x.lng] as [number, number]), ...lines.flatMap((l) => l.points)];
    if (pts.length === 1) m.setView(pts[0], Math.max(m.getZoom(), 15));
    else if (pts.length > 1) m.fitBounds(L.latLngBounds(pts), { padding: [48, 48], maxZoom: 16 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fit, fitKey]);

  return <div ref={el} className={`map ${className ?? ""}`} style={style} />;
}

/** Browser geolocation as a promise with a friendly error. */
export function locate(highAccuracy = true): Promise<LatLng & { accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("الجهاز لا يدعم تحديد الموقع"));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) => reject(new Error(e.code === 1 ? "يرجى السماح للتطبيق بالوصول إلى موقعك من إعدادات المتصفح" : "تعذر تحديد موقعك، حرّك المؤشر على الخريطة")),
      { enableHighAccuracy: highAccuracy, timeout: 12000, maximumAge: 15000 });
  });
}

export const navUrl = (lat: number, lng: number) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
export const wazeUrl = (lat: number, lng: number) => `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;
