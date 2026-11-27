// ============================================================
//  گارد «صیقل پورتال مشتری» — موج ۱۳.۲۵
// ------------------------------------------------------------
//  چه چیزی را قفل می‌کند؟
//   ۱) عدد و تاریخ: یک منبع واحد (`formatNumberFa` / `faNumber` /
//      `jalaliDate`) با ارقام فارسی، جداکنندهٔ هزارگان «٬» و اعشار «٫».
//   ۲) جدول: هر دو خانوادهٔ جدول پورتال کارتی می‌شوند (≤۷۶۸px) و
//      `decorateTables` جدول تجهیزات فارم را هم می‌پوشاند.
//   ۳) ناوبری: ورودی «پورتال» در هدر + «بازگشت به پورتال» در سه
//      صفحهٔ اطلاعاتی + منطق درست active (بدون includes روی «/»).
//   ۴) هدر: جای‌گیر ضد CLS، ارتفاع واقعی `--header-h`، ردیف دوم
//      بی‌محتوا در موبایل و هدف لمسی ۴۴px.
//   ۵) دسترس‌پذیری: skip-link، حذف aria-selected نامعتبر، ناحیهٔ
//      زندهٔ درست، تلهٔ فوکوس drawer.
//   ۶) مجوزها: `mode="disable"` روی <a> واقعاً غیرفعال می‌شود.
//   ۷) نمودار: fallback متنی + کنترل شلوغی برچسب‌ها.
//
//  اجرا:  npm run test:portal-polish      (در پوشهٔ Frontend)
// ============================================================
import fs from "node:fs";
import path from "node:path";

import { formatNumberFa } from "./src/core/utils/string.utils.js";
import { faNumber, jalaliDate } from "./src/features/portal/portal.renderer.js";
import { chartShellHtml, specSummaryRows } from "./src/features/portal/portal.charts.js";
import { TABLE_SELECTORS, decorateTables } from "./src/features/portal/portal.table.js";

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

const SRC = {
  portalHtml: read("Frontend/src/pages/portal.html"),
  portalCss: read("Frontend/src/features/portal/portal.css"),
  chartCss: read("Frontend/src/features/portal/portal.charts.css"),
  charts: read("Frontend/src/features/portal/portal.charts.js"),
  views: read("Frontend/src/features/portal/portal.views.js"),
  // ✅ بازبینی UI — هلپرهای خالص نمایش (عدد/تاریخ/برچسب) جدا شدند
  viewsParts: read("Frontend/src/features/portal/portal.views.parts.js"),
  shell: read("Frontend/src/features/portal/portal.shell.js"),
  headerHtml: read("Frontend/src/shared/layouts/Header/header.html"),
  headerCss: read("Frontend/src/shared/layouts/Header/header.css"),
  headerService: read("Frontend/src/shared/layouts/Header/header.service.js"),
  permission: read("Frontend/src/core/services/permission.service.js"),
  globalCss: read("Frontend/src/styles/global.css"),
  infoCss: read("Frontend/src/styles/info-pages.css"),
  about: read("Frontend/src/pages/about.html"),
  help: read("Frontend/src/pages/help.html"),
  contact: read("Frontend/src/pages/contact.html"),
  pkg: read("Frontend/package.json"),
  gate: read("tools/gate.mjs"),
  gatePs1: read("tools/gate.ps1"),
};

// ============================================================
// ۱) عدد فارسی — منبع واحد
// ============================================================
check(
  "۱۳.۲۵ · formatNumberFa: هزارگان «٬» و ارقام فارسی",
  formatNumberFa(1234567) === "۱٬۲۳۴٬۵۶۷" && formatNumberFa(420) === "۴۲۰",
);
check(
  "۱۳.۲۵ · formatNumberFa: اعشار «٫» با رقم دلخواه",
  formatNumberFa(4.25, { digits: 1 }) === "۴٫۳" &&
    formatNumberFa(112233.4, { digits: 1, group: false }) === "۱۱۲۲۳۳٫۴",
);
check(
  "۱۳.۲۵ · formatNumberFa: ورودی فارسی/عربی/کاما پذیرفته می‌شود",
  formatNumberFa("۱۲۳۴") === "۱٬۲۳۴" && formatNumberFa("1,234.5") === "۱٬۲۳۴٫۵",
);
check(
  "۱۳.۲۵ · formatNumberFa: مقدار نامعتبر ⇒ «—» و صفر ⇒ «۰»",
  formatNumberFa(null) === "—" &&
    formatNumberFa(undefined) === "—" &&
    formatNumberFa("") === "—" &&
    formatNumberFa("abc") === "—" &&
    formatNumberFa(0) === "۰",
);
check(
  "۱۳.۲۵ · faNumber رندرر از همان منبع استفاده می‌کند",
  faNumber(1234) === "۱٬۲۳۴" && faNumber(null) === "—" && faNumber("x") === "—",
);

// ============================================================
// ۲) تاریخ شمسی در نماها
// ============================================================
check(
  "۱۳.۲۵ · jalaliDate: ISO ⇒ شمسی با ارقام فارسی",
  /^[۰-۹]{4}\/[۰-۹]{2}\/[۰-۹]{2}$/.test(jalaliDate("2025-03-01")) &&
    jalaliDate("") === "—" &&
    jalaliDate("not-a-date") === "—",
);
check(
  "۱۳.۲۵ · نماها تاریخ/عدد لاتین چاپ نمی‌کنند (بدون toLocaleString en-US)",
  // ✅ هلپرهای عدد/تاریخ در فایل جدا هستند ⇒ هر دو با هم سنجیده می‌شوند
  !/\.toLocaleString\(\s*"en-US"\s*\)\s*;/.test(SRC.views + SRC.viewsParts) &&
    /dateOf\(/.test(SRC.views + SRC.viewsParts) &&
    /jalaliDate/.test(SRC.viewsParts) &&
    /faNumber/.test(SRC.viewsParts),
);

// ============================================================
// ۳) جدول — هر دو خانواده کارتی می‌شوند
// ============================================================
check(
  "۱۳.۲۵ · decorateTables هر دو سلکتور جدول را می‌شناسد",
  TABLE_SELECTORS.includes("table.portal-table") &&
    TABLE_SELECTORS.includes("table.portal-farm__items"),
);

check(
  "۱۳.۲۵ · decorateTables جدول تجهیزات فارم را برچسب/کارتی می‌کند",
  (() => {
    const cell = () => {
      const attrs = {};
      return {
        getAttribute: (key) => (key in attrs ? attrs[key] : null),
        setAttribute: (key, value) => {
          attrs[key] = String(value);
        },
      };
    };
    const headCells = ["#", "دسته"].map((textContent) => ({ textContent }));
    const bodyCells = [["1", "فن"].map(() => cell())];
    const table = cell();
    table.querySelectorAll = (selector) => {
      if (selector === "thead th") return headCells;
      if (selector === "tbody tr") {
        return bodyCells.map((cells) => ({
          querySelectorAll: (inner) => (inner === "td" ? cells : []),
        }));
      }
      return [];
    };

    const root = {
      querySelectorAll: (selector) =>
        selector === "table.portal-farm__items" ? [table] : [],
    };

    const touched = decorateTables(root);
    return (
      touched === 3 &&
      table.getAttribute("data-cards") === "1" &&
      bodyCells[0][0].getAttribute("data-label") === "#" &&
      bodyCells[0][1].getAttribute("data-label") === "دسته"
    );
  })(),
);

check(
  "۱۳.۲۵ · CSS: کارتی‌شدن ≤۷۶۸px برای جدول پورتال و فارم",
  /table\.portal-table\[data-cards="1"\],\s*\n\s*table\.portal-farm__items\[data-cards="1"\]/.test(
    SRC.portalCss,
  ),
);

check(
  "۱۳.۲۵ · CSS: جدول اسکرول افقی داخل نگه‌دارنده می‌گیرد (نه بدنهٔ صفحه)",
  /\.portal-views__table-wrap \{[\s\S]{0,160}?overflow-x: auto;/.test(SRC.portalCss) &&
    /overscroll-behavior-x: contain;/.test(
      read("Frontend/src/features/portal/portal.responsive.css"),
    ),
);

// ============================================================
// ۴) ورودی پورتال در هدر + بازگشت از صفحات اطلاعاتی
// ============================================================
check(
  "۱۳.۲۵ · هدر: لینک «پورتال» با مجوز customer.portal.view",
  /<a href="\/portal"[^>]*data-permission="customer\.portal\.view"/.test(SRC.headerHtml),
);

check(
  "۱۳.۲۵ · هدر: نوار ناوبری با data-permission-any پنهان می‌شود",
  /header-wrapper_center"[\s\S]{0,220}?data-permission-any="[^"]*customer\.portal\.view/.test(
    SRC.headerHtml,
  ),
);

check(
  "۱۳.۲۵ · سه صفحهٔ اطلاعاتی «بازگشت به پورتال» دارند",
  [SRC.about, SRC.help, SRC.contact].every(
    (html) => /class="info-back" href="\/portal"/.test(html) && /بازگشت به پورتال/.test(html),
  ),
);

check(
  "۱۳.۲۵ · CSS لینک بازگشت تعریف شده (آستانهٔ لمسی ۴۴px در موبایل)",
  /\.info-back \{/.test(SRC.infoCss) &&
    /\.info-back:hover/.test(SRC.infoCss) &&
    /min-height: 44px/.test(SRC.infoCss),
);

// ============================================================
// ۵) هدر: CLS + active + ردیف دوم
// ============================================================
check(
  "۱۳.۲۵ · هدر: جای‌گیر ضد CLS برای #main-header",
  /#main-header \{\s*display: block;\s*min-height: 60px;/.test(SRC.headerCss),
);

check(
  "۱۳.۲۵ · هدر: دراپ‌داون‌ها از ارتفاع واقعی --header-h استفاده می‌کنند",
  /syncHeaderHeight\(\)/.test(SRC.headerService) &&
    /setProperty\("--header-h"/.test(SRC.headerService) &&
    /top: var\(--header-h, 60px\)/.test(SRC.headerCss) &&
    /top: var\(--header-h, 52px\)/.test(SRC.headerCss),
);

check(
  "۱۳.۲۵ · هدر: برچسب آیتم‌ها در ≤۷۶۸px پنهان نمی‌شود (ردیف دوم خالی نماند)",
  /\.header-nav-item span \{\s*display: inline;/.test(SRC.headerCss),
);

check(
  "۱۳.۲۵ · هدر: حالت active با تطابق دقیق مسیر (باگ includes روی «/»)",
  SRC.headerService.includes("startsWith(`${href}/`)") &&
    !SRC.headerService.includes("href && currentPath.includes(href)"),
);

check(
  "۱۳.۲۵ · هدر: آیتم ناوبری زیر ۴۸۰px هدف لمسی ۴۴px دارد",
  /@media \(max-width: 480px\)[\s\S]{0,1000}?\.header-nav-item \{[\s\S]{0,200}?min-width: 44px;/.test(
    SRC.headerCss,
  ),
);

// ============================================================
// ۶) دسترس‌پذیری پورتال
// ============================================================
check(
  "۱۳.۲۵ · پورتال: skip-link به محتوای اصلی + مقصد قابل‌فوکوس",
  /<a class="portal-skip" href="#portalMain">/.test(SRC.portalHtml) &&
    /id="portalMain" tabindex="-1"/.test(SRC.portalHtml),
);

check(
  "۱۳.۲۵ · پورتال: skip-link در CSS فقط با فوکوس دیده می‌شود",
  /\.portal-skip \{/.test(read("Frontend/src/features/portal/portal.responsive.css")) &&
    /\.portal-skip:focus,/.test(read("Frontend/src/features/portal/portal.responsive.css")),
);

check(
  "۱۳.۲۵ · پورتال: aria-selected نامعتبر روی <a> حذف شده (جایش aria-current)",
  !/aria-selected=/.test(SRC.portalHtml) && /setAttribute\("aria-current", "page"\)/.test(SRC.shell),
);

check(
  "۱۳.۲۵ · پورتال: ناحیهٔ زنده محدود و درست است",
  !/id="portalHero" aria-live/.test(SRC.portalHtml) &&
    /id="portalStatus" class="portal-status" role="status" aria-live="polite"/.test(SRC.portalHtml) &&
    /id="portalCounters" aria-live="polite" aria-atomic="true"/.test(SRC.portalHtml),
);

check(
  "۱۳.۲۵ · drawer: تلهٔ فوکوس + بازگشت فوکوس به همبرگری",
  /focusNavPanel\(\)/.test(SRC.shell) &&
    /restoreNavFocus\(\)/.test(SRC.shell) &&
    /event\.key === "Tab" && this\.navOpen/.test(SRC.shell),
);

// ============================================================
// ۷) مجوزها: غیرفعال‌سازی واقعی <a>
// ============================================================
check(
  "۱۳.۲۵ · مجوز: <a> در mode=disable واقعاً غیرفعال می‌شود",
  /aria-disabled/.test(SRC.permission) &&
    /permHrefSaved/.test(SRC.permission) &&
    /el\.removeAttribute\("href"\)/.test(SRC.permission),
);

check(
  "۱۳.۲۵ · CSS سراسری: .is-disabled نشانهٔ بصری دارد (نه فقط در پنل مدیریت)",
  /\.is-disabled,/.test(SRC.globalCss) && /cursor: not-allowed;/.test(SRC.globalCss),
);

// ============================================================
// ۸) نمودار: fallback متنی و کنترل شلوغی
// ============================================================
check(
  "۱۳.۲۵ · specSummaryRows: هر برچسب یک ردیف با همهٔ سری‌ها",
  (() => {
    const rows = specSummaryRows({
      data: {
        labels: ["هفتهٔ ۱", "هفتهٔ ۲"],
        datasets: [
          { label: "وزن", data: [100, 200] },
          { label: "دان", data: [10, 20] },
        ],
      },
    });
    return (
      rows.length === 2 &&
      rows[1].label === "هفتهٔ ۲" &&
      rows[1].values.length === 2 &&
      rows[1].values[0].value === 200 &&
      specSummaryRows(null).length === 0 &&
      specSummaryRows({}).length === 0
    );
  })(),
);

check(
  "۱۳.۲۵ · chartShellHtml: جدول دادهٔ نمودار (fallback متنی) می‌سازد",
  (() => {
    const html = chartShellHtml({
      id: "portalChartWeight",
      title: "روند وزن",
      rows: [
        { label: "هفتهٔ ۱", values: [{ name: "وزن", value: 180 }] },
        { label: "هفتهٔ ۲", values: [{ name: "وزن", value: 1200 }] },
      ],
    });
    return (
      html.includes('canvas id="portalChartWeight"') &&
      html.includes('class="portal-chart__data"') &&
      html.includes("<table") &&
      html.includes("۱٬۲۰۰") &&
      html.includes("۱۸۰")
    );
  })(),
);

check(
  "۱۳.۲۵ · chartShellHtml: بدون rows همان پوستهٔ قبلی است (سازگار)",
  !chartShellHtml({ id: "portalChartWeight", title: "x" }).includes("portal-chart__data") &&
    chartShellHtml({ id: "", title: "x" }) === "",
);

check(
  "۱۳.۲۵ · CSS نمودار: جدول داده اسکرول‌پذیر و بدون position:fixed",
  /\.portal-chart__data-wrap \{[\s\S]{0,200}?overflow-x: auto;/.test(SRC.chartCss) &&
    !/position:\s*fixed/.test(SRC.chartCss),
);

check(
  "۱۳.۲۵ · محورها: برچسب‌ها autoSkip و عدد محور با جداکننده",
  /autoSkip: true/.test(SRC.charts) &&
    /maxTicksLimit: 8/.test(SRC.charts) &&
    /maxTicksLimit: 6/.test(SRC.charts) &&
    /callback: \(value\) => formatValue\(value\)/.test(SRC.charts),
);

// ============================================================
// ۹) ثبت در npm و دروازهٔ کیفیت
// ============================================================
check(
  "۱۳.۲۵ · اسکریپت npm و gate هر دو گارد این موج را می‌شناسند",
  (() => {
    try {
      const pkg = JSON.parse(SRC.pkg);
      return (
        pkg.scripts?.["test:portal-polish"] === "node portal-wave1325-test.mjs" &&
        pkg.scripts?.["test:portal-css"] === "node portal-css-balance-test.mjs" &&
        /test:portal-polish/.test(SRC.gate) &&
        /test:portal-css/.test(SRC.gate) &&
        /test:portal-polish/.test(SRC.gatePs1) &&
        /test:portal-css/.test(SRC.gatePs1)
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
console.log(`  صیقل پورتال مشتری — ${passed}/${results.length} بررسی`);
console.log("============================================================");

if (passed !== results.length) {
  console.log(`\n❌ ${results.length - passed} بررسی ناموفق`);
  process.exitCode = 1;
  console.log("FAIL - گارد صیقل پورتال شکست خورد");
} else {
  console.log("GATE-PASS - پورتال مشتری صیقل‌خورده است");
}
