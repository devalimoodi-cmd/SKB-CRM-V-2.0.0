// ============================================================
//  گارد «کاشی‌های جوجه‌ریزی» — موج ۱۴.۱۸ (گام ۲)
// ------------------------------------------------------------
//  ۱) صفحهٔ «تعریف گله» اول دو کاشی نشان می‌دهد: «گلهٔ جدید» و «سابقه».
//  ۲) دکمهٔ «گلهٔ جدید» فرم placement_create را در همان بخش باز می‌کند.
//  ۳) «سابقه» فهرست فعلی را با دکمهٔ برگشت ایکون‌دار نشان می‌دهد.
//  ۴) هیچ ورودی «ثبت هفتگی» در این پنل نیست (۱۴.۱۸ گام ۱).
//
//  اجرا:  npm run test:portal:hatchery-tiles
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
const HTML = read("Frontend/src/pages/portal.html");
const PKG = read("Frontend/package.json");
const GATE = read("tools/gate.mjs");

// 🔒 این گارد ایستا است (بدون import): portal.views.js به ماژول‌های
//  مرورگری وابسته است؛ خروجی کاشی با regex همان تابع سنجیده می‌شود.

check(
  "۱۴.۱۸ · کاشی «گلهٔ جدید» فقط با مجوز نوشتن ساخته می‌شود",
  /canWrite\s*\n\s*\?\s*`<button[^`]*data-placements-tile="new"/.test(VIEWS) &&
    /renderPlacementsLanding\(\{\s*canWrite: this\.unitsCanWrite\(\)/.test(VIEWS),
);

check(
  "۱۴.۱۸ · کاشی «سابقهٔ جوجه‌ریزی» با شمارش دوره‌ها",
  /data-placements-tile="history"/.test(VIEWS) &&
    /\$\{total\} دوره/.test(VIEWS) &&
    /portal-tile portal-tile--hall/.test(VIEWS),
);

check(
  "۱۴.۱۸ · هر دو کاشی در شبکهٔ .portal-tile-grid هستند",
  /data-placements-landing/.test(VIEWS) && /portal-tile-grid/.test(VIEWS),
);

check(
  "۱۴.۱۸ · «گلهٔ جدید» فرم placement_create را در همان بخش باز می‌کند",
  /openRequestForm\("placement_create", "", \{[\s\S]{0,80}panel: "placements"/.test(
    VIEWS,
  ) &&
    /this\.placementsMode = "history";/.test(VIEWS) &&
    /this\.placementsMode = "landing";/.test(VIEWS),
);

check(
  "۱۴.۱۸ · «سابقه» دکمهٔ برگشت ایکون‌دار دارد و ثبت هفتگی در این پنل نیست",
  /data-placements-tile="back"/.test(VIEWS) &&
    /fa-arrow-right/.test(VIEWS) &&
    !/<span>ثبت اطلاعات هفتگی<\/span>/.test(HTML),
);

check(
  "۱۴.۱۸ · اسکریپت npm و گیت این گارد را می‌شناسند",
  /"test:portal:hatchery-tiles"/.test(PKG) &&
    /'test:portal:hatchery-tiles'/.test(GATE),
);

const failed = results.filter((ok) => !ok).length;
console.log(
  `\n${failed === 0 ? "PASS" : "FAIL"} — ${results.length - failed}/${results.length} بررسی موفق`,
);
process.exit(failed === 0 ? 0 : 1);
