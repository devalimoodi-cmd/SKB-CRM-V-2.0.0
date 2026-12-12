// ============================================================
//  گارد «پورتال گرافیکی + صفحه‌های اطلاعاتی درون‌برنامه‌ای» — موج ۱۳.۲۶
// ------------------------------------------------------------
//  چرا این گارد؟
//   UI پورتال «خشک» بود و صفحه‌های About/Help/Contact هیچ ورودیِ
//   درون‌برنامه‌ای نداشتند: از داخل اپ نصب‌شده فقط با تایپ آدرس یا
//   برگشت به مرورگر می‌شد دیدشان.
//
//  چه چیزی را قفل می‌کند؟
//   ۱) فایل تازهٔ portal.ui.css: موجود، آکولاد‌متوازن، بدون hex آزاد
//      (سازگاری تم تیره) و با ترتیب لینک درست در portal.html.
//   ۲) رندرر: برند/چیپ هیرو، اکسنت KPI و آیکون empty-state — همه از
//      escapeHtml عبور می‌کنند (هیچ درپوشِ تزریق تازه‌ای).
//   ۳) صفحهٔ پورتال: سری «راهنما و پشتیبانی» + گروه ثابت منو، بدون
//      هیچ data-portal-route/menu تازه (۲۱ مسیر و ۷ منو دست‌نخورده)
//      و بدون هیچ فرم/submit.
//   ۴) سه صفحهٔ اطلاعاتی: نوار جابه‌جایی، لینک بازگشت، کارت‌های
//      برگشتی «نرم‌افزار/توسعه‌دهنده» در about.
//   ۵) مانیفست: سه میان‌بر تازه + فیلدهای نصب‌پذیری دست‌نخورده.
//   ۶) sw.js: همان قاعدهٔ «هیچ صفحه‌ای کش نمی‌شود» (بدون تغییر).
//   ۷) ثبت در npm + هر دو دروازه + گارد توازن CSS پورتال.
//
//  اجرا:  npm run test:portal-ui        (در پوشهٔ Frontend)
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

const countOf = (text, re) => (text.match(re) || []).length;

const PORTAL_HTML = read("Frontend/src/pages/portal.html");
const ABOUT_HTML = read("Frontend/src/pages/about.html");
const HELP_HTML = read("Frontend/src/pages/help.html");
const CONTACT_HTML = read("Frontend/src/pages/contact.html");
const UI_CSS = read("Frontend/src/features/portal/portal.ui.css");
const INFO_CSS = read("Frontend/src/styles/info-pages.css");
const RENDERER = read("Frontend/src/features/portal/portal.renderer.js");
const CHARTS = read("Frontend/src/features/portal/portal.charts.js");
// ✅ ۱۴.۳ — موتور روند (نمودار وزن به‌تفکیک گله)
const TREND = read("Frontend/src/features/portal/portal.trend.js");
const SW = read("Frontend/src/public/sw.js");
const MANIFEST_RAW = read("Frontend/src/public/manifest.webmanifest");
const PKG_RAW = read("Frontend/package.json");
const GATE = read("tools/gate.mjs");
const GATE_PS1 = read("tools/gate.ps1");
const BALANCE = read("Frontend/portal-css-balance-test.mjs");
const PWA_TEST = read("Frontend/pwa-install-test.mjs");

let manifest = null;
try {
  manifest = JSON.parse(MANIFEST_RAW);
} catch {
  manifest = null;
}

// ============================================================
// ۱) لایهٔ بصری تازه: موجود، متوازن، بی‌hex آزاد، ترتیب لینک
// ============================================================
check("۱۳.۲۶ · portal.ui.css موجود و غیرخالی است", UI_CSS.trim().length > 2000);

// همان روش گارد توازن: کامنت‌ها و رشته‌ها حذف می‌شوند تا آکولادشان شمرده نشود
const sanitize = (css) =>
  css
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ""))
    .replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, (str) => str.replace(/[^\n]/g, ""));

const depthOf = (css) => {
  let depth = 0;
  let min = 0;
  for (const char of sanitize(css)) {
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth < min) min = depth;
    }
  }
  return { open: depth, min };
};

const uiDepth = depthOf(UI_CSS);
check(
  "۱۳.۲۶ · آکولادهای portal.ui.css متوازن است",
  uiDepth.open === 0 && uiDepth.min === 0,
  `open=${uiDepth.open} min=${uiDepth.min}`,
);

// هیچ رنگ hex بیرون از var(--token, #hex) نوشته نشده باشد (تم تیره)
const freeHex = [...sanitize(UI_CSS).replace(/var\(--[a-z0-9-]+,\s*#[0-9a-fA-F]{3,8}\)/g, "").matchAll(/#[0-9a-fA-F]{3,8}\b/g)];
check(
  "۱۳.۲۶ · portal.ui.css: هیچ رنگ hex آزادی ندارد (فقط توکن)",
  freeHex.length === 0,
  `count=${freeHex.length}${freeHex.length ? " → " + freeHex.slice(0, 5).map((m) => m[0]).join(",") : ""}`,
);

const chartsIdx = PORTAL_HTML.indexOf('href="/features/portal/portal.charts.css"');
const uiIdx = PORTAL_HTML.indexOf('href="/features/portal/portal.ui.css"');
const respIdx = PORTAL_HTML.indexOf('href="/features/portal/portal.responsive.css"');
check(
  "۱۳.۲۶ · portal.html: portal.ui.css دقیقاً یک‌بار بین charts و responsive لینک شده",
  chartsIdx > -1 && uiIdx > chartsIdx && respIdx > uiIdx && countOf(PORTAL_HTML, /portal\.ui\.css/g) === 1,
);

// ============================================================
// ۲) رندرر: هیرو گرافیکی، اکسنت KPI، empty-state — همه escape‌شده
// ============================================================
check(
  "۱۳.۲۶ · رندرر: هیرو برند + چیپ «پورتال مشتری» + وضعیت دارد",
  RENDERER.includes('class="portal-hero__brand"') &&
    RENDERER.includes('class="portal-hero__logo"') &&
    RENDERER.includes('class="portal-hero__eyebrow"') &&
    RENDERER.includes('class="portal-hero__status"'),
);
check(
  "۱۳.۲۶ · رندرر: نام مشتری و مزرعه همچنان از escapeHtml عبور می‌کنند",
  RENDERER.includes('<h1 class="portal-hero__name">${escapeHtml(') &&
    RENDERER.includes('class="portal-hero__farm">${escapeHtml(') &&
    !/\$\{customer\.(full_name|farm_name|province|county|customer_code)\}/.test(RENDERER),
);
check(
  "۱۳.۲۶ · رندرر: هر دو سری KPI (پورتال و داشبورد تحلیلی) نوار اکسنت دارند",
  countOf(RENDERER, /portal-kpi__accent/g) >= 2,
);
check(
  "۱۳.۲۶ · رندرر: پیام «خالی» آیکون دارد و متن از escapeHtml می‌آید",
  RENDERER.includes('class="portal-empty__icon"') &&
    /<span>\$\{escapeHtml\(message\)\}<\/span>/.test(RENDERER),
);

// ============================================================
// ۳) نمودارها: فقط لایهٔ ظاهری، بدون تغییر رفتار
// ============================================================
check(
  "۱۳.۲۶ · نمودارها: میلهٔ گوشه‌گرد + grid نقطه‌چین + tooltip خواناتر",
  /borderRadius: 8,/.test(CHARTS) &&
    /borderSkipped: false,/.test(CHARTS) &&
    /grid: \{ color: colors\.border, borderDash: \[4, 4\]/.test(CHARTS) &&
    /cornerRadius: 8,/.test(CHARTS) &&
    /padding: 10,/.test(CHARTS),
);
check(
  "۱۴.۳ · نمودارها: رفتار قبلی حفظ شده (خط چندگله/dash/autoSkip/tooltip فارسی)",
  // مسیر fill:true با حذف نمودار تک‌خطی به موتور trend منتقل شد
  /spanGaps: true,/.test(TREND) &&
    /borderDash: index === 0 \? \[\] : \[4, 3\]/.test(CHARTS) &&
    /autoSkip: true,/.test(CHARTS) &&
    /label: \(context\) => \{/.test(CHARTS),
);

// ============================================================
// ۴) صفحهٔ پورتال: ورودی‌های درون‌برنامه‌ای بدون دست‌زدن به مدل مسیر
// ============================================================
check(
  "بازطراحی · portal.html: App Bar + Bottom Nav + Drawer پوستهٔ اپ را می‌سازند",
  [
    'class="portal-appbar"',
    'id="portalBottomNav"',
    'id="portalNavPanel"',
    'id="portalThemeToggle"',
    'id="portalLogout"',
  ].every((token) => PORTAL_HTML.includes(token)) &&
    countOf(PORTAL_HTML, /class="portal-bottomnav__item"/g) === 5,
);
check(
  "بازطراحی · راهنما/تماس/درباره و کاشی‌های اضافی از پورتال حذف شده‌اند",
  !/class="portal-quick"/.test(PORTAL_HTML) &&
    !/class="portal-sections"/.test(PORTAL_HTML) &&
    !/id="main-header"/.test(PORTAL_HTML) &&
    !/id="main-footer"/.test(PORTAL_HTML) &&
    !/href="\/(help|contact|about)"/.test(PORTAL_HTML),
);
check(
  "بازطراحی · مدل ناوبری ۸ منو دارد و میان‌برهای تازه مسیر معتبر دارند",
  // ✅ ۱۴.۱۶ — منوی مستقل «روند شاخص‌ها» اضافه شد (مسیرهای معتبر ≥ ۲۱)
  countOf(PORTAL_HTML, /data-portal-menu="/g) === 8 &&
    countOf(PORTAL_HTML, /data-portal-route="/g) >= 21,
);
check(
  "۱۳.۲۶ · portal.html: هیچ فرم/دکمهٔ submit تازه‌ای اضافه نشده",
  !/<form\b/i.test(PORTAL_HTML) &&
    !/type="submit"/i.test(PORTAL_HTML) &&
    !/method="post"/i.test(PORTAL_HTML) &&
    !/contenteditable/i.test(PORTAL_HTML),
);

// ============================================================
// ۵) سه صفحهٔ اطلاعاتی: نوار جابه‌جایی + بازگشت + کارت‌های about
// ============================================================
const infoPages = [
  { key: "about", html: ABOUT_HTML },
  { key: "help", html: HELP_HTML },
  { key: "contact", html: CONTACT_HTML },
];

infoPages.forEach(({ key, html }) => {
  check(
    `۱۳.۲۶ · ${key}.html: نوار جابه‌جایی سه‌گانه با حالت فعال همان صفحه`,
    /<nav class="info-tabs"/.test(html) &&
      countOf(html, /class="info-tab[^"]*" href="\/(about|help|contact)"/g) === 3 &&
      html.includes(`class="info-tab is-active" href="/${key}" aria-current="page"`) &&
      countOf(html, /aria-current="page"/g) === 1,
  );
  check(
    `۱۳.۲۶ · ${key}.html: «بازگشت به پورتال» و پیوندهای مرتبط دست‌نخورده/موجودند`,
    /class="info-back" href="\/portal"/.test(html) &&
      /بازگشت به پورتال/.test(html) &&
      /<section class="info-cta"/.test(html),
  );
});

const ABOUT_IDS = [
  "softwareName",
  "softwareSummary",
  "softwareVersion",
  "softwareStartYear",
  "softwareLicense",
  "softwareFeatures",
  "devName",
  "devRole",
  "devNote",
  "devEmail",
  "devGithub",
];
check(
  "۱۳.۲۶ · about.html: کارت‌های «نرم‌افزار» و «توسعه‌دهنده» با شناسه‌های سرویس برگشتند",
  ABOUT_IDS.every((id) => ABOUT_HTML.includes(`id="${id}"`)) &&
    /class="info-facts"/.test(ABOUT_HTML),
);
check(
  "۱۳.۲۶ · help.html: گردش کار با فهرست شماره‌دار گرافیکی رندر می‌شود",
  /<ol class="info-steps">/.test(HELP_HTML) && !/style="padding-right:18px/.test(HELP_HTML),
);

// ============================================================
// ۶) CSS صفحه‌های اطلاعاتی: افزودنی، بدون شکستن قفل ۱۳.۲۵
// ============================================================
check(
  "۱۳.۲۶ · info-pages.css: کلاس‌های تازه تعریف شده‌اند",
  /\.info-tabs \{/.test(INFO_CSS) &&
    /\.info-tab\.is-active \{/.test(INFO_CSS) &&
    /\.info-cta__link \{/.test(INFO_CSS) &&
    /\.info-steps li \{/.test(INFO_CSS) &&
    /\.info-fact \{/.test(INFO_CSS),
);
check(
  "۱۳.۲۶ · info-pages.css: قفل‌های موج ۱۳.۲۵ نشکسته‌اند",
  /\.info-back \{/.test(INFO_CSS) &&
    /\.info-back:hover/.test(INFO_CSS) &&
    /min-height: 44px/.test(INFO_CSS),
);

// ============================================================
// ۷) مانیفست: میان‌برهای تازه + فیلدهای نصب‌پذیری دست‌نخورده
// ============================================================
const shortcutUrls = Array.isArray(manifest && manifest.shortcuts)
  ? manifest.shortcuts.map((item) => item && item.url)
  : [];
check(
  "۱۳.۲۶ · manifest: سه میان‌بر تازه برای صفحه‌های اطلاعاتی",
  ["/help", "/contact", "/about"].every((url) => shortcutUrls.includes(url)) &&
    shortcutUrls.length === 5,
);
check(
  "۱۳.۲۶ · manifest: start_url/scope/display و آیکون‌ها دست‌نخورده‌اند",
  Boolean(manifest) &&
    manifest.start_url === "/portal" &&
    manifest.scope === "/" &&
    manifest.display === "standalone" &&
    Array.isArray(manifest.icons) &&
    manifest.icons.some((icon) => icon.sizes === "192x192") &&
    manifest.icons.some((icon) => icon.sizes === "512x512") &&
    manifest.icons.some((icon) => icon.purpose === "maskable"),
);

// ============================================================
// ۸) service worker: قاعدهٔ داده دست‌نخورده (هیچ صفحه‌ای کش نمی‌شود)
// ============================================================
check(
  "۱۳.۲۶ · sw.js: فقط /offline.html precache می‌شود (بدون تغییر)",
  /const SHELL_ASSETS = \["\/offline\.html"\];/.test(SW) &&
    countOf(SW, /addAll\(/g) === 1 &&
    !/"\/(portal|about|help|contact)(\.html)?"/.test(SW),
);

// ============================================================
// ۹) ساختار خودِ لایهٔ بصری: کلاس، [hidden]، لمس، چاپ، حرکت
// ============================================================
const RESPONSIVE_CSS = read("Frontend/src/features/portal/portal.responsive.css");

check(
  "۱۳.۲۶ · portal.ui.css: همهٔ کلاس‌های تازه تعریف شده‌اند",
  [
    ".portal-hero__brand {",
    ".portal-hero__eyebrow {",
    ".portal-hero__status {",
    ".portal-kpi__accent {",
    ".portal-quick {",
    ".portal-quick__tile {",
    ".portal-quick__icon {",
    ".portal-empty__icon {",
    ".portal-nav__group {",
    ".portal-nav__sub--static .portal-nav__sublink {",
  ].every((needle) => UI_CSS.includes(needle)),
);
check(
  "۱۳.۲۶ · portal.ui.css: عناصر تازه قاعدهٔ صریح [hidden] دارند",
  /\.portal-quick\[hidden\],/.test(UI_CSS) &&
    /\.portal-quick__tile\[hidden\],/.test(UI_CSS) &&
    /\.portal-kpi__accent\[hidden\],/.test(UI_CSS) &&
    /\.portal-hero__brand\[hidden\],/.test(UI_CSS) &&
    /\.portal-empty__icon\[hidden\] \{/.test(UI_CSS) &&
    /display: none;/.test(UI_CSS),
);
check(
  "۱۳.۲۶ · portal.ui.css: هدف لمسی ≥۴۴px و بدون !important",
  /min-height: 64px;/.test(UI_CSS) &&
    /height: 44px;/.test(UI_CSS) &&
    countOf(sanitize(UI_CSS), /!important/g) === 0,
);
check(
  "۱۳.۲۶ · حرکت/چاپ: احترام به prefers-reduced-motion و قواعد چاپ",
  /@media \(prefers-reduced-motion: reduce\)/.test(RESPONSIVE_CSS) &&
    /@media print/.test(UI_CSS) &&
    /@media \(hover: hover\) and \(pointer: fine\)/.test(UI_CSS),
);

// ============================================================
// ۱۰) ثبت در npm و هر دو دروازهٔ کیفیت
// ============================================================
let pkg = null;
try {
  pkg = JSON.parse(PKG_RAW);
} catch {
  pkg = null;
}

check(
  "۱۳.۲۶ · npm: اسکریپت test:portal-ui ثبت شده است",
  pkg && pkg.scripts && pkg.scripts["test:portal-ui"] === "node portal-ui-test.mjs",
);
check(
  "۱۳.۲۶ · دروازهٔ کیفیت: هر دو runner (mjs و ps1) این گارد را می‌شناسند",
  /'test:portal-ui'/.test(GATE) && /'test:portal-ui'/.test(GATE_PS1),
);
check(
  "۱۳.۲۶ · گارد توازن CSS پورتال: portal.ui.css هم سنجیده می‌شود",
  /CSS_FILES = \[[\s\S]{0,400}?"portal\.ui\.css"/.test(BALANCE),
);
check(
  "۱۳.۲۶ · گارد PWA: بخش ۱۳.۲۶ (میان‌برها + صفحه‌های اطلاعاتی) اضافه شده",
  /۱۳\.۲۶/.test(PWA_TEST),
);

// ============================================================
// جمع‌بندی
// ============================================================
const passed = results.filter(Boolean).length;
const failed = results.length - passed;

console.log("");
console.log(`📊 portal UI guard: ${passed}/${results.length} PASS`);

if (failed > 0) {
  console.error(`❌ ${failed} بررسی ناموفق بود.`);
  process.exitCode = 1;
} else {
  console.log("GATE-PASS - پورتال گرافیکی و صفحه‌های اطلاعاتی درون‌برنامه‌ای سالم‌اند");
}
