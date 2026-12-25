"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { inNepal, NEPAL_BOUNDS } from "@/lib/nepal";

export interface MapPoint {
  id: string;
  lat: number;
  lng: number;
  urgent?: boolean;
}

interface Props {
  points: MapPoint[];
  onPick?: (lat: number, lng: number) => void;
  onOutside?: () => void;
  onSelect?: (id: string) => void;
}

// Where the map opens. People can still pan and zoom out to the rest of Nepal.
const START: L.LatLngTuple = [27.7, 85.34];
const START_ZOOM = 11;

const TILES = process.env.NEXT_PUBLIC_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

export default function LeafletMap({ points, onPick, onOutside, onSelect }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const handlers = useRef({ onPick, onOutside, onSelect });
  handlers.current = { onPick, onOutside, onSelect };

  useEffect(() => {
    if (!box.current) return;
    const bounds = L.latLngBounds(NEPAL_BOUNDS);
    const m = L.map(box.current, { maxBounds: bounds, maxBoundsViscosity: 1 });
    m.setMinZoom(m.getBoundsZoom(bounds));
    m.setView(START, START_ZOOM);
    L.tileLayer(TILES, {
      bounds,
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(m);
    m.on("click", (event: L.LeafletMouseEvent) => {
      const { onPick: pick, onOutside: outside } = handlers.current;
      if (!pick) return;
      const lat = Number(event.latlng.lat.toFixed(6));
      const lng = Number(event.latlng.lng.toFixed(6));
      if (inNepal(lat, lng)) pick(lat, lng);
      else outside?.();
    });
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    if (!layer.current) return;
    layer.current.clearLayers();
    for (const p of points) {
      const color = p.urgent ? "#b42318" : "#0c6e65";
      L.circleMarker([p.lat, p.lng], { radius: 9, color, fillColor: color, fillOpacity: 0.75 })
        .on("click", () => handlers.current.onSelect?.(p.id))
        .addTo(layer.current);
    }
  }, [points]);

  // In picker mode, bring a newly chosen pin into view.
  const pin = onPick ? points[0] : undefined;
  useEffect(() => {
    if (map.current && pin) map.current.setView([pin.lat, pin.lng], Math.max(map.current.getZoom(), 15));
  }, [pin?.lat, pin?.lng]);

  return <div ref={box} className="map-canvas" role="application" aria-label="Map of Nepal" />;
}