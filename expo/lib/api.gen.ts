// lovable-skill: expo-backend-api@14. Generated from src/routes/api/public/ by `bun run gen:api`; do not edit.
import { api, setTokenProvider } from "./lovable-api";
import { getAccessToken } from "./api-auth";

export { ApiError } from "./lovable-api";

setTokenProvider(getAccessToken);

// An enum value in a response that this build was not generated with reaches screens as this literal.
export const UNKNOWN_ENUM_VALUE = "__unknown__";

interface EnumShape {
  enum?: unknown[];
  props?: Record<string, EnumShape>;
  items?: EnumShape;
  anyOf?: Record<string, EnumShape>;
}

function _knownEnums(value: unknown, shape: EnumShape): unknown {
  if (shape.enum) return shape.enum.includes(value) ? value : UNKNOWN_ENUM_VALUE;
  if (shape.anyOf) {
    const branch = shape.anyOf[value === null ? "null" : Array.isArray(value) ? "array" : typeof value];
    return branch ? _knownEnums(value, branch) : value;
  }
  if (Array.isArray(value)) {
    const items = shape.items;
    return items ? value.map((item) => _knownEnums(item, items)) : value;
  }
  if (value !== null && typeof value === "object" && shape.props) {
    const record = value as Record<string, unknown>;
    for (const [key, prop] of Object.entries(shape.props)) {
      if (Object.prototype.hasOwnProperty.call(record, key)) record[key] = _knownEnums(record[key], prop);
    }
  }
  return value;
}

export interface CreateOnsiteChurchInput {
  churchName: string;
  contactName?: string;
  phone?: string;
  /**
   * @maxItems 500
   */
  people: {
    name: string;
    note?: string | null;
    gender: "M" | "F";
    ageGroup: "student" | "adult";
    lodging: boolean;
  }[];
}
export interface CreateOnsiteChurchOutput {
  churchId: string;
  count: number;
}
export function createOnsiteChurch(input: CreateOnsiteChurchInput): Promise<CreateOnsiteChurchOutput> {
  return api.post<CreateOnsiteChurchOutput>(`/api/public/mobile-onsite`, input);
}

export interface GetChurchInput {
  id: string;
}
export interface GetChurchOutput {
  id: string;
  name: string;
  denomination: string | null;
  contactName: string | null;
  phone: string | null;
  memo: string | null;
  source: string;
  isCheckedIn: boolean;
  checkedInAt: string | null;
  actualCount: number | null;
  payment: {
    amount: number;
    paidTransfer: boolean;
    paidCash: boolean;
  } | null;
  people: {
    id: string;
    name: string;
    gender: string;
    ageGroup: string;
    lodging: boolean;
    lodgingName: string | null;
    note: string | null;
  }[];
}
export function getChurch(input: GetChurchInput): Promise<GetChurchOutput> {
  const { id, ...rest } = input;
  return api.get<GetChurchOutput>(`/api/public/mobile-churches/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetDashboardOutput {
  churchCount: number;
  peopleTotal: number;
  lodgingTotal: number;
  nonLodgingTotal: number;
  checkedInChurches: number;
  actualTotal: number;
  lodging: {
    maleStudent: number;
    femaleStudent: number;
    maleAdult: number;
    femaleAdult: number;
  };
  nonLodging: {
    maleStudent: number;
    femaleStudent: number;
    maleAdult: number;
    femaleAdult: number;
  };
  preRegistrations: {
    total: number;
    submitted: number;
    applied: number;
    needsReview: number;
    unpaid: number;
  };
}
export function getDashboard(): Promise<GetDashboardOutput> {
  return api.get<GetDashboardOutput>(`/api/public/mobile-dashboard`);
}

export interface GetSessionOutput {
  role: "admin" | "staff" | "user" | "__unknown__";
  season: {
    id: string;
    name: string;
  } | null;
  intakeDefault: "pre" | "onsite" | "__unknown__";
  webUrl: string | null;
}
export function getSession(): Promise<GetSessionOutput> {
  return api.get<GetSessionOutput>(`/api/public/mobile-session`).then((data) => _knownEnums(data, {"props":{"role":{"enum":["admin","staff","user"]},"intakeDefault":{"enum":["pre","onsite"]}}}) as GetSessionOutput);
}

export interface ListChurchesOutput {
  churches: {
    id: string;
    name: string;
    denomination: string | null;
    contactName: string | null;
    phone: string | null;
    source: string;
    isCheckedIn: boolean;
    actualCount: number | null;
    total: number;
    lodging: number;
    paid: boolean;
    amount: number | null;
    createdAt: string;
  }[];
}
export function listChurches(): Promise<ListChurchesOutput> {
  return api.get<ListChurchesOutput>(`/api/public/mobile-churches`);
}

export interface ListPreRegistrationsOutput {
  rows: {
    id: string;
    churchName: string;
    denomination: string | null;
    managerName: string;
    managerPhone: string;
    region: string;
    headCount: number;
    expectedFee: number;
    status: string;
    paid: boolean;
    createdAt: string;
    appliedAt: string | null;
    needsAdditionalPayment: boolean;
    cancelled: boolean;
    members: {
      id: string;
      name: string;
      category: string;
      lodgingType: string;
    }[];
  }[];
}
export function listPreRegistrations(): Promise<ListPreRegistrationsOutput> {
  return api.get<ListPreRegistrationsOutput>(`/api/public/mobile-pre-registrations`);
}

export interface LookupCheckinInput {
  token: string;
}
export interface LookupCheckinOutput {
  churchName: string;
  denomination: string | null;
  managerName: string;
  managerPhone: string;
  headCount: number;
  status: string;
  paid: boolean;
  expectedFee: number;
  linkedRegistrationCount: number;
  counts: {
    ms_l: number;
    ms_n: number;
    fs_l: number;
    fs_n: number;
    ma_l: number;
    ma_n: number;
    fa_l: number;
    fa_n: number;
  };
  lodgings: string[];
  confirmed: boolean;
  isCheckedIn: boolean;
  actualCount: number | null;
}
export function lookupCheckin(input: LookupCheckinInput): Promise<LookupCheckinOutput> {
  return api.post<LookupCheckinOutput>(`/api/public/mobile-checkin`, input);
}

export interface SaveCheckinInput {
  token: string;
  checkedIn: boolean;
  actualCount: number | null;
}
export interface SaveCheckinOutput {
  ok: boolean;
}
export function saveCheckin(input: SaveCheckinInput): Promise<SaveCheckinOutput> {
  return api.put<SaveCheckinOutput>(`/api/public/mobile-checkin`, input);
}

export interface SetChurchCheckinInput {
  id: string;
  checkedIn: boolean;
  actualCount: number | null;
}
export interface SetChurchCheckinOutput {
  isCheckedIn: boolean;
  actualCount: number | null;
}
export function setChurchCheckin(input: SetChurchCheckinInput): Promise<SetChurchCheckinOutput> {
  const { id, ...rest } = input;
  return api.patch<SetChurchCheckinOutput>(`/api/public/mobile-churches/${encodeURIComponent(String(id))}`, rest);
}

export interface SetIntakeDefaultInput {
  value: "pre" | "onsite";
}
export interface SetIntakeDefaultOutput {
  intakeDefault: "pre" | "onsite" | "__unknown__";
}
export function setIntakeDefault(input: SetIntakeDefaultInput): Promise<SetIntakeDefaultOutput> {
  return api.post<SetIntakeDefaultOutput>(`/api/public/mobile-session`, input).then((data) => _knownEnums(data, {"props":{"intakeDefault":{"enum":["pre","onsite"]}}}) as SetIntakeDefaultOutput);
}
