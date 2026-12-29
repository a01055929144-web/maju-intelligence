import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const { Client } = pg;

const requiredColumns = {
  store_orders: ["id", "company_id", "customer_id", "delivery_date", "status", "known_total", "taxable_supply", "exempt_supply", "tax_amount", "has_market_price", "request_memo", "submitted_at", "updated_at", "revision", "ordered_by_member_id", "store_account_id"],
  store_order_lines: ["product_name", "specification", "sales_unit", "quantity", "unit_price", "supply_amount", "tax_amount", "total_amount", "is_market_price", "promotion_id"],
  normalized_customers: ["id", "company_id", "customer_name", "address", "delivery_base_address", "delivery_address_detail"],
  store_accounts: ["id", "company_id", "customer_review_status"],
  store_account_members: ["id", "company_id", "role"],
  app_users: ["id", "name"],
};

// These reads have an explicit legacy path in app/api/orders/route.ts.
const optionalColumns = {
  store_orders: ["delivery_customer_name_snapshot", "delivery_address_snapshot", "delivery_address_detail_snapshot", "delivery_recipient_phone_snapshot", "delivery_loading_position_snapshot"],
  store_profiles: ["access_password_updated_at"],
};

function contract(env) {
  const ordering = env.STORE_ORDERING_ENABLED === "true";
  const erpDocuments = env.ERP_ORDER_DOCUMENTS === "true" && hasIds(env.ERP_ORDER_DOCUMENTS_COMPANY_IDS);
  const receiptDraft = hasIds(env.FEATURE_ORDER_RECEIPT_DRAFT_COMPANY_IDS);
  return {
    requiredColumns,
    optionalColumns,
    requiredFunctions: [
      ...(ordering ? [
        "public.place_store_order(text,date,jsonb,uuid,uuid,integer,text)",
        "public.place_store_member_order(text,date,jsonb,uuid,uuid,integer,text,uuid,uuid,uuid)",
        "public.place_store_catalog_order_v1(text,date,jsonb,uuid,uuid,integer,text)",
        "public.place_store_catalog_member_order_v1(text,date,jsonb,uuid,uuid,integer,text,uuid,uuid,uuid)",
      ] : []),
      ...(erpDocuments ? [
        "public.confirm_order_sale_document(uuid,uuid,uuid,text)",
        "public.revise_order_sale_document(uuid,uuid,integer,uuid,text,text)",
      ] : []),
      ...(receiptDraft ? ["public.receive_store_order_with_sale_document(uuid,uuid,integer,uuid,text)"] : []),
    ],
    activeFlags: { ordering, erpDocuments, receiptDraft },
  };
}

function compare(expected, actualColumns, actualFunctions) {
  const missingRequired = columnIds(expected.requiredColumns).filter((id) => !actualColumns.has(id));
  const missingOptional = columnIds(expected.optionalColumns).filter((id) => !actualColumns.has(id));
  const missingFunctions = expected.requiredFunctions.filter((signature) => !actualFunctions.has(signature));
  return { missingRequired, missingOptional, missingFunctions };
}

function columnIds(tables) {
  return Object.entries(tables).flatMap(([table, columns]) => columns.map((column) => `public.${table}.${column}`));
}

function hasIds(value = "") {
  return value.split(",").some((id) => id.trim());
}

function readEnv() {
  const files = [".env.production.local", ".env.local", ".env"].map((file) => path.join(process.cwd(), file));
  return { ...files.reduce((values, file) => ({ ...values, ...readEnvFile(file) }), {}), ...process.env };
}

function readEnvFile(file) {
  if (!fs.existsSync(file)) return {};
  return Object.fromEntries(fs.readFileSync(file, "utf8").split(/\r?\n/)
    .map((line) => line.trim()).filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => { const [key, ...rest] = line.split("="); return [key, rest.join("=").replace(/^"|"$/g, "")]; }));
}

async function readProductionSchema(client, expected) {
  const tables = [...new Set([...Object.keys(expected.requiredColumns), ...Object.keys(expected.optionalColumns)])];
  const columns = await client.query(
    "select table_name, column_name from information_schema.columns where table_schema='public' and table_name=any($1::text[])",
    [tables],
  );
  const functions = expected.requiredFunctions.length ? await client.query(
    "select signature, to_regprocedure(signature) is not null as present from unnest($1::text[]) signature",
    [expected.requiredFunctions],
  ) : { rows: [] };
  return {
    columns: new Set(columns.rows.map((row) => `public.${row.table_name}.${row.column_name}`)),
    functions: new Set(functions.rows.filter((row) => row.present).map((row) => row.signature)),
  };
}

function selfTest() {
  const expected = contract({ STORE_ORDERING_ENABLED: "true" });
  const columns = new Set(columnIds(expected.requiredColumns));
  const functions = new Set(expected.requiredFunctions);
  let result = compare(expected, columns, functions);
  assert.equal(result.missingRequired.length, 0);
  assert.deepEqual(result.missingOptional, columnIds(optionalColumns));
  columns.delete("public.store_orders.status");
  functions.delete(expected.requiredFunctions[0]);
  result = compare(expected, columns, functions);
  assert.deepEqual(result.missingRequired, ["public.store_orders.status"]);
  assert.deepEqual(result.missingFunctions, [expected.requiredFunctions[0]]);
  console.log("PASS production schema preflight self-test");
}

if (process.argv.includes("--self-test")) {
  selfTest();
} else {
  const env = readEnv();
  const connectionString = env.POSTGRES_URL_NON_POOLING || env.POSTGRES_URL;
  if (!connectionString) throw new Error("POSTGRES_URL_NON_POOLING 또는 POSTGRES_URL이 필요합니다.");
  const expected = contract(env);
  const client = new Client({ connectionString, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    await client.query("begin read only");
    await client.query("set local statement_timeout = '10s'");
    const actual = await readProductionSchema(client, expected);
    const result = compare(expected, actual.columns, actual.functions);
    console.log(`필수 열 ${columnIds(expected.requiredColumns).length - result.missingRequired.length}/${columnIds(expected.requiredColumns).length}, 필수 함수 ${expected.requiredFunctions.length - result.missingFunctions.length}/${expected.requiredFunctions.length}`);
    console.log(`활성 경로: ${Object.entries(expected.activeFlags).filter(([, active]) => active).map(([name]) => name).join(", ") || "조회 전용"}`);
    if (result.missingOptional.length) console.warn(`선택 의존성 누락(호환 경로 사용): ${result.missingOptional.join(", ")}`);
    if (result.missingRequired.length || result.missingFunctions.length) {
      console.error(`필수 의존성 누락: ${[...result.missingRequired, ...result.missingFunctions].join(", ")}`);
      process.exitCode = 1;
    } else {
      console.log("PASS production schema preflight (read only)");
    }
    await client.query("rollback");
  } finally {
    await client.end();
  }
}
