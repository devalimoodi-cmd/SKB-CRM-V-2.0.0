// ============================================================
//  تست «ثبت بی‌درنگ + تقویم گله» — موج ۱۴.۲   (بدون دیتابیس)
// ------------------------------------------------------------
//  چه چیزی را ثابت می‌کند؟
//   ۱) همهٔ ۱۸ نوع نوشتن پورتال «بی‌درنگ»اند (DIRECT_TYPES) و هیچ
//      نوعی در صف تأیید نمی‌ماند.
//   ۲) ردیف سابقه با auto_applied=true و reviewed_by=NULL ساخته
//      می‌شود و در نمای مشتری هم همان پرچم می‌آید.
//   ۳) نام سالن برای مشتری اجباری نیست (سرور می‌سازد) — اعتبارسنجی.
//   ۴) تقویم گله: گلهٔ بسته (status/ended_at/completion/بدون دورهٔ فعال)
//      هفته نمی‌سازد و آلارم ۱۰ هفته فقط برای گلهٔ باز است.
//   ۵) دان روزانه/هفتگی: یکی کافی است و دیگری مشتق می‌شود.
//   ۶) مسیر لاگ کارشناس/مدیر با کلید مجوز جدا و **قبل از** `/:id`.
//
//  اجرا:  node portal-wave-14-2-test.mjs      (در پوشهٔ Backend)
// ============================================================
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const here = import.meta.dirname;

const results = [];
const check = (name, ok, extra = "") => {
  results.push(Boolean(ok));
  console.log(`${ok ? "PASS" : "FAIL"} - ${name}${extra ? " :: " + extra : ""}`);
};

const read = (rel) => {
  try {
    return fs.readFileSync(path.join(here, rel), "utf8").replace(/^\uFEFF/, "");
  } catch {
    return "";
  }
};

const rules = require("./services/portalRequestRules.js");
const timeline = require("./services/farm/flockTimeline.js");
const weeklyWrite = require("./services/farm/weeklyWrite.js");
const unitWrite = require("./services/farm/unitWrite.js");

// ============================================================
// ۱) همهٔ نوع‌ها بی‌درنگ‌اند
// ============================================================
check(
  "۱۴.۲ · DIRECT_TYPES همهٔ ۲۱ نوع را پوشش می‌دهد و APPROVAL_TYPES خالی است",
  rules.DIRECT_TYPES.length === rules.REQUEST_TYPE_KEYS.length &&
    rules.DIRECT_TYPES.length === 21 &&
    rules.APPROVAL_TYPES.length === 0,
  `direct=${rules.DIRECT_TYPES.length} all=${rules.REQUEST_TYPE_KEYS.length}`,
);

check(
  "۱۴.۲ · هر نوع شناخته‌شده «بی‌درنگ» است (isDirectType)",
  rules.REQUEST_TYPE_KEYS.every((key) => rules.isDirectType(key)) &&
    rules.isDirectType("weekly_delete") &&
    rules.isDirectType("completion_submit"),
);

check(
  "۱۴.۲ · approvalPatch با autoApplied پرچم ثبت خودکار و reviewed_by=NULL می‌دهد",
  (() => {
    const patch = rules.approvalPatch({
      autoApplied: true,
      entityId: 7,
      summary: "x",
    });
    return (
      patch.status === "approved" &&
      patch.auto_applied === true &&
      patch.reviewed_by === null &&
      patch.applied_at instanceof Date &&
      patch.result_entity_id === 7
    );
  })(),
);

check(
  "۱۴.۲ · نمای مشتری پرچم auto_applied را نشان می‌دهد (و ممیزی را لو نمی‌دهد)",
  (() => {
    const view = rules.customerRequestView({
      id: 3,
      customer_id: 9,
      request_type: "weekly_create",
      status: "approved",
      payload: { week_number: 2 },
      auto_applied: true,
      reviewed_by: 44,
      submitted_ip: "1.1.1.1",
    });
    return (
      view.auto_applied === true &&
      view.status === "approved" &&
      !("reviewed_by" in view) &&
      !("submitted_ip" in view)
    );
  })(),
);

// ============================================================
// ۲) نام سالن از کلاینت اجباری نیست (سرور می‌سازد)
// ============================================================
check(
  "۱۴.۲ · hall_create بدون hall_name معتبر است (نام/شماره از سرور)",
  rules.validatePayload("hall_create", { unit_id: 5 }).isValid === true,
);

check(
  "۱۴.۲ · hall_create بدون واحد همچنان رد می‌شود",
  rules.validatePayload("hall_create", { hall_name: "سالن" }).isValid === false,
);

check(
  "۱۴.۲ · نام خودکار سالن تا ۹۹ سالن حرف معتبر می‌دهد (A..Z, AA..)",
  unitWrite.autoHallName(0, "واحد یک") === "سالن A - واحد یک" &&
    unitWrite.autoHallName(25, "واحد یک") === "سالن Z - واحد یک" &&
    unitWrite.autoHallName(26, "واحد یک") === "سالن AA - واحد یک" &&
    unitWrite.autoHallName(99, "واحد یک").startsWith("سالن CV -"),
  unitWrite.autoHallName(99, "واحد یک"),
);

// ============================================================
// ۳) تقویم گله
// ============================================================
const openFlock = timeline.flockTimelineOf({
  flock: { status: "active", placement_date: "2026-01-01" },
  placement: { placement_date: "2026-01-01", is_active: true },
  weeks: [{ week_number: 1, week_end_date: "2026-01-07" }],
  today: "2026-03-20",
});

check(
  "۱۴.۲ · گلهٔ باز: پایان‌نیافته، سن درست و آلارم ۱۰ هفته روشن",
  openFlock.is_ended === false &&
    openFlock.age_days === 79 &&
    openFlock.age_weeks === 11 &&
    openFlock.should_warn_10w === true,
  `age=${openFlock.age_days} weeks=${openFlock.age_weeks}`,
);

const youngFlock = timeline.flockTimelineOf({
  flock: { status: "active", placement_date: "2026-03-01" },
  placement: { placement_date: "2026-03-01", is_active: true },
  today: "2026-03-20",
});

check(
  "۱۴.۲ · گلهٔ زیر ۱۰ هفته آلارم ندارد",
  youngFlock.should_warn_10w === false && youngFlock.age_days === 20,
  `age=${youngFlock.age_days}`,
);

const endedFlock = timeline.flockTimelineOf({
  flock: {
    status: "completed",
    placement_date: "2026-01-01",
    ended_at: "2026-01-29",
  },
  placement: { placement_date: "2026-01-01", is_active: false },
  weeks: [{ week_number: 4, week_end_date: "2026-01-28" }],
  today: "2026-03-20",
});

check(
  "۱۴.۲ · گلهٔ بسته: cap روی تاریخ پایان و بدون آلارم",
  endedFlock.is_ended === true &&
    endedFlock.cap_date === "2026-01-29" &&
    endedFlock.age_days === 29 &&
    endedFlock.should_warn_10w === false,
  `cap=${endedFlock.cap_date} age=${endedFlock.age_days}`,
);

const completionOnly = timeline.flockTimelineOf({
  flock: { status: "active", placement_date: "2026-01-01" },
  placement: { placement_date: "2026-01-01", is_active: true },
  completion: { id: 4, completion_date: "2026-02-10" },
  today: "2026-03-20",
});

check(
  "۱۴.۲ · وجود flock_completions ⇒ گله بسته است (حتی با status=active)",
  completionOnly.is_ended === true && completionOnly.cap_date === "2026-02-10",
  `cap=${completionOnly.cap_date}`,
);

const orphan = timeline.flockTimelineOf({
  flock: { status: "active", placement_date: "2026-01-01" },
  placement: { placement_date: "2026-01-01", is_active: false },
  today: "2026-03-20",
});

check("۱۴.۲ · گلهٔ بدون هیچ دورهٔ فعال بسته حساب می‌شود", orphan.is_ended === true);

check(
  "۱۴.۲ · buildFlockTimelines: گروه‌بندی با flock_id و نقشهٔ دوره‌ها",
  (() => {
    const built = timeline.buildFlockTimelines({
      flocks: [{ id: 10, status: "active", placement_date: "2026-01-01" }],
      placements: [
        { id: 100, flock_id: 10, placement_date: "2026-01-01", is_active: true, unit_id: 1 },
        { id: 101, flock_id: 10, placement_date: "2026-01-01", is_active: true, unit_id: 1 },
      ],
      weeks: [{ chick_placement_id: 100, week_end_date: "2026-01-07" }],
      today: "2026-01-10",
    });
    return (
      built.byFlock.has(10) &&
      built.byPlacement.has(100) &&
      built.byPlacement.has(101) &&
      built.byUnit.get(1).length === 2
    );
  })(),
);

check(
  "۱۴.۲ · summarizeUnitTimelines: شمارش باز/بسته و پرچم آلارم",
  (() => {
    const summary = timeline.summarizeUnitTimelines([
      { is_ended: false, age_days: 90, should_warn_10w: true },
      { is_ended: true, age_days: 40, should_warn_10w: false },
    ]);
    return (
      summary.open_flocks === 1 &&
      summary.ended_flocks === 1 &&
      summary.oldest_age_days === 90 &&
      summary.has_stale_flock === true
    );
  })(),
);

// ============================================================
// ۴) دان روزانه/هفتگی
// ============================================================
check(
  "۱۴.۲ · دان روزانه ۲۰ ⇒ دان هفتگی ۱۴۰",
  weeklyWrite.normalizeFeedPair({ daily_feed_intake: 20 }).weekly_feed_intake === 140,
);

check(
  "۱۴.۲ · دان هفتگی ۷۰ ⇒ دان روزانه ۱۰",
  weeklyWrite.normalizeFeedPair({ weekly_feed_intake: 70 }).daily_feed_intake === 10,
);

check(
  "۱۴.۲ · هر دو مقدار ⇒ دست‌نخورده (بررسی سازگاری سر جایش می‌ماند)",
  (() => {
    const rows = weeklyWrite.normalizeFeedPair({
      daily_feed_intake: 12,
      weekly_feed_intake: 90,
    });
    return rows.daily_feed_intake === 12 && rows.weekly_feed_intake === 90;
  })(),
);

check(
  "۱۴.۲ · دان روزانه ۰.۳۳ ⇒ هفتگی گردِ ۲ رقم (۲.۳۱)",
  weeklyWrite.normalizeFeedPair({ daily_feed_intake: 0.33 }).weekly_feed_intake === 2.31,
);


// ============================================================
// ۵) نگهبانان منبع (جلوگیری از رگرسیون مسیر تأیید)
// ============================================================
const SERVICE = read("services/portalRequestService.js");
const ROUTES = read("routes/portalRequestRoutes.js");
const PERMS = read("config/permissions.js");
const ADMIN = read("controllers/portalRequestAdminController.js");
const MIGRATION = read(
  "migrations/20261115000000-add-auto-applied-to-portal-requests.js",
);

check(
  "۱۴.۲ · سرویس: ثبت بی‌درنگ در همان تراکنش applyRequest",
  /isDirectType\(type\)/.test(SERVICE) &&
    /const applied = await applyRequest\(\{/.test(SERVICE) &&
    /autoApplied: true/.test(SERVICE) &&
    /mergePayloadPatch\(payload, applied\.payloadPatch\)/.test(SERVICE),
);

check(
  "۱۴.۲ · سرویس: نام/شمارهٔ سالن از سرور و ثبت در سابقه",
  /unitWrite\.autoHallName\(nextOrder - 1, unit\.unit_name\)/.test(SERVICE) &&
    /payloadPatch: \{\s*hall_name: hall\.hall_name,/.test(SERVICE),
);

check(
  "۱۴.۲ · سرویس: تقویم گله و پیش‌نمایش سالن در optionsFor",
  /flockTimeline\.buildFlockTimelines\(/.test(SERVICE) &&
    /next_hall_name/.test(SERVICE) &&
    /should_warn_10w/.test(SERVICE),
);

check(
  "۱۴.۲ · سرویس: listLogs با batchContextFor (بدون N+1)",
  /const listLogs = async/.test(SERVICE) &&
    /batchContextFor\(list\)/.test(SERVICE) &&
    /\n  listLogs,/.test(SERVICE),
);

check(
  "۱۴.۲ · مسیر /logs قبل از /:id و با کلید portal.requests.logs",
  ROUTES.indexOf('"/logs"') > -1 &&
    ROUTES.indexOf('"/logs"') < ROUTES.indexOf('"/:id"') &&
    /requirePermission\("portal\.requests\.logs"\)/.test(ROUTES),
);

check(
  "۱۴.۲ · کلید مجوز portal.requests.logs با پیش‌فرض مدیران",
  /"portal\.requests\.logs"/.test(PERMS) &&
    /portal\.requests\.logs[\s\S]{0,160}D\.admin/.test(PERMS),
);

check(
  "۱۴.۲ · کنترلر پنل: listLogs با فیلتر auto_applied/from/to",
  /const listLogs = async/.test(ADMIN) &&
    /autoApplied/.test(ADMIN) &&
    /service\.listLogs\(\{/.test(ADMIN),
);

check(
  "۱۴.۲ · مایگریشن auto_applied idempotent است (describeTable + down)",
  /auto_applied/.test(MIGRATION) &&
    /describeTable/.test(MIGRATION) &&
    /async down/.test(MIGRATION),
);

// ============================================================
// ۶) ✅ ۱۴.۳ — «پایان واقعی»، سقف ۱۰ هفته و تشخیص پایان با سالن
// ============================================================
check(
  "۱۴.۳ · گلهٔ بستهٔ بی‌تاریخ: real_end_on=null ولی cap_date=امروز",
  (() => {
    const row = timeline.flockTimelineOf({
      flock: { status: "active" },
      placement: { placement_date: "2026-01-01", is_active: false },
      today: "2026-03-20",
    });
    return (
      row.is_ended === true &&
      row.real_end_on === null &&
      row.cap_date === "2026-03-20"
    );
  })(),
);

check(
  "۱۴.۳ · سقف نمایش هفته‌ها ۱۰ است و در خروجی تقویم می‌آید",
  timeline.PORTAL_MAX_WEEKS === 10 &&
    timeline.flockTimelineOf({
      flock: { status: "active", placement_date: "2026-01-01" },
      placement: { placement_date: "2026-01-01", is_active: true },
      today: "2026-01-10",
    }).max_weeks === 10,
);

check(
  "۱۴.۳ · پایان دورهٔ دادهٔ قدیمی با hall_id (بدون flock_id) تشخیص داده می‌شود",
  (() => {
    const built = timeline.buildFlockTimelines({
      flocks: [],
      placements: [
        {
          id: 7,
          flock_id: null,
          hall_id: 3,
          placement_date: "2026-01-01",
          is_active: false,
          unit_id: 1,
        },
      ],
      completions: [
        { id: 9, flock_id: null, hall_id: 3, completion_date: "2026-02-11" },
      ],
      weeks: [
        { chick_placement_id: 7, week_number: 1, week_end_date: "2026-01-07" },
      ],
      today: "2026-03-20",
    });
    const entry = built.byPlacement.get(7);
    return entry.is_ended === true && entry.real_end_on === "2026-02-11";
  })(),
);

check(
  "۱۴.۴ · سرویس: هر «نمای خروجی» که استفاده می‌شود import هم شده است",
  (() => {
    // 🔒 ریشهٔ ۵۰۰ پنل: `adminRequestView` در listLogs استفاده شده بود ولی
    // در destructuring نیامده بود ⇒ ReferenceError. این گارد همان کلاس
    // خطا را برای هر نمای آینده می‌بندد.
    const used = (SERVICE.match(/\b[a-zA-Z]+RequestView\(/g) || []).map((item) =>
      item.replace(/\($/, ""),
    );
    const importBlock = (
      SERVICE.match(/const \{[\s\S]*?\} = require\("\.\/portalRequestRules"\);/) || [""]
    )[0];
    return used.length > 0 && used.every((name) => importBlock.includes(name));
  })(),
);

// ============================================================
// نتیجه
// ============================================================
const passed = results.filter(Boolean).length;
console.log(`\n✅ portal-wave-14-2-test: ${passed}/${results.length} بررسی موفق`);
if (passed !== results.length) process.exitCode = 1;
