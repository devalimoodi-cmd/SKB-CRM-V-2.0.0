// ============================================================
//  گارد «ثبت بی‌درنگ + فرم‌های خودکار» — موج ۱۴.۲
// ------------------------------------------------------------
//  چه چیزی را قفل می‌کند؟
//   ۱) سن/تاریخ هفته در کلاینت **همان فرمول سرور** است
//      (services/farm/weekSchedule.js) — نه یک نسخهٔ دوم.
//   ۲) نام/شمارهٔ سالن در فرم بسته است و به payload نمی‌رود.
//   ۳) دو فیلد دان «جفت» علامت‌گذاری شده‌اند (پر کردن یکی، دیگری را
//      می‌سازد) و سن گله read-only است.
//   ۴) انتخاب سالن/گله بعد از رندر دوباره پاک نمی‌شود (`selected`).
//   ۵) خط زمانی گلهٔ بسته + آلارم ۱۰ هفته در رندر وجود دارد.
//   ۶) «لاگ ثبت مشتریان» (مسیر/کلید/پنل) سر جایش است و فقط خواندنی.
//
//  اجرا:  npm run test:portal:wave142      (در پوشهٔ Frontend)
// ============================================================
import fs from "node:fs";
import path from "node:path";

import {
  FARM_FORM_SPEC,
  farmPayload,
  farmPayloadKeysOf,
} from "./src/features/portal/portal.farm.rules.js";
import { weekPlanFor } from "./src/features/portal/portal.farm.weeks.js";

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

// ============================================================
// ۱) فرمول سن/تاریخ هفته = فرمول سرور
// ============================================================
const plan1 = weekPlanFor({
  placement: { placement_date: "2026-01-01", chick_age_on_arrival: 1 },
  weeks: [],
  today: "2026-01-20",
});

check(
  "۱۴.۲ · هفتهٔ ۱: start=جوجه‌ریزی، end=+۶ روز، سن=۷ (هم‌فرمول سرور)",
  plan1.week_number === 1 &&
    plan1.week_start_date === "2026-01-01" &&
    plan1.week_end_date === "2026-01-07" &&
    plan1.flock_age_days === 7,
  JSON.stringify(plan1),
);

const plan3 = weekPlanFor({
  placement: { placement_date: "2026-01-01" },
  weeks: [{ week_number: 1 }, { week_number: 2 }],
  today: "2026-01-17",
});

check(
  "۱۴.۲ · هفتهٔ جاری تا امروز بریده می‌شود و سن از پایان هفته می‌آید",
  plan3.week_number === 3 &&
    plan3.week_start_date === "2026-01-15" &&
    plan3.week_end_date === "2026-01-17" &&
    plan3.flock_age_days === 17,
  JSON.stringify(plan3),
);

check(
  "۱۴.۲ · «سن ورود» سن گله را جابه‌جا نمی‌کند (یک فرمول)",
  weekPlanFor({
    placement: { placement_date: "2026-01-01", chick_age_on_arrival: 5 },
    weeks: [],
    today: "2026-01-20",
  }).flock_age_days === 7,
);

// ============================================================
// ۲) سالن: نام/شماره بسته و بیرون از payload
// ============================================================
const hallSpec = FARM_FORM_SPEC.hall_create;
const hallNameField = hallSpec.find((field) => field.key === "hall_name");
const hallNumberField = hallSpec.find((field) => field.key === "hall_number");

check(
  "۱۴.۲ · hall_create: نام و شمارهٔ سالن از نوع static و payload:false",
  Boolean(hallNameField) &&
    hallNameField.type === "static" &&
    hallNameField.payload === false &&
    Boolean(hallNumberField) &&
    hallNumberField.type === "static" &&
    hallNumberField.payload === false,
);

check(
  "۱۴.۲ · hall_create: کلیدهای payload نام/شماره را ندارند",
  !farmPayloadKeysOf("hall_create").includes("hall_name") &&
    !farmPayloadKeysOf("hall_create").includes("hall_number"),
);

check(
  "۱۴.۲ · hall_create: payload حتی با ورودی نام، آن را حذف می‌کند",
  (() => {
    const payload = farmPayload("hall_create", {
      unit_id: 4,
      hall_name: "دلخواه",
      hall_number: "9",
      nominal_capacity: 1000,
    });
    return (
      String(payload.unit_id) === "4" &&
      payload.nominal_capacity === 1000 &&
      !("hall_name" in payload) &&
      !("hall_number" in payload)
    );
  })(),
);

check(
  "۱۴.۲ · hall_update: نام/شماره هم قفل‌اند (قاعدهٔ نام‌گذاری حفظ می‌شود)",
  (() => {
    const nameField = FARM_FORM_SPEC.hall_update.find((f) => f.key === "hall_name");
    const numberField = FARM_FORM_SPEC.hall_update.find(
      (f) => f.key === "hall_number",
    );
    return (
      nameField && nameField.type === "static" && nameField.payload === false &&
      numberField && numberField.type === "static" && numberField.payload === false
    );
  })(),
);

// ============================================================
// ۳) هفته: جفت دان + سن read-only
// ============================================================
const weeklyFields = FARM_FORM_SPEC.weekly_create;
const daily = weeklyFields.find((field) => field.key === "daily_feed_intake");
const weekly = weeklyFields.find((field) => field.key === "weekly_feed_intake");
const age = weeklyFields.find((field) => field.key === "flock_age_days");

check(
  "۱۴.۲ · دو فیلد دان با جفت daily/weekly علامت‌گذاری شده‌اند",
  daily && daily.feedPair === "daily" && weekly && weekly.feedPair === "weekly",
);


// ============================================================
// ۴) نگهبانان منبع: انتخاب سالن/گله، گلهٔ بسته، لاگ
// ============================================================
const RENDERER = read("Frontend/src/features/portal/portal.farm.renderer.js");
const FARMS = read("Frontend/src/features/portal/portal.farm.js");
const WEEKPLAN = read("Frontend/src/features/portal/portal.weekplan.js");
const API_CONST = read("Frontend/src/core/constants/api.const.js");
const LOGS = read("Frontend/src/features/portal-requests/portal-requests.logs.js");
const ADMIN_HTML = read("Frontend/src/pages/admin-panel.html");
const ADMIN_SERVICE = read(
  "Frontend/src/features/admin-panel/admin-panel.service.js",
);

check(
  "۱۴.۲ · groupedOptions مقدار selected را رندر می‌کند (رفع باگ انتخاب سالن)",
  /const groupedOptions = \(/.test(RENDERER) &&
    /selected = ""/.test(RENDERER) &&
    /isSelected \? " selected" : ""/.test(RENDERER),
);

check(
  "۱۴.۲ · فیلد سالن/گله `selected` را پاس می‌دهد و چهار نشانگر بخش دارد",
  /flagKey: flagKeyOf\(activeType\),\s*selected,/.test(RENDERER) &&
    /فیزیکی\$\{mark\(hall\.has_physical\)\}/.test(RENDERER) &&
    /در حال پرورش/.test(RENDERER),
);

check(
  "۱۴.۲ · فرم هفته: جفت دان در رندر و قفل در سنجه",
  /data-farm-feed-pair/.test(RENDERER) &&
    /syncFarmFeedPair\(key\)/.test(FARMS) &&
    /weekly\.readOnly = true/.test(FARMS),
);

check(
  "۱۴.۲ · ثبت بی‌درنگ: پاسخ applied/summary و تازه‌سازی پنل",
  /data\.applied === true/.test(FARMS) &&
    /refreshFarmPanels\(panel\)/.test(FARMS) &&
    /this\.weekPlanOptions = null/.test(FARMS),
);

check(
  "۱۴.۲ · پیش‌نمایش نام/شمارهٔ سالن از سرور در فرم",
  /if \(type === "hall_create"\)/.test(FARMS) &&
    /unit\.next_hall_name/.test(FARMS) &&
    /unit\.next_hall_number/.test(FARMS),
);

check(
  "۱۴.۲ · خط زمانی: گلهٔ بسته بریده می‌شود و آلارم ۱۰ هفته دارد",
  /isEnded/.test(WEEKPLAN) &&
    // ✅ ۱۴.۳ — برش فقط با «پایان واقعی» (realEndOn) انجام می‌شود
    /endDate: group\.isEnded && group\.realEndOn \? group\.capDate : null/.test(
      WEEKPLAN,
    ) &&
    /data-week-flock-ended/.test(WEEKPLAN) &&
    /portal-week-alert--danger/.test(WEEKPLAN) &&
    /canWrite && !group\.isEnded/.test(WEEKPLAN),
);

check(
  "۱۴.۲ · مسیر لاگ در api.const اضافه شده است",
  /LOGS: "\/portal-requests\/logs"/.test(API_CONST),
);

check(
  "۱۴.۲ · ماژول لاگ فقط خواندنی است (هیچ POST/PUT/DELETE)",
  /portalRequestsApi\.logs\(/.test(LOGS) &&
    /portal\.requests\.logs/.test(LOGS) &&
    !/apiService\.(post|put|patch|delete)/.test(LOGS),
);

check(
  "۱۴.۲ · پنل: کارت/فیلترهای لاگ در HTML و راه‌اندازی در سرویس",
  /id="portalLogsCard"/.test(ADMIN_HTML) &&
    /id="portalLogsBody"/.test(ADMIN_HTML) &&
    /id="plogSearchInput"/.test(ADMIN_HTML) &&
    /id="plogAutoFilter"/.test(ADMIN_HTML) &&
    /portal-requests\.logs\.js/.test(ADMIN_SERVICE) &&
    /portalLogsManager\.init\(/.test(ADMIN_SERVICE),
);

check(
  "۱۴.۲ · پنل: صف قدیمی صریحاً «قدیمی» برچسب خورده است",
  /صف درخواست‌های قدیمی/.test(ADMIN_HTML),
);

// ============================================================
// نتیجه
// ============================================================
// ✅ ۱۴.۴ — حذف واحد بدون بازتایپ نام
check(
  "۱۴.۴ · فرم حذف واحد فقط «واحد + توضیح» دارد",
  (() => {
    const spec = FARM_FORM_SPEC.unit_delete || [];
    return (
      spec.map((field) => field.key).join(",") === "unit_id,note" &&
      !farmPayloadKeysOf("unit_delete").includes("confirm_name")
    );
  })(),
);

check(
  "۱۴.۴ · payload حذف واحد حتی با ورودی نام، confirm_name را دور می‌ریزد",
  (() => {
    const payload = farmPayload("unit_delete", {
      unit_id: 4,
      confirm_name: "واحد الف",
      note: "حذف آزمایشی",
    });
    return String(payload.unit_id) === "4" && !("confirm_name" in payload);
  })(),
);

check(
  "۱۴.۴ · سرور: فهرست سفید/اعتبارسنج/اعمال حذف واحد به confirm_name وابسته نیست",
  (() => {
    const rulesSource = read("Backend/services/portalRequestRules.js");
    const serviceSource = read("Backend/services/portalRequestService.js");
    return (
      !/unit_delete: \["unit_id", "confirm_name"/.test(rulesSource) &&
      !/REQUEST_MESSAGES\.confirm_name_required/.test(rulesSource) &&
      !/payload\.confirm_name/.test(serviceSource) &&
      /unit_delete: \["unit_id", "note"\]/.test(rulesSource)
    );
  })(),
);

const passed = results.filter(Boolean).length;
console.log(`\n✅ portal-wave-14-2-test (Frontend): ${passed}/${results.length} بررسی موفق`);
if (passed !== results.length) process.exitCode = 1;

check("۱۴.۲ · سن گله read-only و خودکار است", age && age.readOnly === true);
