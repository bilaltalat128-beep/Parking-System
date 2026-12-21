import type { Language, ThemeMode, VehicleProfile } from "./types.ts";

const VEHICLE_KEY = "parknear.vehicle";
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
    const parsed = JSON.parse(raw) as VehicleProfile;
    return { ...defaultVehicle, ...parsed };
  } catch {
    return defaultVehicle;
  }
}

export function saveVehicle(vehicle: VehicleProfile): void {
  localStorage.setItem(VEHICLE_KEY, JSON.stringify(vehicle));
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
