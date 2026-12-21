import type { Language, SavedVehicle, ThemeMode, VehicleProfile } from "./types.ts";
import {
  newVehicleId,
  parseVehicleGarage,
  serializeVehicleGarage,
  toVehicleProfile,
} from "./vehicles/garage.ts";

const VEHICLE_KEY = "parknear.vehicle";
const GARAGE_KEY = "parknear.vehicles";
const ACTIVE_KEY = "parknear.activeVehicle";
const LANGUAGE_KEY = "parknear.language";
const THEME_KEY = "parknear.theme";

export const defaultVehicle: VehicleProfile = {
  class: "car",
  length_m: 4.0,
  width_m: 1.7,
  height_m: 1.5,
  powertrain: "petrol_diesel",
  evConnectors: [],
  disabledPermit: false,
  residentDistrict: null,
};

export function loadVehicle(): VehicleProfile {
  try {
    const raw = localStorage.getItem(VEHICLE_KEY);
    if (!raw) return defaultVehicle;
    return toVehicleProfile(JSON.parse(raw) as VehicleProfile);
  } catch {
    return defaultVehicle;
  }
}

export function saveVehicle(vehicle: VehicleProfile): void {
  localStorage.setItem(VEHICLE_KEY, JSON.stringify(toVehicleProfile(vehicle)));
}

export function loadGarage(): SavedVehicle[] {
  const stored = parseVehicleGarage(localStorage.getItem(GARAGE_KEY));
  if (stored.length > 0) return stored;
  const legacy = localStorage.getItem(VEHICLE_KEY);
  if (!legacy) return [];
  const migrated: SavedVehicle = { id: newVehicleId(), ...loadVehicle() };
  saveGarage([migrated]);
  return [migrated];
}

export function saveGarage(vehicles: SavedVehicle[]): void {
  localStorage.setItem(GARAGE_KEY, serializeVehicleGarage(vehicles));
}

export function loadActiveVehicleId(): string | null {
  return localStorage.getItem(ACTIVE_KEY);
}

export function saveActiveVehicleId(id: string | null): void {
  if (!id) {
    localStorage.removeItem(ACTIVE_KEY);
    return;
  }
  localStorage.setItem(ACTIVE_KEY, id);
}

export function loadLanguage(): Language {
  const value = localStorage.getItem(LANGUAGE_KEY);
  return value === "de" ? "de" : "en";
}

export function saveLanguage(language: Language): void {
  localStorage.setItem(LANGUAGE_KEY, language);
}

export function loadTheme(): ThemeMode {
  const value = localStorage.getItem(THEME_KEY);
  if (value === "dark" || value === "light") return value;
  if (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-color-scheme: dark)").matches
  ) {
    return "dark";
  }
  return "light";
}

export function saveTheme(theme: ThemeMode): void {
  localStorage.setItem(THEME_KEY, theme);
}
