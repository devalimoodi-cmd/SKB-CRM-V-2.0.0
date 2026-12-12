// ============================================================
//  گارد «نمای هفتگی موبایل + اطلاعات ثبت‌شدهٔ هفته» — موج ۱۴.۱۰
// ------------------------------------------------------------
//  چه چیزی را قفل می‌کند؟
//   ۱) یک سطح آکاردئون (گله) و حذف آکاردئون تو در توی سالن.
//   ۲) چیپ انتخاب سالن (فقط وقتی >۱ سالن) و پنل‌های hidden.
//   ۳) کارت هفته + دکمهٔ «نمایش» برای هفتهٔ ثبت‌شده (aria-expanded).
//   ۴) کارت جزئیات: عددها با واحد، نام‌های دیکشنری، توضیح فرار‌شده.
//   ۵) سیم‌کشی تنبل + کش + خطا؛ بدون هیچ نوشتن/فرم تازه.
//
//  اجرا:  npm run test:portal:week-view      (در پوشهٔ Frontend)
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

const { renderWeekPlan } = await import("./src/features/portal/portal.weekplan.js");
const WEEK_VIEW = await import("./src/features/portal/portal.week.view.js");

const VIEWS = read("Frontend/src/features/portal/portal.views.js");
const CSS = read("Frontend/src/features/portal/portal.inline.css");
const API = read("Frontend/src/features/portal/portal.api.js");
const API_CONST = read("Frontend/src/core/constants/api.const.js");
const BACKEND_SCHEMA = read("Backend/config/portalSchema.js");

// دادهٔ نمونه: یک گله، دو سالن، یک هفته ثبت‌شده
const twoHallData = {
  flocks: [
    { id: 1, flock_number: 1, status: "active", placement_date: "2026-01-01" },
  ],
  placements: [
    { id: 11, flock_id: 1, hall_id: 5, placement_date: "2026-01-01", is_active: true, flock_number: 1 },
    { id: 12, flock_id: 1, hall_id: 6, placement_date: "2026-01-01", is_active: true, flock_number: 1 },
  ],
  halls: [
    { id: 5, hall_name: "سالن A" },
    { id: 6, hall_name: "سالن B" },
  ],
  weeks: [
    {
      id: 99,
      chick_placement_id: 11,
      week_number: 1,
      week_start_date: "2026-01-01",
      week_end_date: "2026-01-07",
      flock_age_days: 7,
      status: "active",
    },
  ],
  today: "2026-01-15",
  maxWeeks: 10,
};

// ✅ ۱۴.۲۰ — سه سطح کاشی: گله‌ها → سالن‌ها → هفته‌ها
const level1 = renderWeekPlan(twoHallData, { canWrite: true });
const level2 = renderWeekPlan(twoHallData, {
  canWrite: true,
  drill: { flockKey: "g:1", placementId: 0 },
});
const level3 = renderWeekPlan(twoHallData, {
  canWrite: true,
  drill: { flockKey: "g:1", placementId: 11 },
});
// بقیهٔ بررسی‌ها روی سطح هفته‌ها اجرا می‌شوند
const twoHallHtml = level3;
const oneHallHtml = renderWeekPlan(
  {
    ...twoHallData,
    placements: [twoHallData.placements[0]],
    halls: [twoHallData.halls[0]],
  },
  { canWrite: true, drill: { flockKey: "g:1", placementId: 11 } },
);

// ============================================================
// ۱) پیمایش کاشی: گله → سالن → هفته‌ها + برگشت
// ============================================================
check(
  "۱۴.۲۰ · سطح ۱: کاشی گله‌ها (بدون انتخاب‌گر/آکاردئون قدیمی)",
  /data-week-level="flocks"/.test(level1) &&
    /data-week-drill-flock="g:1"/.test(level1) &&
    /portal-tile portal-tile--flock/.test(level1) &&
    !/data-week-flock-filter/.test(level1) &&
    !/portal-week-group/.test(level1),
);

check(
  "۱۴.۲۰ · سطح ۲: کاشی سالن‌های همان گله + دکمهٔ برگشت",
  /data-week-level="halls"/.test(level2) &&
    /data-week-drill-hall="11"/.test(level2) &&
    /data-week-drill-hall="12"/.test(level2) &&
    /portal-tile portal-tile--hall/.test(level2) &&
    /data-week-drill-back/.test(level2) &&
    /سالن A/.test(level2) &&
    !/data-week-card="/.test(level2),
);

check(
  "۱۴.۲۰ · سطح ۳: هفته‌های سالن انتخاب‌شده + برگشت + مسیر",
  /data-week-level="weeks"/.test(level3) &&
    /data-week-card="/.test(level3) &&
    /data-week-drill-back/.test(level3) &&
    /portal-week-plan__crumbs/.test(level3) &&
    /سالن A/.test(level3) &&
    !/data-week-drill-hall="/.test(level3),
);

check(
  "۱۴.۲۰ · CSS کاشی‌ها: شبکه، هدف لمسی و حالت فوکوس",
  (() => {
    const TILES = read("Frontend/src/features/portal/portal.tiles.css");
    return (
      /\.portal-tile-grid\s*\{/.test(TILES) &&
      /\.portal-tile\s*\{/.test(TILES) &&
      /min-height:\s*44px/.test(TILES) &&
      /:focus-visible/.test(TILES) &&
      /\.portal-tile__back\s*\{/.test(TILES) &&
      /portal\.tiles\.css/.test(read("Frontend/src/pages/portal.html"))
    );
  })(),
);

// ============================================================
// ۲) کارت هفته + دکمهٔ نمایش
// ============================================================
check(
  "۱۴.۱۰ · کارت هفته: عنوان/تاریخ/سن + «نمایش» فقط برای هفتهٔ ثبت‌شده",
  /class="portal-week-card"/.test(twoHallHtml) &&
    /data-week-card="/.test(twoHallHtml) &&
    /portal-week-card__title/.test(twoHallHtml) &&
    /data-week-open="99"/.test(twoHallHtml) &&
    /aria-expanded="false"/.test(twoHallHtml) &&
    /aria-controls="week-detail-99"/.test(twoHallHtml) &&
    /id="week-detail-99"/.test(twoHallHtml) &&
    /data-week-detail="99" hidden/.test(twoHallHtml),
);

check(
  "۱۴.۱۰ · هفتهٔ ثبت‌نشده «نمایش» ندارد ولی «ثبت هفته» دارد",
  (() => {
    const html = oneHallHtml;
    const openIds = [...html.matchAll(/data-week-open="(\d+)"/g)].map((m) => m[1]);
    return (
      openIds.length === 1 &&
      openIds[0] === "99" &&
      (html.match(/data-farm-action="weekly_create"/g) || []).length >= 1 &&
      /data-farm-week-number="2"/.test(html)
    );
  })(),
);

// ============================================================
// ۳) کارت جزئیات (فقط خواندن)
// ============================================================
const record = {
  id: 99,
  weekly_mortality: 12,
  weekly_weight: "0.45",
  daily_feed_intake: 20,
  weekly_feed_intake: 140,
  blackout_hours: 2,
  flock_age_days: 14,
  disease_ids: [3, 9],
  vaccine_ids: [],
  medicine_ids: [7],
  feed_type_ids: [],
  additional_notes: "<b>هفتهٔ خوب</b>",
};

check(
  "۱۴.۱۰ · عددها با واحد و ارقام فارسی (و بدون ردیف خالی)",
  (() => {
    const rows = WEEK_VIEW.weekDetailRows(record);
    const byKey = new Map(rows.map((row) => [row.key, row.value]));
    return (
      rows.length === 6 &&
      byKey.get("weekly_mortality") === "۱۲ قطعه" &&
      byKey.get("weekly_weight") === "۰٫۴۵ کیلوگرم" &&
      byKey.get("weekly_feed_intake") === "۱۴۰ کیلوگرم" &&
      byKey.get("blackout_hours") === "۲ ساعت" &&
      WEEK_VIEW.weekDetailRows({ id: 1 }).length === 0
    );
  })(),
);

check(
  "۱۴.۱۰ · گروه‌ها: نام دیکشنری، fallback «#شناسه» و حذف گروه خالی",
  (() => {
    const groups = WEEK_VIEW.weekDetailGroups(record, {
      diseases: [{ id: 3, name: "برونشیت" }],
      medicines: [{ id: 7, name: "آنتی‌بیوتیک" }],
    });
    const byKey = new Map(groups.map((group) => [group.key, group.names]));
    return (
      groups.length === 2 &&
      byKey.get("disease_ids").join("|") === "برونشیت|#9" &&
      byKey.get("medicine_ids").join("|") === "آنتی‌بیوتیک" &&
      !byKey.has("vaccine_ids")
    );
  })(),
);

check(
  "۱۴.۱۰ · رندر جزئیات: HTML فرار می‌شود، توضیح و empty/loading/error دارند",
  (() => {
    const html = WEEK_VIEW.renderWeekDetail(record, {});
    return (
      /portal-week-detail__kv/.test(html) &&
      /portal-week-detail__tag/.test(html) &&
      !/<b>هفتهٔ خوب<\/b>/.test(html) &&
      /&lt;b&gt;/.test(html) &&
      /portal-week-detail__loading/.test(WEEK_VIEW.renderWeekDetailLoading()) &&
      /portal-week-detail__error/.test(WEEK_VIEW.renderWeekDetailError("خطا")) &&
      /portal-week-detail__error/.test(WEEK_VIEW.renderWeekDetail({}, {})) &&
      /portal-week-detail__empty/.test(
        WEEK_VIEW.renderWeekDetail({ id: 5 }, {}),
      )
    );
  })(),
);

// ============================================================
// ۴) سیم‌کشی تنبل + کش (بدون نوشتن)
// ============================================================
check(
  "۱۴.۱۰ · انتخاب سالن: کلاس/aria-pressed/hidden فقط داخل همان گله",
  /selectWeekHall\(button\) \{/.test(VIEWS) &&
    /button\.closest\("\[data-week-flock-group\]"\)/.test(VIEWS) &&
    /classList\.toggle\("is-active", active\)/.test(VIEWS) &&
    /aria-pressed/.test(VIEWS) &&
    /panel\.hidden = String\(panel\.getAttribute\("data-week-hall-panel"\)/.test(
      VIEWS,
    ),
);

check(
  "۱۴.۱۰ · نمایش هفته: GET تنبل + کش + data-week-loaded + خطای خوانا",
  /async toggleWeekDetail\(button\) \{/.test(VIEWS) &&
    /portalApi\.getFarmWeeklyDetails\(rawId\)/.test(VIEWS) &&
    /weekDetailCache/.test(VIEWS) &&
    /renderWeekDetailLoading\(\)/.test(VIEWS) &&
    /renderWeekDetailError\(viewErrorMessage\(error\)\)/.test(VIEWS) &&
    /setAttribute\("data-week-loaded", "1"\)/.test(VIEWS) &&
    /aria-expanded/.test(VIEWS) &&
    // 🔒 فقط خواندن: هیچ ارسال/ساخت درخواستی در این مسیر نیست
    !/createFarmRequest/.test(
      VIEWS.slice(
        VIEWS.indexOf("async toggleWeekDetail"),
        VIEWS.indexOf("async toggleWeekDetail") + 2200,
      ),
    ),
);

check(
  "۱۴.۱۰ · رویدادها روی فهرست هفته‌ها delegate شده‌اند",
  /weeksList\.addEventListener\("click"/.test(VIEWS) &&
    /\[data-week-hall\]/.test(VIEWS) &&
    /\[data-week-open\]/.test(VIEWS) &&
    /this\.selectWeekHall\(hallChip\)/.test(VIEWS) &&
    /this\.toggleWeekDetail\(openBtn\)/.test(VIEWS),
);

// ============================================================
// ۵) CSS و بدون تغییر بک‌اند
// ============================================================
check(
  "۱۴.۱۰ · CSS: کارت/چیپ/جزئیات + بدون لایهٔ شناور و قفل سرریز",
  /\.portal-week-card \{/.test(CSS) &&
    /\.portal-week-hall__chip\.is-active \{/.test(CSS) &&
    /\.portal-week-hall\[hidden\] \{/.test(CSS) &&
    /\.portal-week-card__detail\[hidden\] \{/.test(CSS) &&
    /\.portal-week-detail__kv \{/.test(CSS) &&
    /\.portal-week-detail__tag \{/.test(CSS) &&
    /@media \(max-width: 420px\)/.test(CSS) &&
    !/position:\s*fixed/.test(CSS) &&
    !/overflow:\s*(hidden|clip)/.test(CSS) &&
    !/z-index:\s*1[0-9]{3}/.test(CSS),
);

check(
  "۱۴.۱۰ · بدون اندپوینت تازه: همان مسیر weeklies/:id در API و اسکیما",
  /FARM_WEEKLY_DETAILS: \(id\) => `\/portal\/farm\/weeklies\/\$\{id\}`/.test(
    API_CONST,
  ) &&
    /getFarmWeeklyDetails\(id\)/.test(API) &&
    /path: "\/farm\/weeklies\/:id"/.test(BACKEND_SCHEMA) &&
    !/portal-week-|weekDetail/.test(BACKEND_SCHEMA),
);

// ============================================================
// خروجی
// ============================================================
const failed = results.filter((ok) => !ok).length;
console.log(
  `\n${failed === 0 ? "PASS" : "FAIL"} — ${results.length - failed}/${results.length} بررسی موفق`,
);
process.exit(failed === 0 ? 0 : 1);

