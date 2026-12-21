import type {
  Powertrain,
  SavedVehicle,
  VehicleClass,
  VehicleProfile,
} from "../types.ts";

const CLASSES: VehicleClass[] = ["car", "motorcycle", "van"];
const POWERTRAINS: Powertrain[] = ["petrol_diesel", "hybrid", "electric"];
const CONNECTORS = ["type2", "ccs"];

function asNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function toVehicleProfile(input: Partial<VehicleProfile> | null | undefined): VehicleProfile {
  const vehicleClass = CLASSES.includes(input?.class as VehicleClass)
    ? (input?.class as VehicleClass)
    : "car";
  const powertrain = POWERTRAINS.includes(input?.powertrain as Powertrain)
    ? (input?.powertrain as Powertrain)
    : "petrol_diesel";
  const connectors = Array.isArray(input?.evConnectors)
    ? input.evConnectors.filter((item) => CONNECTORS.includes(item))
    : [];
  const district =
    typeof input?.residentDistrict === "number" &&
    input.residentDistrict >= 1 &&
    input.residentDistrict <= 23
      ? input.residentDistrict
      : null;
  return {
    class: vehicleClass,
    length_m: asNumber(input?.length_m, 4),
    width_m: asNumber(input?.width_m, 1.7),
    height_m: asNumber(input?.height_m, 1.5),
    powertrain,
    evConnectors: powertrain === "electric" ? connectors : [],
    disabledPermit: Boolean(input?.disabledPermit),
    residentDistrict: district,
  };
}

export function parseVehicleGarage(raw: string | null): SavedVehicle[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item, index) => {
      if (!item || typeof item !== "object") return [];
      const row = item as Record<string, unknown>;
      const profile = toVehicleProfile(row as Partial<VehicleProfile>);
      const id =
        typeof row.id === "string" && row.id.trim()
          ? row.id
          : `veh-${index + 1}`;
      return [{ id, ...profile }];
    });
  } catch {
    return [];
  }
}

export function serializeVehicleGarage(vehicles: SavedVehicle[]): string {
  return JSON.stringify(
    vehicles.map((vehicle) => ({
      id: vehicle.id,
      ...toVehicleProfile(vehicle),
    })),
  );
}

export function vehicleLabel(vehicle: VehicleProfile): string {
  return `${vehicle.class} · ${vehicle.length_m.toFixed(2)} × ${vehicle.width_m.toFixed(2)} × ${vehicle.height_m.toFixed(2)} m`;
}

export function newVehicleId(): string {
  return `veh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
