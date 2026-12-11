// ============================================================
//  گارد «ویزارد سه‌مرحله‌ای پورتال» — موج ۱۴.۸
// ------------------------------------------------------------
//  چه چیزی را قفل می‌کند؟
//   ۱) ترتیب مراحل: واحد → سالن‌ها → گله (همان سه نوع موجود).
//   ۲) زمینه از پاسخ سرور: unit_id/hall_id از `result_entity_id`.
//   ۳) کلیدهای تکراری در مرحلهٔ بعد پنهان‌اند (unit_id/hall_id/…).
//   ۴) payload هر مرحله بدون تغییر قرارداد سرور (تزریق unit_id/hall_id).
//   ۵) رشته‌های «بعداً/بازگشت/پایان» و استپر/چیپ سالن.
//   ۶) هیچ اندپوینت/کلید/مایگریشن تازه‌ای در سرور اضافه نشده است.
//
//  اجرا:  npm run test:portal:flow      (در پوشهٔ Frontend)
// ============================================================
import fs from "node:fs";
import path from "node:path";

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

const FLOW = await import("./src/features/portal/portal.flow.js");
const RULES = await import("./src/features/portal/portal.farm.rules.js");

const FARM_JS = read("Frontend/src/features/portal/portal.farm.js");
const PANEL = read("Frontend/src/features/portal/portal.farm.renderer.js");
const FLOW_RENDERER = read("Frontend/src/features/portal/portal.flow.renderer.js");
const INLINE_CSS = read("Frontend/src/features/portal/portal.inline.css");
const BACKEND = read("Backend/services/portalRequestService.js");

const specOf = (type) => RULES.farmSpecOf(type);

// ============================================================
// ۱) ترتیب و نوع مراحل
// ============================================================
check(
  "۱۴.۸ · سه مرحله به ترتیب: واحد ← سالن‌ها ← گله (همان سه نوع موجود)",
  FLOW.FLOW_STEPS.map((step) => step.key).join(",") === "unit,halls,flock" &&
    FLOW.FLOW_STEPS.map((step) => step.type).join(",") ===
      "unit_create,hall_create,placement_create" &&
    FLOW.FLOW_LAST_INDEX === 2 &&
    FLOW.isFlowType("unit_create") &&
    FLOW.isFlowType("hall_create") &&
    FLOW.isFlowType("placement_create") &&
    !FLOW.isFlowType("unit_update") &&
    FLOW.flowIndex("hall_create") === 1,
);

check(
  "۱۴.۸ · پیمایش: بعدی/قبلی در بازه می‌ماند و درصد پیشرفت درست است",
  FLOW.flowNextIndex(0) === 1 &&
    FLOW.flowNextIndex(2) === 2 &&
    FLOW.flowPrevIndex(0) === 0 &&
    FLOW.flowPrevIndex(2) === 1 &&
    FLOW.flowProgress(0).label === "1 از 3" &&
    Math.round(FLOW.flowProgress(1).step * 100) === 67 &&
    FLOW.flowStepAt(9) === null,
);

// ============================================================
// ۲) زمینه (context) از پاسخ سرور
// ============================================================
check(
  "۱۴.۸ · مرحلهٔ واحد: unit_id از result_entity_id و نام برای پیام‌ها",
  (() => {
    const ctx = FLOW.flowContextAfter({
      context: FLOW.flowInitialContext(),
      stepKey: "unit",
      entityId: 7,
      values: { unit_name: " مزرعهٔ سبز " },
    });
    const bad = FLOW.flowContextAfter({
      context: FLOW.flowInitialContext(),
      stepKey: "unit",
      entityId: 0,
      values: { unit_name: "x" },
    });
    return (
      ctx.unit_id === 7 &&
      ctx.unit_name === "مزرعهٔ سبز" &&
      ctx.created.units === 1 &&
      bad.unit_id === null
    );
  })(),
);

check(
  "۱۴.۸ · مرحلهٔ سالن: سالن‌ها تجمع می‌کنند (بدون تکرار) و سالن جاری انتخاب می‌شود",
  (() => {
    let ctx = FLOW.flowContextAfter({
      context: FLOW.flowInitialContext(),
      stepKey: "unit",
      entityId: 7,
      values: { unit_name: "الف" },
    });
    ctx = FLOW.flowContextAfter({ context: ctx, stepKey: "halls", entityId: 11 });
    ctx = FLOW.flowContextAfter({ context: ctx, stepKey: "halls", entityId: 12 });
    ctx = FLOW.flowContextAfter({ context: ctx, stepKey: "halls", entityId: 11 });
    const halls = FLOW.flowHallOptions(ctx);
    return (
      ctx.created.halls === 3 &&
      halls.length === 2 &&
      halls.map((hall) => hall.id).join(",") === "11,12" &&
      ctx.hall_id === 11 &&
      FLOW.flowNeedsHallChoice("flock", ctx) === true &&
      FLOW.flowNeedsHallChoice("halls", ctx) === false
    );
  })(),
);

check(
  "۱۴.۸ · انتخاب سالن فقط از سالن‌های همین ویزارد پذیرفته می‌شود",
  (() => {
    const base = {
      ...FLOW.flowInitialContext(),
      unit_id: 7,
      halls: [{ id: 11, name: "سالن A" }],
    };
    const ok = FLOW.flowSelectHall(base, 11);
    const rejected = FLOW.flowSelectHall(base, 99);
    return ok.hall_id === 11 && rejected === base;
  })(),
);

// ============================================================
// ۳) فیلدهای هر مرحله (کلیدهای تکراری پنهان)
// ============================================================
const unitKeys = FLOW.flowFieldsOf("unit", specOf).map((field) => field.key);
const hallKeys = FLOW.flowFieldsOf("halls", specOf).map((field) => field.key);
const flockKeys = FLOW.flowFieldsOf("flock", specOf).map((field) => field.key);

check(
  "۱۴.۸ · مرحلهٔ واحد: فیلدهای پایه کامل (نام/آدرس/تعداد سالن/ظرفیت)",
  ["unit_name", "address", "hall_count", "capacity"].every((key) =>
    unitKeys.includes(key),
  ) &&
    FLOW.flowFieldsOf("unit", specOf).filter((field) => field.required).length >=
      4,
);

check(
  "۱۴.۸ · مرحلهٔ سالن: واحد/نام/شماره پنهان (سرور می‌سازد) و بقیه می‌مانند",
  !hallKeys.includes("unit_id") &&
    !hallKeys.includes("hall_name") &&
    !hallKeys.includes("hall_number") &&
    hallKeys.includes("nominal_capacity") &&
    hallKeys.includes("hall_type_id") &&
    // کلیدهای payload:false هرگز به فرم نمی‌آیند
    FLOW.flowFieldsOf("halls", specOf).every((field) => field.payload !== false),
);

check(
  "۱۴.۸ · مرحلهٔ گله: سالن از چیپ‌ها می‌آید (انتخاب‌گر/گلهٔ موجود پنهان)",
  !flockKeys.includes("unit_id") &&
    !flockKeys.includes("hall_id") &&
    !flockKeys.includes("flock_id") &&
    !flockKeys.includes("start_new_flock") &&
    ["placement_date", "breed_id", "total_chicks_count"].every((key) =>
      flockKeys.includes(key),
    ),
);

// ============================================================
// ۴) اعتبارسنجی و payload
// ============================================================
check(
  "۱۴.۸ · اعتبارسنجی «حداقل‌ها»: فیلد اجباری خالی ⇒ ادامه ممنوع با نام فارسی",
  (() => {
    const fields = FLOW.flowFieldsOf("unit", specOf);
    const empty = FLOW.flowCanAdvance({ values: {}, fields });
    const filled = FLOW.flowCanAdvance({
      values: {
        unit_name: "واحد ۱",
        address: "آدرس",
        hall_count: "2",
        capacity: "10000",
      },
      fields,
    });
    return (
      empty.ok === false &&
      empty.missing.length >= 4 &&
      filled.ok === true &&
      filled.missing.length === 0
    );
  })(),
);

check(
  "۱۴.۸ · payload: unit_id/hall_id فقط از زمینه تزریق می‌شود (قرارداد سرور ثابت)",
  (() => {
    const context = {
      ...FLOW.flowInitialContext(),
      unit_id: 7,
      hall_id: 11,
    };
    const build = (type, values) => ({ ...values, type });
    const unit = FLOW.flowStepPayload({
      stepKey: "unit",
      values: { unit_name: "الف" },
      context,
      buildPayload: build,
    });
    const hall = FLOW.flowStepPayload({
      stepKey: "halls",
      values: { nominal_capacity: 5000 },
      context,
      buildPayload: build,
    });
    const flock = FLOW.flowStepPayload({
      stepKey: "flock",
      values: { total_chicks_count: 9000 },
      context,
      buildPayload: build,
    });
    return (
      unit.unit_id === undefined &&
      hall.unit_id === 7 &&
      hall.type === "hall_create" &&
      flock.unit_id === 7 &&
      flock.hall_id === 11 &&
      flock.type === "placement_create"
    );
  })(),
);

check(
  "۱۴.۸ · متن‌ها: پیام مرحله و خلاصهٔ پایان از زمینه ساخته می‌شوند",
  (() => {
    const ctx = {
      ...FLOW.flowInitialContext(),
      unit_id: 7,
      unit_name: "مزرعهٔ سبز",
      halls: [{ id: 11, name: "سالن A" }],
      created: { units: 1, halls: 1, flocks: 1 },
    };
    return (
      FLOW.flowStepMessage({ stepKey: "unit", context: ctx }).includes("سالن") &&
      FLOW.flowStepMessage({ stepKey: "halls", context: ctx }).includes("سالن A") ===
        false &&
      FLOW.flowFinishSummary(ctx).includes("مزرعهٔ سبز") &&
      FLOW.flowFinishSummary(ctx).includes("1 سالن") &&
      FLOW.flowHasProgress(ctx) === true &&
      FLOW.flowHasProgress(FLOW.flowInitialContext()) === false
    );
  })(),
);

// ============================================================
// ۵) سیم‌کشی UI و «بدون تغییر بک‌اند»
// ============================================================
check(
  "۱۴.۸ · سرویس: شناسه‌ها از result_entity_id و ورود خودکار از «ثبت واحد»",
  /activeFarmSpec\(\) \{/.test(FARM_JS) &&
    /startFarmFlow\(\) \{/.test(FARM_JS) &&
    /applyFarmFlowSuccess\(step, entityId/.test(FARM_JS) &&
    /input\.unit_id = String\(flowContext\.unit_id\)/.test(FARM_JS) &&
    /input\.hall_id = String\(flowContext\.hall_id\)/.test(FARM_JS) &&
    /result_entity_id/.test(FARM_JS) &&
    /key === "unit_create"[\s\S]{0,160}startFarmFlow/.test(FARM_JS) &&
    // بستن فرم = پایان ویزارد
    /this\.endFarmFlow\(\);\s*\n\s*this\.resetFarmForm\(\)/.test(FARM_JS),
);

check(
  "۱۴.۸ · پیمایش: بازگشت/بعداً/پایان/انتخاب سالن سیم‌کشی شده‌اند",
  /\[data-flow-back\]/.test(FARM_JS) &&
    /flowBack\(\)/.test(FARM_JS) &&
    /\[data-flow-skip\]/.test(FARM_JS) &&
    /flowSkip\(\)/.test(FARM_JS) &&
    /\[data-flow-close\]/.test(FARM_JS) &&
    /\[data-flow-hall\]/.test(FARM_JS) &&
    /selectFlowHall\(/.test(FARM_JS),
);

check(
  "۱۴.۸ · رندر پنل: در حالت ویزارد فیلدها/استپر/چیپ/فوتر عوض می‌شوند",
  /flowFieldsOf\(flowStep\.key, farmSpecOf\)/.test(PANEL) &&
    /renderFlowStepper\(flow\.index/.test(PANEL) &&
    /renderFlowHallChips\(flow\.context/.test(PANEL) &&
    /renderFlowFooter\(/.test(PANEL) &&
    /renderFlowSummary\(/.test(PANEL) &&
    /portal-flow/.test(PANEL) &&
    // تب‌های نوع در ویزارد پنهان می‌شوند (کاهش شلوغی)
    /flowActive[\s\S]{0,40}\?\s*""[\s\S]{0,120}groupedTabsHtml/.test(PANEL),
);

check(
  "۱۴.۸ · قطعات رندر: استپر با aria-current، چیپ سالن، دکمه‌های ویزارد",
  /aria-current="step"/.test(FLOW_RENDERER) &&
    /role="progressbar"/.test(FLOW_RENDERER) &&
    /data-flow-hall=/.test(FLOW_RENDERER) &&
    /aria-pressed=/.test(FLOW_RENDERER) &&
    /data-flow-back/.test(FLOW_RENDERER) &&
    /data-flow-skip/.test(FLOW_RENDERER) &&
    /data-flow-close/.test(FLOW_RENDERER) &&
    /data-farm-submit/.test(FLOW_RENDERER) &&
    /escapeHtml\(/.test(FLOW_RENDERER),
);

check(
  "۱۴.۸ · CSS: استپر/چیپ/کارت پایان + بدون لایهٔ شناور و قفل سرریز",
  /\.portal-flow__step \{/.test(INLINE_CSS) &&
    /\.portal-flow__step\.is-active/.test(INLINE_CSS) &&
    /\.portal-flow__step\.is-done/.test(INLINE_CSS) &&
    /\.portal-flow__hall\.is-active/.test(INLINE_CSS) &&
    /\.portal-flow__done \{/.test(INLINE_CSS) &&
    /@media \(max-width: 480px\)/.test(INLINE_CSS) &&
    !/position:\s*fixed/.test(INLINE_CSS) &&
    !/overflow:\s*(hidden|clip)/.test(INLINE_CSS) &&
    !/z-index:\s*1[0-9]{3}/.test(INLINE_CSS),
);

check(
  "۱۴.۸ · بدون تغییر بک‌اند: همان ۲۱ نوع، هیچ مسیر/کلید تازه‌ای",
  RULES.FARM_TYPE_KEYS.length === 21 &&
    !/flow/i.test(BACKEND) &&
    !/flow/i.test(read("Backend/routes/portalRequestRoutes.js")),
);

// ============================================================
// خروجی
// ============================================================
const failed = results.filter((ok) => !ok).length;
console.log(
  `\n${failed === 0 ? "PASS" : "FAIL"} — ${results.length - failed}/${results.length} بررسی موفق`,
);
process.exit(failed === 0 ? 0 : 1);

