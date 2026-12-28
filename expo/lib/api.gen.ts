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

export interface AddBathCouponInput {
  name: string;
  qty: number;
}
export interface AddBathCouponOutput {
  id: string;
  name: string;
  qty: number;
  amount: number;
  weekday: string | null;
  paidTransfer: boolean;
  paidCash: boolean;
  createdAt: string;
}
export function addBathCoupon(input: AddBathCouponInput): Promise<AddBathCouponOutput> {
  return api.post<AddBathCouponOutput>(`/api/public/mobile-bath-coupons`, input);
}

export interface ApplyLodgingGenderPlanInput {
  seasonId: string;
  /**
   * @maxItems 3000
   */
  rooms: {
    id: string;
    name: string;
    building: string | null;
    floor: string | null;
    capacity: number;
    active: boolean;
    gender: string | null;
    occupiedMale: number;
    occupiedFemale: number;
    occupiedUnknown: number;
  }[];
  /**
   * @minItems 1
   * @maxItems 3000
   */
  changes: {
    roomId: string;
    gender: "M" | "F";
  }[];
  demand: {
    M: number;
    F: number;
    unknown: number;
  };
  targetPct: number;
}
export interface ApplyLodgingGenderPlanOutput {
  changed: number;
}
export function applyLodgingGenderPlan(input: ApplyLodgingGenderPlanInput): Promise<ApplyLodgingGenderPlanOutput> {
  return api.post<ApplyLodgingGenderPlanOutput>(`/api/public/mobile-lodging-gender-plan`, input);
}

export interface AssignLodgingInput {
  lodgingId: string;
  churchId: string;
  gender: "M" | "F";
}
export interface AssignLodgingOutput {
  assigned: number;
}
export function assignLodging(input: AssignLodgingInput): Promise<AssignLodgingOutput> {
  return api.post<AssignLodgingOutput>(`/api/public/mobile-lodgings`, input);
}

export interface ConfirmPreRegistrationInput {
  id: string;
  mode: "link" | "new";
  churchId?: string;
  revision?: string;
}
export interface ConfirmPreRegistrationOutput {
  churchId: string;
  peopleCount: number;
  amount: number;
  notification: string | null;
}
export function confirmPreRegistration(input: ConfirmPreRegistrationInput): Promise<ConfirmPreRegistrationOutput> {
  const { id, ...rest } = input;
  return api.post<ConfirmPreRegistrationOutput>(`/api/public/mobile-pre-registrations/${encodeURIComponent(String(id))}`, rest);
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
  seasonId?: string;
  quick?: "department" | "adult";
  departmentId?: string;
}
export interface CreateOnsiteChurchOutput {
  churchId: string;
  count: number;
}
export function createOnsiteChurch(input: CreateOnsiteChurchInput): Promise<CreateOnsiteChurchOutput> {
  return api.post<CreateOnsiteChurchOutput>(`/api/public/mobile-onsite`, input);
}

export interface DeleteBathCouponInput {
  id: string;
}
export interface DeleteBathCouponOutput {
  deleted: boolean;
}
export function deleteBathCoupon(input: DeleteBathCouponInput): Promise<DeleteBathCouponOutput> {
  return api.delete<DeleteBathCouponOutput>(`/api/public/mobile-bath-coupons` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ExportMobileTableInput {
  kind: "roster" | "rooms" | "places";
  /**
   * @maxItems 10000
   */
  ids: string[];
}
export interface ExportMobileTableOutput {
  rows: string[][];
}
export function exportMobileTable(input: ExportMobileTableInput): Promise<ExportMobileTableOutput> {
  return api.post<ExportMobileTableOutput>(`/api/public/mobile-table-export`, input);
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
    category: string;
    lodgingType: "church" | "external" | "none" | "__unknown__";
    phone: string;
    memo: string;
  }[];
}
export function getChurch(input: GetChurchInput): Promise<GetChurchOutput> {
  const { id, ...rest } = input;
  return api.get<GetChurchOutput>(`/api/public/mobile-churches/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"people":{"items":{"props":{"lodgingType":{"enum":["church","external","none"]}}}}}}) as GetChurchOutput);
}

export interface GetConfirmCandidatesInput {
  id: string;
}
export interface GetConfirmCandidatesOutput {
  review?: {
    revision: string;
    oldCount: number;
    newCount: number;
    fees: {
      title: string;
      value: string;
    }[];
    rows: {
      before: string;
      after: string;
      tag: string;
    }[];
  } | null;
  candidates: {
    id: string;
    name: string;
    denomination: string | null;
    peopleCount: number;
    exact: boolean;
    address: {
      incoming: string;
      existing: string;
      verdict: string;
    };
    names: {
      incoming: {
        name: string;
        overlap: boolean;
      }[];
      existing: {
        name: string;
        overlap: boolean;
      }[];
      count: number;
    };
  }[];
}
export function getConfirmCandidates(input: GetConfirmCandidatesInput): Promise<GetConfirmCandidatesOutput> {
  const { id, ...rest } = input;
  return api.get<GetConfirmCandidatesOutput>(`/api/public/mobile-pre-registrations/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetDashboardOutput {
  homepage?: {
    people: number;
    churches: number;
    lodging: number;
    lodgingChurches: number;
    nonLodging: number;
    nonLodgingChurches: number;
    external: number;
    segye: number;
    unclassified: number;
  } | null;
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

export interface GetOrderToolsInput {
  seasonId: string;
  orderNo: string;
}
export interface GetOrderToolsOutput {
  church: string;
  original: string;
  linked: string | null;
  contact: {
    phone: string;
    name: string;
  } | null;
  failures: {
    kind: string;
    reason: string;
    time: string;
  }[];
  registrations: {
    id: string;
    church: string;
    manager: string;
    phone: string;
    count: number;
    reason: string;
  }[];
}
export function getOrderTools(input: GetOrderToolsInput): Promise<GetOrderToolsOutput> {
  return api.post<GetOrderToolsOutput>(`/api/public/mobile-order-tools`, input);
}

export interface GetQuickOnsiteOutput {
  seasonId: string;
  adultAvailable: boolean;
  departments: {
    id: string;
    name: string;
    denomination: string | null;
  }[];
}
export function getQuickOnsite(): Promise<GetQuickOnsiteOutput> {
  return api.get<GetQuickOnsiteOutput>(`/api/public/mobile-quick-onsite`);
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

export interface ListBathCouponsOutput {
  unitPrice: number;
  coupons: {
    id: string;
    name: string;
    qty: number;
    amount: number;
    weekday: string | null;
    paidTransfer: boolean;
    paidCash: boolean;
    createdAt: string;
  }[];
}
export function listBathCoupons(): Promise<ListBathCouponsOutput> {
  return api.get<ListBathCouponsOutput>(`/api/public/mobile-bath-coupons`);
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

export interface ListHomepageOrdersOutput {
  seasonId: string;
  syncedAt: string | null;
  supportsPaidNotice?: boolean;
  totals: {
    lodging: {
      count: number;
      people: number;
      amount: number;
    };
    nonlodging: {
      count: number;
      people: number;
      amount: number;
    };
    cancelled: {
      count: number;
      people: number;
      amount: number;
    };
    unpaid: {
      count: number;
      people: number;
      amount: number;
    };
  };
  orders: {
    orderNo: string;
    orderTime: string;
    denomination?: string;
    region?: string;
    payType?: string;
    paymentTime?: string | null;
    rosterSentAt?: string | null;
    feeSentAt?: string | null;
    missing?: boolean;
    lodging?: string;
    churchName: string;
    managerName: string;
    managerPhone: string;
    quantity: number;
    totalPrice: number;
    payment: string;
    group: "lodging" | "nonlodging" | "cancelled" | "other" | "__unknown__";
    unpaid: boolean;
    rosterNotice: string | null;
    feeNotice: string | null;
    paidNotice?: string | null;
    match: "linked" | "missing" | "review" | "__unknown__";
  }[];
}
export function listHomepageOrders(): Promise<ListHomepageOrdersOutput> {
  return api.get<ListHomepageOrdersOutput>(`/api/public/mobile-homepage-orders`).then((data) => _knownEnums(data, {"props":{"orders":{"items":{"props":{"group":{"enum":["lodging","nonlodging","cancelled","other"]},"match":{"enum":["linked","missing","review"]}}}}}}) as ListHomepageOrdersOutput);
}

export interface ListLodgingsOutput {
  rooms: {
    id: string;
    name: string;
    building: string;
    floor: string | null;
    gender: string | null;
    capacity: number;
    occupied: number;
    churches: {
      churchId: string;
      churchName: string;
      count: number;
    }[];
  }[];
  unassigned: {
    churchId: string;
    churchName: string;
    gender: "M" | "F" | "__unknown__";
    count: number;
  }[];
  simulation?: {
    seasonId: string;
    seasonName: string;
    rooms: {
      id: string;
      name: string;
      building: string;
      floor: string | null;
      gender: string | null;
      capacity: number;
      active: boolean;
      sort_order: number;
      note: string | null;
      occupied: number;
      churches: {
        churchId: string;
        churchName: string;
        count: number;
      }[];
    }[];
    groups: {
      churchId: string;
      churchName: string;
      gender: ("M" | "F" | "__unknown__") | null;
      count: number;
    }[];
    actualUnassigned: {
      churchId: string;
      churchName: string;
      gender: ("M" | "F" | "__unknown__") | null;
      count: number;
    }[];
    actualAssigned: {
      M: number;
      F: number;
      unknown: number;
    };
    nonLodging: number;
    genderPlan?: {
      rooms: {
        id: string;
        name: string;
        building: string | null;
        floor: string | null;
        capacity: number;
        active: boolean;
        gender: string | null;
        occupiedMale: number;
        occupiedFemale: number;
        occupiedUnknown: number;
      }[];
      applyAvailable: boolean;
    };
    homepage?: {
      orderCount: number;
      lodging: number;
      unclassified: number;
      confirmedMale: number;
      confirmedFemale: number;
      confirmedUnknown: number;
    };
  };
}
export function listLodgings(): Promise<ListLodgingsOutput> {
  return api.get<ListLodgingsOutput>(`/api/public/mobile-lodgings`).then((data) => _knownEnums(data, {"props":{"unassigned":{"items":{"props":{"gender":{"enum":["M","F"]}}}},"simulation":{"props":{"groups":{"items":{"props":{"gender":{"anyOf":{"string":{"enum":["M","F"]}}}}}},"actualUnassigned":{"items":{"props":{"gender":{"anyOf":{"string":{"enum":["M","F"]}}}}}}}}}}) as ListLodgingsOutput);
}

export interface ListNotificationHistoryInput {
  seasonId?: string;
  type?: "all" | "registration_confirmed" | "roster_reminder" | "checkin_notice" | "fee_reminder" | "fee_paid";
  source?: "all" | "web" | "mobile" | "unknown";
  cursor?: string;
}
export interface ListNotificationHistoryOutput {
  items: {
    id: string;
    type: "registration_confirmed" | "roster_reminder" | "checkin_notice" | "fee_reminder" | "fee_paid" | "__unknown__";
    source: "web" | "mobile" | "unknown" | "__unknown__";
    occurredAt: string;
    churchName: string | null;
    recipientMasked: string | null;
    managerName?: string | null;
    recipientPhone?: string | null;
    status: "accepted" | "delivered" | "failed" | "unknown" | "__unknown__";
  }[];
  nextCursor: string | null;
  checkinAvailability: "available" | "not_started" | "unconfigured" | "unavailable" | "__unknown__";
  recipientLookupPartial?: boolean;
  recipientLookupIssue?: "access" | "service" | "no_match" | "__unknown__";
}
export function listNotificationHistory(input: ListNotificationHistoryInput = {}): Promise<ListNotificationHistoryOutput> {
  return api.get<ListNotificationHistoryOutput>(`/api/public/mobile-notification-history` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"items":{"items":{"props":{"type":{"enum":["registration_confirmed","roster_reminder","checkin_notice","fee_reminder","fee_paid"]},"source":{"enum":["web","mobile","unknown"]},"status":{"enum":["accepted","delivered","failed","unknown"]}}}},"checkinAvailability":{"enum":["available","not_started","unconfigured","unavailable"]},"recipientLookupIssue":{"enum":["access","service","no_match"]}}}) as ListNotificationHistoryOutput);
}

export interface ListOnsiteChurchesOutput {
  churches: {
    id: string;
    name: string;
    createdAt: string;
    total: number;
    lodging: number;
    unassigned: number;
    paidTransfer: boolean;
    paidCash: boolean;
  }[];
}
export function listOnsiteChurches(): Promise<ListOnsiteChurchesOutput> {
  return api.get<ListOnsiteChurchesOutput>(`/api/public/mobile-onsite`);
}

export interface ListPlacesOutput {
  places: {
    id: string;
    name: string;
    purpose: string | null;
    note: string | null;
  }[];
}
export function listPlaces(): Promise<ListPlacesOutput> {
  return api.get<ListPlacesOutput>(`/api/public/mobile-places`);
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
    linked: boolean;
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

export interface PreviewHomepageNoticeInput {
  seasonId: string;
  kind: "roster" | "fee" | "paid";
  includeSent: boolean;
  /**
   * @minItems 1
   * @maxItems 5000
   */
  orderNos?: string[];
}
export interface PreviewHomepageNoticeOutput {
  version: string;
  templateReady: boolean;
  resendCount: number;
  recipients: {
    church: string;
    manager: string;
    phone: string;
    amount: number | null;
    review: boolean;
    quantity?: number;
  }[];
  excluded: {
    church: string;
    reason: string;
  }[];
}
export function previewHomepageNotice(input: PreviewHomepageNoticeInput): Promise<PreviewHomepageNoticeOutput> {
  return api.post<PreviewHomepageNoticeOutput>(`/api/public/mobile-homepage-orders`, input);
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

export interface SaveChurchRosterInput {
  churchId: string;
  /**
   * @maxItems 2000
   */
  updates: {
    name: string;
    phone: string;
    category:
      | "male_student"
      | "male_adult"
      | "female_student"
      | "female_adult"
      | "male_infant"
      | "male_elementary"
      | "female_infant"
      | "female_elementary"
      | "male_child"
      | "female_child";
    lodgingType: "church" | "external" | "none";
    note: string;
    id: string;
  }[];
  /**
   * @maxItems 2000
   */
  removes: string[];
  /**
   * @maxItems 500
   */
  adds: {
    name: string;
    phone: string;
    category:
      | "male_student"
      | "male_adult"
      | "female_student"
      | "female_adult"
      | "male_infant"
      | "male_elementary"
      | "female_infant"
      | "female_elementary"
      | "male_child"
      | "female_child";
    lodgingType: "church" | "external" | "none";
    note: string;
  }[];
}
export interface SaveChurchRosterOutput {
  updated: number;
  removed: number;
  added: number;
  historyLogged: boolean;
}
export function saveChurchRoster(input: SaveChurchRosterInput): Promise<SaveChurchRosterOutput> {
  return api.post<SaveChurchRosterOutput>(`/api/public/mobile-church-roster`, input);
}

export interface SearchAttendeesInput {
  query: string;
}
export interface SearchAttendeesOutput {
  churchIds: string[];
}
export function searchAttendees(input: SearchAttendeesInput): Promise<SearchAttendeesOutput> {
  return api.post<SearchAttendeesOutput>(`/api/public/mobile-churches`, input);
}

export interface SendHomepageNoticeInput {
  seasonId: string;
  kind: "roster" | "fee" | "paid";
  includeSent: boolean;
  /**
   * @minItems 1
   * @maxItems 5000
   */
  orderNos?: string[];
  version: string;
}
export interface SendHomepageNoticeOutput {
  sent: number;
  failed: number;
}
export function sendHomepageNotice(input: SendHomepageNoticeInput): Promise<SendHomepageNoticeOutput> {
  return api.put<SendHomepageNoticeOutput>(`/api/public/mobile-homepage-orders`, input);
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

export interface SetChurchPaymentInput {
  churchId: string;
  paidTransfer?: boolean;
  paidCash?: boolean;
}
export interface SetChurchPaymentOutput {
  amount: number;
  paidTransfer: boolean;
  paidCash: boolean;
}
export function setChurchPayment(input: SetChurchPaymentInput): Promise<SetChurchPaymentOutput> {
  return api.patch<SetChurchPaymentOutput>(`/api/public/mobile-church-payment`, input);
}

export interface SetIntakeDefaultInput {
  value: "pre" | "onsite";
  seasonId?: string;
}
export interface SetIntakeDefaultOutput {
  intakeDefault: "pre" | "onsite" | "__unknown__";
}
export function setIntakeDefault(input: SetIntakeDefaultInput): Promise<SetIntakeDefaultOutput> {
  return api.post<SetIntakeDefaultOutput>(`/api/public/mobile-session`, input).then((data) => _knownEnums(data, {"props":{"intakeDefault":{"enum":["pre","onsite"]}}}) as SetIntakeDefaultOutput);
}

export interface SetOrderContactInput {
  seasonId: string;
  orderNo: string;
  phone: string;
  name: string;
  reset: boolean;
}
export interface SetOrderContactOutput {
  ok: boolean;
}
export function setOrderContact(input: SetOrderContactInput): Promise<SetOrderContactOutput> {
  return api.put<SetOrderContactOutput>(`/api/public/mobile-order-tools`, input);
}

export interface SetOrderLinkInput {
  seasonId: string;
  orderNo: string;
  registrationId: string | null;
}
export interface SetOrderLinkOutput {
  ok: boolean;
}
export function setOrderLink(input: SetOrderLinkInput): Promise<SetOrderLinkOutput> {
  return api.patch<SetOrderLinkOutput>(`/api/public/mobile-order-tools`, input);
}

export interface SetPreRegistrationPaidInput {
  id: string;
  paid: boolean;
}
export interface SetPreRegistrationPaidOutput {
  paid: boolean;
}
export function setPreRegistrationPaid(input: SetPreRegistrationPaidInput): Promise<SetPreRegistrationPaidOutput> {
  return api.patch<SetPreRegistrationPaidOutput>(`/api/public/mobile-pre-registration-paid`, input);
}

export interface SyncHomepageOrdersInput {
  seasonId: string;
  onlyIfStale: boolean;
}
export interface SyncHomepageOrdersOutput {
  busy: boolean;
  message: string;
}
export function syncHomepageOrders(input: SyncHomepageOrdersInput): Promise<SyncHomepageOrdersOutput> {
  return api.patch<SyncHomepageOrdersOutput>(`/api/public/mobile-homepage-orders`, input);
}

export interface UnassignLodgingInput {
  lodgingId: string;
  churchId: string;
}
export interface UnassignLodgingOutput {
  released: number;
}
export function unassignLodging(input: UnassignLodgingInput): Promise<UnassignLodgingOutput> {
  return api.patch<UnassignLodgingOutput>(`/api/public/mobile-lodgings`, input);
}

export interface UpdateBathCouponInput {
  id: string;
  paidTransfer?: boolean;
  paidCash?: boolean;
}
export interface UpdateBathCouponOutput {
  id: string;
  name: string;
  qty: number;
  amount: number;
  weekday: string | null;
  paidTransfer: boolean;
  paidCash: boolean;
  createdAt: string;
}
export function updateBathCoupon(input: UpdateBathCouponInput): Promise<UpdateBathCouponOutput> {
  return api.patch<UpdateBathCouponOutput>(`/api/public/mobile-bath-coupons`, input);
}

export interface UpdatePlaceInput {
  id: string;
  purpose: string;
  note: string;
}
export interface UpdatePlaceOutput {
  id: string;
  name: string;
  purpose: string | null;
  note: string | null;
}
export function updatePlace(input: UpdatePlaceInput): Promise<UpdatePlaceOutput> {
  return api.patch<UpdatePlaceOutput>(`/api/public/mobile-places`, input);
}

export interface UpdatePreRegistrationContactInput {
  id: string;
  churchName: string;
  denomination: string;
  managerName: string;
  managerPhone: string;
}
export interface UpdatePreRegistrationContactOutput {
  changed: boolean;
  churchUpdated: boolean;
  churchNote: string | null;
}
export function updatePreRegistrationContact(input: UpdatePreRegistrationContactInput): Promise<UpdatePreRegistrationContactOutput> {
  const { id, ...rest } = input;
  return api.patch<UpdatePreRegistrationContactOutput>(`/api/public/mobile-pre-registrations/${encodeURIComponent(String(id))}`, rest);
}
