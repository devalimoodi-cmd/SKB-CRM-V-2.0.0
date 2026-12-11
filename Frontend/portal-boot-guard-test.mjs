// ============================================================
//  گارد «بوت پورتال» — موج ۱۴.۱۳
// ------------------------------------------------------------
//  زمینه: صفحهٔ پورتال «سفید/ناقص» می‌شد وقتی یکی از ماژول‌های ES لود
//  نمی‌شد (فایل تازه روی سرور نبود، ۴۰۴، کش قدیمی). اسکریپت init
//  بی‌صدا برمی‌گشت و لودر هم مخفی می‌شد ⇒ صفحهٔ خالی.
//  این گارد چهار چیز را قفل می‌کند:
//   ۱) نگهبان بوت (اسکریپت کلاسیک) پیش از ماژول‌ها ثبت شده باشد.
//   ۲) خطا ⇒ کارت «پورتال بارگذاری نشد» + دکمهٔ تلاش دوباره (نه صفحهٔ سفید).
//   ۳) **همهٔ فایل‌های ماژول و همهٔ importهای نسبی موجود باشند** —
//      همان چیزی که دیپلوی ناقص را لو می‌دهد.
//   ۴) بوت سالم با یک خطای پراکندهٔ رانتایم ⇒ کارت خطا باز نشود
//      (وگرنه یک خطای بی‌اهمیت کل پورتال را می‌پوشاند).
//
//  اجرا:  npm run test:portal:boot      (در پوشهٔ Frontend)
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

const HTML = read("Frontend/src/pages/portal.html");
const UI_CSS = read("Frontend/src/features/portal/portal.ui.css");

// ============================================================
// ۱) نگهبان بوت پیش از ماژول‌ها
// ============================================================
const bootGuardAt = HTML.indexOf("window.__portalBootErrors");
const firstModuleAt = HTML.indexOf('type="module"');

check(
  "۱۴.۱۳ · نگهبان بوت (کلاسیک) پیش از اسکریپت‌های ماژول ثبت شده",
  bootGuardAt > 0 &&
    firstModuleAt > 0 &&
    bootGuardAt < firstModuleAt &&
    /window\.addEventListener\('error'/.test(HTML) &&
    /unhandledrejection/.test(HTML) &&
    /target\.tagName === 'SCRIPT'/.test(HTML),
  `boot=${bootGuardAt} module=${firstModuleAt}`,
);

// ============================================================
// ۲) کارت خطا + رفتار init
// ============================================================
check(
  "۱۴.۱۳ · کارت «پورتال بارگذاری نشد» با فهرست علت و دکمهٔ تلاش دوباره",
  /id="portalBootError"/.test(HTML) &&
    /portal-boot" id="portalBootError" hidden/.test(HTML) &&
    /id="portalBootList"/.test(HTML) &&
    /id="portalBootRetry"/.test(HTML) &&
    /پورتال بارگذاری نشد/.test(HTML) &&
    /Ctrl\+F5/.test(HTML),
);

check(
  "۱۴.۱۳ · init: نبودِ portalService ⇒ خطای بوت (نه بازگشت بی‌صدا)",
  /var bootFailed = false;/.test(HTML) &&
    /typeof window\.portalService !== 'undefined'/.test(HTML) &&
    /bootFailed = true;/.test(HTML) &&
    /if \(failed\) \{[\s\S]{0,200}showBootError\(/.test(HTML) &&
    /window\.location\.reload\(\)/.test(HTML),
);

// ============================================================
// ۳) همهٔ فایل‌های ماژول HTML روی دیسک موجودند
// ============================================================
const moduleSrcs = [...HTML.matchAll(/<script[^>]+type="module"[^>]+src="([^"]+)"/g)]
  .map((match) => match[1])
  .filter((src) => src.startsWith("/"));

const missingModules = moduleSrcs.filter((src) => {
  const rel = `Frontend/src${src}`;
  return !fs.existsSync(path.join(ROOT, rel));
});

check(
  "۱۴.۱۳ · هر ماژول معرفی‌شده در portal.html روی دیسک موجود است",
  moduleSrcs.length >= 10 && missingModules.length === 0,
  missingModules.join(","),
);

// ============================================================
// ۴) گراف importهای نسبی پورتال سالم است (دیپلوی ناقص لو می‌رود)
// ============================================================
const portalDir = path.join(ROOT, "Frontend/src/features/portal");
const portalFiles = fs
  .readdirSync(portalDir)
  .filter((name) => name.endsWith(".js"));

const brokenImports = [];
for (const name of portalFiles) {
  const text = fs.readFileSync(path.join(portalDir, name), "utf8");
  const specifiers = [...text.matchAll(/from\s+"(\.[^"]+)"/g)].map((m) => m[1]);
  for (const spec of specifiers) {
    const target = path.resolve(portalDir, spec);
    if (!fs.existsSync(target)) brokenImports.push(`${name} → ${spec}`);
  }
}

check(
  "۱۴.۱۳ · همهٔ importهای نسبی ماژول‌های پورتال موجودند",
  portalFiles.length >= 20 && brokenImports.length === 0,
  brokenImports.slice(0, 4).join(" | "),
);

// ============================================================
// ۵) CSS کارت بوت
// ============================================================
check(
  "۱۴.۱۳ · CSS کارت بوت (نمایش/پنهان + دکمهٔ ۴۴px)",
  /\.portal-boot \{/.test(UI_CSS) &&
    /\.portal-boot\[hidden\] \{\s*display: none;/.test(UI_CSS) &&
    /\.portal-boot__list \{/.test(UI_CSS) &&
    /\.portal-boot \.portal-btn \{[\s\S]{0,120}min-height: 44px/.test(UI_CSS),
);

// ============================================================
// ۶) اجرای واقعی اسکریپت init در یک DOM جعلی:
//    با نبودِ portalService باید کارت خطا نمایش داده شود (نه صفحهٔ سفید)
// ============================================================
const inlineScripts = [...HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const initScript = inlineScripts.find((code) => code.includes("DOMContentLoaded"));

const runInit = async ({ withService = false, strayError = false } = {}) => {
  const handlers = {};
  const makeEl = (id) => {
    const element = {
      id,
      hidden: true,
      innerHTML: "",
      textContent: "",
      style: {},
      attributes: {},
      listeners: {},
      setAttribute(name, value) {
        this.attributes[name] = value;
      },
      addEventListener(type, fn) {
        this.listeners[type] = fn;
      },
    };
    return element;
  };

  const nodes = {
    portalBootError: makeEl("portalBootError"),
    portalBootList: makeEl("portalBootList"),
    portalBootRetry: makeEl("portalBootRetry"),
    portalRoot: makeEl("portalRoot"),
    pageLoadingOverlay: makeEl("pageLoadingOverlay"),
  };

  const documentStub = {
    listeners: handlers,
    addEventListener(type, fn) {
      handlers[type] = fn;
    },
    getElementById(id) {
      return nodes[id] || null;
    },
    createElement(tag) {
      const node = { tagName: tag.toUpperCase(), textContent: "" };
      Object.defineProperty(node, "outerHTML", {
        get() {
          const safe = String(node.textContent)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");
          return `<${tag}>${safe}</${tag}>`;
        },
      });
      return node;
    },
  };

  let reloaded = 0;
  let initCalls = 0;
  const windowStub = {
    __portalBootErrors: strayError ? ["error: stray chart failure"] : [],
    __portalBootFailed: strayError,
    location: { reload: () => (reloaded += 1) },
  };

  if (withService) {
    windowStub.portalService = {
      init: async () => {
        initCalls += 1;
      },
    };
  }

  const fakeTimers = [];
  const factory = new Function(
    "window",
    "document",
    "console",
    "setTimeout",
    initScript,
  );
  factory(windowStub, documentStub, { error: () => undefined, info: () => undefined }, (fn) => {
    fakeTimers.push(fn);
    return 0;
  });

  if (typeof handlers.DOMContentLoaded !== "function") return { ok: false, reason: "no handler" };
  await handlers.DOMContentLoaded();
  fakeTimers.forEach((fn) => fn());

  if (typeof nodes.portalBootRetry.listeners.click === "function") {
    nodes.portalBootRetry.listeners.click();
  }

  return {
    ok:
      nodes.portalBootError.hidden === false &&
      /portalService/.test(nodes.portalBootList.innerHTML) &&
      nodes.portalRoot.attributes["data-portal-state"] === "error" &&
      reloaded === 1,
    bootHidden: nodes.portalBootError.hidden,
    list: nodes.portalBootList.innerHTML,
    reloaded,
    initCalls,
  };
};

const runtime = await runInit();
check(
  "۱۴.۱۳ · رفتار واقعی: نبودِ ماژول ⇒ کارت خطا + علت + تلاش دوباره",
  Boolean(initScript) && runtime.ok,
  JSON.stringify(runtime),
);

// بوت سالم + یک خطای پراکندهٔ رانتایم ⇒ کارت نباید باز شود (پورتال زنده می‌ماند)
const healthyRun = await runInit({ withService: true, strayError: true });
check(
  "۱۴.۱۳ · بوت سالم با خطای پراکندهٔ رانتایم ⇒ کارت خطا باز نمی‌شود",
  healthyRun.bootHidden === true && healthyRun.initCalls === 1,
  JSON.stringify(healthyRun),
);

check(
  "۱۴.۱۳ · شرط نمایش کارت فقط «شکست واقعی بوت» است (نه هر خطای ثبت‌شده)",
  /var failed = bootFailed;/.test(HTML) &&
    !/var failed = bootFailed \|\| window\.__portalBootFailed/.test(HTML),
);

// ============================================================
// خروجی
// ============================================================
const failed = results.filter((ok) => !ok).length;
console.log(
  `\n${failed === 0 ? "PASS" : "FAIL"} — ${results.length - failed}/${results.length} بررسی موفق`,
);
process.exit(failed === 0 ? 0 : 1);
