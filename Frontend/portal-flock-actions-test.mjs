// ============================================================
//  گارد «ویرایش/حذف گله و دوره» — موج ۱۴.۶
// ------------------------------------------------------------
//  چه چیزی را قفل می‌کند؟
//   ۱) دو نوع تازه (`flock_update`/`flock_delete`) در کلاینت و سرور
//      یکی‌اند، در گروه/پنل «تعریف گله» هستند و بی‌درنگ‌اند.
//   ۲) فرم گله: اولین فیلد `flock_id` با `filter: "all"` و اجباری است
//      (تا با `data-farm-flock` پیش‌پر شود).
//   ۳) ردیف دوره چهار اکشن و سرآکاردئون گله دو اکشن دارد و سیم‌کشی
//      `data-farm-flock` در `bindFarmActionButtons` هست.
//   ۴) سرور: مالکیت گله روی `customer_id` + قفل ردیف، و cascade حذف
//      **به ترتیب فرزند → والد** (هفته → پایان دوره → کشتار → نشان →
//      دوره → گله) تا FK نشکند.
//   ۵) تغییر تاریخ جوجه‌ریزی بدون هفته مجاز است و با هفته ⇒
//      `flock_has_weeks`.
//
//  اجرا:  npm run test:portal:flock-actions      (در پوشهٔ Frontend)
// ============================================================
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const here = import.meta.dirname;
const ROOT = path.join(here, "..");

const results = [];
const check = (name, ok, extra = "") => {
  results.push(Boolean(ok));
  console.log(`${ok ? "PASS" : "FAIL"} - ${name}${extra ? " :: " + extra : ""}`);
};

const read = (rel) => {
  try {
    return fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/^\uFEFF/, "");
  } catch {
    return "";
  }
};

const farmRules = await import("./src/features/portal/portal.farm.rules.js");
const serverRules = require("../Backend/services/portalRequestRules.js");

const FLOCK_WRITE = read("Backend/services/farm/flockWrite.js");
const SERVICE = read("Backend/services/portalRequestService.js");
const VIEWS = read("Frontend/src/features/portal/portal.views.js");
const FARM = read("Frontend/src/features/portal/portal.farm.js");
const RENDERER = read("Frontend/src/features/portal/portal.farm.renderer.js");
const LOGS_RENDERER = read(
  "Frontend/src/features/portal-requests/portal-requests.renderer.js",
);

const FLOCK_TYPES = ["flock_update", "flock_delete"];


// --------------------------------------------
// ۱) نوع‌ها: کلاینت = سرور، گروه/پنل درست، بی‌درنگ
// --------------------------------------------
check(
  "۱۴.۶ · دو نوع گله در کلاینت و سرور یکی‌اند (۲۱ نوع)",
  FLOCK_TYPES.every(
    (type) =>
      farmRules.FARM_TYPE_KEYS.includes(type) &&
      serverRules.REQUEST_TYPE_KEYS.includes(type),
  ) &&
    farmRules.FARM_TYPE_KEYS.length === 21 &&
    serverRules.REQUEST_TYPE_KEYS.length === 21,
);

check(
  "۱۴.۶ · گروه «دوره» و پنل «تعریف گله» + ثبت بی‌درنگ",
  FLOCK_TYPES.every(
    (type) =>
      farmRules.farmTypeAllowedInPanel(type, "placements") === true &&
      serverRules.groupOf(type) === "placement" &&
      serverRules.isDirectType(type) === true,
  ) &&
    serverRules.DESTRUCTIVE_TYPES.includes("flock_delete") &&
    farmRules.FARM_DESTRUCTIVE_TYPES.includes("flock_delete"),
);

check(
  "۱۴.۶ · فهرست سفید payload کلاینت زیرمجموعهٔ سرور است",
  FLOCK_TYPES.every((type) => {
    const client = farmRules.FARM_PAYLOAD_KEYS[type] || [];
    const server = serverRules.ALLOWED_PAYLOAD_KEYS[type] || [];
    return client.length > 0 && client.every((key) => server.includes(key));
  }) &&
    (serverRules.ALLOWED_PAYLOAD_KEYS.flock_delete || []).includes("flock_id") &&
    serverRules.targetFieldOf("flock_update") === "flock_id" &&
    serverRules.targetFieldOf("flock_delete") === "flock_id",
);

// --------------------------------------------
// ۲) اعتبارسنجی سرور
// --------------------------------------------
check(
  "۱۴.۶ · اعتبارسنجی: بدون تغییر / بدون شناسه / تاریخ بد رد می‌شود",
  serverRules.validatePayload("flock_update", { flock_id: 7 }).isValid ===
    false &&
    serverRules.validatePayload("flock_update", { flock_number: 3 })
      .isValid === false &&
    serverRules.validatePayload("flock_update", {
      flock_id: 7,
      flock_number: 3,
    }).isValid === true &&
    serverRules.validatePayload("flock_update", {
      flock_id: 7,
      placement_date: "1404/01/01",
    }).isValid === false &&
    serverRules.validatePayload("flock_delete", {}).isValid === false &&
    serverRules.validatePayload("flock_delete", { flock_id: 7 }).isValid ===
      true,
);

// --------------------------------------------
// ۳) فرم گله: فیلد اول flock_id با filter:"all"
// --------------------------------------------
const updateSpec = farmRules.FARM_FORM_SPEC.flock_update || [];
const deleteSpec = farmRules.FARM_FORM_SPEC.flock_delete || [];

check(
  "۱۴.۶ · فرم گله: انتخاب گله (همهٔ گله‌ها) اولین و اجباری است",
  updateSpec[0]?.key === "flock_id" &&
    updateSpec[0]?.filter === "all" &&
    updateSpec[0]?.required === true &&
    deleteSpec[0]?.key === "flock_id" &&
    deleteSpec[0]?.filter === "all" &&
    ["flock_number", "placement_date", "notes"].every((key) =>
      updateSpec.some((field) => field.key === key),
    ) &&
    // رندر انتخاب گله به filter احترام می‌گذارد
    /field\.filter/.test(RENDERER) &&
    /\(پایان‌یافته\)/.test(RENDERER),
);

// --------------------------------------------
// ۴) UI: اکشن‌ها و سیم‌کشی
// --------------------------------------------
check(
  "۱۴.۶ · ردیف دوره: ویرایش/پایان/فعال‌سازی/حذف + اکشن گله",
  /placement_update/.test(VIEWS) &&
    /placement_delete/.test(VIEWS) &&
    /placement_activate/.test(VIEWS) &&
    /placement_deactivate/.test(VIEWS) &&
    /flockGroupActions/.test(VIEWS) &&
    /data-farm-flock/.test(VIEWS) &&
    /canWrite: this\.unitsCanWrite\(\)/.test(VIEWS),
);

check(
  "۱۴.۶ · پیش‌پرکردن فرم گله از options.flocks",
  /type === "flock_update" \|\| type === "flock_delete"/.test(FARM) &&
    /flock\.notes/.test(FARM) &&
    /"flock_update"/.test(FARM),
);

check(
  "۱۴.۶ · لاگ کارشناس: برچسب و حذفی‌بودن گله",
  /flock_update: "ویرایش گله"/.test(LOGS_RENDERER) &&
    /flock_delete: "حذف گله"/.test(LOGS_RENDERER),
);

// --------------------------------------------
// ۵) سرور: مالکیت + cascade به ترتیب
// --------------------------------------------
const order = [
  "WeeklyDisease.destroy",
  "WeeklyVaccine.destroy",
  "WeeklyMedicine.destroy",
  "WeeklyFeed.destroy",
  "WeeklySuggestion.destroy",
  "WeeklyManagement.destroy",
  "FlockCompletionHall.destroy",
  "FlockCompletion.destroy",
  "CropTest.destroy",
  "Bookmark.destroy",
  "ChickPlacement.destroy",
  "flock.destroy({ transaction })",
].map((token) => FLOCK_WRITE.indexOf(token));

check(
  "۱۴.۶ · حذف گله: همهٔ وابستگی‌ها با ترتیب فرزند → والد",
  order.every((idx) => idx > -1) &&
    order.every((idx, i) => i === 0 || idx > order[i - 1]),
  `indexes=${order.join(",")}`,
);

check(
  "۱۴.۶ · مالکیت گله در همان تراکنش (customer_id + قفل ردیف)",
  /const requireOwnedFlock = async/.test(SERVICE) &&
    /where: \{ id: flockId, customer_id: customerId \}/.test(SERVICE) &&
    /lock: transaction\.LOCK\.UPDATE/.test(SERVICE) &&
    /flockWrite\.updateFlockGroup\(/.test(SERVICE) &&
    /flockWrite\.deleteFlockGroup\(/.test(SERVICE) &&
    // هیچ‌جا customer_id/unit_id از payload خوانده نمی‌شود
    !/payload\.(customer_id|unit_id)/.test(FLOCK_WRITE),
);

check(
  "۱۴.۶ · تاریخ گله فقط بدون هفته (flock_has_weeks) و یکتایی شماره",
  /weeksCountOf\(flock\.id, transaction\)/.test(FLOCK_WRITE) &&
    /flock_has_weeks/.test(FLOCK_WRITE) &&
    /flock_number_taken/.test(FLOCK_WRITE) &&
    /ChickPlacement\.update\(placementPatch/.test(FLOCK_WRITE),
);

// --------------------------------------------
// خروجی
// --------------------------------------------
const failed = results.filter((ok) => !ok).length;
console.log(
  `\n${failed === 0 ? "PASS" : "FAIL"} — ${results.length - failed}/${results.length} بررسی موفق`,
);
process.exit(failed === 0 ? 0 : 1);
