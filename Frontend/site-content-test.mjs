// ============================================================
//  گارد «محتوای سایت» — موج ۱۴.۰
// ------------------------------------------------------------
//  چرا این گارد؟
//   فازهای ۱ تا ۶ یک زنجیرهٔ کامل ساختند: پیش‌فرض‌های کد ⇐ مایگریشن/
//   مدل/API ⇐ کش و اعتبارسنجی ⇐ هدر/فوتر/صفحه‌ها/پوستهٔ پورتال ⇐ فرم
//   پنل ادمین. هیچ‌کدام دیگری را نمی‌دید؛ این گارد هر حلقه را می‌سنجد:
//
//   ۱) فایل‌های پایه (بک‌اند/فرانت/ادمین/مستند) موجودند.
//   ۲) قرارداد بک‌اند: ۸ سند، ۶ صفحه، whitelist بسته، پیش‌فرض معتبر.
//   ۳) اعتبارسنجی واقعی (بدون DB): کلید/فیلد ناشناخته، لینک/تصویر ناامن،
//      متن HTML، سقف طول/تعداد، بولین/آیتم نامعتبر و merge امن.
//   ۴) آینه‌بودن فرادادهٔ فرم ادمین با `FIELDS` بک‌اند و معتبر بودن هر ۸
//      پیش‌فرض در اعتبارسنج کلاینت.
//   ۵) اجرای واقعی `safeHref`/`safeAsset`/`load()` (شبکهٔ قطع ⇒ null،
//      بدون throw) و رندر فوتر/هیرو (سال/کپی‌رایت و برندینگ).
//   ۶) سیم‌کشی پنل ادمین، مجوزها و ثبت در npm + هر دو runner گیت.
//
//  اجرا:  npm run test:site-content        (در پوشهٔ Frontend)
// ============================================================
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const here = import.meta.dirname;
const ROOT = path.join(here, "..");
const require = createRequire(import.meta.url);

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
const countOf = (text, re) => (text.match(re) || []).length;

// ============================================================
//  محیط مرورگر ساختگی — سرویس/فوتر در زمان import به window نگاه می‌کنند
// ============================================================
const memory = new Map();
const storage = {
  getItem: (key) => (memory.has(key) ? memory.get(key) : null),
  setItem: (key, value) => memory.set(key, String(value)),
  removeItem: (key) => memory.delete(key),
  clear: () => memory.clear(),
};

globalThis.window = {
  location: {
    origin: "http://localhost:5000",
    hostname: "localhost",
    pathname: "/",
    href: "http://localhost:5000/",
    protocol: "http:",
    hash: "",
  },
  localStorage: storage,
  sessionStorage: storage,
  CONFIG: {},
  addEventListener() {},
  matchMedia: () => ({ matches: false, addEventListener() {} }),
};
globalThis.localStorage = storage;
globalThis.sessionStorage = storage;
if (!globalThis.document) {
  globalThis.document = {
    readyState: "complete",
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
  };
}

// ============================================================
//  واردات: بک‌اند (CommonJS، بدون DB) + فرانت (ESM خالص/سرویس)
// ============================================================
const backend = require(path.join(ROOT, "Backend/config/siteContentDefaults.js"));
const catalog = require(path.join(ROOT, "Backend/config/permissions.js"));

const { SITE_CONTENT_DOC_META } = await import(
  "./src/features/site-content/site-content.schema.js"
);
const { siteContentValidate } = await import(
  "./src/features/site-content/site-content.validation.js"
);
const { safeAsset, safeHref, siteContentService } = await import(
  "./src/core/services/site-content.service.js"
);
const { footerService } = await import(
  "./src/shared/layouts/Footer/footer.service.js"
);
const { renderHero } = await import("./src/features/portal/portal.renderer.js");

// ============================================================
// ۱) فایل‌های پایه
// ============================================================
const FILES = {
  defaults: "Backend/config/siteContentDefaults.js",
  model: "Backend/models/SiteContent.js",
  migration: "Backend/migrations/20261114000000-create-site-contents.js",
  controller: "Backend/controllers/siteContentController.js",
  routes: "Backend/routes/siteContentRoutes.js",
  publicRoutes: "Backend/routes/publicRoutes.js",
  schema: "Frontend/src/features/site-content/site-content.schema.js",
  validation: "Frontend/src/features/site-content/site-content.validation.js",
  api: "Frontend/src/features/site-content/site-content.api.js",
  renderer: "Frontend/src/features/site-content/site-content.renderer.js",
  manager: "Frontend/src/features/site-content/site-content.manager.js",
  css: "Frontend/src/features/site-content/site-content.css",
  adminHtml: "Frontend/src/pages/admin-panel.html",
  adminService: "Frontend/src/features/admin-panel/admin-panel.service.js",
  docs: "docs/REVIEW-WAVE-14.0.md",
};

check(
  "۱۴.۰ · همهٔ فایل‌های زنجیرهٔ محتوای سایت موجود و غیرخالی‌اند",
  Object.values(FILES).every((rel) => exists(rel) && read(rel).trim().length > 50),
  Object.keys(FILES).filter((key) => !read(FILES[key]).trim()).join(","),
);

// ============================================================
// ۲) قرارداد بک‌اند — پیش‌فرض‌ها/اسکیما
// ============================================================
const KEYS = backend.SITE_CONTENT_KEYS;
const DEFAULTS = backend.SITE_CONTENT_DEFAULTS;

check(
  "۱۴.۰ · هشت سند و شش صفحه (کلیدهای پیش‌فرض) تعریف شده‌اند",
  KEYS.length === 8 &&
    backend.SITE_CONTENT_PAGES.length === 6 &&
    backend.PAGE_KEYS.includes("global"),
  `keys=${KEYS.length} pages=${backend.SITE_CONTENT_PAGES.length}`,
);
check(
  "۱۴.۰ · هر کلید در اسکیما صفحه و فیلدهای whitelist دارد",
  KEYS.every(
    (key) =>
      backend.SITE_CONTENT_SCHEMA[key] &&
      Object.keys(backend.SITE_CONTENT_SCHEMA[key].fields).length > 0 &&
      backend.SITE_CONTENT_SCHEMA[key].page === backend.pageOfKey(key),
  ),
);
check(
  "۱۴.۰ · keysForPage فقط کلیدهای همان صفحه را برمی‌گرداند",
  backend.keysForPage("global").length === 3 &&
    backend.keysForPage("contact").join(",") === "page.contact" &&
    backend.keysForPage("__nothing__").length === 0,
);
check(
  "۱۴.۰ · پیش‌فرض فوتر: کپی‌رایت خالی (فاز ۵) و صفحهٔ ورود متن دارد",
  DEFAULTS["global.footer"].copyright === "" &&
    String(DEFAULTS["page.login"].copyright || "").trim().length > 10,
);
check(
  "۱۴.۰ · هر ۸ سند پیش‌فرض از اعتبارسنج بک‌اند بی‌خطا می‌گذرد",
  KEYS.every((key) => backend.validateSiteContent(key, DEFAULTS[key]).ok),
  KEYS.filter((key) => !backend.validateSiteContent(key, DEFAULTS[key]).ok).join(","),
);

// ============================================================
// ۳) اعتبارسنجی واقعی + merge امن
// ============================================================
const codesOf = (key, partial, base) =>
  backend.validateSiteContent(key, partial, base).errors.map((entry) => entry.code);
const listCodes = (item) => codesOf("global.footer", { links: [item] });

check(
  "۱۴.۰ · کلید ناشناخته و بدنهٔ غیرآبجکت رد می‌شوند",
  codesOf("global.__evil__", {}).includes("unknown_key") &&
    codesOf("global.header", null).includes("not_object"),
);
check(
  "۱۴.۰ · فیلد ناشناخته (تایپوی مدیر) آشکار می‌شود",
  codesOf("global.header", { hack: "x" }).includes("unknown_field"),
);
check(
  "۱۴.۰ · لینک ناامن: javascript:/data:/«//host» رد می‌شوند",
  ["javascript:alert(1)", "data:text/html,x", "//evil.com"].every((href) =>
    codesOf("global.header", { announcementHref: href }).includes("unsafe_link"),
  ),
);
check(
  "۱۴.۰ · تصویر ناامن: مسیر بیرونی/«..» رد می‌شود",
  ["javascript:alert(1)", "/etc/passwd", "/assets/../../x.png"].every((src) =>
    codesOf("global.branding", { logoUrl: src }).includes("unsafe_asset"),
  ),
);
check(
  "۱۴.۰ · متن با تگ HTML یا کاراکتر کنترلی رد می‌شود",
  codesOf("global.footer", { description: "<b>x</b>" }).includes("unsafe_text") &&
    codesOf("global.footer", { description: "a\u0007b" }).includes("unsafe_text"),
);
check(
  "۱۴.۰ · سقف طول متن و سقف تعداد آیتم‌ها اعمال می‌شود",
  codesOf("global.footer", { description: "x".repeat(501) }).includes("too_long") &&
    codesOf("global.footer", {
      links: Array.from({ length: 9 }, () => ({
        label: "ل",
        href: "/about",
        icon: "fas fa-link",
        visible: true,
      })),
    }).includes("too_many"),
);
check(
  "۱۴.۰ · آیتم ناقص/ناشناخته/غیرآبجکت در فهرست رد می‌شود",
  listCodes({ label: "ل", href: "/about", icon: "fas fa-link" }).includes("missing") &&
    listCodes({
      label: "ل",
      href: "/about",
      icon: "fas fa-link",
      visible: true,
      hack: 1,
    }).includes("unknown_field") &&
    listCodes(null).includes("not_object"),
);
check(
  "۱۴.۰ · آیکون نامعتبر و بولین رشته‌ای رد می‌شوند",
  listCodes({ label: "ل", href: "/about", icon: "fab", visible: true }).includes("bad_icon") &&
    codesOf("global.header", { showThemeToggle: "true" }).includes("not_boolean"),
);
check(
  "۱۴.۰ · آیکون معتبر و مقادیر مجاز enum پذیرفته می‌شوند",
  listCodes({ label: "ل", href: "/about", icon: "fas fa-link", visible: true }).length === 0 &&
    codesOf("global.header", { announcementTone: "info" }).length === 0,
);

const partial = backend.validateSiteContent("global.header", { announcementActive: true });
check(
  "۱۴.۰ · ذخیرهٔ جزئی: فیلدهای غایب از پیش‌فرض/سند فعلی پر می‌شوند",
  partial.ok &&
    partial.value.announcementActive === true &&
    partial.value.homeHref === DEFAULTS["global.header"].homeHref,
);

const mergedActive = backend.mergeWithDefaults([
  { key: "global.footer", is_active: true, value: { copyright: "متن مدیر", __evil: "x" } },
]);
check(
  "۱۴.۰ · merge: مقدار فعال می‌آید ولی فیلد ناشناختهٔ ردیف حذف می‌شود",
  mergedActive["global.footer"].value.copyright === "متن مدیر" &&
    !("__evil" in mergedActive["global.footer"].value) &&
    mergedActive["global.footer"].isActive === true,
);
const mergedInactive = backend.mergeWithDefaults([
  { key: "global.footer", is_active: false, value: { description: "hacked" } },
]);
check(
  "۱۴.۰ · merge: ردیف غیرفعال ⇒ سند پیش‌فرض (بازگشت بی‌خطر)",
  mergedInactive["global.footer"].value.description ===
    DEFAULTS["global.footer"].description &&
    mergedInactive["global.footer"].isActive === false,
);

// ============================================================
// ۴) آینه‌بودن فرادادهٔ فرم ادمین با بک‌اند + اعتبارسنج کلاینت
// ============================================================
const normType = (type) => (type === "textarea" ? "text" : type);

const specsMatch = (back, front) => {
  if (!back || !front) return false;
  if (normType(back.type) !== normType(front.type)) return false;
  if (Boolean(back.required) !== Boolean(front.required)) return false;
  if (back.type === "enum" && JSON.stringify(back.values) !== JSON.stringify(front.values)) {
    return false;
  }
  // سقف‌هایی که فرم اعلام می‌کند باید دقیقاً همان سقف سرور باشند
  if (front.max !== undefined && back.max !== front.max) return false;
  if (front.itemMax !== undefined && back.itemMax !== front.itemMax) return false;
  if (back.type === "list") {
    const backNames = Object.keys(back.itemFields || {}).sort();
    const frontNames = Object.keys(front.itemFields || {}).sort();
    if (backNames.join(",") !== frontNames.join(",")) return false;
    return backNames.every((name) =>
      specsMatch(back.itemFields[name], front.itemFields[name]),
    );
  }
  return true;
};

const metaKeys = Object.keys(SITE_CONTENT_DOC_META);
const metaMismatches = [];
KEYS.forEach((key) => {
  const backFields = backend.SITE_CONTENT_SCHEMA[key].fields;
  const frontFields =
    (SITE_CONTENT_DOC_META[key] && SITE_CONTENT_DOC_META[key].fields) || {};

  Object.keys(backFields).forEach((name) => {
    if (!specsMatch(backFields[name], frontFields[name])) {
      metaMismatches.push(`${key}.${name}`);
    }
  });
  Object.keys(frontFields).forEach((name) => {
    if (!backFields[name]) metaMismatches.push(`${key}.${name}`);
  });
});

check(
  "۱۴.۰ · فرادادهٔ فرم: همان ۸ کلید، همان فیلدها و همان سقف‌ها",
  metaKeys.length === KEYS.length &&
    KEYS.every((key) => metaKeys.includes(key)) &&
    metaMismatches.length === 0,
  metaMismatches.slice(0, 5).join(","),
);

const clientInvalid = KEYS.filter(
  (key) => !siteContentValidate(SITE_CONTENT_DOC_META[key], DEFAULTS[key]).ok,
);
check(
  "۱۴.۰ · هر ۸ پیش‌فرض در اعتبارسنج کلاینت هم بی‌خطاست (فرم خالی خطا نمی‌دهد)",
  clientInvalid.length === 0,
  clientInvalid.join(","),
);

const clientErrorsOf = (key, overrides) =>
  siteContentValidate(SITE_CONTENT_DOC_META[key], {
    ...DEFAULTS[key],
    ...overrides,
  }).errors.map((entry) => entry.code);

check(
  "۱۴.۰ · اعتبارسنج کلاینت: لینک/تصویر ناامن و متن HTML را می‌گیرد",
  clientErrorsOf("global.header", { announcementHref: "javascript:alert(1)" }).includes(
    "unsafe_link",
  ) &&
    clientErrorsOf("global.branding", { logoUrl: "data:image/png,x" }).includes(
      "unsafe_asset",
    ) &&
    clientErrorsOf("global.footer", { description: "<b>x</b>" }).includes("unsafe_text"),
);
check(
  "۱۴.۰ · اعتبارسنج کلاینت: فیلد الزامی خالی و سقف طول",
  clientErrorsOf("global.branding", { companyName: "" }).includes("required") &&
    clientErrorsOf("global.branding", { companyName: "x".repeat(121) }).includes(
      "too_long",
    ),
);

// ============================================================
// ۵) اجرای واقعی: safeHref/safeAsset/load + رندر فوتر/هیرو
// ============================================================
check(
  "۱۴.۰ · safeHref: «#»، مسیر داخلی و http(s) مجاز؛ پروتکل‌های خطرناک رد",
  safeHref("#") === "#" &&
    safeHref("/about") === "/about" &&
    safeHref("https://example.com/a?b=1") === "https://example.com/a?b=1" &&
    ["javascript:alert(1)", "data:text/html,x", "vbscript:x", "//evil.com"].every(
      (value) => safeHref(value) === "",
    ),
);
check(
  "۱۴.۰ · safeAsset: assets/uploads/http مجاز؛ مسیر سیستم و «..» رد",
  safeAsset("/assets/images/skb-logo.png") === "/assets/images/skb-logo.png" &&
    safeAsset("/uploads/site/a.jpg") === "/uploads/site/a.jpg" &&
    safeAsset("https://cdn.example.com/a.png") === "https://cdn.example.com/a.png" &&
    ["javascript:alert(1)", "/etc/passwd", "/assets/../x.png", "data:image/png,x"].every(
      (value) => safeAsset(value) === "",
    ),
);

// شبکهٔ قطع: load نباید throw کند و باید null بدهد (fallback بی‌صدا)
const originalFetch = globalThis.fetch;
globalThis.fetch = () => Promise.reject(new Error("offline"));
let offlineSnapshot = "not-set";
try {
  offlineSnapshot = await siteContentService.load({ force: true });
} catch {
  offlineSnapshot = "threw";
}
globalThis.fetch = originalFetch;
check(
  "۱۴.۰ · load با شبکهٔ قطع: null و بدون throw (هیچ تغییری در ظاهر)",
  offlineSnapshot === null,
  String(offlineSnapshot),
);

const footerModel = (overrides = {}) => footerService.normalizeModel(overrides);

const defaultFooter = footerService.template(footerModel({ copyright: "" }));
check(
  "۱۴.۰ · فوتر: خط حقوقی با سال بدون JS رندر می‌شود",
  defaultFooter.includes('class="footer-legal"') &&
    /class="footer-year-text">\d{4}</.test(defaultFooter) &&
    !defaultFooter.includes("footer-copyright"),
);
check(
  "۱۴.۰ · فوتر: کپی‌رایت مدیریت‌شده escape می‌شود",
  footerService
    .template(footerModel({ copyright: "<script>alert(1)</script>" }))
    .includes("&lt;script&gt;alert(1)&lt;/script&gt;"),
);
check(
  "۱۴.۰ · فوتر: showYear=false + متن خالی ⇒ هیچ خط حقوقی ساخته نمی‌شود",
  !footerService
    .template(footerModel({ showYear: false, copyright: "" }))
    .includes("footer-legal"),
);

const hero = renderHero({ full_name: "مشتری تست", farm_name: "مزرعهٔ تست" });
check(
  "۱۴.۰ · هیرو پورتال: چیپ متن جدا و برند آمادهٔ patch دارند",
  hero.includes('class="portal-hero__eyebrow-text"') &&
    hero.includes('class="portal-hero__brand"') &&
    hero.includes('class="portal-hero__logo"'),
);
check(
  "۱۴.۰ · هیرو پورتال: نام مشتری/مزرعه همچنان escape می‌شوند",
  renderHero({ full_name: "<img src=x>", farm_name: "<b>مزرعه</b>" }).includes(
    "&lt;img src=x&gt;",
  ) &&
    !renderHero({ full_name: "<img src=x>" }).includes("<img src=x>"),
);

// ============================================================
// ۶) سیم‌کشی: API ← کنترلر/روتر ← مجوز ← ادمین ← صفحه‌ها ← گیت/مستند
// ============================================================
const adminHtml = read(FILES.adminHtml);
const adminService = read(FILES.adminService);
const apiConst = read("Frontend/src/core/constants/api.const.js");
const controller = read(FILES.controller);
const routes = read(FILES.routes);
const publicRoutes = read(FILES.publicRoutes);
const model = read(FILES.model);
const migration = read(FILES.migration);
const pkg = JSON.parse(read("Frontend/package.json") || "{}");
const gateMjs = read("tools/gate.mjs");
const gatePs1 = read("tools/gate.ps1");

check(
  "۱۴.۰ · مسیرهای API عمومی و مدیریتی در api.const ثبت شده‌اند",
  apiConst.includes('ALL: "/public/site-content"') &&
    apiConst.includes("PAGE: (page) =>") &&
    apiConst.includes('LIST: "/site-content"') &&
    apiConst.includes('UPLOAD: "/site-content/upload"') &&
    apiConst.includes("RESET: (key) =>"),
);
const stripComments = (source) =>
  String(source || "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

check(
  "۱۴.۰ · کنترلر: ذخیره/ریست کش را invalidate می‌کنند (تغییر بی‌درنگ دیده شود)",
  countOf(controller, /cache\.invalidate\(\)/g) >= 2 &&
    controller.includes("SITE_CONTENT_KEYS") &&
    controller.includes("getPublicContentByPage"),
);
check(
  "۱۴.۰ · روتر مدیریتی: protect + authorize(کارکنان) + هر دو کلید مجوز",
  routes.includes("protect") &&
    routes.includes('authorize("admin", "super_admin", "sub_admin")') &&
    routes.includes('requirePermission("site.content.view")') &&
    routes.includes('requirePermission("site.content.edit")') &&
    !stripComments(routes).includes('authorize("customer"'),
);
check(
  "۱۴.۰ · مسیر عمومی: GET کل سندها و GET یک صفحه، بدون احراز هویت",
  publicRoutes.includes(
    'router.get("/site-content", siteContentController.getPublicContent)',
  ) &&
    publicRoutes.includes(
      'router.get("/site-content/:page", siteContentController.getPublicContentByPage)',
    ),
);
check(
  "۱۴.۰ · مدل و مایگریشن: جدول site_contents با ایندکس یکتا و صفحه",
  model.includes('tableName: "site_contents"') &&
    migration.includes('const TABLE = "site_contents"') &&
    model.includes("site_contents_key_unique") &&
    migration.includes("site_contents_page"),
);

const sitePerms = ["site.content.view", "site.content.edit", "admin.menu.content"];
check(
  "۱۴.۱۶ · مجوزها: سه کلید محتوای سایت + ۲۳۰ کلید و ۱۹ گروه در کاتالوگ",
  sitePerms.every((key) => catalog.PERMISSION_KEYS.includes(key)) &&
    // ✅ ۱۴.۱۶ — یک کلید منوی «روند شاخص‌ها» (۲۲۹ ⇒ ۲۳۰)
    catalog.TOTAL_PERMISSIONS === 230 &&
    catalog.PERMISSION_GROUPS.length === 19,
  `keys=${catalog.TOTAL_PERMISSIONS} groups=${catalog.PERMISSION_GROUPS.length}`,
);

check(
  "۱۴.۰ · پنل ادمین: استایل/منو/بخش «محتوای سایت» با کلید admin.menu.content",
  adminHtml.includes("/features/site-content/site-content.css") &&
    adminHtml.includes('data-menu="site-content"') &&
    adminHtml.includes('data-permission="admin.menu.content"') &&
    adminHtml.includes('id="site-content"'),
);
check(
  "۱۴.۰ · سرویس ادمین: نقشهٔ منو، case و بارگذاری دینامیک مدیر",
  adminService.includes('"site-content": "admin.menu.content"') &&
    adminService.includes('case "site-content"') &&
    adminService.includes("initSiteContentManager") &&
    adminService.includes('import("../site-content/site-content.manager.js")'),
);

const infoPages = read("Frontend/src/features/info-pages/info-pages.service.js");
const portalExtra = read("Frontend/src/features/portal/portal.extra.js");
const footerSource = read("Frontend/src/shared/layouts/Footer/footer.service.js");
const footerCss = read("Frontend/src/shared/layouts/Footer/footer.css");
const docs = read(FILES.docs);

check(
  "۱۴.۰ · فاز ۵: برندینگ در صفحه‌های اطلاعاتی قبل از سند صفحه اعمال می‌شود",
  infoPages.indexOf("applyBranding(pageContentOf") > -1 &&
    infoPages.indexOf("applyBranding(pageContentOf") <
      infoPages.indexOf('if (el("aboutTitle"))') &&
    ["companyName", "slogan", "website", "supportEmail", "address"].every((field) =>
      infoPages.includes(`branding.${field}`),
    ) &&
    infoPages.includes("contactCompanyName = companyName"),
);
check(
  "۱۴.۰ · فاز ۵: پوستهٔ پورتال فقط لوگو/چیپ هیرو را با safeAsset patch می‌کند",
  portalExtra.includes("hydrateBranding()") &&
    portalExtra.includes("paintHeroBranding()") &&
    portalExtra.includes("safeAsset(branding.logoUrl)") &&
    portalExtra.includes('querySelector(".portal-hero__eyebrow-text")'),
);
check(
  "۱۴.۰ · فاز ۵: خط حقوقی فوتر (سال + کپی‌رایت) در سرویس و CSS هست",
  footerSource.includes("footer-legal") &&
    footerSource.includes("footer-year-text") &&
    footerSource.includes("footer-copyright") &&
    footerCss.includes(".footer-legal") &&
    footerCss.includes(".footer-year") &&
    !footerCss.includes("var(--c-fff, #fff)fff"),
);

check(
  "۱۴.۰ · npm: اسکریپت test:site-content ثبت شده است",
  pkg.scripts && pkg.scripts["test:site-content"] === "node site-content-test.mjs",
);
check(
  "۱۴.۰ · دروازهٔ کیفیت: هر دو runner (mjs و ps1) این گارد را می‌شناسند",
  /'test:site-content'/.test(gateMjs) && /'test:site-content'/.test(gatePs1),
);
check(
  "۱۴.۰ · مستند موج: بخش فازهای ۵ و ۶ و وضعیت ✅ برای هر دو",
  docs.includes("## ۹) فاز ۵") &&
    docs.includes("## ۸) فاز ۶") &&
    /\| ۵ \| پوستهٔ پورتال مشتری \| ✅ \|/.test(docs) &&
    /\| ۶ \| پنل ادمین «محتوای سایت» \| ✅ \|/.test(docs),
);

// ============================================================
// جمع‌بندی
// ============================================================
const passed = results.filter(Boolean).length;
const failed = results.length - passed;

console.log("");
console.log(`📊 site content guard: ${passed}/${results.length} PASS`);

if (failed > 0) {
  console.error(`❌ ${failed} بررسی ناموفق بود.`);
  process.exitCode = 1;
} else {
  console.log("GATE-PASS - محتوای سایت (داده/اعتبارسنجی/رندر/ادمین/پوسته) سالم است");
}
