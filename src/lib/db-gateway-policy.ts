import type { DbGatewayRequest } from "./db-gateway.functions";

type Table = DbGatewayRequest["table"];
type Role = "admin" | "staff" | "user";
type Write = Exclude<DbGatewayRequest["action"], "select">;

// Freeze '*' at the currently reviewed columns. A new DB column is private by default.
const columns: Record<Table, string> = {
  people: "id age_group church_id created_at gender lodging lodging_id name note pre_registration_id",
  churches:
    "id actual_count checked_in_at contact_name created_at denomination is_checked_in memo name phone primary_pre_registration_id season_id source",
  church_payments: "id amount cash_at church_id created_at paid_cash paid_transfer season_id transfer_at updated_at",
  bath_coupons: "id amount cash_at created_at name paid_cash paid_transfer qty season_id transfer_at weekday",
  seasons: "id created_at end_date is_active name start_date",
  app_settings:
    "season_id apply_block_message apply_blocked apply_form_notices bath_unit_price category_fees created_at dashboard_section_order lodging_manual_order mobile_intake_default nav_menu_hidden nav_menu_order ocr_enabled pre_reg_fee segue_fee_enabled segue_member_fee settings_card_order",
  lodgings: "id active building capacity created_at floor gender name note season_id sort_order",
  places: "id created_at name note purpose season_id",
  receipt_layout: "id layout updated_at",
  segue_merge_log: "id from_church_id moved_at person_id season_id to_church_id",
  duplicate_dismissals: "id church_a_id church_b_id created_at note season_id",
};

type Rules = Partial<Record<Table, Partial<Record<Write, string>>>>;
const shared: Rules = {
  people: {
    insert: "church_id name gender age_group lodging note pre_registration_id",
    update: "name gender age_group lodging note lodging_id church_id",
    delete: "",
  },
  churches: {
    insert: "season_id name denomination contact_name phone source is_checked_in checked_in_at actual_count",
    update: "name denomination contact_name phone memo is_checked_in checked_in_at actual_count",
    delete: "",
  },
  church_payments: {
    insert: "season_id church_id paid_transfer transfer_at paid_cash cash_at amount",
    update: "paid_transfer transfer_at paid_cash cash_at amount updated_at",
  },
  bath_coupons: {
    insert: "season_id name qty amount weekday",
    update: "name qty amount weekday paid_transfer transfer_at paid_cash cash_at",
    delete: "",
  },
  segue_merge_log: { insert: "season_id person_id from_church_id to_church_id", delete: "" },
  duplicate_dismissals: { insert: "season_id church_a_id church_b_id note", delete: "" },
  lodgings: { update: "sort_order" },
  places: { update: "purpose note" },
  app_settings: { upsert: "season_id lodging_manual_order" },
};
const administrator: Rules = {
  ...shared,
  seasons: { insert: "name start_date end_date is_active", update: "name start_date end_date is_active" },
  app_settings: {
    insert: "season_id bath_unit_price",
    upsert:
      "season_id lodging_manual_order mobile_intake_default bath_unit_price pre_reg_fee segue_member_fee segue_fee_enabled category_fees ocr_enabled nav_menu_order nav_menu_hidden dashboard_section_order settings_card_order",
  },
  receipt_layout: { upsert: "id layout updated_at" },
  lodgings: {
    insert: "season_id name building floor capacity gender active note sort_order",
    update: "name building floor capacity gender active note sort_order",
    delete: "",
  },
  places: { insert: "season_id name purpose note", update: "name purpose note", delete: "" },
};

function deny(): never {
  throw new Error("이 작업에 필요한 권한이 없거나 허용되지 않은 항목입니다.");
}

// Role comes only from verify_password, never the client. Mobile onsite and QR
// operations keep their dedicated role-checked endpoints, not generic user writes.
export function authorizeGateway(role: Role, req: DbGatewayRequest): string {
  const { table, action, filters, order, onConflict } = req;
  if (
    role === "user" &&
    (action !== "select" ||
      ["bath_coupons", "places", "segue_merge_log", "duplicate_dismissals", "receipt_layout"].includes(table))
  )
    deny();
  const allowed = columns[table].split(" ");
  const requested = req.selectCols?.trim();
  const fields = !requested || requested === "*" ? allowed : requested.split(",").map((c) => c.trim());
  if (fields.some((c) => !allowed.includes(c)) || order.some((o) => !allowed.includes(o.col))) deny();
  for (const f of filters) {
    if (!allowed.includes(f.col)) deny();
    if (f.op === "not" && !(f.val === "is" && f.val2 === null)) deny();
    if (f.op === "in" && !Array.isArray(f.val)) deny();
  }
  if (onConflict !== undefined && !(action === "upsert" && table === "app_settings" && onConflict === "season_id"))
    deny();
  if (action === "select") return fields.join(",");
  const spec = (role === "admin" ? administrator : shared)[table]?.[action];
  if (spec === undefined) deny();
  if (action === "delete" || action === "update") {
    // Only the selectors used by the application may target writes.
    if (filters.length !== 1) deny();
    const f = filters[0];
    const byId = f.col === "id" && f.op === "eq";
    const byPeople =
      table === "people" &&
      ((f.col === "id" && f.op === "in") ||
        (f.op === "eq" && f.col === (action === "delete" ? "church_id" : "lodging_id")));
    const replaceRooms =
      role === "admin" &&
      action === "delete" &&
      ["lodgings", "places"].includes(table) &&
      f.col === "season_id" &&
      f.op === "eq";
    const deactivate =
      table === "seasons" &&
      f.col === "id" &&
      f.op === "neq" &&
      req.values?.is_active === false &&
      Object.keys(req.values).length === 1;
    if (!byId && !byPeople && !replaceRooms && !deactivate) deny();
    const ids = f.op === "in" ? f.val : [f.val];
    if (!ids.length || ids.some((v: unknown) => typeof v !== "string" || !v.trim())) deny();
  } else if (filters.length) deny();
  if (action !== "delete") {
    const rows = Array.isArray(req.values) ? req.values : [req.values];
    if (!rows.length || (action === "update" && Array.isArray(req.values))) deny();
    for (const row of rows) {
      if (!row || typeof row !== "object" || Array.isArray(row)) deny();
      const keys = Object.keys(row);
      if (!keys.length || keys.some((k) => !spec.split(" ").includes(k))) deny();
      if (table === "app_settings") {
        if (typeof row.season_id !== "string" || !row.season_id.trim() || keys.length < 2) deny();
        if (role === "staff" && typeof row.lodging_manual_order !== "boolean") deny();
      }
      if (table === "receipt_layout" && row.id !== 1) deny();
    }
  }
  return fields.join(",");
}
