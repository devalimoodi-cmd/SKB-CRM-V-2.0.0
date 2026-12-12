// ============================================================
//  گارد «شناسنامهٔ سالن» — موج ۱۴.۱۹
// ------------------------------------------------------------
//  ۱) پنل «واحدها» برای هر سالن یک کاشی می‌سازد (data-hall-drill).
//  ۲) کاشی، خلاصهٔ «x از ۴ بخش» و ظرفیت اسمی را نشان می‌دهد.
//  ۳) «شناسنامهٔ سالن» چهار بخش دارد با همان اکشن‌های فرم موجود
//     (hall_physical_save / hall_system_save / hall_water_feed_save /
//      hall_hygiene_save) + دکمهٔ برگشت ایکون‌دار.
//  ۴) حالت بدون مجوز: هیچ دکمهٔ ثبت/ویرایش ساخته نمی‌شود.
//
//  اجرا:  npm run test:portal:hall-tiles
// ============================================================
import fs from "node:fs";
import path from "node:path";

const here = import.meta.dirname;
const ROOT = path.join(here, "..");
const read = (rel) => {
  try {
    return fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/^\uFEFF/, "");
  } catch {
    return "";
  }
};

const results = [];
const check = (name, ok, extra = "") => {
  results.push(Boolean(ok));
  console.log(`${ok ? "PASS" : "FAIL"} - ${name}${extra ? " :: " + extra : ""}`);
};

const VIEWS = read("Frontend/src/features/portal/portal.views.js");
const PKG = read("Frontend/package.json");
const GATE = read("tools/gate.mjs");

check(
  "۱۴.۱۹ · کاشی سالن: شبکه + `data-hall-drill` + بَج «x از ۴ بخش»",
  /export const renderHallTiles/.test(VIEWS) &&
    /data-hall-tiles/.test(VIEWS) &&
    /data-hall-drill="\$\{escapeHtml\(hall\.id\)\}"/.test(VIEWS) &&
    /از ۴ بخش/.test(VIEWS) &&
    /nominal_capacity/.test(VIEWS),
);

check(
  "۱۴.۱۹ · شناسنامه: چهار بخش با اکشن‌های فرم موجود",
  /export const renderHallCard/.test(VIEWS) &&
    [
      "hall_physical_save",
      "hall_system_save",
      "hall_water_feed_save",
      "hall_hygiene_save",
    ].every((action) => VIEWS.includes(action)) &&
    /data-hall-card="\$\{id\}"/.test(VIEWS),
);

check(
  "۱۴.۱۹ · برگشت ایکون‌دار از شناسنامه به کاشی‌ها",
  /data-hall-drill-back/.test(VIEWS) &&
    /fa-arrow-right/.test(VIEWS) &&
    /this\.hallDrill = \{ hallId: "", hall: null \};/.test(VIEWS),
);

check(
  "۱۴.۱۹ · گیت نوشتن: بدون مجوز هیچ دکمهٔ «ثبت/ویرایش» ساخته نمی‌شود",
  /canWrite\s*\n\s*\? `<span class="portal-tile__cta">/.test(VIEWS) &&
    /renderHallCard\(this\.hallDrill\.hall \|\| \{\}, \{\s*canWrite: this\.unitsCanWrite\(\)/.test(
      VIEWS,
    ),
);

check(
  "۱۴.۱۹ · کاشی‌ها داخل پنل واحدها رندر می‌شوند (بدون درخواست تازه)",
  /renderHallTiles\(unit\.halls, \{ canWrite \}\)/.test(VIEWS) &&
    /renderUnitsFromCache\(\)/.test(VIEWS) &&
    /this\.unitsCache/.test(VIEWS),
);

check(
  "۱۴.۱۹ · اسکریپت npm و گیت این گارد را می‌شناسند",
  /"test:portal:hall-tiles"/.test(PKG) &&
    /'test:portal:hall-tiles'/.test(GATE),
);

const failed = results.filter((ok) => !ok).length;
console.log(
  `\n${failed === 0 ? "PASS" : "FAIL"} — ${results.length - failed}/${results.length} بررسی موفق`,
);
process.exit(failed === 0 ? 0 : 1);
