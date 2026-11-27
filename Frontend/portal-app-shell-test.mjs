// ============================================================
//  گارد «پوستهٔ مستقل پورتال» — بازطراحی UI/UX
// ------------------------------------------------------------
//  چه چیزی را قفل می‌کند؟
//   ۱) هدر/فوتر سایت در پورتال لود/رندر نمی‌شوند.
//   ۲) App Bar + Bottom Nav + Drawer وجود دارند و ۵ مقصد اصلی‌اند.
//   ۳) KPIها و آخرین فعالیت‌ها داخل پنل داشبورد هستند، نه ریشهٔ صفحه.
//   ۴) کاشی‌های راهنما/تماس/درباره از پورتال حذف شده‌اند.
//   ۵) CSS پوسته فقط توکن رنگ دارد و آکولادهایش متوازن است.
//   ۶) ناوبری/تم/خروج در پوسته سیم‌کشی شده‌اند.
//
//  اجرا:  npm run test:portal-app      (در پوشهٔ Frontend)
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

const FILES = {
  html: "Frontend/src/pages/portal.html",
  appCss: "Frontend/src/features/portal/portal.app.css",
  shell: "Frontend/src/features/portal/portal.shell.js",
  appService: "Frontend/src/core/services/app.service.js",
  service: "Frontend/src/features/portal/portal.service.js",
  renderer: "Frontend/src/features/portal/portal.renderer.js",
  extra: "Frontend/src/features/portal/portal.extra.js",
  // ✅ بازبینی UI — گروه «داشبورد تحلیلی» فایل جدا شد ولی از نظر معنایی
  //    هنوز بخشی از «extra» است؛ گاردها هر دو را یک واحد می‌بینند.
  extraDashboard: "Frontend/src/features/portal/portal.extra.dashboard.js",
  menu: "Frontend/src/features/portal/portal.menu.js",
  packageJson: "Frontend/package.json",
  gateMjs: "tools/gate.mjs",
  gatePs1: "tools/gate.ps1",
};

const SRC = Object.fromEntries(
  Object.entries(FILES).map(([key, rel]) => [key, read(rel)]),
);
// «extra» = پروفایل/نصب اپ + گروه داشبورد (یک واحد معنایی)
SRC.extra = SRC.extra + "\n" + SRC.extraDashboard;

const countOf = (text, re) => (text.match(re) || []).length;

// ===== ۱) هدر/فوتر سایت =====
check(
  "پورتال: هدر/فوتر سایت حذف شده‌اند (نه تگ، نه CSS/JS)",
  !/id="main-header"/.test(SRC.html) &&
    !/id="main-footer"/.test(SRC.html) &&
    !/shared\/layouts\/Header\/header\.css/.test(SRC.html) &&
    !/shared\/layouts\/Footer\/footer\.css/.test(SRC.html) &&
    !/shared\/layouts\/Header\/header\.service/.test(SRC.html) &&
    !/shared\/layouts\/Footer\/footer\.service/.test(SRC.html) &&
    /data-layout="app"/.test(SRC.html),
);

check(
  "app.service: در پوستهٔ app هدر/فوتر init نمی‌شوند",
  /dataset\.layout === "app"/.test(SRC.appService) &&
    /initLayouts\(\)[\s\S]{0,400}?header\/footer skipped/.test(SRC.appService),
);

// ===== ۲) App Bar / Bottom Nav / Drawer =====
check(
  "پورتال: App Bar، Bottom Nav پنج‌تایی و Drawer کامل‌اند",
  [
    'id="portalAppbar"',
    'id="portalNavToggle"',
    'id="portalNavCurrent"',
    'id="portalBottomNav"',
    'id="portalNavPanel"',
    'id="portalNavBackdrop"',
    'id="portalNavClose"',
    'id="portalThemeToggle"',
    'id="portalLogout"',
  ].every((token) => SRC.html.includes(token)) &&
    countOf(SRC.html, /class="portal-bottomnav__item"/g) === 5,
);

check(
  "پورتال: هر پنج تب Bottom Nav مسیر/پنل معتبر دارند",
  [
    "#/dashboard",
    "#/farm/units",
    "#/hatchery/flocks",
    "#/weekly/list",
    "#/reports/visits",
  ].every((route) => SRC.html.includes(`data-portal-route="${route}"`)) &&
    !/data-portal-route="[^"]*\/(help|contact|about)"/.test(SRC.html),
);

// ===== ۳) KPIها و فعالیت‌ها داخل داشبورد =====
const dashStart = SRC.html.indexOf('data-portal-panel="dashboard"');
const dashEnd = SRC.html.indexOf('data-portal-panel="documents"');
const dashboardHtml =
  dashStart >= 0 && dashEnd > dashStart ? SRC.html.slice(dashStart, dashEnd) : "";

const drawerStart = SRC.html.indexOf('id="portalNavPanel"');
const drawerEnd = SRC.html.indexOf("</nav>", drawerStart);
const drawerHtml =
  drawerStart >= 0 && drawerEnd > drawerStart
    ? SRC.html.slice(drawerStart, drawerEnd)
    : "";

check(
  "خانه: فقط KPI و نمودارها می‌مانند؛ هیرو/فعالیت‌ها به Drawer رفته‌اند",
  /id="portalCounters"/.test(dashboardHtml) &&
    /id="portalDashboardCharts"/.test(dashboardHtml) &&
    !/id="portalHero"/.test(dashboardHtml) &&
    !/id="portalFlocks"/.test(dashboardHtml) &&
    !/id="portalWeeks"/.test(dashboardHtml) &&
    !/id="portalVisits"/.test(dashboardHtml) &&
    /id="portalHero"/.test(drawerHtml) &&
    /id="portalFlocks"/.test(drawerHtml) &&
    /id="portalWeeks"/.test(drawerHtml) &&
    /id="portalVisits"/.test(drawerHtml),
);

check(
  "داشبورد: فقط یک سری KPI دارد و خانه با نمودارها باز می‌شود",
  !/id="portalDashboardSummary"/.test(dashboardHtml) &&
    /repeat\(5, minmax\(0, 1fr\)\)/.test(SRC.appCss) &&
    /latest_week/.test(SRC.renderer) &&
    /data\.latest\?\.weeks\?\.\[0\]/.test(SRC.service) &&
    /scrollHomeToChartsOnce/.test(SRC.extra),
);

check(
  "ریشهٔ صفحه: اقدام سریع، کاشی‌های راهنما/تماس/درباره و فهرست‌های تکراری حذف شده‌اند",
  !/portal-home-actions/.test(SRC.html) &&
    !/id="portalQuick"/.test(SRC.html) &&
    !/class="portal-quick"/.test(SRC.html) &&
    !/class="portal-sections"/.test(SRC.html) &&
    !/href="\/(help|contact|about)"/.test(SRC.html) &&
    !/حساب کاربری/.test(SRC.html),
);

// ===== ۴) CSS پوسته =====
const cssNoComments = SRC.appCss.replace(/\/\*[\s\S]*?\*\//g, "");
check(
  "CSS: پوستهٔ app موجود، متوازن و بدون hex آزاد است",
  SRC.appCss.length > 4000 &&
    !/:\s*#(?:[0-9a-f]{3,8})\b/i.test(cssNoComments) &&
    (cssNoComments.match(/\{/g) || []).length ===
      (cssNoComments.match(/\}/g) || []).length,
);

check(
  "CSS: body قفل، محتوا اسکرول، Bottom Nav با safe-area",
  /body\[data-layout="app"\][\s\S]{0,160}?overflow:\s*hidden/.test(SRC.appCss) &&
    /\.portal-app__content[\s\S]{0,200}?overflow-y:\s*auto/.test(SRC.appCss) &&
    /env\(safe-area-inset-bottom\)/.test(SRC.appCss) &&
    /@media \(min-width: 1024px\)[\s\S]{0,1200}?\.portal-bottomnav\s*\{[^}]*display:\s*none/.test(
      SRC.appCss,
    ),
);

// ===== ۵) سیم‌کشی رفتاری =====
check(
  "پوسته: Bottom Nav/Drawer/تم/خروج سیم‌کشی شده‌اند",
  /portalBottomNav/.test(SRC.shell) &&
    /portalThemeToggleDrawer/.test(SRC.shell) &&
    /window\.themeService/.test(SRC.shell) &&
    /window\.authService/.test(SRC.shell) &&
    /portalNavClose/.test(SRC.shell),
);

check(
  "سرویس: Bottom Nav در حالت غیرفعال/بدون پرونده پنهان می‌شود",
  /portalBottomNav[\s\S]{0,120}?hidden\s*=\s*!enabled/.test(SRC.service),
);

// ===== ۶) ثبت در npm/gate =====
const pkg = (() => {
  try {
    return JSON.parse(SRC.packageJson);
  } catch {
    return {};
  }
})();

check(
  "npm/gate: گارد پوستهٔ اپ ثبت شده است",
  pkg?.scripts?.["test:portal-app"] === "node portal-app-shell-test.mjs" &&
    /test:portal-app/.test(SRC.gateMjs) &&
    /test:portal-app/.test(SRC.gatePs1),
);

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} بررسی`);
if (passed !== results.length) {
  console.log("FAIL - گارد پوستهٔ مستقل پورتال شکست خورد");
  process.exit(1);
}
console.log("GATE-PASS - پوستهٔ مستقل پورتال سالم است");
