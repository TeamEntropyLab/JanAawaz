"use client";

import { useEffect, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import {
  Crosshair,
  MagnifyingGlass,
  WarningCircle,
} from "@phosphor-icons/react";
import {
  getMunicipalities,
  getWards,
  searchPlaces,
  type NamedOption,
} from "@/lib/api";
import type { LocationValue, PlaceOption } from "@/lib/types";
import { useI18n } from "./Providers";

const MapCanvas = dynamic(() => import("./MapCanvas"), {
  ssr: false,
  loading: () => (
    <div className="map-overlay" aria-hidden="true">
      <span className="spinner" />
    </div>
  ),
});

export type LocationErrors = Partial<Record<"address" | "municipality" | "ward", string>>;

interface LocationPickerProps {
  value: LocationValue;
  onChange: (next: LocationValue) => void;
  errors: LocationErrors;
}

type OptionsState = "loading" | "ready" | "error";
type SearchState = "idle" | "results" | "empty" | "error";

export function LocationPicker({ value, onChange, errors }: LocationPickerProps) {
  const { t } = useI18n();
  const mapStyleUrl = process.env.NEXT_PUBLIC_MAP_STYLE_URL || "";
  const mapConfigured = mapStyleUrl.length > 0;

  const [municipalities, setMunicipalities] = useState<{
    state: OptionsState;
    items: NamedOption[];
  }>({ state: "loading", items: [] });
  const [wards, setWards] = useState<{ state: OptionsState | "idle"; items: NamedOption[] }>({
    state: "idle",
    items: [],
  });

  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchState, setSearchState] = useState<SearchState>("idle");
  const [searchResults, setSearchResults] = useState<PlaceOption[]>([]);

  const [geoState, setGeoState] = useState<"idle" | "locating" | "error">("idle");

  useEffect(() => {
    const controller = new AbortController();
    getMunicipalities(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setMunicipalities({ state: "ready", items });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === "AbortError") return;
        setMunicipalities({ state: "error", items: [] });
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!value.municipalityId) {
      setWards({ state: "idle", items: [] });
      return;
    }
    const controller = new AbortController();
    setWards({ state: "loading", items: [] });
    getWards(value.municipalityId, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setWards({ state: "ready", items });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === "AbortError") return;
        setWards({ state: "error", items: [] });
      });
    return () => controller.abort();
  }, [value.municipalityId]);

  function update(patch: Partial<LocationValue>) {
    onChange({ ...value, ...patch });
  }

  function handlePick(lat: number, lng: number) {
    update({ lat, lng });
  }

  function handleUseLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoState("error");
      return;
    }
    setGeoState("locating");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGeoState("idle");
        update({
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6)),
        });
      },
      () => setGeoState("error"),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  }

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = query.trim();
    if (!q || searching) return;
    setSearching(true);
    setSearchState("idle");
    try {
      const results = await searchPlaces(q);
      setSearchResults(results);
      setSearchState(results.length > 0 ? "results" : "empty");
    } catch {
      setSearchResults([]);
      setSearchState("error");
    } finally {
      setSearching(false);
    }
  }

  function handlePickResult(place: PlaceOption) {
    const patch: Partial<LocationValue> = {
      address: place.address ? `${place.name}, ${place.address}` : place.name,
    };
    if (typeof place.lat === "number" && typeof place.lng === "number") {
      patch.lat = place.lat;
      patch.lng = place.lng;
    }
    update(patch);
    setSearchState("idle");
    setSearchResults([]);
    setQuery(place.name);
  }

  const hasMunicipalityList =
    municipalities.state === "ready" && municipalities.items.length > 0;
  const municipalitySelectDisabled = municipalities.state === "loading";
  const showWardSelect = value.municipalityId !== "" && wards.items.length > 0;
  const wardLoading = value.municipalityId !== "" && wards.state === "loading";

  const municipalityUnavailable =
    municipalities.state === "error" ||
    (municipalities.state === "ready" && municipalities.items.length === 0);

  const coordsText =
    value.lat !== null && value.lng !== null
      ? `${value.lat.toFixed(5)}, ${value.lng.toFixed(5)}`
      : t("report.pinNotSet");

  return (
    <div className="loc-grid">
      {mapConfigured ? (
        <div>
          <div className="map-frame">
            <MapCanvas
              styleUrl={mapStyleUrl}
              lat={value.lat}
              lng={value.lng}
              onPick={handlePick}
            />
            <div className="map-controls top">
              <form className="map-search" role="search" onSubmit={handleSearch}>
                <label className="sr-only" htmlFor="place-search">
                  {t("report.searchPlaceholder")}
                </label>
                <input
                  id="place-search"
                  type="text"
                  value={query}
                  placeholder={t("report.searchPlaceholder")}
                  onChange={(event) => setQuery(event.target.value)}
                />
                <button
                  type="submit"
                  aria-label={t("report.searchBtn")}
                  disabled={searching}
                >
                  {searching ? (
                    <span className="spinner" aria-hidden="true" />
                  ) : (
                    <MagnifyingGlass size={18} aria-hidden="true" />
                  )}
                </button>
              </form>

              {searchState === "results" ? (
                <div className="map-results" role="listbox" aria-label={t("report.searchBtn")}>
                  {searchResults.map((place) => (
                    <button
                      key={place.id}
                      type="button"
                      role="option"
                      aria-selected="false"
                      className="map-result"
                      onClick={() => handlePickResult(place)}
                    >
                      <strong>{place.name}</strong>
                      {place.address ? <span>{place.address}</span> : null}
                    </button>
                  ))}
                </div>
              ) : null}
              {searchState === "empty" ? (
                <p className="map-note">{t("report.searchNoResults")}</p>
              ) : null}
              {searchState === "error" ? (
                <p className="map-note">{t("report.searchError")}</p>
              ) : null}
            </div>

            <div className="map-controls bottom">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleUseLocation}
                disabled={geoState === "locating"}
              >
                {geoState === "locating" ? (
                  <span className="spinner" aria-hidden="true" />
                ) : (
                  <Crosshair size={17} aria-hidden="true" />
                )}
                {geoState === "locating" ? t("report.locating") : t("report.useMyLocation")}
              </button>
              <span className="loc-coords">{coordsText}</span>
            </div>
          </div>
          <p className="field-hint" style={{ marginTop: 8 }}>
            {t("report.mapHint")}
          </p>
        </div>
      ) : null}

      <div className="loc-fields">
        {!mapConfigured ? (
          <p className="note">
            <WarningCircle size={18} aria-hidden="true" />
            <span>{t("report.mapUnavailable")}</span>
          </p>
        ) : null}

        {geoState === "error" ? (
          <p className="note note-error" role="alert">
            <WarningCircle size={18} weight="fill" aria-hidden="true" />
            <span>{t("report.geoError")}</span>
          </p>
        ) : null}

        {!mapConfigured || geoState === "error" ? (
          <div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleUseLocation}
              disabled={geoState === "locating"}
            >
              {geoState === "locating" ? (
                <span className="spinner" aria-hidden="true" />
              ) : (
                <Crosshair size={17} aria-hidden="true" />
              )}
              {geoState === "locating" ? t("report.locating") : t("report.useMyLocation")}
            </button>
          </div>
        ) : null}

        <div className="field">
          <label className="field-label" htmlFor="loc-address">
            {t("report.addressLabel")}
          </label>
          <input
            id="loc-address"
            className="input"
            type="text"
            autoComplete="street-address"
            value={value.address}
            placeholder={t("report.addressPlaceholder")}
            aria-invalid={Boolean(errors.address)}
            onChange={(event) => update({ address: event.target.value })}
          />
          {errors.address ? (
            <p className="field-error" role="alert">
              <WarningCircle size={18} weight="fill" aria-hidden="true" />
              <span>{errors.address}</span>
            </p>
          ) : null}
        </div>

        <div className="field-row">
          <div className="field">
            <label className="field-label" htmlFor="loc-municipality">
              {t("report.municipalityLabel")}
            </label>
            {hasMunicipalityList || municipalitySelectDisabled ? (
              <select
                id="loc-municipality"
                className="input"
                value={value.municipalityId}
                disabled={municipalitySelectDisabled}
                aria-invalid={Boolean(errors.municipality)}
                onChange={(event) => {
                  const id = event.target.value;
                  const option = municipalities.items.find((item) => item.id === id);
                  update({
                    municipalityId: id,
                    municipality: option?.name ?? "",
                    ward: "",
                    wardId: "",
                  });
                }}
              >
                <option value="">
                  {municipalitySelectDisabled
                    ? t("common.loading")
                    : t("report.municipalityPlaceholder")}
                </option>
                {municipalities.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="loc-municipality"
                className="input"
                type="text"
                value={value.municipality}
                placeholder={t("report.municipalityPlaceholder")}
                aria-invalid={Boolean(errors.municipality)}
                onChange={(event) => update({ municipality: event.target.value, municipalityId: "" })}
              />
            )}
            {errors.municipality ? (
              <p className="field-error" role="alert">
                <WarningCircle size={18} weight="fill" aria-hidden="true" />
                <span>{errors.municipality}</span>
              </p>
            ) : null}
          </div>

          <div className="field">
            <label className="field-label" htmlFor="loc-ward">
              {t("report.wardLabel")}
            </label>
            {showWardSelect || wardLoading ? (
              <select
                id="loc-ward"
                className="input"
                value={value.wardId}
                disabled={wardLoading}
                aria-invalid={Boolean(errors.ward)}
                onChange={(event) => {
                  const id = event.target.value;
                  const option = wards.items.find((item) => item.id === id);
                  update({ wardId: id, ward: option?.name ?? "" });
                }}
              >
                <option value="">
                  {wardLoading ? t("common.loading") : t("report.wardPlaceholder")}
                </option>
                {wards.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="loc-ward"
                className="input"
                type="text"
                inputMode="numeric"
                value={value.ward}
                placeholder={t("report.wardPlaceholder")}
                aria-invalid={Boolean(errors.ward)}
                onChange={(event) => update({ ward: event.target.value, wardId: "" })}
              />
            )}
            {errors.ward ? (
              <p className="field-error" role="alert">
                <WarningCircle size={18} weight="fill" aria-hidden="true" />
                <span>{errors.ward}</span>
              </p>
            ) : null}
          </div>
        </div>

        {municipalityUnavailable ? (
          <p className="field-hint">{t("report.locationUnavailable")}</p>
        ) : null}
        <p className="field-hint">{t("report.manualNote")}</p>
      </div>
    </div>
  );
}
