"use client";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import type { Map as LMap, Marker } from "leaflet";

export interface MapItem {
  id: string;
  lat: number;
  lng: number;
  address: string;
  path: string;
  pseudonym: string;
  verified: boolean;
  price: string;
  visit: string;
  snippet: string;
}

const PIN = (active: boolean) =>
  `<svg width="${active ? 40 : 28}" height="${active ? 40 : 28}" viewBox="0 0 64 64" aria-hidden="true" style="filter: drop-shadow(0 2px 3px rgba(0,0,0,.35))"><path d="M9 28 L32 9 L55 28 V48 H27 L16 57 V48 H9 Z" fill="${active ? "#8f3522" : "#b4462f"}" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><path d="M20 32 H44 M20 40 H36" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/></svg>`;

const CYCLE_MS = 5000;

export function HomeMap({ items }: { items: MapItem[] }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const L = useRef<typeof import("leaflet") | null>(null);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);

  // Respect Reduce Motion: no auto-cycling and no fly animation while it's on
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduced(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  // Build the map once
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const leaflet = await import("leaflet");
      if (cancelled || !el.current || map.current) return;
      L.current = leaflet;
      const m = leaflet.map(el.current, { scrollWheelZoom: false, zoomControl: true, attributionControl: true });
      leaflet
        .tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
        })
        .addTo(m);
      if (items.length) {
        m.fitBounds(leaflet.latLngBounds(items.map((it) => [it.lat, it.lng] as [number, number])).pad(0.25), { maxZoom: 14 });
      } else {
        m.setView([39.5, -98.35], 4);
      }
      markers.current = items.map((it, idx) =>
        leaflet
          .marker([it.lat, it.lng], { icon: leaflet.divIcon({ html: PIN(idx === 0), className: "relr-pin", iconSize: [28, 28], iconAnchor: [14, 26] }), keyboard: false, title: it.address })
          .on("click", () => {
            setI(idx);
            setPaused(true);
          })
          .addTo(m),
      );
      map.current = m;
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
  }, [items]);

  // Highlight and fly to the current review
  useEffect(() => {
    const m = map.current;
    const leaflet = L.current;
    if (!m || !leaflet || !items[i]) return;
    markers.current.forEach((mk, idx) =>
      mk.setIcon(leaflet.divIcon({ html: PIN(idx === i), className: "relr-pin", iconSize: idx === i ? [40, 40] : [28, 28], iconAnchor: idx === i ? [20, 37] : [14, 26] })).setZIndexOffset(idx === i ? 1000 : 0),
    );
    const target: [number, number] = [items[i].lat, items[i].lng];
    const zoom = Math.max(m.getZoom(), 13);
    if (reduced) m.setView(target, zoom, { animate: false });
    else m.flyTo(target, zoom, { duration: 1.2 });
  }, [i, items, reduced]);

  // Cycle through reviews
  useEffect(() => {
    if (paused || reduced || items.length < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % items.length), CYCLE_MS);
    return () => clearInterval(t);
  }, [paused, reduced, items.length]);

  const cur = items[i];
  const go = (d: number) => {
    setPaused(true);
    setI((x) => (x + d + items.length) % items.length);
  };

  return (
    <section aria-label="Map of reviewed homes" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <h2 className="text-2xl font-bold">Homes buyers are talking about</h2>
        {items.length > 0 && <p className="text-sm text-ink-soft">{items.length} reviewed home{items.length === 1 ? "" : "s"} · tap a pin to read</p>}
      </div>
      <div className="relative overflow-hidden rounded-lg border border-paper-line">
      <div ref={el} className="h-[440px] w-full bg-[#eef0ec] sm:h-[480px]" />
      {cur ? (
        <div className="pointer-events-none absolute inset-x-3 bottom-3 z-[1000] flex justify-start sm:inset-x-auto sm:left-4 sm:bottom-4 sm:w-[380px]">
          <article className="pointer-events-auto w-full rounded-lg border border-paper-line bg-white/95 p-4 shadow-lg backdrop-blur" aria-live="polite">
            <div className="mb-1 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-ink-soft">{cur.pseudonym}</p>
                <p className="text-[11px] font-semibold">{cur.verified ? <span className="text-sage">✓ Verified buyer</span> : <span className="text-ink-faint">Unverified</span>}</p>
              </div>
              <p className="shrink-0 text-xs text-ink-faint">{cur.visit}</p>
            </div>
            <a href={cur.path} className="block font-semibold text-ink hover:underline">{cur.address}</a>
            <p className="mt-1 text-sm">
              <span className="text-ink-faint">Would pay </span>
              <span className="font-serif text-lg font-semibold">{cur.price}</span>
            </p>
            <p className="mt-1 line-clamp-3 text-sm leading-snug text-ink-soft">“{cur.snippet}”</p>
            <div className="mt-3 flex items-center justify-between">
              <div className="flex items-center gap-1" aria-hidden>
                {items.slice(0, 12).map((it, idx) => (
                  <span key={it.id} className={`h-1.5 rounded-full transition-all ${idx === i % 12 ? "w-4 bg-brick" : "w-1.5 bg-paper-line"}`} />
                ))}
              </div>
              <div className="flex gap-1">
                <button type="button" onClick={() => go(-1)} className="btn-secondary px-2 py-1 text-xs" aria-label="Previous review">‹</button>
                <button type="button" onClick={() => go(1)} className="btn-secondary px-2 py-1 text-xs" aria-label="Next review">›</button>
                <a href={cur.path} className="btn-primary px-3 py-1 text-xs no-underline">Read</a>
              </div>
            </div>
          </article>
        </div>
      ) : (
        <div className="absolute inset-0 z-[1000] flex items-center justify-center">
          <p className="rounded-md bg-white/95 px-4 py-3 text-sm text-ink-soft shadow">Reviewed homes will show up on this map.</p>
        </div>
      )}
      </div>
    </section>
  );
}
