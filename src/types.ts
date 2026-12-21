export type VehicleClass = "car" | "motorcycle" | "van";
export type Powertrain = "petrol_diesel" | "hybrid" | "electric";
export type FitStatus = "fits" | "does_not_fit" | "unknown";
export type FeeStatus = "free" | "paid" | "forbidden" | "unknown";
export type Language = "en" | "de";
export type ThemeMode = "light" | "dark";

export type VehicleProfile = {
  class: VehicleClass;
  length_m: number;
  width_m: number;
  height_m: number;
  powertrain: Powertrain;
  evConnectors: string[];
  disabledPermit: boolean;
  residentDistrict: number | null;
};

export type SavedVehicle = VehicleProfile & {
  id: string;
};

export type Place = {
  id: string;
  name: string;
  type: string;
  lat: number;
  lng: number;
  capacity: number | null;
  max_height_m: number | null;
  max_width_m: number | null;
  max_length_m: number | null;
  allowed_classes: VehicleClass[] | null;
  ev_only: boolean | null;
  ev_connectors: string[] | null;
  disabled_only: boolean | null;
  resident_only: boolean | null;
  resident_district?: number | null;
  tariff_type: string;
  tariff_details: Record<string, unknown>;
  payment_methods: string[] | null;
  source_url: string | null;
  last_verified: string | null;
  demo: boolean;
  data_label?: string;
  verify?: string[];
};

export type PaidWindow = {
  days: number[];
  start: string;
  end: string;
};

export type ZoneRule = {
  id: string;
  demo: boolean;
  name: string;
  paid_windows?: PaidWindow[];
  free_outside_paid_windows?: boolean;
  free_on_weekends?: boolean;
  max_stay_min?: number;
  non_resident_allowed?: boolean;
  applies_including_weekends?: boolean;
  voucher_does_not_allow_non_residents?: boolean;
  source_url: string;
  last_verified: string;
  notes?: string;
};

export type RulesData = {
  timezone: string;
  last_verified: string;
  apply_public_holidays: boolean;
  zones: Record<string, ZoneRule>;
  voucher_tariff: {
    id: string;
    demo: boolean;
    valid_from: string;
    free_if_paid_minutes_lte: number;
    block_minutes: number;
    eur_per_block: number;
    table: { minutes: number; fee_eur: number; colour: string }[];
    source_url: string;
    last_verified: string;
  };
  street_payment: {
    id: string;
    demo: boolean;
    no_street_meters: boolean;
    methods: string[];
    paper_voucher_where: string[];
    how_to_pay_steps: string[];
    source_url: string;
    last_verified: string;
  };
  public_holidays: {
    id: string;
    status: string;
    source_mentions_holidays: boolean;
    dates: null;
    applied: boolean;
    source_url: string;
    last_verified: string;
    note: string;
  };
  unverified: {
    id: string;
    status: string;
    show_as_fact: boolean;
    source_url: string;
    last_verified: string;
    note: string;
  }[];
};

export type RankingConfig = {
  weights: {
    walking_distance: number;
    fee: number;
    fit_margin: number;
  };
  walking_speed_m_per_min: number;
  walking_speed_note: string;
  fit_rank_order: FitStatus[];
  unknown_fee_penalty: number;
  max_walk_m_for_score: number;
};

export type RuleUsed = {
  id: string;
  source_url: string;
};

export type FeeResult = {
  status: FeeStatus;
  fee_eur: number | null;
  paid_from: string | null;
  paid_until: string | null;
  max_stay_min: number | null;
  warnings: string[];
  rules_used: RuleUsed[];
  breakdown: string[];
};

export type MatchResult = {
  status: FitStatus;
  reasons: string[];
  fit_margin_m: number | null;
};

export type RankedResult = {
  place: Place;
  match: MatchResult;
  fee: FeeResult;
  walk_m: number;
  walk_min: number;
  score: number;
  why: string[];
};
