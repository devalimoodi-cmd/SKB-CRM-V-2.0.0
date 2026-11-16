// ============================================================
//  گارد «سلامت ساختار CSS پورتال» — موج ۱۳.۲۵
// ------------------------------------------------------------
//  چرا این گارد؟ یک `}` جاافتاده در portal.css خط ۲۹۰ باعث شده بود
//  ~۲۰۹۵ خط (۸۸٪ فایل، از تب‌ها تا تیکت) داخل
//  `@media (min-width: 1200px)` زندانی شود و در موبایل/تبلت هیچ‌کدام
//  اعمال نشود — بدون هیچ خطای کنسولی. مرورگر CSS خراب را «بی‌صدا»
//  نادیده می‌گیرد؛ پس فقط یک تست ساختاری می‌تواند جلوی تکرارش را
//  بگیرد.
//
//  چه چیزی را قفل می‌کند؟
//   ۱) هر فایل CSS پورتال: آکولادها متوازن (پایان = ۰، هیچ‌گاه منفی).
//   ۲) قاعده‌های پایه **در سطح صفر** تعریف شده‌اند (نه داخل media).
//   ۳) بلوک «کارتی‌شدن جدول» در ≤۷۶۸px و برای هر دو خانوادهٔ جدول.
//   ۴) اسکریپت npm و هر دو دروازهٔ کیفیت این گارد را می‌شناسند.
//
//  اجرا:  npm run test:portal-css      (در پوشهٔ Frontend)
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

const PORTAL_CSS_DIR = "Frontend/src/features/portal";
const CSS_FILES = [
  "portal.css",
  "portal.nav.css",
  "portal.inline.css",
  "portal.charts.css",
  "portal.ui.css",
  "portal.responsive.css",
  "portal.app.css",
];

// کامنت‌ها و رشته‌ها حذف می‌شوند تا آکولاد داخل `content: "{"` شمرده نشود
// (جای کامنت‌ها با همان تعداد خط خالی حفظ می‌شود تا شمارهٔ خط جابه‌جا نشود)
const sanitize = (css) =>
  css
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ""))
    .replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, (str) => str.replace(/[^\n]/g, ""));

// عمق آکولاد در ابتدای هر خط + وضعیت پایانی
const analyze = (css) => {
  const lines = css.split("\n");
  const depths = [];
  let depth = 0;
  let minDepth = 0;

  lines.forEach((line) => {
    depths.push(depth);
    for (const char of line) {
      if (char === "{") depth += 1;
      else if (char === "}") {
        depth -= 1;
        if (depth < minDepth) minDepth = depth;
      }
    }
  });

  return { depths, lines, open: depth, min: minDepth };
};

// عمق قاعده‌ای که **در ستون صفر** شروع می‌شود (قاعده‌های تودرتو تورفته‌اند)
const topLevelDepth = (analysis, selector) => {
  const needle = `${selector} {`;
  for (let index = 0; index < analysis.lines.length; index += 1) {
    if (analysis.lines[index].startsWith(needle)) return analysis.depths[index];
  }
  return -1;
};

// ============================================================
// ۱) توازن آکولاد در همهٔ فایل‌های CSS پورتال
// ============================================================
const analyses = {};

CSS_FILES.forEach((file) => {
  const css = read(`${PORTAL_CSS_DIR}/${file}`);
  check(`۱۳.۲۵ · فایل موجود است: ${file}`, css.length > 0);
  if (!css) return;

  const analysis = analyze(sanitize(css));
  analyses[file] = analysis;

  check(
    `۱۳.۲۵ · آکولادهای ${file} متوازن است`,
    analysis.open === 0 && analysis.min === 0,
    `open=${analysis.open} min=${analysis.min} lines=${analysis.lines.length}`,
  );
});

// ============================================================
// ۲) قاعده‌های پایه نباید داخل هیچ media زندانی شوند
// ============================================================
const portalCss = analyses["portal.css"];

const TOP_LEVEL_RULES = [
  ".portal-detail",
  ".portal-views",
  ".portal-table",
  ".portal-install",
  ".portal-tk__compose",
  ".portal-acc__row-actions",
  ".portal-btn",
];

TOP_LEVEL_RULES.forEach((selector) => {
  const depth = portalCss ? topLevelDepth(portalCss, selector) : -1;
  check(
    `۱۳.۲۵ · قاعدهٔ «${selector}» در سطح صفر CSS است (نه داخل media)`,
    depth === 0,
    depth < 0 ? "یافت نشد" : `depth=${depth}`,
  );
});

// ============================================================
// ۳) جدول ریسپانسیو: نقطهٔ شکست ۷۶۸ + هر دو خانوادهٔ جدول
// ============================================================
const rawPortal = read(`${PORTAL_CSS_DIR}/portal.css`);

check(
  "۱۳.۲۵ · کارتی‌شدن جدول در ≤۷۶۸px تعریف شده است",
  /@media \(max-width: 768px\) \{[\s\S]{0,700}?table\.portal-table\[data-cards="1"\]/.test(
    rawPortal,
  ),
);
check(
  "۱۳.۲۵ · جدول «ردیف‌های تجهیزات» فارم هم کارتی می‌شود",
  /table\.portal-farm__items\[data-cards="1"\]/.test(rawPortal),
);
check(
  "۱۳.۲۵ · جدول فارم در دسکتاپ دیگر display:grid نمی‌گیرد",
  /div\.portal-farm__items \{/.test(rawPortal) &&
    !/^\.portal-farm__items \{[^}]*display: grid/sm.test(rawPortal),
);

// ============================================================
// ۴) ناوبری موبایل: پوسته reorder شده و سایدبار از ارتفاع واقعی هدر
// ============================================================
const navCss = read(`${PORTAL_CSS_DIR}/portal.nav.css`);

check(
  "۱۳.۲۵ · نوار منوی پورتال در موبایل بالای محتوا می‌آید",
  /\.portal-shell \{\s*display: contents;/.test(navCss) &&
    /\.portal-nav \{\s*order: -1;/.test(navCss),
);
check(
  "۱۳.۲۵ · سایدبار چسبان از متغیر --header-h می‌خواند",
  /top: calc\(var\(--header-h/.test(navCss),
);

// ============================================================
// ۵) ثبت در npm و دروازهٔ کیفیت
// ============================================================
const PKG = read("Frontend/package.json");
const GATE = read("tools/gate.mjs");
const GATE_PS1 = read("tools/gate.ps1");

check(
  "۱۳.۲۵ · اسکریپت npm و gate این گارد را می‌شناسند",
  (() => {
    try {
      const pkg = JSON.parse(PKG);
      return (
        pkg.scripts?.["test:portal-css"] === "node portal-css-balance-test.mjs" &&
        /test:portal-css/.test(GATE) &&
        /test:portal-css/.test(GATE_PS1)
      );
    } catch {
      return false;
    }
  })(),
);

// ============================================================
// جمع‌بندی
// ============================================================
const passed = results.filter(Boolean).length;
console.log("");
console.log("============================================================");
console.log(`  ساختار CSS پورتال — ${passed}/${results.length} بررسی`);
console.log("============================================================");

if (passed !== results.length) {
  console.log(`\n❌ ${results.length - passed} بررسی ناموفق`);
  process.exitCode = 1;
  console.log("FAIL - گارد ساختار CSS پورتال شکست خورد");
} else {
  console.log("GATE-PASS - CSS پورتال ساختار سالمی دارد");
}
