"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Crosshair, WarningCircle } from "@phosphor-icons/react";
import { inNepal } from "@/lib/nepal";
import type { LocationValue } from "@/lib/types";
import { useI18n } from "./Providers";

const LeafletMap = dynamic(() => import("./LeafletMap"), {
  ssr: false,
  loading: () => (
    <div className="map-overlay" aria-hidden="true">
      <span className="spinner" />
    </div>
  ),
});

export type LocationErrors = Partial<Record<"pin", string>>;

interface LocationPickerProps {
  value: LocationValue;
  onChange: (next: LocationValue) => void;
  errors: LocationErrors;
}

export function LocationPicker({ value, onChange, errors }: LocationPickerProps) {
  const { t } = useI18n();
  const [geo, setGeo] = useState<"idle" | "locating" | "error" | "outside">("idle");

  function setPin(lat: number, lng: number, source: "gps" | "map_pin" = "map_pin") {
    setGeo("idle");
    onChange({ ...value, lat, lng, source });
  }

  function useMyLocation() {
    if (!navigator.geolocation) return setGeo("error");
    setGeo("locating");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (inNepal(coords.latitude, coords.longitude)) {
          setPin(Number(coords.latitude.toFixed(6)), Number(coords.longitude.toFixed(6)), "gps");
        } else setGeo("outside");
      },
      () => setGeo("error"),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  }

  const hasPin = value.lat !== null && value.lng !== null;
  const problem =
    geo === "error" ? t("report.geoError") : geo === "outside" ? t("report.outsideNepal") : errors.pin;

  return (
    <div className="loc-grid">
      <div>
        <div className="map-frame">
          <LeafletMap
            points={hasPin ? [{ id: "pin", lat: value.lat as number, lng: value.lng as number }] : []}
            onPick={(lat, lng) => setPin(lat, lng)}
            onOutside={() => setGeo("outside")}
          />
        </div>
        <div className="pin-bar">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={useMyLocation}
            disabled={geo === "locating"}
          >
            <Crosshair size={17} aria-hidden="true" />
            {geo === "locating" ? t("report.locating") : t("report.useMyLocation")}
          </button>
          <span className="loc-coords" aria-live="polite">
            {hasPin ? `${value.lat!.toFixed(6)}, ${value.lng!.toFixed(6)}` : t("report.pinNotSet")}
          </span>
        </div>
        <p className="field-hint">{t("report.mapHint")}</p>
      </div>

      <div className="loc-fields">
        {problem ? (
          <p className="note note-error" role="alert">
            <WarningCircle size={18} weight="fill" aria-hidden="true" />
            <span>{problem}</span>
          </p>
        ) : null}
        {(
          [
            ["address", "report.addressLabel"],
            ["municipality", "report.municipalityLabel"],
            ["ward", "report.wardLabel"],
          ] as const
        ).map(([key, label]) => (
          <div className="field" key={key}>
            <label className="field-label" htmlFor={`loc-${key}`}>
              {t(label)} ({t("common.optional")})
            </label>
            <input
              id={`loc-${key}`}
              className="input"
              type="text"
              value={value[key]}
              onChange={(event) => onChange({ ...value, [key]: event.target.value })}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
