// ============================================================
//  گارد «بهداشت CSS پورتال» — موج ۱۴.۱۱
// ------------------------------------------------------------
//  چه چیزی را قفل می‌کند؟
//   ۱) ۳۴ کلاس «مرده» که در ۱۴.۷/۱۴.۹/۱۴.۱۰ جایگزین شدند دیگر
//      برنگردند (CSS بی‌مصرف = شلوغی و ریسک).
//   ۲) کلاس‌های «داینامیک» (تُن‌ها) که با `${...}` ساخته می‌شوند
//      حذف نشوند (خطای رایج prune خودکار).
//   ۳) بودجهٔ حجم هر فایل CSS و سقف `!important`.
//   ۴) توازن آکولاد و اینکه هر فایل CSS در HTML لینک شده باشد.
//
//  اجرا:  npm run test:portal:css-hygiene      (در پوشهٔ Frontend)
// ============================================================
import fs from "node:fs";
import path from "node:path";

const here = import.meta.dirname;
const ROOT = path.join(here, "..");
const CSS_DIR = path.join(ROOT, "Frontend/src/features/portal");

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

// بودجهٔ حجم (بایت روی دیسک، شامل CRLF) و سقف !important
const CSS_BUDGET = {
  "portal.css": { bytes: 52_000, important: 0 },
  "portal.inline.css": { bytes: 30_000, important: 0 },
  "portal.app.css": { bytes: 20_000, important: 6 },
  "portal.ui.css": { bytes: 14_000, important: 3 },
  "portal.nav.css": { bytes: 16_000, important: 6 },
  "portal.charts.css": { bytes: 10_000, important: 4 },
  "portal.responsive.css": { bytes: 8_000, important: 6 },
  // ✅ ۱۴.۲۰ — سیستم کاشی (گله ← سالن ← هفته‌ها)
  "portal.tiles.css": { bytes: 6_500, important: 0 },
  // ✅ ۱۴.۲۱ — لعاب دکمه‌ها/فرم/کارت هفته
  "portal.forms.css": { bytes: 5_000, important: 0 },
};

// کلاس‌هایی که با ۱۴.۷ (حذف «درخواست‌های من»)، ۱۴.۹ (چیپ‌ها) و
// ۱۴.۱۰ (کارت هفته) بازنشسته شدند.
const LEGACY_CLASSES = [
  "portal-btn--small",
  "portal-farm__badge",
  "portal-farm__badge--danger",
  "portal-farm__badge--muted",
  "portal-farm__badge--success",
  "portal-farm__badge--warning",
  "portal-farm__card",
  "portal-farm__card--danger",
  "portal-farm__card-head",
  "portal-farm__chip",
  "portal-farm__chip-count",
  "portal-farm__details",
  "portal-farm__empty",
  "portal-farm__filters",
  "portal-farm__ids",
  "portal-farm__ids-group",
  "portal-farm__ids-label",
  "portal-farm__kv",
  "portal-farm__list",
  "portal-farm__multi",
  "portal-farm__multi-item",
  "portal-farm__note",
  "portal-farm__pager",
  "portal-farm__reject",
  "portal-farm__result",
  "portal-farm__summary",
  "portal-farm__tag",
  "portal-farm__tags",
  "portal-sections",
  "portal-week-row",
  "portal-week-row__age",
  "portal-week-row__dates",
  "portal-week-row__main",
  "portal-week-row__number",
];

// کلاس‌های زندهٔ پرکاربرد (اگر prune اشتباه کرد، این‌جا می‌شکند)
const LIVE_CLASSES = [
  "portal-card",
  "portal-table",
  "portal-row",
  "portal-farm__type",
  "portal-farm__group-title",
  "portal-acc__sum",
];

// کلاس‌های «داینامیک» (با ${tone} ساخته می‌شوند) — نباید حذف شوند
const DYNAMIC_CLASSES = [
  "portal-acc--l2",
  "portal-week-badge--ok",
  "portal-week-badge--warn",
  "portal-week-badge--current",
  "portal-week-badge--muted",
];

const PORTAL_CSS = read("Frontend/src/features/portal/portal.css");
const INLINE_CSS = read("Frontend/src/features/portal/portal.inline.css");
const HTML = read("Frontend/src/pages/portal.html");

const hasClass = (css, name) => new RegExp(`\\.${name}(?![\\w-])`).test(css);

// ============================================================
// ۱) کلاس‌های مرده برنگشته‌اند
// ============================================================
const backAgain = LEGACY_CLASSES.filter((name) => hasClass(PORTAL_CSS, name));
check(
  "۱۴.۱۱ · ۳۴ کلاس بازنشسته در portal.css برنگشته‌اند",
  backAgain.length === 0,
  backAgain.join(","),
);

check(
  "۱۴.۱۱ · کلاس‌های زندهٔ پورتال سر جای خودشان هستند",
  LIVE_CLASSES.every((name) => hasClass(PORTAL_CSS, name)),
);

check(
  "۱۴.۱۱ · کلاس‌های داینامیک (تُن‌ها) حذف نشده‌اند",
  DYNAMIC_CLASSES.every((name) => hasClass(PORTAL_CSS, name)) &&
    /\.portal-action--delete/.test(INLINE_CSS) &&
    /\.portal-form__section--create/.test(INLINE_CSS) &&
    /\.portal-form__section--edit/.test(INLINE_CSS),
);

// ============================================================
// ۲) بودجهٔ حجم و سقف !important
// ============================================================
const overBudget = Object.entries(CSS_BUDGET)
  .map(([file, limit]) => {
    const full = path.join(CSS_DIR, file);
    if (!fs.existsSync(full)) return `${file}:missing`;
    const stat = fs.statSync(full);
    const text = fs.readFileSync(full, "utf8");
    const important = (text.match(/!important/g) || []).length;
    if (stat.size > limit.bytes) return `${file}:bytes=${stat.size}>${limit.bytes}`;
    if (important > limit.important)
      return `${file}:important=${important}>${limit.important}`;
    return "";
  })
  .filter(Boolean);

check(
  "۱۴.۱۱ · بودجهٔ حجم هر فایل CSS و سقف !important رعایت شده",
  overBudget.length === 0,
  overBudget.join(" | "),
);

// ============================================================
// ۳) توازن آکولاد در همهٔ فایل‌های CSS پورتال
// ============================================================
const files = fs
  .readdirSync(CSS_DIR)
  .filter((name) => name.endsWith(".css"))
  .sort();

const unbalanced = files
  .map((name) => {
    const text = fs.readFileSync(path.join(CSS_DIR, name), "utf8");
    const stripped = text
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/url\([^)]*\)/g, "");
    const open = (stripped.match(/\{/g) || []).length;
    const close = (stripped.match(/\}/g) || []).length;
    return open === close ? "" : `${name}:${open}/${close}`;
  })
  .filter(Boolean);

check(
  "۱۴.۱۱ · آکولادهای همهٔ فایل‌های CSS پورتال متوازن است",
  files.length >= 7 && unbalanced.length === 0,
  unbalanced.join(" | "),
);

// ============================================================
// ۴) هر فایل CSS در HTML لینک شده (فایل یتیم نماند)
// ============================================================
const unlinked = files
  .filter((name) => name !== "portal.css")
  .filter(
    (name) =>
      !new RegExp(`/features/portal/${name.replace(/\./g, "\\.")}`).test(HTML),
  );

check(
  "۱۴.۱۱ · همهٔ فایل‌های CSS پورتال در portal.html لینک شده‌اند",
  unlinked.length === 0,
  unlinked.join(","),
);

// ============================================================
// ۵) CSS مردهٔ «تازه» گزارش شود (پادزهر رشد دوباره)
// ------------------------------------------------------------
//  فقط کلاس‌های portal.css بررسی می‌شوند و کلاس‌های داینامیک
//  (`--${...}`) کنار گذاشته می‌شوند تا false-positive نباشد.
// ============================================================
const codeFiles = [
  "Frontend/src/features/portal",
  "Frontend/src/features/portal-requests",
  "Frontend/src/pages",
].flatMap((dir) => {
  const full = path.join(ROOT, dir);
  return fs
    .readdirSync(full)
    .filter((name) => /\.(js|mjs|html)$/.test(name))
    .map((name) => fs.readFileSync(path.join(full, name), "utf8"));
});
const codeText = codeFiles.join("\n");

const dynamicPrefixes = [...codeText.matchAll(/([\w-]+--)\$\{/g)].map((m) => m[1]);
const portalClasses = [
  ...new Set([...PORTAL_CSS.matchAll(/\.([a-zA-Z][\w-]{2,})/g)].map((m) => m[1])),
];
const newlyDead = portalClasses.filter((name) => {
  if (new RegExp(`\\b${name}\\b`).test(codeText)) return false;
  if (dynamicPrefixes.some((prefix) => name.startsWith(prefix))) return false;
  return true;
});

check(
  "۱۴.۱۱ · CSS مردهٔ تازه در portal.css وجود ندارد",
  newlyDead.length === 0,
  newlyDead.join(","),
);

// ============================================================
// خروجی
// ============================================================
const failed = results.filter((ok) => !ok).length;
console.log(
  `\n${failed === 0 ? "PASS" : "FAIL"} — ${results.length - failed}/${results.length} بررسی موفق`,
);
process.exit(failed === 0 ? 0 : 1);

