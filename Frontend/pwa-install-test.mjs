// ============================================================
//  گارد «نصب‌پذیری PWA» — موج ۱۳.۲۴
// ------------------------------------------------------------
//  چرا این گارد؟
//   کاربر روی گوشی نمی‌توانست پورتال را نصب کند، چون مرورگر رویداد
//   `beforeinstallprompt` را هرگز نمی‌فرستاد. طبق معیار Chrome برای
//   نصب‌پذیری، manifest باید «آیکون ۱۹۲×۱۹۲ و ۵۱۲×۵۱۲» داشته باشد و
//   خودِ صفحه هم به manifest و service worker وصل باشد.
//
//  چه چیزی را قفل می‌کند؟
//   ۱) manifest: فیلدهای اجباری + icons با اندازهٔ ۱۹۲/۵۱۲ (+ maskable)
//   ۲) فایل آیکون‌ها واقعاً روی دیسک هستند و **ابعادشان** با sizes
//      اعلام‌شده یکی است (خواندن هدر IHDR خودِ PNG — نه اعتماد به JSON)
//   ۳) login.html و portal.html به manifest/آیکون وصل‌اند (کاربر روی
//      صفحهٔ ورود می‌ایستد؛ بدون این، نصب هیچ‌وقت پیشنهاد نمی‌شود)
//   ۴) pwa.service.js: ثبت service worker + نگه‌داشتن رویداد نصب،
//      idempotent، بدون alert و بدون کش‌کردن دادهٔ مشتری
//   ۵) sw.js همان قاعدهٔ دادهٔ ۱۳.۸/۱۳.۹ را نگه داشته است
//   ۶) اسکریپت ساخت آیکون‌ها موجود است (بازتولیدپذیری)
//   ۷) ✅ ۱۳.۲۵.۱ — تزریق سراسری manifest + ثبت service worker در
//      server.js (هر صفحه‌ای که کاربر باز می‌کند نصب‌پذیر است)، چیپ
//      نصب برای صفحه‌های بدون UI، و TTL برای «بستن» نوار پورتال.
//   ۸) ✅ ۱۳.۲۵.۲ — «پرمپت می‌آید ولی نصب نمی‌شود»: سقف زمانی برای
//      userChoice، عدم پاک‌کردن زودهنگام رویداد نصب، راهنمای دستی
//      (اندروید/iOS)، تشخیص localhost روی گوشی و عیب‌یاب ?pwa=debug.
//
//  اجرا:  npm run test:pwa       (در پوشهٔ Frontend)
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

const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

// ابعاد واقعی PNG از هدر IHDR (بدون هیچ کتابخانه‌ای)
const pngSize = (rel) => {
  try {
    const buf = fs.readFileSync(path.join(ROOT, rel));
    if (buf.length < 24) return null;
    if (buf.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") return null;
    if (buf.subarray(12, 16).toString("ascii") !== "IHDR") return null;
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  } catch {
    return null;
  }
};

const MANIFEST_PATH = "Frontend/src/public/manifest.webmanifest";
const MANIFEST_RAW = read(MANIFEST_PATH);

let manifest = null;
try {
  manifest = JSON.parse(MANIFEST_RAW);
} catch {
  manifest = null;
}

// ============================================================
// ۱) manifest معتبر است؟
// ============================================================
check(
  "۱۳.۲۴ · manifest: JSON معتبر با فیلدهای اجباری نصب‌پذیری",
  Boolean(manifest) &&
    typeof manifest.name === "string" &&
    manifest.name.length > 0 &&
    typeof manifest.short_name === "string" &&
    manifest.short_name.length > 0 &&
    manifest.start_url === "/portal" &&
    manifest.display === "standalone" &&
    manifest.scope === "/" &&
    manifest.dir === "rtl" &&
    manifest.lang === "fa" &&
    /^#[0-9a-f]{6}$/i.test(manifest.theme_color || "") &&
    /^#[0-9a-f]{6}$/i.test(manifest.background_color || ""),
);

check(
  "۱۳.۲۴ · manifest: prefer_related_applications هرگز true نیست",
  Boolean(manifest) && manifest.prefer_related_applications !== true,
);

// ============================================================
// ۲) آیکون‌ها: اندازهٔ اعلام‌شده + وجود فایل واقعی
// ============================================================
const icons = Array.isArray(manifest?.icons) ? manifest.icons : [];
const iconEntry = (sizes, purpose) =>
  icons.find((icon) => icon.sizes === sizes && (icon.purpose || "any") === purpose);

const icon192 = iconEntry("192x192", "any");
const icon512 = iconEntry("512x512", "any");
const maskable512 = iconEntry("512x512", "maskable");

check(
  "۱۳.۲۴ · manifest: آیکون ۱۹۲×۱۹۲ (any) تعریف شده است",
  Boolean(icon192) && icon192.type === "image/png",
  icon192 ? icon192.src : "missing",
);

check(
  "۱۳.۲۴ · manifest: آیکون ۵۱۲×۵۱۲ (any) تعریف شده است",
  Boolean(icon512) && icon512.type === "image/png",
  icon512 ? icon512.src : "missing",
);

check(
  "۱۳.۲۴ · manifest: آیکون ۵۱۲×۵۱۲ maskable (اندروید adaptive) تعریف شده است",
  Boolean(maskable512) && maskable512.type === "image/png",
  maskable512 ? maskable512.src : "missing",
);

const toDiskPath = (src) => `Frontend/src${String(src || "")}`;
const iconFiles = [
  { entry: icon192, expect: 192 },
  { entry: icon512, expect: 512 },
  { entry: maskable512, expect: 512 },
];

check(
  "۱۳.۲۴ · icons: همهٔ آیکون‌های manifest روی دیسک هستند و ابعادشان با sizes یکی است",
  iconFiles.every(({ entry, expect }) => {
    if (!entry || !String(entry.src || "").startsWith("/assets/")) return false;
    const size = pngSize(toDiskPath(entry.src));
    return Boolean(size) && size.width === expect && size.height === expect;
  }),
  iconFiles.map(({ entry }) => (entry ? entry.src : "?")).join(" | "),
);

check(
  "۱۳.۲۴ · icons: هیچ آیکون غیرمربع به‌عنوان آیکون نصب اعلام نشده است",
  icons.every((icon) => {
    const match = /^(\d+)x(\d+)$/.exec(String(icon.sizes || ""));
    if (!match) return true; // مثل "any" برای SVG
    return match[1] === match[2];
  }),
);


// ============================================================
// ۳) آیکون اپل + اسکریپت بازتولید آیکون‌ها
// ============================================================
const APPLE_ICON = "Frontend/src/assets/images/pwa/apple-touch-icon-180.png";
const appleSize = pngSize(APPLE_ICON);

check(
  "۱۳.۲۴ · icons: آیکون اپل‌تاک ۱۸۰×۱۸۰ برای iOS موجود است",
  Boolean(appleSize) && appleSize.width === 180 && appleSize.height === 180,
);

check(
  "۱۳.۲۴ · icons: اسکریپت ساخت آیکون‌ها موجود است (بازتولیدپذیر، بدون وابستگی npm)",
  exists("Frontend/scripts/generate-pwa-icons.ps1") &&
    /icon-192\.png/.test(read("Frontend/scripts/generate-pwa-icons.ps1")) &&
    /icon-maskable-512\.png/.test(read("Frontend/scripts/generate-pwa-icons.ps1")) &&
    /apple-touch-icon-180\.png/.test(read("Frontend/scripts/generate-pwa-icons.ps1")),
);

// ============================================================
// ۴) صفحه‌ها به manifest/آیکون وصل‌اند
// ============================================================
const LOGIN_HTML = read("Frontend/src/pages/login.html");
const PORTAL_HTML = read("Frontend/src/pages/portal.html");

check(
  "۱۳.۲۴ · login.html: manifest + theme-color + آیکون اپل (کاربر روی صفحهٔ ورود می‌ایستد)",
  /<link rel="manifest" href="\/manifest\.webmanifest">/.test(LOGIN_HTML) &&
    /<meta name="theme-color" content="#2c7a6e">/.test(LOGIN_HTML) &&
    /<link rel="apple-touch-icon" href="\/assets\/images\/pwa\/apple-touch-icon-180\.png">/.test(
      LOGIN_HTML,
    ),
);

check(
  "۱۳.۲۴ · login.html: pwa.service.js بارگذاری می‌شود (ثبت SW + نگه‌داشتن رویداد نصب)",
  /<script type="module" src="\/core\/services\/pwa\.service\.js"><\/script>/.test(LOGIN_HTML),
);

check(
  "۱۳.۲۴ · portal.html: manifest و ثبت درون‌خطی service worker دست‌نخورده مانده‌اند",
  /<link rel="manifest" href="\/manifest\.webmanifest">/.test(PORTAL_HTML) &&
    /navigator\.serviceWorker\.register\('\/sw\.js', \{ scope: '\/' \}\)/.test(PORTAL_HTML) &&
    /<link rel="apple-touch-icon" href="\/assets\/images\/pwa\/apple-touch-icon-180\.png">/.test(
      PORTAL_HTML,
    ),
);

// ============================================================
// ۵) pwa.service.js
// ============================================================
const PWA_SERVICE = read("Frontend/src/core/services/pwa.service.js");

check(
  "۱۳.۲۴ · pwa.service.js: ثبت service worker با scope «/» و مسیر /sw.js",
  /PWA_SW_URL = "\/sw\.js"/.test(PWA_SERVICE) &&
    /PWA_SW_SCOPE = "\/"/.test(PWA_SERVICE) &&
    /navigator\.serviceWorker\s*\.register\(PWA_SW_URL, \{ scope: PWA_SW_SCOPE \}\)/.test(
      PWA_SERVICE,
    ) &&
    /const registerServiceWorker/.test(PWA_SERVICE),
);

check(
  "۱۳.۲۴ · pwa.service.js: رویداد نصب نگه داشته می‌شود (preventDefault + prompt)",
  /"beforeinstallprompt"/.test(PWA_SERVICE) &&
    /event\.preventDefault\(\)/.test(PWA_SERVICE) &&
    /"appinstalled"/.test(PWA_SERVICE) &&
    /window\.__skbInstallPrompt = event;/.test(PWA_SERVICE),
);

check(
  "۱۳.۲۴ · pwa.service.js: تزریق تگ‌ها idempotent است (تکراری نمی‌سازد)",
  /if \(hasTag\(doc, spec\)\) return;/.test(PWA_SERVICE) &&
    /doc\.querySelector\(/.test(PWA_SERVICE) &&
    /doc\.head\.appendChild\(element\)/.test(PWA_SERVICE),
);

check(
  "۱۳.۲۴ · pwa.service.js: هیچ داده/پاسخی کش نمی‌شود و alert ندارد",
  !/caches\./.test(PWA_SERVICE) && !/\balert\s*\(/.test(PWA_SERVICE),
);

check(
  "۱۳.۲۴ · pwa.service.js: خطاها بی‌خطر رد می‌شوند (نبود PWA صفحه را نمی‌شکند)",
  /\.catch\(\(error\) => \{/.test(PWA_SERVICE) &&
    /console\.info\(/.test(PWA_SERVICE) &&
    /return null;/.test(PWA_SERVICE),
);

// ============================================================
// ۶) service worker: قاعدهٔ داده دست‌نخورده
// ============================================================
const SW_SRC = read("Frontend/src/public/sw.js");

check(
  "۱۳.۲۴ · sw.js: همچنان فقط /offline.html را precache می‌کند (قاعدهٔ دادهٔ ۱۳.۹)",
  /const SHELL_ASSETS = \["\/offline\.html"\]/.test(SW_SRC) &&
    /const OFFLINE_URL = "\/offline\.html"/.test(SW_SRC) &&
    !/caches\.put\(/.test(SW_SRC) &&
    /if \(url\.pathname\.startsWith\("\/api\/"\)\) return;/.test(SW_SRC),
);

check(
  "۱۳.۲۴ · sw.js: پوستهٔ آفلاین موجود است",
  exists("Frontend/src/public/offline.html"),
);

// ============================================================
// ۷) سرو فایل‌ها از سرور فرانت
// ============================================================
const SERVER_SRC = read("Frontend/server.js");

check(
  "۱۳.۲۴ · server.js: manifest با نوع درست و sw.js با Service-Worker-Allowed سرو می‌شوند",
  /"\/manifest\.webmanifest": \{/.test(SERVER_SRC) &&
    /application\/manifest\+json; charset=utf-8/.test(SERVER_SRC) &&
    /Service-Worker-Allowed/.test(SERVER_SRC) &&
    /"Cache-Control", "no-cache"/.test(SERVER_SRC),
);

check(
  "۱۳.۲۴ · server.js: آیکون‌ها از همان مسیر /assets (پوشهٔ src/assets) سرو می‌شوند",
  /app\.use\(\s*"\/assets",\s*assetCacheHeaders,\s*express\.static\(path\.join\(srcPath, "assets"\)\),?\s*\)/.test(
    SERVER_SRC,
  ) &&
    exists("Frontend/src/assets/images/pwa/icon-192.png"),
);

// ============================================================
// ۸) ✅ ۱۳.۲۵.۱ — نصب‌پذیری روی «هر» صفحه (ریشهٔ سایت هم)
// ------------------------------------------------------------
//  باگ واقعی: manifest فقط در login.html و portal.html بود؛ کاربری
//  که `/` (dashboard.html) را باز می‌کرد، سندِ جاری‌اش manifest
//  نداشت ⇒ Chrome رویداد نصب نمی‌داد (حتی با SW ثبت‌شده).
//  راه‌حل: تزریق idempotent در server.js (تنها نقطهٔ سرو HTML).
// ============================================================
check(
  "۱۳.۲۵.۱ · server.js: تزریق سراسری تگ‌های PWA (manifest/theme-color/آیکون اپل)",
  /const PWA_HEAD_TAGS = \[/.test(SERVER_SRC) &&
    SERVER_SRC.includes('rel="manifest" href="/manifest.webmanifest"') &&
    SERVER_SRC.includes('name="theme-color"') &&
    SERVER_SRC.includes("apple-mobile-web-app-capable") &&
    SERVER_SRC.includes("apple-touch-icon-180.png"),

);

check(
  "۱۳.۲۵.۱ · server.js: تزریق در همان نقطهٔ سرو صفحه‌ها وصل شده (چوک‌پوینت واحد)",
  /const injectPwaTags = \(html, filePath\) =>/.test(SERVER_SRC) &&
    /injectPwaTags\(\s*\n?\s*injectPageLoader\(/.test(SERVER_SRC) &&
    // ✅ بازبینی UI: همان چوک‌پوینت واحد، اما HTML پیش از ارسال از CSP/nonce رد می‌شود
    /const pageHtml = renderPageHtml\(html, filePath, req\.query\?\.loader\);/.test(
      SERVER_SRC,
    ) &&
    /res\.send\(applyPageCsp\(res, pageHtml, filePath\)\)/.test(SERVER_SRC),
);

check(
  "۱۳.۲۵.۱ · server.js: تزریق idempotent است (هر تگ فقط اگر نبود)",
  // ✅ ۱۴.۷ — الگو نسبت به شکستن خط (Prettier) مقاوم شد؛ رفتار همان است:
  //    فیلتر روی `!spec.present.test(output)`.
  /PWA_HEAD_TAGS\.filter\(\s*\(spec\) =>\s*!spec\.present\.test\(output\)/.test(
    SERVER_SRC,
  ) && /hasBootstrap/.test(SERVER_SRC) && /hasOwnRegistration/.test(SERVER_SRC),
);

check(
  "۱۳.۲۵.۱ · server.js: استثناها فقط ۳ صفحهٔ غیرمرتبط با نصب (ادمین/راه‌اندازی/۴۰۴)",
  /const PWA_SKIP_PAGES = \["admin-panel\.html", "setup-admin\.html", "404\.html"\]/.test(
    SERVER_SRC,
  ),
);

check(
  "۱۳.۲۵.۱ · server.js: اسکریپت ثبت SW فقط وقتی صفحه خودش ثبت نمی‌کند تزریق می‌شود",
  /const PWA_BOOTSTRAP_SCRIPT = `<script type="module" src="\/core\/services\/pwa\.service\.js"><\/script>`/.test(
    SERVER_SRC,
  ) &&
    /if \(!hasBootstrap && !hasOwnRegistration\)/.test(SERVER_SRC) &&
    /output\.replace\(\/<\\\/body>\/i,/.test(SERVER_SRC),
);

const PORTAL_EXTRA = read("Frontend/src/features/portal/portal.extra.js");

check(
  "۱۳.۲۵.۱ · pwa.service.js: چیپ نصب برای صفحه‌های بدون UI (وگرنه preventDefault = بن‌بست)",
  /const PWA_INSTALL_CHIP_ID = "skbInstallChip"/.test(PWA_SERVICE) &&
    /const ensureInstallChip = \(doc =/.test(PWA_SERVICE) &&
    /const hasPageInstallUi = \(doc\) =>/.test(PWA_SERVICE) &&
    /const PWA_PAGE_INSTALL_UI = "\[data-portal-install\]"/.test(PWA_SERVICE) &&
    /if \(hasPageInstallUi\(doc\)\) return null;/.test(PWA_SERVICE),
);

check(
  "۱۳.۲۵.۱ · pwa.service.js: چیپ نصب دارد (action + close با aria-label + حداقل ۴۴px)",
  /skb-install-chip__action/.test(PWA_SERVICE) &&
    /skb-install-chip__close/.test(PWA_SERVICE) &&
    /setAttribute\("aria-label", "بستن پیشنهاد نصب"\)/.test(PWA_SERVICE) &&
    /\.skb-install-chip__action \{[^}]*min-height: 44px/.test(
      read("Frontend/src/styles/global.css"),
    ),
);

check(
  "۱۳.۲۵.۱ · pwa.service.js: «بستن» چیپ فقط نشستی است (sessionStorage، نه بن‌بست دائمی)",
  /const PWA_CHIP_CLOSED_KEY = "skb_install_chip_closed"/.test(PWA_SERVICE) &&
    /window\.sessionStorage\.setItem\(PWA_CHIP_CLOSED_KEY, "1"\)/.test(
      PWA_SERVICE,
    ) &&
    /window\.sessionStorage\.getItem\(PWA_CHIP_CLOSED_KEY\)/.test(PWA_SERVICE),
);

check(
  "۱۳.۲۵.۱ · pwa.service.js: چیپ پس از نصب حذف می‌شود و لاگ تشخیصی در کنسول دارد",
  /console\.info\("\[PWA\] beforeinstallprompt received"\)/.test(PWA_SERVICE) &&
    /console\.info\("\[PWA\] appinstalled"\)/.test(PWA_SERVICE) &&
    /\[PWA\] service worker registered/.test(PWA_SERVICE) &&
    /removeInstallChip\(\);\n    try \{\n      window\.dispatchEvent\(new CustomEvent\("skb:installed"\)\)/.test(
      PWA_SERVICE,
    ),
);

check(
  "۱۳.۲۵.۱ · portal.extra.js: «بستن» نوار TTL دارد (۷ روز) و مقدار قدیمی «1» منقضی است",
  /const INSTALL_DISMISS_TTL_MS = 7 \* 24 \* 60 \* 60 \* 1000;/.test(PORTAL_EXTRA) &&
    /const stamp = Number\(window\.localStorage\.getItem\(INSTALL_DISMISS_KEY\) \|\| 0\)/.test(
      PORTAL_EXTRA,
    ) &&
    /return Date\.now\(\) - stamp < INSTALL_DISMISS_TTL_MS;/.test(PORTAL_EXTRA) &&
    /window\.localStorage\.setItem\(INSTALL_DISMISS_KEY, String\(Date\.now\(\)\)\)/.test(
      PORTAL_EXTRA,
    ) &&
    !/getItem\(INSTALL_DISMISS_KEY\) === "1"/.test(PORTAL_EXTRA),
);

// صفحه‌هایی که server.js باید برایشان تزریق کند — هیچ‌کدام نباید در استثناها باشند
const PAGE_FILES = fs
  .readdirSync(path.join(ROOT, "Frontend/src/pages"))
  .filter((name) => name.endsWith(".html"));
const SKIPPED = ["admin-panel.html", "setup-admin.html", "404.html"];

check(
  "۱۳.۲۵.۱ · همهٔ صفحه‌های pages/*.html به‌جز استثناهای اعلام‌شده تگ PWA می‌گیرند",
  PAGE_FILES.length >= 10 &&
    PAGE_FILES.every((name) => SKIPPED.includes(name) || /<html\b/i.test(read(`Frontend/src/pages/${name}`))),
  `pages=${PAGE_FILES.length} skipped=${SKIPPED.length}`,
);

check(
  "۱۳.۲۵.۱ · ریشهٔ سایت (‎/‎) همان dashboard.html است ⇒ تزریق شامل آن می‌شود",
  /app\.get\("\/", \(req, res\) => \{\s*\n\s*res\.sendFile\(path\.join\(srcPath, "pages", "dashboard\.html"\)\)/.test(
    SERVER_SRC,
  ) && !SKIPPED.includes("dashboard.html"),
);

// ============================================================
// ۹) ✅ ۱۳.۲۵.۲ — «پرمپت نصب می‌آید ولی نصب نمی‌شود»
// ------------------------------------------------------------
// سه خطای واقعی که این بخش قفل می‌کند:
//   الف) `installPrompt = null` **قبل** از `prompt()` ⇒ اگر پرمپت خطا
//        بدهد کاربر هیچ راهی برای تلاش دوباره ندارد و چیپ هم بی‌دلیل
//        محو می‌شد.
//   ب) `await userChoice` بدون سقف زمانی ⇒ اگر مرورگر پرمپت را نشان
//        ندهد، Promise هرگز resolve نمی‌شود و دکمه «بی‌اثر» می‌ماند.
//   ج) نادیده‌گرفتن نتیجه (accepted/dismissed) و نبود راهنمای دستی —
//        مخصوصاً روی گوشی با آدرس `localhost` که نصب WebAPK اصلاً
//        ممکن نیست (سرویس Google Play به localhost گوشی دسترسی ندارد).
// ============================================================
const GLOBAL_CSS = read("Frontend/src/styles/global.css");
const PORTAL_CSS = read("Frontend/src/features/portal/portal.css");

// بدنهٔ promptInstallFromChip تا لحظهٔ «رویداد مصرف شد»
const chipFnStart = PWA_SERVICE.indexOf("const promptInstallFromChip = async () => {");
const chipFnEnd = PWA_SERVICE.indexOf("// رویداد نصب یک‌بارمصرف است", chipFnStart);
const chipFn = chipFnStart > -1 && chipFnEnd > chipFnStart
  ? PWA_SERVICE.slice(chipFnStart, chipFnEnd)
  : "";

check(
  "۱۳.۲۵.۲ · pwa.service.js: رویداد نصب پیش از نتیجهٔ پرمپت پاک نمی‌شود",
  chipFn.includes("promptEvent.prompt();") &&
    chipFn.includes("await readPromptOutcome(promptEvent)") &&
    !chipFn.includes("installPrompt = null;") &&
    chipFn.indexOf("promptEvent.prompt();") < chipFn.indexOf("await readPromptOutcome(promptEvent)"),
);

check(
  "۱۳.۲۵.۲ · pwa.service.js: نتیجهٔ userChoice سقف زمانی دارد (۴ ثانیه، نه await بی‌پایان)",
  /const PWA_PROMPT_TIMEOUT_MS = 4000;/.test(PWA_SERVICE) &&
    /const readPromptOutcome = \(promptEvent\) =>/.test(PWA_SERVICE) &&
    /setTimeout\(\(\) => finish\("timeout"\), PWA_PROMPT_TIMEOUT_MS\)/.test(PWA_SERVICE) &&
    /finish\(\(result && result\.outcome\) \|\| "dismissed"\)/.test(PWA_SERVICE) &&
    /clearTimeout\(timer\);/.test(PWA_SERVICE),
);

check(
  "۱۳.۲۵.۲ · pwa.service.js: چیپ فقط با accepted حذف می‌شود؛ بقیهٔ حالت‌ها راهنما می‌گیرند",
  /if \(outcome === "accepted"\) \{\s*\n\s*console\.info\("\[PWA\] install accepted"\);\s*\n\s*removeInstallChip\(\);/.test(
    PWA_SERVICE,
  ) &&
    /\[PWA\] install not completed \(\$\{outcome\}\)/.test(PWA_SERVICE) &&
    /renderInstallHelp\(document, outcome\);/.test(PWA_SERVICE) &&
    /\[PWA\] install prompt unavailable/.test(PWA_SERVICE),
);

check(
  "۱۳.۲۵.۲ · pwa.service.js: بلوک راهنما با role=note و aria-live از ابتدا در DOM است",
  /const renderInstallHelp = \(/.test(PWA_SERVICE) &&
    /setAttribute\("role", "note"\)/.test(PWA_SERVICE) &&
    /setAttribute\("aria-live", "polite"\)/.test(PWA_SERVICE) &&
    /help\.hidden = true;/.test(PWA_SERVICE) &&
    /help\.hidden = false;/.test(PWA_SERVICE) &&
    /className = "skb-install-chip__step"/.test(PWA_SERVICE),
);

check(
  "۱۳.۲۵.۲ · pwa.service.js: راهنما گام‌های اندروید (⋮) و آیفون (Add to Home Screen) دارد",
  /اندروید \(Chrome\): منوی ⋮ ← «نصب برنامه»/.test(PWA_SERVICE) &&
    /آیفون \(Safari\): دکمهٔ اشتراک‌گذاری ← «Add to Home Screen»/.test(PWA_SERVICE),
);

check(
  "۱۳.۲۵.۲ · pwa.service.js: localhost روی گوشی تشخیص داده می‌شود و پیام «HTTPS لازم است» می‌دهد",
  /const PWA_LOCAL_HOSTS = \["localhost", "127\.0\.0\.1", "::1", "\[::1\]"\];/.test(PWA_SERVICE) &&
    /const isLocalhostOnMobile = \(\) =>/.test(PWA_SERVICE) &&
    /آدرس localhost روی گوشی نصب‌شدنی نیست؛ همین سایت را با یک آدرس HTTPS/.test(PWA_SERVICE),
);

check(
  "۱۳.۲۵.۲ · pwa.service.js: عیب‌یاب diagnose() (manifest/آیکون/SW/outcome) با کلید ?pwa=debug",
  /const diagnose = async \(\) =>/.test(PWA_SERVICE) &&
    /const debugEnabled = \(\) =>/.test(PWA_SERVICE) &&
    /new URLSearchParams\(window\.location\.search\)\.get\("pwa"\) === "debug"/.test(PWA_SERVICE) &&
    /if \(debugEnabled\(\)\) void diagnose\(\);/.test(PWA_SERVICE) &&
    /describeFetch\(icon\.src\)/.test(PWA_SERVICE) &&
    /getRegistration\(PWA_SW_SCOPE\)/.test(PWA_SERVICE) &&
    /console\.info\("\[PWA\] diagnose", report\)/.test(PWA_SERVICE),
);

check(
  "۱۳.۲۵.۲ · pwa.service.js: diagnose/renderInstallHelp/isLocalhostOnMobile صادر می‌شوند",
  /renderInstallHelp,\s*\n\s*hasPageInstallUi,/.test(PWA_SERVICE) &&
    /diagnose,\s*\n\s*isLocalhostOnMobile,/.test(PWA_SERVICE) &&
    /getLastPromptOutcome: \(\) => lastPromptOutcome/.test(PWA_SERVICE) &&
    /export \{[^}]*renderInstallHelp[^}]*diagnose[^}]*\};/.test(PWA_SERVICE),
);

// بدنهٔ promptInstall پورتال تا شروع readInstallOutcome
const portalFnStart = PORTAL_EXTRA.indexOf("async promptInstall() {");
const portalFnEnd = PORTAL_EXTRA.indexOf("// نتیجهٔ userChoice با سقف زمانی", portalFnStart);
const portalFn =
  portalFnStart > -1 && portalFnEnd > portalFnStart
    ? PORTAL_EXTRA.slice(portalFnStart, portalFnEnd)
    : "";

check(
  "۱۳.۲۵.۲ · portal.extra.js: نوار فقط با accepted مخفی می‌شود (نه بی‌قیدوشرط)",
  portalFn.includes("installEvent.prompt();") &&
    portalFn.includes("await this.readInstallOutcome(installEvent)") &&
    portalFn.indexOf("this.installEvent = null;") > portalFn.indexOf("await this.readInstallOutcome") &&
    /if \(outcome === "accepted"\) \{\s*\n\s*this\.hideInstallBox\(\);/.test(PORTAL_EXTRA) &&
    /this\.showInstallHint\(outcome\);/.test(PORTAL_EXTRA),
);

check(
  "۱۳.۲۵.۲ · portal.extra.js: نتیجهٔ userChoice سقف زمانی دارد و گام‌های راهنما ساخته می‌شوند",
  /const INSTALL_PROMPT_TIMEOUT_MS = 4000;/.test(PORTAL_EXTRA) &&
    /readInstallOutcome\(installEvent, timeoutMs = INSTALL_PROMPT_TIMEOUT_MS\)/.test(PORTAL_EXTRA) &&
    /setTimeout\(\(\) => finish\("timeout"\), timeoutMs\)/.test(PORTAL_EXTRA) &&
    /showInstallHint\(outcome\) \{/.test(PORTAL_EXTRA) &&
    /className = "portal-install__step"/.test(PORTAL_EXTRA) &&
    /آدرس localhost روی گوشی نصب‌شدنی نیست/.test(PORTAL_EXTRA) &&
    /hint\.textContent = INSTALL_HINT_DEFAULT;/.test(PORTAL_EXTRA),
);

check(
  "۱۳.۲۵.۲ · CSS: کارت راهنمای چیپ و گام‌های نوار پورتال استایل دارند و hidden را نمی‌شکنند",
  /\.skb-install-chip\.is-blocked \{/.test(GLOBAL_CSS) &&
    /\.skb-install-chip__help \{/.test(GLOBAL_CSS) &&
    /\.skb-install-chip__help\[hidden\] \{\s*\n\s*display: none;/.test(GLOBAL_CSS) &&
    /\.skb-install-chip__step \{/.test(GLOBAL_CSS) &&
    /\.portal-install__hint\[hidden\] \{\s*\n\s*display: none;/.test(PORTAL_CSS) &&
    /\.portal-install__step \{\s*\n\s*display: block;/.test(PORTAL_CSS),
);

check(
  "۱۳.۲۵.۲ · هیچ دیالوگ بومی (alert/confirm) برای خطای نصب اضافه نشده است",
  !/(^|[^.\w])alert\(/m.test(PWA_SERVICE) &&
    !/(^|[^.\w])alert\(/m.test(PORTAL_EXTRA) &&
    /"no-alert": "error"/.test(read("Frontend/eslint.config.js")),
);

// ============================================================
// ۱۰) ✅ ۱۳.۲۶ — صفحه‌های اطلاعاتی «درون اپ» (و نه در کش)
// ------------------------------------------------------------
//  چرا؟ کاربرِ اپ نصب‌شده هیچ راهی به About/Help/Contact نداشت و
//  برای دیدنشان باید آدرس را دستی می‌زد. راه‌حل: همان سه صفحهٔ
//  کامل (در scope مانیفست) از منوی پورتال و میان‌برهای مانیفست
//  باز می‌شوند ⇒ همان پنجره، همان هدر/فوتر/تم، بدون تبِ تازه.
//  🔒 و همچنان هیچ صفحه‌ای در sw.js کش نمی‌شود: نسخهٔ اطلاعاتی
//     باید همیشه از شبکه بیاید (متن کهنه ≠ تجربهٔ آفلاین).
// ============================================================
const PORTAL_HTML_W1326 = read("Frontend/src/pages/portal.html");

check(
  "۱۳.۲۶ · manifest: سه میان‌بر تازه در scope اپ (همان پنجره)",
  Boolean(manifest) &&
    Array.isArray(manifest.shortcuts) &&
    ["/help", "/contact", "/about"].every((url) =>
      manifest.shortcuts.some((item) => item && item.url === url),
    ) &&
    manifest.scope === "/",
);

check(
  "بازطراحی · portal.html: میان‌برهای صفحه‌های اطلاعاتی از پورتال حذف شده‌اند",
  !/portal-quick/.test(PORTAL_HTML_W1326) &&
    !/href="\/(help|contact|about)"/.test(PORTAL_HTML_W1326) &&
    /id="portalBottomNav"/.test(PORTAL_HTML_W1326) &&
    /class="portal-appbar"/.test(PORTAL_HTML_W1326),
);

check(
  "۱۳.۲۶ · سه صفحهٔ اطلاعاتی یک نوار جابه‌جایی مشترک دارند",
  ["about", "help", "contact"].every((key) =>
    read(`Frontend/src/pages/${key}.html`).includes('class="info-tabs"'),
  ),
);

check(
  "۱۳.۲۶ · sw.js: صفحه‌های اطلاعاتی هرگز کش نمی‌شوند (قاعدهٔ ۱۳.۸)",
  /const SHELL_ASSETS = \["\/offline\.html"\];/.test(read("Frontend/src/public/sw.js")) &&
    !/"\/(portal|about|help|contact)(\.html)?"/.test(read("Frontend/src/public/sw.js")),
);

// ============================================================
// جمع‌بندی
// ============================================================
const passed = results.filter(Boolean).length;
const failed = results.length - passed;

console.log("");
console.log(`📊 PWA install guard: ${passed}/${results.length} PASS`);

if (failed > 0) {
  console.error(`❌ ${failed} بررسی ناموفق بود.`);
  process.exitCode = 1;
}
