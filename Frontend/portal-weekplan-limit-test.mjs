// ============================================================
//  گارد «سقف هفته‌های گله» — موج ۱۴.۳
// ------------------------------------------------------------
//  چه چیزی را قفل می‌کند؟
//   ۱) گلهٔ بازِ قدیمی بیشتر از ۱۰ ردیف هفته نمی‌سازد (پیش از این تا
//      امروز ادامه می‌یافت).
//   ۲) هفتهٔ **ثبت‌شده** هرگز پنهان نمی‌شود (سقف با آن بالا می‌رود).
//   ۳) گلهٔ بسته با «پایان واقعی» فقط تا همان تاریخ هفته می‌سازد.
//   ۴) گلهٔ بسته‌ای که نه پایان واقعی دارد نه هفتهٔ ثبت‌شده ⇒ هیچ ردیفی
//      (پیش از این تا «امروز» ساخته می‌شد).
//   ۵) گلهٔ بستهٔ بی‌تاریخ اما با هفته‌های ثبت‌شده ⇒ فقط تا آخرین هفته.
//
//  اجرا:  npm run test:portal:weeks-limit      (در پوشهٔ Frontend)
// ============================================================
import fs from "node:fs";
import path from "node:path";

// 🔒 ماژول‌های فرانت به window/document وابسته‌اند ⇒ استاب حداقلی
globalThis.window = {
  matchMedia: () => ({ matches: false, addEventListener: () => undefined }),
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
  getComputedStyle: () => ({ getPropertyValue: () => "" }),
  location: { hash: "", pathname: "/portal" },
};
globalThis.document = {
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: () => undefined,
  createElement: undefined,
  body: { appendChild: () => undefined },
};

import {
  PORTAL_MAX_WEEKS,
  buildWeekPlan,
} from "./src/features/portal/portal.farm.weeks.js";
// ⚠️ import ایستا hoist می‌شود؛ برای همین weekplan بعد از استاب‌ها
//    به‌صورت داینامیک بارگذاری می‌شود (به DOM واقعی نیاز ندارد).
const { buildFlockWeekPlans } = await import(
  "./src/features/portal/portal.weekplan.js"
);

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

const weekRows = (numbers = []) =>
  numbers.map((week) => ({
    id: week,
    week_number: week,
    week_end_date: null,
  }));

const timelineSrc = read("Backend/services/farm/flockTimeline.js");
const serviceSrc = read("Backend/services/portalRequestService.js");

check(
  "۱۴.۳ · سقف پیش‌فرض ۱۰ هفته در کلاینت و سرور یکی است",
  PORTAL_MAX_WEEKS === 10 && timelineSrc.includes("const PORTAL_MAX_WEEKS = 10;"),
);

check(
  "۱۴.۳ · سرور سقف را در options.flock_limits می‌دهد",
  serviceSrc.includes("max_weeks: flockTimeline.PORTAL_MAX_WEEKS"),
);

const longOpen = buildWeekPlan({
  placement: { placement_date: "2026-01-01" },
  weeks: [],
  today: "2026-05-20", // ۱۳۹ روز ⇒ ۲۰ هفته
  isEnded: false,
});

check(
  "۱۴.۳ · گلهٔ باز ۲۰ هفته‌ای فقط ۱۰ ردیف می‌سازد",
  longOpen.length === 10 && longOpen[9].week_number === 10,
  `rows=${longOpen.length}`,
);

const shortOpen = buildWeekPlan({
  placement: { placement_date: "2026-01-01" },
  weeks: [],
  today: "2026-02-01", // ۳۱ روز ⇒ ۵ هفته
  isEnded: false,
});

check(
  "۱۴.۳ · گلهٔ باز کوتاه همان تعداد واقعی هفته را می‌سازد",
  shortOpen.length === 5,
  `rows=${shortOpen.length}`,
);

const recordedTwelve = buildWeekPlan({
  placement: { placement_date: "2026-01-01" },
  weeks: weekRows([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
  today: "2026-05-20",
  isEnded: false,
});

check(
  "۱۴.۳ · هفتهٔ ثبت‌شده حتی بالای سقف پنهان نمی‌شود (۱۲ ردیف)",
  recordedTwelve.length === 12 &&
    recordedTwelve.every((row) => row.recorded === true),
  `rows=${recordedTwelve.length}`,
);

const endedWithReal = buildWeekPlan({
  placement: { placement_date: "2026-01-01" },
  weeks: [],
  today: "2026-05-20",
  isEnded: true,
  endedOnReal: "2026-01-28", // ۲۸ روز ⇒ ۴ هفته
  maxWeeks: 10,
});

check(
  "۱۴.۳ · گلهٔ بسته تا پایان واقعی هفته می‌سازد (نه تا امروز)",
  endedWithReal.length === 4 && endedWithReal[3].week_number === 4,
  `rows=${endedWithReal.length}`,
);

const endedUnknown = buildWeekPlan({
  placement: { placement_date: "2026-01-01" },
  weeks: [],
  today: "2026-05-20",
  isEnded: true,
  endedOnReal: null,
  maxWeeks: 10,
});

check(
  "۱۴.۳ · گلهٔ بستهٔ بی‌تاریخ و بی‌سابقه هیچ هفته‌ای نمی‌سازد",
  endedUnknown.length === 0,
  `rows=${endedUnknown.length}`,
);

const endedWithWeeks = buildWeekPlan({
  placement: { placement_date: "2026-01-01" },
  weeks: [
    { id: 1, week_number: 1, week_end_date: "2026-01-07" },
    { id: 2, week_number: 2, week_end_date: "2026-01-14" },
    { id: 3, week_number: 3, week_end_date: "2026-01-21" },
  ],
  today: "2026-05-20",
  isEnded: true,
  endedOnReal: null,
  maxWeeks: 10,
});

check(
  "۱۴.۳ · گلهٔ بستهٔ بی‌تاریخ با ۳ هفتهٔ ثبت‌شده، فقط همان ۳ ردیف را دارد",
  endedWithWeeks.length === 3 && endedWithWeeks[2].recorded === true,
  `rows=${endedWithWeeks.length}`,
);

const legacyEndDate = buildWeekPlan({
  placement: { placement_date: "2026-01-01" },
  weeks: [],
  today: "2026-05-20",
  endDate: "2026-02-14", // ۴۴ روز ⇒ ۷ هفته
});

check(
  "۱۴.۳ · سازگاری: فراخوان قدیمی با endDate همان سقف را می‌دهد",
  legacyEndDate.length === 7,
  `rows=${legacyEndDate.length}`,
);

// ============================================================
// نتیجه
// ============================================================
// ✅ ۱۴.۳ — در سطح خط زمانی: گلهٔ بستهٔ بی‌تاریخ هیچ گروهی نمی‌سازد
check(
  "۱۴.۳ · خط زمانی: گلهٔ بستهٔ بی‌تاریخ/بی‌سابقه هیچ گروهی ندارد",
  (() => {
    const groups = buildFlockWeekPlans({
      flocks: [
        { id: 2, flock_number: 2, status: "completed", placement_date: "2026-01-01" },
      ],
      placements: [
        {
          id: 22,
          flock_id: 2,
          hall_id: 6,
          placement_date: "2026-01-01",
          is_active: false,
          is_ended: true,
          real_end_on: null,
          cap_date: "2026-05-20",
        },
      ],
      halls: [{ id: 6, hall_name: "سالن B" }],
      weeks: [],
      today: "2026-05-20",
      maxWeeks: 10,
    });
    return groups.length === 0;
  })(),
);

check(
  "۱۴.۳ · خط زمانی: گلهٔ باز ۲۰ هفته‌ای ۱۰ ردیف و گلهٔ بسته با پایان واقعی ۴ ردیف",
  (() => {
    const open = buildFlockWeekPlans({
      flocks: [{ id: 1, flock_number: 1, status: "active", placement_date: "2026-01-01" }],
      placements: [
        {
          id: 11,
          flock_id: 1,
          hall_id: 5,
          placement_date: "2026-01-01",
          is_active: true,
          is_ended: false,
          should_warn_10w: true,
        },
      ],
      halls: [{ id: 5, hall_name: "سالن A" }],
      weeks: [],
      today: "2026-05-20",
      maxWeeks: 10,
    });
    const ended = buildFlockWeekPlans({
      flocks: [
        {
          id: 3,
          flock_number: 3,
          status: "completed",
          placement_date: "2026-01-01",
          ended_at: "2026-01-28",
        },
      ],
      placements: [
        {
          id: 33,
          flock_id: 3,
          hall_id: 7,
          placement_date: "2026-01-01",
          is_active: false,
          is_ended: true,
          real_end_on: "2026-01-28",
          cap_date: "2026-01-28",
        },
      ],
      halls: [{ id: 7, hall_name: "سالن C" }],
      weeks: [],
      today: "2026-05-20",
      maxWeeks: 10,
    });
    return (
      open[0].plans[0].plan.length === 10 && ended[0].plans[0].plan.length === 4
    );
  })(),
);

const passed = results.filter(Boolean).length;
console.log(`\n✅ portal-weekplan-limit-test: ${passed}/${results.length} بررسی موفق`);
if (passed !== results.length) process.exitCode = 1;
