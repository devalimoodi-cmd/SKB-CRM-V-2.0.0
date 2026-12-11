// ============================================================
//  گارد «باز شدن فرم فارم» — موج ۱۴.۱۲
// ------------------------------------------------------------
//  زمینه: گزارش «با کلیک ثبت واحد تازه ⇒ دریافت این بخش ناموفق بود».
//  این گارد سه چیز را قفل می‌کند:
//   ۱) تصمیم «گزینه‌ها از کش یا شبکه»: کش اولویت دارد، شکست شبکه
//      به «دادهٔ کهنه + هشدار» تبدیل می‌شود و **هرگز throw نمی‌کند**.
//   ۲) رندر رانتایم ویزارد (سه مرحله) بدون استثنا + پنهان‌بودن کلیدهای
//      زمینه‌ای (unit_id/hall_id) و نمایش چیپ سالن در مرحلهٔ گله.
//   ۳) بنر «تلاش دوباره» داخل فرم به‌جای پیام تمام‌صفحه‌ای.
//
//  اجرا:  npm run test:portal:farm-boot      (در پوشهٔ Frontend)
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

const OPT = await import("./src/features/portal/portal.farm.options.js");
const FLOW = await import("./src/features/portal/portal.flow.js");
const { renderFarmPanel } = await import(
  "./src/features/portal/portal.farm.renderer.js"
);

const FARM = read("Frontend/src/features/portal/portal.farm.js");
const CSS = read("Frontend/src/features/portal/portal.inline.css");

// ============================================================
// ۱) نرمال‌سازی گزینه‌ها
// ============================================================
check(
  "۱۴.۱۲ · farmOptionsOf: پاسخ سرور/کش ⇒ شکل یکسان (بدون کلید گم‌شده)",
  (() => {
    const fromServer = OPT.farmOptionsOf({
      options: {
        units: [{ id: 1 }],
        halls: null,
        dictionaries: { diseases: [] },
        flock_limits: { max_weeks: 10 },
      },
    });
    const fromCache = OPT.farmOptionsOf({ units: [{ id: 2 }] });
    const empty = OPT.farmOptionsOf(null);
    return (
      fromServer.units.length === 1 &&
      Array.isArray(fromServer.halls) &&
      fromServer.halls.length === 0 &&
      fromServer.flockLimits.max_weeks === 10 &&
      fromCache.units.length === 1 &&
      Array.isArray(fromCache.placements) &&
      Object.keys(empty.dictionaries).length === 0 &&
      OPT.hasFarmOptions(fromServer) === true &&
      OPT.hasFarmOptions(empty) === false
    );
  })(),
);

// ============================================================
// ۲) تصمیم کش/شبکه (هرگز throw نمی‌کند)
// ============================================================
{
  let calls = 0;
  const out = await OPT.resolveFarmOptions({
    cached: { units: [{ id: 1 }] },
    load: async () => {
      calls += 1;
      return { options: {} };
    },
  });
  check(
    "۱۴.۱۲ · کش موجود ⇒ بدون درخواست تکراری (from=cache)",
    out.from === "cache" && calls === 0 && out.error === null,
    `calls=${calls} from=${out.from}`,
  );
}

{
  let calls = 0;
  const out = await OPT.resolveFarmOptions({
    cached: { units: [{ id: 1 }] },
    force: true,
    load: async () => {
      calls += 1;
      return { options: { units: [{ id: 1 }, { id: 2 }] } };
    },
  });
  check(
    "۱۴.۱۲ · force=true ⇒ شبکه صدا زده می‌شود و کش تازه می‌شود",
    calls === 1 && out.from === "network" && out.options.units.length === 2,
    `calls=${calls} from=${out.from}`,
  );
}

{
  const out = await OPT.resolveFarmOptions({
    cached: { units: [{ id: 1 }], halls: [{ id: 5 }] },
    // تازه‌سازی اجباری (مثل «تلاش دوباره») که شکست می‌خورد ⇒ دادهٔ کهنه
    force: true,
    load: async () => {
      throw new Error("خطای شبکه");
    },
  });
  check(
    "۱۴.۱۲ · شکست شبکه با force + کش ⇒ دادهٔ کهنه برمی‌گردد و هشدار می‌ماند",
    out.from === "stale" &&
      out.options.units.length === 1 &&
      out.options.halls.length === 1 &&
      out.error === "خطای شبکه",
    `from=${out.from} error=${out.error}`,
  );
}

{
  const out = await OPT.resolveFarmOptions({
    load: async () => {
      throw new Error("۴۰۳");
    },
  });
  check(
    "۱۴.۱۲ · شکست شبکه بدون کش ⇒ گزینهٔ خالی + پیام (بدون استثنا)",
    out.from === "none" &&
      Array.isArray(out.options.units) &&
      out.options.units.length === 0 &&
      out.error === "۴۰۳",
    `from=${out.from} error=${out.error}`,
  );
}

{
  const out = await OPT.resolveFarmOptions({
    load: async () => ({ options: {} }),
  });
  check(
    "۱۴.۱۲ · پاسخ خالی سرور ⇒ شکست حساب نمی‌شود (from=none, error خالی)",
    out.from === "none" && out.error === "",
    `from=${out.from}`,
  );
}

// ============================================================
// ۳) رندر رانتایم ویزارد (سه مرحله) — بدون استثنا
// ============================================================
const options = OPT.farmOptionsOf({
  options: {
    units: [{ id: 1, unit_name: "واحد یک" }],
    halls: [{ id: 5, hall_name: "سالن A", unit_id: 1 }],
    dictionaries: { diseases: [{ id: 3, name: "برونشیت" }] },
  },
});

const baseContext = {
  ...FLOW.flowInitialContext(),
  unit_id: 1,
  unit_name: "واحد یک",
  halls: [{ id: 11, name: "سالن A" }],
  hall_id: 11,
};

const renderStep = (index, extra = {}) => {
  try {
    return renderFarmPanel({
      options,
      activeType: FLOW.flowStepAt(index).type,
      canRequest: true,
      flow: {
        index,
        context: baseContext,
        done: false,
        doneSteps: [],
        message: "",
        busy: false,
        ...extra,
      },
    });
  } catch (error) {
    return `THROW:${error && error.message}`;
  }
};

const step0 = renderStep(0);
const step1 = renderStep(1);
const step2 = renderStep(2);

check(
  "۱۴.۱۲ · مرحلهٔ واحد رندر می‌شود (استپر + فیلد نام، بدون unit_id)",
  !String(step0).startsWith("THROW") &&
    /portal-flow__steps/.test(step0) &&
    /aria-current="step"/.test(step0) &&
    /farmField_unit_name/.test(step0) &&
    !/farmField_unit_id/.test(step0) &&
    /data-farm-submit/.test(step0),
  String(step0).slice(0, 40),
);

check(
  "۱۴.۱۲ · مرحلهٔ سالن رندر می‌شود (بدون unit_id/نام خودکار، با ظرفیت)",
  !String(step1).startsWith("THROW") &&
    /farmField_nominal_capacity/.test(step1) &&
    !/farmField_unit_id/.test(step1) &&
    !/farmField_hall_name/.test(step1) &&
    /data-flow-back/.test(step1),
  String(step1).slice(0, 40),
);

check(
  "۱۴.۱۲ · مرحلهٔ گله رندر می‌شود (چیپ سالن، بدون انتخاب‌گر hall_id)",
  !String(step2).startsWith("THROW") &&
    /portal-flow__halls/.test(step2) &&
    /data-flow-hall="11"/.test(step2) &&
    /farmField_placement_date/.test(step2) &&
    !/farmField_hall_id/.test(step2),
  String(step2).slice(0, 40),
);

check(
  "۱۴.۱۲ · کارت پایان ویزارد (done) رندر می‌شود",
  (() => {
    const done = renderStep(2, { done: true, message: "همه‌چیز ثبت شد" });
    return (
      !String(done).startsWith("THROW") &&
      /portal-flow__done/.test(done) &&
      /data-flow-close/.test(done) &&
      /همه‌چیز ثبت شد/.test(done)
    );
  })(),
);

// ============================================================
// ۴) بنر «گزینه‌ها تازه نشد» داخل فرم
// ============================================================
check(
  "۱۴.۱۲ · خطای گزینه‌ها ⇒ بنر داخل فرم + دکمهٔ تلاش دوباره",
  (() => {
    const html = renderFarmPanel({
      options: OPT.emptyFarmOptions(),
      activeType: "unit_create",
      canRequest: true,
      optionsError: "<b>خطای شبکه</b>",
      optionsStale: true,
    });
    return (
      /portal-farm__banner/.test(html) &&
      /portal-farm__banner--warn/.test(html) &&
      /data-farm-options-error/.test(html) &&
      /data-farm-retry/.test(html) &&
      !/<b>خطای شبکه<\/b>/.test(html) &&
      // فرم و دکمهٔ ثبت سر جایشان هستند (فرم ناپدید نشده)
      /farmField_unit_name/.test(html) &&
      /data-farm-submit/.test(html)
    );
  })(),
);

check(
  "۱۴.۱۲ · بدون خطا هیچ بنری رندر نمی‌شود",
  !/data-farm-options-error/.test(
    renderFarmPanel({ options, activeType: "unit_create", canRequest: true }),
  ),
);

// ============================================================
// ۵) سیم‌کشی سرویس/CSS
// ============================================================
check(
  "۱۴.۱۲ · سرویس: resolveFarmOptions + کش/force + بنر + ابطال کش",
  /import \{ resolveFarmOptions \} from "\.\/portal\.farm\.options\.js"/.test(
    FARM,
  ) &&
    /async loadFarm\(\{ force = false \} = \{\}\)/.test(FARM) &&
    /cached: this\.unitsCache \|\| null/.test(FARM) &&
    /if \(result\.from === "network"\) this\.unitsCache = result\.options/.test(
      FARM,
    ) &&
    /async loadFarmTab\(\{ force = false \} = \{\}\)/.test(FARM) &&
    /return this\.loadFarmTab\(\{ force: true \}\)/.test(FARM) &&
    /optionsError: this\.farm\.optionsError \|\| ""/.test(FARM) &&
    /this\.unitsCache = null;/.test(FARM),
);

check(
  "۱۴.۱۲ · ترتیب باز شدن فرم: رندر با کش، بعد تازه‌سازی گزینه‌ها",
  /this\.switchFarmType\(type\);\s*\n\s*if \(!this\.extra\.farm\.loaded\) await this\.loadFarmTab\(\);/.test(
    FARM,
  ) &&
    // شکست فرم را ناپدید نمی‌کند (بنر به‌جای setExtraStatus)
    /if \(this\.isRequestFormOpen\(\)\) this\.renderFarm\(\);/.test(FARM),
);

check(
  "۱۴.۱۲ · CSS بنر: error/warn + بدون لایهٔ شناور و قفل سرریز",
  /\.portal-farm__banner \{/.test(CSS) &&
    /\.portal-farm__banner--error \{/.test(CSS) &&
    /\.portal-farm__banner--warn \{/.test(CSS) &&
    !/position:\s*fixed/.test(CSS) &&
    !/overflow:\s*(hidden|clip)/.test(CSS),
);

// ============================================================
// خروجی
// ============================================================
const failed = results.filter((ok) => !ok).length;
console.log(
  `\n${failed === 0 ? "PASS" : "FAIL"} — ${results.length - failed}/${results.length} بررسی موفق`,
);
process.exit(failed === 0 ? 0 : 1);

