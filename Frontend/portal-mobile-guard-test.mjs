// ============================================================
//  گارد «پوستهٔ موبایل پورتال» — موج ۱۴.۷
// ------------------------------------------------------------
//  چه چیزی را قفل می‌کند؟
//   ۱) شکاف زیر نوبار پایین: زنجیرهٔ ارتفاع `100%` (+ `min-height:100dvh`)
//      و رنگ لبهٔ بدنه = سطح نوبار (نه --bg-body).
//   ۲) نوبار به لبهٔ پایین می‌چسبد: `safe-area` با `max()` و ارتفاع ثابت.
//   ۳) محتوا آخرین ردیف را زیر نوبار جا نمی‌گذارد: `scroll-padding-bottom`.
//   ۴) App Bar خودپنهان‌شو: کلاس `is-hidden` + شنوندهٔ اسکرول با
//      requestAnimationFrame + passive + احترام به prefers-reduced-motion.
//   ۵) «آکشن‌چیپ» یکدست: پنج تُن (create/edit/delete/warn/view) با
//      آیکون، aria-label و هدف لمسی ۴۴px.
//
//  اجرا:  npm run test:portal:mobile      (در پوشهٔ Frontend)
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

const APP_CSS = read("Frontend/src/features/portal/portal.app.css");
const INLINE_CSS = read("Frontend/src/features/portal/portal.inline.css");
const SHELL = read("Frontend/src/features/portal/portal.shell.js");
const PARTS = read("Frontend/src/features/portal/portal.views.farm.parts.js");
const HTML = read("Frontend/src/pages/portal.html");

// ============================================================
// ۱) ارتفاع و رنگ لبهٔ صفحه
// ============================================================
check(
  "۱۴.۷ · ارتفاع اپ زنجیرهٔ ۱۰۰٪ است و dvh فقط min-height (رفع شکاف زیر نوبار)",
  /\.portal-page\.portal-app \{[\s\S]*?height: 100%;[\s\S]*?min-height: 100dvh;/.test(
    APP_CSS,
  ) &&
    !/\.portal-page\.portal-app \{[\s\S]*?\n  height: 100dvh;/.test(APP_CSS),
);

check(
  "۱۴.۷ · رنگ بدنهٔ اپ = سطح نوبار (هیچ نوار سفید/خاکستری نمی‌ماند)",
  /body\[data-layout="app"\] \{\s*background: var\(--bg-surface\);/.test(APP_CSS) &&
    !/body\[data-layout="app"\] \{[^}]*#fff/i.test(APP_CSS),
);

check(
  "۱۴.۷ · viewport-fit=cover روی پورتال (پیش‌نیاز env(safe-area-inset-*))",
  /viewport-fit=cover/.test(HTML),
);

// ============================================================
// ۲) نوبار پایین: لبه، safe-area، ارتفاع
// ============================================================
check(
  "۱۴.۷ · نوبار پایین: ارتفاع ثابت + padding پایین با max(safe-area)",
  /--portal-nav-h: \d+px;/.test(APP_CSS) &&
    /\.portal-bottomnav \{[\s\S]*?min-height: var\(--portal-nav-h/.test(APP_CSS) &&
    /\.portal-bottomnav \{[\s\S]*?padding: 6px 6px max\(6px, env\(safe-area-inset-bottom\)\);/.test(
      APP_CSS,
    ),
);

check(
  "۱۴.۷ · محتوا: scroll-padding-bottom هم‌اندازهٔ نوبار (آخرین ردیف پنهان نشود)",
  /scroll-padding-bottom: calc\(var\(--portal-nav-h\) \+ \d+px\)/.test(APP_CSS) &&
    /\.portal-app__content \{[\s\S]*?overscroll-behavior: contain;/.test(APP_CSS),
);

check(
  "۱۴.۲۱ · هدر باریک‌تر (۵۲px) و App Bar بدون position:fixed؛ نوبار پایین فیکس",
  /\.portal-appbar \{[\s\S]{0,400}?min-height: 52px;/.test(APP_CSS) &&
    !/\.portal-appbar \{[^}]*position: fixed/.test(APP_CSS) &&
    // ✅ ۱۴.۲۱ — نوبار پایین عمداً fixed است (فضای سفید اول رندر و نشست viewport)
    /\.portal-bottomnav \{[\s\S]{0,600}?position: fixed;/.test(APP_CSS) &&
    /\.portal-bottomnav \{[\s\S]{0,600}?inset-inline: 0;/.test(APP_CSS),
);

// ============================================================
// ۳) App Bar خودپنهان‌شو
// ============================================================
check(
  "۱۴.۷ · هدر خودپنهان‌شو: کلاس CSS + احترام به کاهش حرکت",
  /\.portal-appbar\.is-hidden \{\s*transform: translateY\(-100%\);/.test(APP_CSS) &&
    /@media \(prefers-reduced-motion: reduce\) \{\s*\.portal-appbar \{\s*transition: none;/.test(
      APP_CSS,
    ),
);

check(
  "۱۴.۷ · سیم‌کشی هدر: passive + requestAnimationFrame + بازگشت با مسیر",
  /bindAppbarAutoHide\(\) \{/.test(SHELL) &&
    /this\.bindAppbarAutoHide\(\);/.test(SHELL) &&
    /\{ passive: true \}/.test(SHELL) &&
    /requestAnimationFrame\(apply\)/.test(SHELL) &&
    /classList\.add\("is-hidden"\)/.test(SHELL) &&
    /classList\.remove\("is-hidden"\)/.test(SHELL) &&
    /addEventListener\("hashchange"/.test(SHELL) &&
    !/setInterval\(/.test(SHELL),
);


// ============================================================
// ۴) آکشن‌چیپ یکدست
// ============================================================
check(
  "۱۴.۷ · تُن اکشن‌ها: create/edit/delete/warn/view در یک منبع",
  /export const actionToneOf/.test(PARTS) &&
    /create: "create"/.test(PARTS) &&
    /update: "edit"/.test(PARTS) &&
    /delete: "delete"/.test(PARTS) &&
    /deactivate: "warn"/.test(PARTS) &&
    /portal-action--\$\{tone\}/.test(PARTS),
);

check(
  "۱۴.۷ · هر اکشن آیکون + aria-label دارد (خوانا در صفحهٔ باریک)",
  /<i class="fas \$\{escapeHtml\(/.test(PARTS) &&
    /aria-label="\$\{text\}"/.test(PARTS) &&
    /title="\$\{text\}"/.test(PARTS) &&
    /portal-action__label/.test(PARTS) &&
    /data-farm-action=/.test(PARTS),
);

check(
  "۱۴.۷ · CSS آکشن‌چیپ: پنج تُن + ۴۴px + پنهان‌شدن برچسب در ≤۴۰۰px",
  /\.portal-action \{/.test(INLINE_CSS) &&
    /\.portal-action--create \{/.test(INLINE_CSS) &&
    /\.portal-action--edit \{/.test(INLINE_CSS) &&
    /\.portal-action--delete \{/.test(INLINE_CSS) &&
    /\.portal-action--warn \{/.test(INLINE_CSS) &&
    /\.portal-action--view \{/.test(INLINE_CSS) &&
    /@media \(max-width: 768px\) \{\s*\.portal-action \{\s*min-height: 44px;/.test(
      INLINE_CSS,
    ) &&
    /@media \(max-width: 400px\) \{\s*\.portal-action__label \{/.test(
      INLINE_CSS,
    ) &&
    !/\.portal-action[^{]*\{[^}]*position: fixed/.test(INLINE_CSS),
);

// ============================================================
// ۵) سیم‌کشی HTML (شناسه‌هایی که JS می‌خواند)
// ============================================================
check(
  "۱۴.۷ · شناسه‌های پوسته در HTML هست (portalAppbar/portalContent/portalBottomNav)",
  /id="portalAppbar"/.test(HTML) &&
    /id="portalContent"/.test(HTML) &&
    /id="portalBottomNav"/.test(HTML) &&
    /class="portal-page portal-app"/.test(HTML),
);

// ============================================================
// خروجی
// ============================================================
const failed = results.filter((ok) => !ok).length;
console.log(
  `\n${failed === 0 ? "PASS" : "FAIL"} — ${results.length - failed}/${results.length} بررسی موفق`,
);
process.exit(failed === 0 ? 0 : 1);

