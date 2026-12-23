"use client";

import { useEffect, useRef } from "react";
import maplibregl, { type Map as MapLibreMap, type Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

const NEPAL_CENTER: [number, number] = [85.324, 27.7172];

interface MapCanvasProps {
  styleUrl: string;
  lat: number | null;
  lng: number | null;
  onPick: (lat: number, lng: number) => void;
}

export default function MapCanvas({ styleUrl, lat, lng, onPick }: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const onPickRef = useRef(onPick);
  const internalKeyRef = useRef("");
  const initialRef = useRef({ lat, lng });

  onPickRef.current = onPick;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const start = initialRef.current;
    const hasStart = start.lat !== null && start.lng !== null;
    const center: [number, number] = hasStart
      ? [start.lng as number, start.lat as number]
      : NEPAL_CENTER;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: styleUrl,
      center,
      zoom: hasStart ? 13 : 11,
      attributionControl: true,
    });
    mapRef.current = map;

    map.on("click", (event) => {
      const nextLat = Number(event.lngLat.lat.toFixed(6));
      const nextLng = Number(event.lngLat.lng.toFixed(6));
      internalKeyRef.current = `${nextLat.toFixed(6)},${nextLng.toFixed(6)}`;
      onPickRef.current(nextLat, nextLng);
    });

    return () => {
      markerRef.current?.remove();
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [styleUrl]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (lat === null || lng === null) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }

    const key = `${lat.toFixed(6)},${lng.toFixed(6)}`;
    if (!markerRef.current) {
      markerRef.current = new maplibregl.Marker({ color: "#0c6e65" })
        .setLngLat([lng, lat])
        .addTo(map);
    } else {
      markerRef.current.setLngLat([lng, lat]);
    }

    if (internalKeyRef.current !== key) {
      internalKeyRef.current = key;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const zoom = Math.max(map.getZoom(), 13);
      if (reduce) map.jumpTo({ center: [lng, lat], zoom });
      else map.easeTo({ center: [lng, lat], zoom, duration: 450 });
    }
  }, [lat, lng]);

  return <div ref={containerRef} className="map-canvas" aria-label="Map" />;
}
