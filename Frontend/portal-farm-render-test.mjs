// ============================================================
//  گارد «رندر فرم درخواست» — موج ۱۴.۱۴
// ------------------------------------------------------------
//  زمینه (باگ گزارش‌شدهٔ مشتری):
//      portal.farm.renderer.js:658
//      Uncaught (in promise) TypeError: Cannot read properties of
//      null (reading 'types')
//        at renderFarmPanel → renderFarm → switchFarmType → openRequestForm
//
//  ریشه: از موج ۱۴.۷ (حذف فهرست «درخواست‌های من») تنها خطی که
//  `farm.meta` را پر می‌کرد پاک شد، اما `meta: null` در وضعیت و
//  `meta: this.farm.meta` در رندر ماند ⇒ `meta.types` روی null.
//  پیش‌فرض `meta = {}` در destructuring فقط برای `undefined` کار
//  می‌کند، نه `null`.
//
//  این گارد سه چیز را قفل می‌کند:
//   ۱) رندرر با `meta` نامعتبر (null/undefined/{}/types:[]) استثنا نمی‌دهد
//      و همان کاتالوگ ۱۸+ نوع را با **برچسب فارسی** می‌سازد.
//   ۲) **اجرای واقعی** `renderFarm`/`switchFarmType` روی وضعیت سرویس
//      (با DOM قلابی) — همان استکی که در گزارش آمد.
//   ۳) `openRequestForm` هیچ خطایی را به «Uncaught (in promise)»
//      تبدیل نمی‌کند؛ پیام در همان بخش می‌ماند.
//
//  اجرا:  npm run test:portal:farm-render      (در پوشهٔ Frontend)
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

const FARM = read("Frontend/src/features/portal/portal.farm.js");
const RENDERER = read("Frontend/src/features/portal/portal.farm.renderer.js");
const PKG = read("Frontend/package.json");
const GATE = read("tools/gate.mjs");

// ⚠️ ماژول‌های پورتال در سطح ماژول به window نگاه می‌کنند؛ قلاب پیش از import
globalThis.window =
  globalThis.window ||
  {
    matchMedia: () => ({ matches: false, addEventListener: () => undefined }),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    location: { hash: "", pathname: "/portal" },
  };

const rules = await import("../Frontend/src/features/portal/portal.farm.rules.js");
const OPT = await import("../Frontend/src/features/portal/portal.farm.options.js");
const { renderFarmPanel } = await import(
  "../Frontend/src/features/portal/portal.farm.renderer.js"
);
const farmMod = await import("../Frontend/src/features/portal/portal.farm.js");

// تعداد نوع‌هایی که واقعاً فرم کلاینت دارند (منبع: rules)
const SPEC_KEYS = rules.FARM_TYPE_KEYS.filter((key) => rules.FARM_FORM_SPEC[key]);
const tabCount = (html) => (html.match(/data-farm-type="/g) || []).length;
const emptyOptions = OPT.emptyFarmOptions();

// ============================================================
// ۱) ماتریس «meta نامعتبر» — هیچ‌کدام نباید throw کند
// ============================================================
const BAD_METAS = [null, undefined, {}, { types: [] }, { types: null }, "broken", 0];

const metaMatrix = BAD_METAS.map((meta) => {
  try {
    const html = renderFarmPanel({
      options: emptyOptions,
      meta,
      activeType: "unit_create",
    });
    return { meta, ok: true, tabs: tabCount(html) };
  } catch (error) {
    return { meta, ok: false, error: String(error && error.message) };
  }
});

check(
  "۱۴.۱۴ · meta نامعتبر (null/undefined/{}/types:[]) ⇒ بدون استثنا و همان تعداد نوع",
  SPEC_KEYS.length >= 18 &&
    metaMatrix.every((row) => row.ok && row.tabs === SPEC_KEYS.length),
  metaMatrix
    .filter((row) => !row.ok)
    .map((row) => `${String(row.meta)} → ${row.error}`)
    .join(" | ") || `tabs=${SPEC_KEYS.length}`,
);

check(
  "۱۴.۱۴ · بدون meta برچسب تب‌ها فارسی است (نه کلید خام نوع)",
  (() => {
    const html = renderFarmPanel({ options: emptyOptions, activeType: "unit_create" });
    return (
      html.includes("ثبت واحد مرغداری") &&
      !/>\s*unit_create\s*</.test(html) &&
      !/>\s*hall_physical_save\s*</.test(html)
    );
  })(),
);

check(
  "۱۴.۱۴ · فهرست سرور (meta.types) فقط «کوچک‌کردن» تب‌ها را تعیین می‌کند",
  (() => {
    const html = renderFarmPanel({
      options: emptyOptions,
      meta: { types: [{ key: "unit_create" }, { key: "weekly_delete" }, { key: "hack" }] },
      activeType: "unit_create",
    });
    return tabCount(html) === 2 && html.includes('data-farm-type="weekly_delete"');
  })(),
);

check(
  "۱۴.۱۴ · نوع ناشناخته در meta تب نمی‌سازد و کاتالوگ کامل حفظ می‌شود",
  (() => {
    const html = renderFarmPanel({
      options: emptyOptions,
      meta: { types: [{ key: "not_a_type", label: "x" }] },
      activeType: "unit_create",
    });
    return tabCount(html) === SPEC_KEYS.length && !html.includes("not_a_type");
  })(),
);

// ============================================================
// ۲) اجرای واقعی سرویس: همان استک گزارش‌شده
//    switchFarmType → renderFarm → renderFarmPanel
// ============================================================
const makeNode = (attrs = {}, tag = "DIV") => {
  const attrMap = new Map(Object.entries(attrs));
  return {
    tagName: tag,
    hidden: false,
    innerHTML: "",
    children: [],
    parentNode: null,
    classList: { add: () => undefined, remove: () => undefined, contains: () => false },
    getAttribute: (name) => (attrMap.has(name) ? attrMap.get(name) : null),
    setAttribute: (name, value) => attrMap.set(name, String(value)),
    removeAttribute: (name) => attrMap.delete(name),
    appendChild(child) {
      this.children.push(child);
      child.parentNode = this;
      return child;
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    matches: () => false,
    closest: () => null,
    scrollIntoView: () => undefined,
    focus: () => undefined,
    isConnected: true,
  };
};

const bodyNode = makeNode({ id: "portalFarmBody" });
const nodesById = new Map([["portalFarmBody", bodyNode]]);

globalThis.document = globalThis.document || {
  querySelector: () => null,
  querySelectorAll: () => [],
  getElementById: (id) => nodesById.get(String(id)) || null,
  addEventListener: () => undefined,
  body: makeNode({}),
};

const host = {
  ...farmMod.portalFarmMixin,
  el: (id) => nodesById.get(String(id)) || null,
  canPermission: () => true,
  data: { features: { farm_request: true } },
};

host.initFarmTab();
// بازتولید دقیق وضعیت معیوب گزارش‌شده: فیلد meta پیش‌تر null بود
host.farm.meta = null;
host.farm.options = emptyOptions;
host.farm.activeType = "unit_create";

const renderResult = (() => {
  try {
    host.renderFarm();
    return { ok: true, html: String(bodyNode.innerHTML || "") };
  } catch (error) {
    return { ok: false, error: String(error && error.message) };
  }
})();

check(
  "۱۴.۱۴ · renderFarm با farm.meta = null بدون استثنا فرم را می‌سازد",
  renderResult.ok &&
    renderResult.html.includes("data-farm-submit") &&
    renderResult.html.includes("portal-farm"),
  renderResult.error || `len=${(renderResult.html || "").length}`,
);

const switchResult = (() => {
  try {
    host.switchFarmType("unit_create");
    return { ok: true, html: String(bodyNode.innerHTML || "") };
  } catch (error) {
    return { ok: false, error: String(error && error.message) };
  }
})();

check(
  "۱۴.۱۴ · زنجیرهٔ گزارش‌شده (switchFarmType ⇒ renderFarm) بدون استثنا",
  switchResult.ok &&
    switchResult.html.includes("portal-flow") &&
    switchResult.html.includes("data-farm-submit") &&
    host.farm.flow.index === 0,
  switchResult.error || `flow=${host.farm.flow.index}`,
);

check(
  "۱۴.۱۴ · رندر خطا هم فرم را خالی نمی‌گذارد (fallback در catch)",
  /catch \(error\) \{[\s\S]{0,160}FARM_RENDER_FALLBACK_HTML/.test(FARM) &&
    /const FARM_RENDER_FALLBACK_HTML/.test(FARM) &&
    /portal-farm__error/.test(FARM) &&
    /body\.innerHTML = html;/.test(FARM),
);

// ============================================================
// ۳) openRequestForm: خطا «Uncaught (in promise)» نمی‌شود
// ============================================================
const guarded = {
  ...farmMod.portalFarmMixin,
  canPermission: () => true,
  data: { features: { farm_request: true } },
  mountRequestForm: () => {
    throw new Error("boom");
  },
  setFarmError: (message) => {
    guarded.__message = String(message || "");
  },
};

const guardedResult = await (async () => {
  // صدای console.error این سناریوی عمدی را در خروجی تست خفه کن
  const realError = console.error;
  console.error = () => undefined;
  try {
    return await guarded.openRequestForm("unit_create");
  } finally {
    console.error = realError;
  }
})();
check(
  "۱۴.۱۴ · openRequestForm خطا را می‌گیرد و پیام داخلی می‌دهد (نه rejection)",
  guardedResult === null && guarded.__message.includes("دوباره تلاش"),
  guarded.__message,
);

// ============================================================
// ۴) قفل‌های ایستا (جلوگیری از بازگشت باگ)
// ============================================================
check(
  "۱۴.۱۴ · فیلد مردهٔ meta در سرویس حذف شده و به رندرر پاس نمی‌شود",
  !/meta: null/.test(FARM) &&
    !/meta: this\.farm\.meta/.test(FARM) &&
    /\binitFarmTab\(\)/.test(FARM),
);

check(
  "۱۴.۱۴ · رندرر meta را نرمال می‌کند و کاتالوگ محلی را پایه می‌گذارد",
  /const metaSafe = meta && typeof meta === "object" \? meta : \{\};/.test(RENDERER) &&
    /FARM_TYPE_KEYS/.test(RENDERER) &&
    /\bmeta = null,/.test(RENDERER) &&
    !/Array\.isArray\(meta\.types\)/.test(RENDERER),
);

check(
  "۱۴.۱۴ · پوشش openRequestForm و ثبت تست در package.json و گیت",
  /async openRequestForm\(rawType, rawTargetId = "", options = \{\}\)/.test(FARM) &&
    /async openRequestFormInner\(/.test(FARM) &&
    /"test:portal:farm-render"/.test(PKG) &&
    /'test:portal:farm-render'/.test(GATE),
);

// ============================================================
// خروجی
// ============================================================
const failed = results.filter((ok) => !ok).length;
console.log(
  `\n${failed === 0 ? "PASS" : "FAIL"} — ${results.length - failed}/${results.length} بررسی موفق`,
);
process.exit(failed === 0 ? 0 : 1);
