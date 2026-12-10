// ============================================================
// services/farm/flockTimeline.js
// «تقویم گله» — آیا گله تمام شده؟ چند روز/هفته سن دارد؟ آلارم ۱۰ هفته؟
// ------------------------------------------------------------
//  چرا این فایل؟
//   تا امروز «تا کجا هفته بسازیم» فقط در کلاینت (portal.farm.weeks.js)
//   با یک قاعده و در سرور با قاعده‌ای دیگر حساب می‌شد؛ نتیجه: برای
//   گله‌هایی که پایان دوره‌شان ثبت شده بود، هفته‌ها تا «امروز» ادامه
//   پیدا می‌کردند. این فایل تنها منبع «وضعیت زمانی گله» است و هم
//   پورتال (options) و هم گاردها از آن می‌خوانند.
//
//  🔒 قواعد:
//   ۱) «تمام‌شده» = status در {completed, cancelled} یا ended_at یا
//      وجود flock_completions یا نبودِ هیچ جوجه‌ریزی فعال.
//   ۲) «سقف ساخت هفته» = real_end_on → آخرین هفتهٔ ثبت‌شده → امروز.
//      ✅ ۱۴.۳ — «پایان واقعی» (real_end_on) فقط از وضعیت/تاریخ پایان/
//      کشتار می‌آید؛ اگر گله بسته باشد و هیچ‌کدام نباشد، null می‌ماند تا
//      کلاینت هفتهٔ خالی نسازد (پیش از این زنجیره به «امروز» می‌رسید).
//   ۳) سن = روزهای سپری‌شده از جوجه‌ریزی تا سقف + ۱ (همان فرمول
//      weekScheduleFor) — یک فرمول، نه دو تا.
//   ۴) آلارم ۱۰ هفته فقط برای گلهٔ **باز** است (گلهٔ بسته آلارم ندارد).
//   ۵) هیچ کوئری‌ای این‌جا نیست؛ محاسبه خالص است تا تست‌پذیر باشد
//      (گاردها همین را مستقیم import می‌کنند).
//   ۶) ✅ ۱۴.۳ — `max_weeks` (۱۰) سقف **ساخت ردیف خالی** است؛ هفتهٔ
//      ثبت‌شده همیشه نمایش داده می‌شود.
// ============================================================
"use strict";

const { isoDateOf, addDays, daysBetween } = require("./weekSchedule");

// آستانهٔ هشدار — یک عدد مشترک برای سرور/کلاینت/تست
const PORTAL_FLOCK_WARN_WEEKS = 10;
const PORTAL_FLOCK_WARN_DAYS = PORTAL_FLOCK_WARN_WEEKS * 7;

// ✅ ۱۴.۳ — سقف نمایش هفته‌ها.
//  چرخهٔ پرورش مرغ گوشتی عملاً از ۱۰ هفته بیشتر نمی‌شود؛ ساختن ردیف
//  «هفتهٔ ثبت‌نشده» تا امروز برای گله‌های رهاشده/قدیمی بی‌معنا بود.
//  ⚠️ این سقف فقط **ساخت ردیف خالی** را می‌بندد؛ هفتهٔ ثبت‌شده هرگز
//     پنهان نمی‌شود (کلاینت max را با آخرین هفتهٔ ثبت‌شده بالا می‌برد).
const PORTAL_MAX_WEEKS = 10;

// وضعیت‌هایی که «گلهٔ باز» نیستند
const ENDED_FLOCK_STATUSES = ["completed", "cancelled"];

const isEndedStatus = (status) =>
  ENDED_FLOCK_STATUSES.includes(String(status || "").trim());

// بزرگ‌ترین تاریخ پایان هفته در میان هفته‌های ثبت‌شده
const lastWeekEndOf = (weeks = []) =>
  (Array.isArray(weeks) ? weeks : []).reduce((latest, row) => {
    const value = isoDateOf(row && row.week_end_date);
    if (!value) return latest;
    return !latest || value > latest ? value : latest;
  }, "");

// اولین تاریخ موجود از فهرست (به‌ترتیب اولویت)
const firstDateOf = (...values) => {
  for (const value of values) {
    const iso = isoDateOf(value);
    if (iso) return iso;
  }
  return "";
};

// ============================================
// محاسبهٔ خالص تقویم یک گله
// ------------------------------------------------------------
//  ورودی‌ها همه plain object اند (بدون Sequelize):
//    flock       : { status, ended_at, placement_date }
//    placement   : { placement_date, is_active }
//    completion  : { completion_date, slaughter_date, slaughter_end_date }
//    weeks       : [{ week_number, week_end_date }]
//    today       : ISO (پیش‌فرض: امروز)
// ============================================
const flockTimelineOf = ({
  flock = {},
  placement = {},
  completion = null,
  weeks = [],
  today = null,
} = {}) => {
  const todayIso = isoDateOf(today) || isoDateOf(new Date());
  const placementDate = firstDateOf(flock.placement_date, placement.placement_date);
  const lastWeekEnd = lastWeekEndOf(weeks);

  const hasCompletion = Boolean(
    completion &&
      (completion.id || completion.completion_date || completion.slaughter_date),
  );
  const hasActivePlacement = Boolean(placement.is_active);
  const endedAt = isoDateOf(flock.ended_at);

  const isEnded =
    isEndedStatus(flock.status) ||
    Boolean(endedAt) ||
    hasCompletion ||
    !hasActivePlacement;

  // ✅ ۱۴.۳ — «پایان واقعی» فقط از منابع معتبر (وضعیت/تاریخ پایان/کشتار).
  //  پیش از این اگر هیچ‌کدام نبود، زنجیره به «امروز» می‌رسید و کلاینت
  //  فکر می‌کرد گله همین امروز تمام شده ⇒ هفته‌ها تا امروز ساخته
  //  می‌شدند. حالا این حالت `real_end_on = null` می‌دهد.
  const realEnd = firstDateOf(
    endedAt,
    completion && completion.completion_date,
    completion && completion.slaughter_end_date,
    completion && completion.slaughter_date,
  );

  // تاریخ «پایان مؤثر» (برای بریدن خط زمانی و محاسبهٔ سن نهایی)
  const endDate = firstDateOf(realEnd, lastWeekEnd, todayIso);

  // سقف ساخت هفته: گلهٔ باز ⇒ امروز، گلهٔ بسته ⇒ تاریخ پایان مؤثر
  const capDate = isEnded && endDate && endDate < todayIso ? endDate : todayIso;

  const ageDays = placementDate
    ? Math.max(0, (daysBetween(placementDate, capDate) ?? -1) + 1)
    : null;
  const ageWeeks = ageDays === null ? null : Math.floor(ageDays / 7);
  const openAgeDays = placementDate
    ? Math.max(0, (daysBetween(placementDate, todayIso) ?? -1) + 1)
    : null;

  return {
    is_ended: isEnded,
    ended_on: isEnded ? endDate || null : null,
    // ✅ ۱۴.۳ — پایان واقعی (بدون fallback). null ⇒ «پایان نامعلوم»
    real_end_on: isEnded ? realEnd || null : null,
    placement_date: placementDate || null,
    cap_date: placementDate ? capDate : null,
    last_week_end: lastWeekEnd || null,
    age_days: ageDays,
    age_weeks: ageWeeks,
    // ✅ ۱۴.۳ — سقف نمایش هفته (کلاینت با آخرین هفتهٔ ثبت‌شده بالا می‌برد)
    max_weeks: PORTAL_MAX_WEEKS,
    // ✅ آلارم ۱۰ هفته: فقط گلهٔ باز و بر پایهٔ سن تا امروز
    warn_after_days: PORTAL_FLOCK_WARN_DAYS,
    should_warn_10w:
      !isEnded && openAgeDays !== null && openAgeDays > PORTAL_FLOCK_WARN_DAYS,
  };
};


// ============================================
// ساخت تقویم برای همهٔ گله‌ها/دوره‌های یک پرونده (bulk، بدون N+1)
// ------------------------------------------------------------
//  خروجی:
//    {
//      byFlock:     Map<flockId, timeline>,
//      byPlacement: Map<placementId, timeline>,
//      byUnit:      Map<unitId, timeline[]>  (برای کارت واحد)
//    }
//  🔒 کلید گروه، «flock_id» است (هم‌قاعدهٔ خط زمانی پورتال)؛ دورهٔ
//     بدون گله با شناسهٔ خودش گروه می‌شود.
// ============================================
const buildFlockTimelines = ({
  flocks = [],
  placements = [],
  completions = [],
  weeks = [],
  today = null,
} = {}) => {
  const flockById = new Map(
    (Array.isArray(flocks) ? flocks : []).map((row) => [Number(row.id), row]),
  );
  const completionByFlock = new Map();
  // ✅ ۱۴.۳ — پایان دورهٔ دادهٔ قدیمی بر اساس سالن (وقتی flock_id خالی است)
  //  اگر چند پایان دوره برای یک سالن ثبت شده باشد، «آخرین» انتخاب می‌شود.
  const completionByHall = new Map();
  (Array.isArray(completions) ? completions : []).forEach((row) => {
    const id = Number(row && row.flock_id);
    if (Number.isInteger(id) && id > 0) {
      completionByFlock.set(id, row);
      return;
    }
    const hallId = Number(row && row.hall_id);
    if (!Number.isInteger(hallId) || hallId <= 0) return;
    const previous = completionByHall.get(hallId);
    const currentDate = isoDateOf(row.completion_date);
    const previousDate = isoDateOf(previous && previous.completion_date);
    if (!previous || (currentDate && currentDate > previousDate)) {
      completionByHall.set(hallId, row);
    }
  });

  const weeksByPlacement = new Map();
  (Array.isArray(weeks) ? weeks : []).forEach((row) => {
    const id = Number(row && row.chick_placement_id);
    if (!Number.isInteger(id) || id <= 0) return;
    if (!weeksByPlacement.has(id)) weeksByPlacement.set(id, []);
    weeksByPlacement.get(id).push(row);
  });

  // گروه‌بندی دوره‌ها با همان کلید خط زمانی (g:<flockId> یا p:<placementId>)
  const groups = new Map();
  (Array.isArray(placements) ? placements : []).forEach((placement) => {
    const flockId = Number(placement.flock_id);
    const key =
      Number.isInteger(flockId) && flockId > 0
        ? `g:${flockId}`
        : `p:${Number(placement.id)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(placement);
  });

  const byFlock = new Map();
  const byPlacement = new Map();
  const byUnit = new Map();

  groups.forEach((rows, key) => {
    const flockId = key.startsWith("g:") ? Number(key.slice(2)) : null;
    const flock = flockId ? flockById.get(flockId) || {} : {};
    const primary = rows.find((row) => row.is_active) || rows[0] || {};
    const allWeeks = rows.flatMap(
      (row) => weeksByPlacement.get(Number(row.id)) || [],
    );

    // گروه «باز» است اگر حداقل یکی از دوره‌هایش فعال باشد
    const groupPlacement = {
      ...primary,
      is_active: rows.some((row) => Boolean(row.is_active)),
    };

    const timeline = flockTimelineOf({
      flock,
      placement: groupPlacement,
      // ✅ ۱۴.۳ — اول با flock_id، بعد (برای دادهٔ قدیمی) با hall_id
      completion:
        (flockId ? completionByFlock.get(flockId) : null) ||
        completionByHall.get(Number(primary.hall_id)) ||
        null,
      weeks: allWeeks,
      today,
    });

    if (flockId) byFlock.set(flockId, timeline);
    rows.forEach((row) => {
      byPlacement.set(Number(row.id), timeline);
      const unitId = Number(row.unit_id);
      if (!Number.isInteger(unitId) || unitId <= 0) return;
      if (!byUnit.has(unitId)) byUnit.set(unitId, []);
      byUnit.get(unitId).push(timeline);
    });
  });

  return { byFlock, byPlacement, byUnit };
};

// خلاصهٔ کارت واحد: بدترین وضعیت (اگر یک گله آلارم دارد، واحد هم دارد)
const summarizeUnitTimelines = (rows = []) => {
  const list = Array.isArray(rows) ? rows.filter(Boolean) : [];
  const open = list.filter((row) => !row.is_ended);
  const oldest = list.reduce(
    (max, row) =>
      Number(row.age_days) > Number(max) ? Number(row.age_days) : max,
    0,
  );
  return {
    open_flocks: open.length,
    ended_flocks: list.length - open.length,
    oldest_age_days: oldest || null,
    has_stale_flock: list.some((row) => row.should_warn_10w),
  };
};

module.exports = {
  PORTAL_FLOCK_WARN_WEEKS,
  PORTAL_FLOCK_WARN_DAYS,
  // ✅ ۱۴.۳ — سقف نمایش هفته‌ها (یک منبع برای سرور/کلاینت/تست)
  PORTAL_MAX_WEEKS,
  ENDED_FLOCK_STATUSES,
  isEndedStatus,
  lastWeekEndOf,
  flockTimelineOf,
  buildFlockTimelines,
  summarizeUnitTimelines,
  // برای تست‌پذیری همان توابع تاریخ مشترک
  isoDateOf,
  addDays,
  daysBetween,
};
