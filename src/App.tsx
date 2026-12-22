import { useEffect, useMemo, useState } from "react";
import landmarksFile from "../data/landmarks.json";
import placesFile from "../data/places.demo.json";
import presetsFile from "../data/vehicle_presets.json";
import rankingFile from "../data/ranking_config.json";
import rulesFile from "../data/rules.json";
import { nextFreeTime } from "./fee/index.ts";
import { formatFreeWindow, freeTimeWindows } from "./fee/freeWindows.ts";
import { filterByFeeStatus, type FeeFilter } from "./filter/index.ts";
import {
  loadJson,
  nearbyPlaces,
  zonePlaceAtOrigin,
  type MapLayerCatalog,
  type ZoneFeatureCollection,
} from "./geodata/load.ts";
import {
  inspectPin,
  type PinFeatureCollection,
  type PinInspection,
} from "./geodata/pin.ts";
import { t, type MessageKey } from "./i18n/index.ts";
import { MapView } from "./MapView.tsx";
import { markersForMap } from "./map/markers.ts";
import { distanceMetres, rankPlaces } from "./matching/index.ts";
import {
  defaultVehicle,
  loadActiveVehicleId,
  loadGarage,
  loadLanguage,
  loadTheme,
  saveActiveVehicleId,
  saveGarage,
  saveLanguage,
  saveTheme,
  saveVehicle,
} from "./storage.ts";
import type {
  Language,
  Place,
  Powertrain,
  RankedResult,
  RankingConfig,
  RulesData,
  SavedVehicle,
  ThemeMode,
  VehicleClass,
  VehicleProfile,
} from "./types.ts";
import { newVehicleId, toVehicleProfile, vehicleLabel } from "./vehicles/garage.ts";

const places = placesFile.places as Place[];
const rules = rulesFile as RulesData;
const ranking = rankingFile as RankingConfig;
const landmarks = landmarksFile.landmarks;
const presets = presetsFile.presets;
const STAYS = [15, 30, 60, 90, 120];

function toLocalInputValue(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function typeKey(type: string): MessageKey {
  if (type === "garage") return "typeGarage";
  if (type === "park_and_ride") return "typeParkRide";
  if (type === "resident_bay") return "typeResident";
  if (type === "ev_bay") return "typeEv";
  if (type === "disabled_bay") return "typeDisabled";
  if (type === "city_zone") return "typeZone";
  if (type === "shopping_street_kerb") return "typeShopping";
  return "typeKerb";
}

function payKey(method: string): MessageKey | null {
  if (method === "paper_voucher") return "payPaper";
  if (method === "handyparken") return "payHandy";
  if (method === "card") return "payCard";
  if (method === "cash") return "payCash";
  if (method === "app") return "payApp";
  return null;
}

function voucherColour(minutes: number, fee: number | null): string | null {
  if (fee == null) return null;
  const row = rules.voucher_tariff.table.find((item) => item.fee_eur === fee);
  if (row) return row.colour;
  if (minutes <= 15) return "violet";
  return null;
}

export function App() {
  const [language, setLanguage] = useState<Language>(loadLanguage);
  const [theme, setTheme] = useState<ThemeMode>(loadTheme);
  const [garage, setGarage] = useState<SavedVehicle[]>(loadGarage);
  const [activeVehicleId, setActiveVehicleId] = useState<string | null>(() => {
    const saved = loadGarage();
    const active = loadActiveVehicleId();
    return saved.some((item) => item.id === active) ? active : null;
  });
  const [vehicle, setVehicle] = useState<VehicleProfile>(() => {
    const saved = loadGarage();
    const active = saved.find((item) => item.id === loadActiveVehicleId());
    return active ? toVehicleProfile(active) : defaultVehicle;
  });
  const [draft, setDraft] = useState<VehicleProfile>(defaultVehicle);
  const [landmarkId, setLandmarkId] = useState(landmarks[0]?.id ?? "stephansplatz");
  const [origin, setOrigin] = useState({
    lat: landmarks[0]?.lat ?? 48.2082,
    lng: landmarks[0]?.lng ?? 16.3738,
    label: "Stephansplatz",
  });
  const [arrival, setArrival] = useState(toLocalInputValue(new Date()));
  const [stayChoice, setStayChoice] = useState<number | "custom">(60);
  const [customStay, setCustomStay] = useState(45);
  const [results, setResults] = useState<RankedResult[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [tilesFailed, setTilesFailed] = useState(false);
  const [locationMessage, setLocationMessage] = useState("");
  const [stayError, setStayError] = useState("");
  const [feeFilter, setFeeFilter] = useState<FeeFilter>("all");
  const [realPlaces, setRealPlaces] = useState<Place[]>([]);
  const [zones, setZones] = useState<ZoneFeatureCollection | null>(null);
  const [kerbs, setKerbs] = useState<PinFeatureCollection | null>(null);
  const [residentBays, setResidentBays] = useState<PinFeatureCollection | null>(null);
  const [disabledBays, setDisabledBays] = useState<PinFeatureCollection | null>(null);
  const [garageLayer, setGarageLayer] = useState<PinFeatureCollection | null>(null);
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [catalog, setCatalog] = useState<MapLayerCatalog | null>(null);
  const [mapDataMessage, setMapDataMessage] = useState("");
  const [garageTab, setGarageTab] = useState<"all" | "pr">("all");

  const text = (key: MessageKey) => t(language, key);
  const stayMinutes = stayChoice === "custom" ? customStay : stayChoice;
  const selected = results.find((item) => item.place.id === (detailId ?? selectedId));

  const connectors = useMemo(() => ["type2", "ccs"], []);
  const visibleResults = filterByFeeStatus(results, feeFilter);
  const mapResults = markersForMap(visibleResults, selectedId, results);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    let cancelled = false;
    setMapDataMessage("loading");
    Promise.all([
      loadJson<MapLayerCatalog>("/data/map_layers.json"),
      loadJson<{ places: Place[] }>("/data/places.wfs.json"),
      loadJson<ZoneFeatureCollection>("/data/wfs/kurzparkzonen.geojson"),
      loadJson<PinFeatureCollection>("/data/wfs/kurzparkstreifen.geojson"),
      loadJson<PinFeatureCollection>("/data/wfs/anrainer.geojson"),
      loadJson<PinFeatureCollection>("/data/wfs/behindertenparkplatz.geojson"),
      loadJson<PinFeatureCollection>("/data/wfs/garagen.geojson"),
    ])
      .then(([nextCatalog, placesJson, zoneJson, kerbJson, residentJson, disabledJson, garageJson]) => {
        if (cancelled) return;
        setCatalog(nextCatalog);
        setRealPlaces(placesJson.places);
        setZones(zoneJson);
        setKerbs(kerbJson);
        setResidentBays(residentJson);
        setDisabledBays(disabledJson);
        setGarageLayer(garageJson);
        setMapDataMessage("");
      })
      .catch(() => {
        if (!cancelled) setMapDataMessage("error");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function persistGarage(next: SavedVehicle[]) {
    setGarage(next);
    saveGarage(next);
  }

  function updateVehicle(next: VehicleProfile) {
    const clean = toVehicleProfile(next);
    setVehicle(clean);
    saveVehicle(clean);
    if (!activeVehicleId) return;
    persistGarage(
      garage.map((item) =>
        item.id === activeVehicleId ? { id: item.id, ...clean } : item,
      ),
    );
  }

  function saveDraftVehicle() {
    const saved: SavedVehicle = { id: newVehicleId(), ...toVehicleProfile(draft) };
    persistGarage([...garage, saved]);
    setDraft(defaultVehicle);
  }

  function chooseVehicle(id: string) {
    const chosen = garage.find((item) => item.id === id);
    if (!chosen) return;
    const clean = toVehicleProfile(chosen);
    setActiveVehicleId(id);
    saveActiveVehicleId(id);
    setVehicle(clean);
    saveVehicle(clean);
    setResults([]);
    setSelectedId(null);
    setDetailId(null);
  }

  function switchVehicle() {
    setActiveVehicleId(null);
    saveActiveVehicleId(null);
    setResults([]);
    setSelectedId(null);
    setDetailId(null);
  }

  function changeLanguage(next: Language) {
    setLanguage(next);
    saveLanguage(next);
  }

  function toggleTheme() {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    saveTheme(next);
  }

  function applyPreset(id: string, target: "active" | "draft" = "active") {
    const preset = presets.find((item) => item.id === id);
    if (!preset) return;
    const next = {
      ...(target === "draft" ? draft : vehicle),
      class: preset.class as VehicleClass,
      length_m: preset.length_m,
      width_m: preset.width_m,
      height_m: preset.height_m,
    };
    if (target === "draft") {
      setDraft(next);
      return;
    }
    updateVehicle(next);
  }

  function useLandmark(id: string) {
    const landmark = landmarks.find((item) => item.id === id);
    if (!landmark) return;
    setLandmarkId(id);
    setOrigin({
      lat: landmark.lat,
      lng: landmark.lng,
      label: language === "de" ? landmark.name_de : landmark.name_en,
    });
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      setLocationMessage(text("locationError"));
      return;
    }
    setLocationMessage(text("locating"));
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setOrigin({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          label: text("originGps"),
        });
        setLocationMessage("");
      },
      () => setLocationMessage(text("locationError")),
    );
  }

  function runSearch(nextFilter: FeeFilter = feeFilter) {
    if (!stayMinutes || stayMinutes < 1) {
      setStayError(text("customStayInvalid"));
      return;
    }
    setStayError("");
    setFeeFilter(nextFilter);
    const nearby = nearbyPlaces(
      realPlaces,
      origin,
      ranking.max_walk_m_for_score,
      distanceMetres,
    );
    const zonePlace =
      zones && catalog ? zonePlaceAtOrigin(zones, origin, catalog) : null;
    const searchPlaces = [
      ...places,
      ...nearby,
      ...(zonePlace ? [zonePlace] : []),
    ];
    const ranked = rankPlaces(
      searchPlaces,
      vehicle,
      origin,
      new Date(arrival),
      stayMinutes,
      rules,
      ranking,
    );
    setResults(ranked);
    const visible = filterByFeeStatus(ranked, nextFilter);
    setSelectedId(visible[0]?.place.id ?? ranked[0]?.place.id ?? null);
    setDetailId(null);
  }

  function feeLabel(result: RankedResult): string {
    if (result.fee.status === "forbidden") return text("feeForbidden");
    if (result.fee.fee_eur == null) return text("feeUnknown");
    if (result.fee.fee_eur === 0) return text("feeFree");
    return `EUR ${result.fee.fee_eur.toFixed(2)}`;
  }

  function fitIcon(status: RankedResult["match"]["status"]): string {
    if (status === "fits") return "✓";
    if (status === "does_not_fit") return "✕";
    return "?";
  }

  function fitText(status: RankedResult["match"]["status"]): string {
    if (status === "fits") return text("fits");
    if (status === "does_not_fit") return text("doesNotFit");
    return text("unknown");
  }

  function statusIcon(status: RankedResult["fee"]["status"]): string {
    if (status === "free") return "○";
    if (status === "paid") return "€";
    if (status === "forbidden") return "⊘";
    return "?";
  }

  function statusText(status: RankedResult["fee"]["status"]): string {
    if (status === "free") return text("feeFree");
    if (status === "paid") return text("filterPaid");
    if (status === "forbidden") return text("feeForbidden");
    return text("unknown");
  }

  function freeFromText(result: RankedResult): string | null {
    if (result.fee.status !== "free" && result.fee.status !== "paid") {
      return null;
    }
    const next = nextFreeTime(result.place, arrival, rules, vehicle);
    if (next.status === "now") return text("freeNow");
    if (next.status === "at" && next.time) {
      return `${text("freeFrom")} ${next.time}`;
    }
    return text("freeFromUnknown");
  }

  function freeWindowTexts(result: RankedResult): string[] {
    const windows = freeTimeWindows(result.place, rules, vehicle);
    if (windows.status === "unknown") {
      return [text("freeWindowsUnknown")];
    }
    return windows.windows.map((window) => formatFreeWindow(window, language));
  }

  const pinDetails = useMemo<PinInspection | null>(() => {
    if (!pin || !catalog) return null;
    return inspectPin({
      point: pin,
      layers: {
        zones: zones as PinFeatureCollection | null,
        kerbs,
        resident: residentBays,
        disabled: disabledBays,
        garages: garageLayer,
      },
      catalog,
      arrival: new Date(arrival),
      stayMinutes,
      rules,
      vehicle,
    });
  }, [
    pin,
    catalog,
    zones,
    kerbs,
    residentBays,
    disabledBays,
    garageLayer,
    arrival,
    stayMinutes,
    vehicle,
  ]);

  const nearbyGarages = useMemo(() => {
    const pool = [...places, ...realPlaces].filter((place) =>
      garageTab === "pr"
        ? place.type === "park_and_ride"
        : place.type === "garage" || place.type === "park_and_ride",
    );
    return pool
      .map((place) => ({
        place,
        walk_m: distanceMetres(origin, place),
      }))
      .sort((a, b) => a.walk_m - b.walk_m)
      .slice(0, 8);
  }, [garageTab, origin, realPlaces]);

  const voucher =
    selected &&
    selected.place.tariff_type.includes("city") &&
    selected.fee.fee_eur != null
      ? voucherColour(stayMinutes, selected.fee.fee_eur)
      : null;

  return (
    <div className="app">
      <header className="header-bar">
        <div className="header-brand">
          <span className="brand-mark" aria-hidden="true">
            P
          </span>
          <h1 className="brand-name">{text("appName")}</h1>
        </div>
        <div className="header-controls">
          <button
            type="button"
            className="header-icon-btn"
            onClick={toggleTheme}
            aria-label={text("switchTheme")}
            title={theme === "light" ? text("themeDark") : text("themeLight")}
          >
            {theme === "light" ? "☾" : "☀"}
          </button>
          <div className="lang-switch" role="group" aria-label={text("language")}>
            <button
              type="button"
              className={language === "en" ? "active" : ""}
              onClick={() => changeLanguage("en")}
            >
              EN
            </button>
            <button
              type="button"
              className={language === "de" ? "active" : ""}
              onClick={() => changeLanguage("de")}
            >
              DE
            </button>
          </div>
        </div>
      </header>
      <p className="demo-banner">{text("demoBanner")}</p>

      {!activeVehicleId ? (
        <div className="login-panel">
          <h2>{text("loginTitle")}</h2>
          <p>{text("loginHint")}</p>
          <h3>{text("savedVehicles")}</h3>
          {garage.length === 0 ? <p>{text("noSavedVehicles")}</p> : null}
          <div className="vehicle-choice">
            {garage.map((item) => (
              <article key={item.id}>
                <strong>{vehicleLabel(item)}</strong>
                <p>
                  {item.powertrain === "electric"
                    ? text("electric")
                    : item.powertrain === "hybrid"
                      ? text("hybrid")
                      : text("petrolDiesel")}
                  {item.disabledPermit ? ` · ${text("disabledPermit")}` : ""}
                  {item.residentDistrict != null
                    ? ` · ${text("residentDistrict")} ${item.residentDistrict}`
                    : ""}
                </p>
                <button
                  type="button"
                  className="primary"
                  onClick={() => chooseVehicle(item.id)}
                >
                  {text("useVehicle")}
                </button>
              </article>
            ))}
          </div>
          <h3>{text("addVehicle")}</h3>
          <div className="row presets">
            <button type="button" onClick={() => applyPreset("small_car", "draft")}>
              {text("presetSmallCar")}
            </button>
            <button type="button" onClick={() => applyPreset("suv", "draft")}>
              {text("presetSuv")}
            </button>
            <button type="button" onClick={() => applyPreset("van", "draft")}>
              {text("presetVan")}
            </button>
            <button type="button" onClick={() => applyPreset("motorcycle", "draft")}>
              {text("presetMotorcycle")}
            </button>
          </div>
          <label className="field">
            {text("vehicleClass")}
            <select
              value={draft.class}
              onChange={(event) =>
                setDraft({ ...draft, class: event.target.value as VehicleClass })
              }
            >
              <option value="car">{text("classCar")}</option>
              <option value="motorcycle">{text("classMotorcycle")}</option>
              <option value="van">{text("classVan")}</option>
            </select>
          </label>
          <label className="field">
            {text("length")}
            <input
              type="number"
              step="0.01"
              value={draft.length_m}
              onChange={(event) =>
                setDraft({ ...draft, length_m: Number(event.target.value) })
              }
            />
          </label>
          <label className="field">
            {text("width")}
            <input
              type="number"
              step="0.01"
              value={draft.width_m}
              onChange={(event) =>
                setDraft({ ...draft, width_m: Number(event.target.value) })
              }
            />
          </label>
          <label className="field">
            {text("height")}
            <input
              type="number"
              step="0.01"
              value={draft.height_m}
              onChange={(event) =>
                setDraft({ ...draft, height_m: Number(event.target.value) })
              }
            />
          </label>
          <label className="field">
            {text("powertrain")}
            <select
              value={draft.powertrain}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  powertrain: event.target.value as Powertrain,
                })
              }
            >
              <option value="petrol_diesel">{text("petrolDiesel")}</option>
              <option value="hybrid">{text("hybrid")}</option>
              <option value="electric">{text("electric")}</option>
            </select>
          </label>
          {draft.powertrain === "electric" ? (
            <fieldset className="field">
              <legend>{text("evConnectors")}</legend>
              {connectors.map((connector) => (
                <label key={connector}>
                  <input
                    type="checkbox"
                    checked={draft.evConnectors.includes(connector)}
                    onChange={(event) => {
                      const next = event.target.checked
                        ? [...draft.evConnectors, connector]
                        : draft.evConnectors.filter((item) => item !== connector);
                      setDraft({ ...draft, evConnectors: next });
                    }}
                  />{" "}
                  {connector === "type2" ? text("connectorType2") : text("connectorCcs")}
                </label>
              ))}
            </fieldset>
          ) : null}
          <label className="field">
            {text("disabledPermit")}
            <select
              value={draft.disabledPermit ? "yes" : "no"}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  disabledPermit: event.target.value === "yes",
                })
              }
            >
              <option value="no">{text("no")}</option>
              <option value="yes">{text("yes")}</option>
            </select>
          </label>
          <label className="field">
            {text("residentDistrict")}
            <select
              value={draft.residentDistrict ?? ""}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  residentDistrict:
                    event.target.value === "" ? null : Number(event.target.value),
                })
              }
            >
              <option value="">{text("residentNone")}</option>
              {Array.from({ length: 23 }, (_, index) => index + 1).map((district) => (
                <option key={district} value={district}>
                  {district}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="primary" onClick={saveDraftVehicle}>
            {text("addVehicle")}
          </button>
        </div>
      ) : (
      <div className="workspace-layout">
        <aside className="desktop-sidebar">
        <div className="panel">
          <h2>{text("vehicleTitle")}</h2>
          <p>{text("vehicleHint")}</p>
          <p>{vehicleLabel(vehicle)}</p>
          <button type="button" className="ghost" onClick={switchVehicle}>
            {text("switchVehicle")}
          </button>
          <p>{text("presets")}</p>
          <div className="row presets">
            <button type="button" onClick={() => applyPreset("small_car")}>
              {text("presetSmallCar")}
            </button>
            <button type="button" onClick={() => applyPreset("suv")}>
              {text("presetSuv")}
            </button>
            <button type="button" onClick={() => applyPreset("van")}>
              {text("presetVan")}
            </button>
            <button type="button" onClick={() => applyPreset("motorcycle")}>
              {text("presetMotorcycle")}
            </button>
          </div>
          <p>{text("estimateNote")}</p>
          <label className="field">
            {text("vehicleClass")}
            <select
              value={vehicle.class}
              onChange={(event) =>
                updateVehicle({
                  ...vehicle,
                  class: event.target.value as VehicleClass,
                })
              }
            >
              <option value="car">{text("classCar")}</option>
              <option value="motorcycle">{text("classMotorcycle")}</option>
              <option value="van">{text("classVan")}</option>
            </select>
          </label>
          <label className="field">
            {text("length")}
            <input
              type="number"
              step="0.01"
              value={vehicle.length_m}
              onChange={(event) =>
                updateVehicle({ ...vehicle, length_m: Number(event.target.value) })
              }
            />
          </label>
          <label className="field">
            {text("width")}
            <input
              type="number"
              step="0.01"
              value={vehicle.width_m}
              onChange={(event) =>
                updateVehicle({ ...vehicle, width_m: Number(event.target.value) })
              }
            />
          </label>
          <label className="field">
            {text("height")}
            <input
              type="number"
              step="0.01"
              value={vehicle.height_m}
              onChange={(event) =>
                updateVehicle({ ...vehicle, height_m: Number(event.target.value) })
              }
            />
          </label>
          <label className="field">
            {text("powertrain")}
            <select
              value={vehicle.powertrain}
              onChange={(event) =>
                updateVehicle({
                  ...vehicle,
                  powertrain: event.target.value as Powertrain,
                })
              }
            >
              <option value="petrol_diesel">{text("petrolDiesel")}</option>
              <option value="hybrid">{text("hybrid")}</option>
              <option value="electric">{text("electric")}</option>
            </select>
          </label>
          {vehicle.powertrain === "electric" ? (
            <fieldset className="field">
              <legend>{text("evConnectors")}</legend>
              {connectors.map((connector) => (
                <label key={connector}>
                  <input
                    type="checkbox"
                    checked={vehicle.evConnectors.includes(connector)}
                    onChange={(event) => {
                      const next = event.target.checked
                        ? [...vehicle.evConnectors, connector]
                        : vehicle.evConnectors.filter((item) => item !== connector);
                      updateVehicle({ ...vehicle, evConnectors: next });
                    }}
                  />{" "}
                  {connector === "type2" ? text("connectorType2") : text("connectorCcs")}
                </label>
              ))}
            </fieldset>
          ) : null}
          <label className="field">
            {text("disabledPermit")}
            <select
              value={vehicle.disabledPermit ? "yes" : "no"}
              onChange={(event) =>
                updateVehicle({
                  ...vehicle,
                  disabledPermit: event.target.value === "yes",
                })
              }
            >
              <option value="no">{text("no")}</option>
              <option value="yes">{text("yes")}</option>
            </select>
          </label>
          <label className="field">
            {text("residentDistrict")}
            <select
              value={vehicle.residentDistrict ?? ""}
              onChange={(event) =>
                updateVehicle({
                  ...vehicle,
                  residentDistrict:
                    event.target.value === "" ? null : Number(event.target.value),
                })
              }
            >
              <option value="">{text("residentNone")}</option>
              {Array.from({ length: 23 }, (_, index) => index + 1).map((district) => (
                <option key={district} value={district}>
                  {district}
                </option>
              ))}
            </select>
          </label>
          <p>{text("saved")}</p>

          <h2>{text("searchTitle")}</h2>
          <button type="button" className="ghost" onClick={useMyLocation}>
            {text("myLocation")}
          </button>
          {locationMessage ? <p>{locationMessage}</p> : null}
          <label className="field">
            {text("destination")}
            <select
              value={landmarkId}
              onChange={(event) => useLandmark(event.target.value)}
            >
              {landmarks.map((landmark) => (
                <option key={landmark.id} value={landmark.id}>
                  {language === "de" ? landmark.name_de : landmark.name_en}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            {text("arrival")}
            <input
              type="datetime-local"
              value={arrival}
              onChange={(event) => setArrival(event.target.value)}
            />
          </label>
          <p>{text("stay")}</p>
          <div className="row stay-options">
            {STAYS.map((minutes) => (
              <button
                key={minutes}
                type="button"
                className={stayChoice === minutes ? "active" : ""}
                onClick={() => setStayChoice(minutes)}
              >
                {minutes} {text("minutes")}
              </button>
            ))}
            <button
              type="button"
              className={stayChoice === "custom" ? "active" : ""}
              onClick={() => setStayChoice("custom")}
            >
              {text("stayCustom")}
            </button>
          </div>
          {stayChoice === "custom" ? (
            <label className="field">
              {text("stayCustom")}
              <input
                type="number"
                min={1}
                value={customStay}
                onChange={(event) => setCustomStay(Number(event.target.value))}
              />
            </label>
          ) : null}
          {stayError ? <p>{stayError}</p> : null}
          <div className="search-actions">
            <button type="button" className="primary" onClick={() => runSearch()}>
              {text("search")}
            </button>
            <button
              type="button"
              className="primary"
              onClick={() => runSearch("free")}
            >
              {text("searchFree")}
            </button>
          </div>
          <p>{text("unknownNeverFits")}</p>
          <p>{text("holidayNote")}</p>
          <p>{text("realDataNote")}</p>
          <p>{text("pinHint")}</p>
          {mapDataMessage === "loading" ? <p>{text("loadingMapData")}</p> : null}
          {mapDataMessage === "error" ? <p>{text("mapDataError")}</p> : null}
          {pinDetails ? (
            <article className="pin-card">
              <h2>{text("pinTitle")}</h2>
              <p>{pinDetails.place.name}</p>
              {pinDetails.place.tariff_type === "unknown" &&
              pinDetails.place.resident_only !== true ? (
                <p>{text("pinUnknownRule")}</p>
              ) : null}
              <div className="status-row">
                <span className={`status-pill fit-${pinDetails.match.status}`}>
                  <span aria-hidden="true">{fitIcon(pinDetails.match.status)}</span>
                  {text("fitLabel")}: {fitText(pinDetails.match.status)}
                </span>
                <span className={`status-pill fee-${pinDetails.fee.status}`}>
                  <span aria-hidden="true">{statusIcon(pinDetails.fee.status)}</span>
                  {text("statusLabel")}: {statusText(pinDetails.fee.status)}
                </span>
                <span className="status-pill">
                  {text("fee")}:{" "}
                  {pinDetails.fee.status === "forbidden"
                    ? text("feeForbidden")
                    : pinDetails.fee.fee_eur == null
                      ? text("feeUnknown")
                      : pinDetails.fee.fee_eur === 0
                        ? text("feeFree")
                        : `EUR ${pinDetails.fee.fee_eur.toFixed(2)}`}
                </span>
                {pinDetails.windows.status === "unknown" ? (
                  <span className="status-pill">{text("freeWindowsUnknown")}</span>
                ) : (
                  pinDetails.windows.windows.map((window) => {
                    const label = formatFreeWindow(window, language);
                    return (
                      <span className="status-pill" key={label}>
                        {label}
                      </span>
                    );
                  })
                )}
              </div>
            </article>
          ) : null}
        </div>

        <section className="sheet">
          {detailId && selected ? (
            <div className="detail">
              <button type="button" className="ghost" onClick={() => setDetailId(null)}>
                {text("back")}
              </button>
              <h2>{selected.place.name}</h2>
              <div className="status-row">
                <span className={`status-pill fit-${selected.match.status}`}>
                  <span aria-hidden="true">{fitIcon(selected.match.status)}</span>
                  {text("fitLabel")}: {fitText(selected.match.status)}
                </span>
                <span className={`status-pill fee-${selected.fee.status}`}>
                  <span aria-hidden="true">{statusIcon(selected.fee.status)}</span>
                  {text("statusLabel")}: {statusText(selected.fee.status)}
                </span>
                <span className="status-pill">
                  {text("fee")}: {feeLabel(selected)}
                </span>
                {freeFromText(selected) ? (
                  <span className="status-pill">{freeFromText(selected)}</span>
                ) : null}
                {freeWindowTexts(selected).map((label) => (
                  <span className="status-pill" key={label}>
                    {label}
                  </span>
                ))}
              </div>
              <h3>{text("feeBreakdown")}</h3>
              {voucher ? (
                <p>
                  {text("voucherTicket")}:{" "}
                  <span className={`ticket ${voucher}`}>{voucher}</span>
                </p>
              ) : null}
              <ul>
                {selected.fee.breakdown.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              {selected.fee.max_stay_min != null ? (
                <p>
                  {text("maxStay")}: {selected.fee.max_stay_min} {text("minutes")}
                </p>
              ) : null}
              {selected.fee.warnings.length > 0 ? (
                <>
                  <h3>{text("warnings")}</h3>
                  <ul>
                    {selected.fee.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </>
              ) : null}
              <h3>{text("howToPay")}</h3>
              {selected.place.payment_methods?.includes("paper_voucher") ? (
                <ol>
                  {rules.street_payment.how_to_pay_steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              ) : (
                <p>
                  {(selected.place.payment_methods ?? [])
                    .map((method) => {
                      const key = payKey(method);
                      return key ? text(key) : method;
                    })
                    .join(", ") || text("unknown")}
                </p>
              )}
              <p>{text("unverified")}: Handyparken billing details.</p>
              <h3>{text("restrictions")}</h3>
              <ul>
                {selected.match.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
              <p>
                {text("source")}:{" "}
                {selected.place.source_url ? (
                  <a href={selected.place.source_url}>{selected.place.source_url}</a>
                ) : (
                  text("noSource")
                )}
              </p>
              {selected.fee.rules_used.map((rule) => (
                <p key={rule.id}>
                  <a href={rule.source_url}>{rule.source_url}</a>
                </p>
              ))}
              <p>
                {text("rulesAsOf")} {rules.last_verified}
              </p>
            </div>
          ) : (
            <>
              <h2>{text("resultsTitle")}</h2>
              <p>{text("filterLabel")}</p>
              <div className="row stay-options">
                {(["all", "free", "paid", "forbidden"] as FeeFilter[]).map(
                  (value) => (
                    <button
                      key={value}
                      type="button"
                      className={feeFilter === value ? "active" : ""}
                      onClick={() => setFeeFilter(value)}
                    >
                      {value === "all"
                        ? text("filterAll")
                        : value === "free"
                          ? text("filterFree")
                          : value === "paid"
                            ? text("filterPaid")
                            : text("filterForbidden")}
                    </button>
                  ),
                )}
              </div>
              <section className="garage-panel" aria-label={text("nearbyGarages")}>
                <div className="garage-head">
                  <h3>{text("nearbyGarages")}</h3>
                  <div className="row stay-options" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={garageTab === "all"}
                      className={garageTab === "all" ? "active" : ""}
                      onClick={() => setGarageTab("all")}
                    >
                      {text("tabGarages")}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={garageTab === "pr"}
                      className={garageTab === "pr" ? "active" : ""}
                      onClick={() => setGarageTab("pr")}
                    >
                      {text("tabParkAndRide")}
                    </button>
                  </div>
                </div>
                {nearbyGarages.length === 0 ? (
                  <p>{text("noNearbyGarages")}</p>
                ) : (
                  <ul className="garage-list">
                    {nearbyGarages.map(({ place, walk_m }) => (
                      <li key={place.id}>
                        <strong>{place.name}</strong>
                        {place.demo ? " · DEMO DATA" : ""}
                        <div>
                          {text(typeKey(place.type))} · {text("walking")}:{" "}
                          {Math.max(
                            1,
                            Math.round(walk_m / ranking.walking_speed_m_per_min),
                          )}{" "}
                          {text("minutes")}
                        </div>
                        <div>
                          {text("fee")}:{" "}
                          {place.demo
                            ? text("demoPrice")
                            : text("feeUnknown")}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <p>{text("walkEstimate")}</p>
              {visibleResults.length === 0 ? <p>{text("emptyResults")}</p> : null}
              {visibleResults.map((result, index) => (
                <article
                  key={result.place.id}
                  className={`result-card${selectedId === result.place.id ? " selected" : ""}`}
                >
                  <button
                    type="button"
                    className="ghost card-title"
                    onClick={() => setSelectedId(result.place.id)}
                  >
                    {index + 1}. {result.place.name}
                  </button>
                  <p className="card-type">
                    {text(typeKey(result.place.type))}
                    {result.place.demo ? " · DEMO DATA" : ""}
                  </p>
                  <div className="status-row">
                    <span className={`status-pill fit-${result.match.status}`}>
                      <span aria-hidden="true">{fitIcon(result.match.status)}</span>
                      {text("fitLabel")}: {fitText(result.match.status)}
                    </span>
                    <span className={`status-pill fee-${result.fee.status}`}>
                      <span aria-hidden="true">{statusIcon(result.fee.status)}</span>
                      {text("statusLabel")}: {statusText(result.fee.status)}
                    </span>
                    <span className="status-pill">
                      {text("fee")}: {feeLabel(result)}
                      {result.place.demo &&
                      (result.place.tariff_type.startsWith("demo_") ||
                        result.place.type === "park_and_ride")
                        ? ` · ${text("demoPrice")}`
                        : ""}
                    </span>
                    {freeFromText(result) ? (
                      <span className="status-pill">{freeFromText(result)}</span>
                    ) : null}
                    {freeWindowTexts(result).map((label) => (
                      <span className="status-pill" key={label}>
                        {label}
                      </span>
                    ))}
                  </div>
                  <p>{result.match.reasons[0]}</p>
                  <p>
                    {text("payment")}:{" "}
                    {(result.place.payment_methods ?? [])
                      .map((method) => {
                        const key = payKey(method);
                        return key ? text(key) : method;
                      })
                      .join(", ") || text("unknown")}
                  </p>
                  <p>
                    {text("walking")}: {result.walk_min} {text("minutes")}
                  </p>
                  <details>
                    <summary>{text("whyRank")}</summary>
                    <ul>
                      {result.why.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </details>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => {
                      setSelectedId(result.place.id);
                      setDetailId(result.place.id);
                    }}
                  >
                    {text("details")}
                  </button>
                </article>
              ))}
            </>
          )}
        </section>
        </aside>

        <main className="map-pane">
          <section className="map-wrap" aria-label={text("mapTitle")}>
            {tilesFailed ? (
              <div className="map-fallback">{text("tilesFailed")}</div>
            ) : (
              <MapView
                origin={origin}
                results={mapResults}
                selectedId={selectedId}
                theme={theme}
                arrival={new Date(arrival)}
                vehicle={vehicle}
                rules={rules}
                legend={{
                  title: text("mapLegendTitle"),
                  free: text("filterFree"),
                  paid: text("filterPaid"),
                  forbidden: text("filterForbidden"),
                  unknown: text("unknown"),
                }}
                pin={pin}
                onSelect={setSelectedId}
                onPin={setPin}
                onTilesFailed={() => setTilesFailed(true)}
                onTilesLoaded={() => setTilesFailed(false)}
              />
            )}
          </section>
        </main>
      </div>
      )}

      <footer className="footer">
        <p>{text("footerSigns")}</p>
        <p>{text("footerChange")}</p>
        <p>{text("footerReport")}</p>
      </footer>
    </div>
  );
}
