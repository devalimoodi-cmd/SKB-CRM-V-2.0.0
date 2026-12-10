// ============================================================
// features/portal/portal.farm.weeks.js
// حساب‌وکتاب «هفته» در پورتال — موج ۱۳.۱۵
// ------------------------------------------------------------
//  چرا فایل جدا و «خالص»؟
//   • فرم کارشناس شمارهٔ هفته/تاریخ شروع/پایان/سن گله را **مخفی**
//     و محاسبه‌شده دارد. پورتال همان محاسبه را لازم دارد، ولی اگر
//     داخل mixin بنشیند تست‌پذیر نیست.
//   • این فایل هیچ import ای ندارد (بدون DOM/شبکه) ⇒ گارد پورتال
//     می‌تواند آن را مستقیم import و اجرا کند.
//
//  🔒 این محاسبه فقط «پیشنهاد» است؛ اعتبارسنجی نهایی و ترتیب هفته‌ها
//     (week_duplicate / week_order) در سرور اجرا می‌شود.
// ============================================================

// تاریخ ISO (YYYY-MM-DD) از رشتهٔ ISO کامل یا Date
export const isoDateOf = (value) => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  const raw = String(value === null || value === undefined ? "" : value).trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : "";
};

const DAY_MS = 24 * 60 * 60 * 1000;

const toUtc = (iso) => {
  const match = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  return Number.isNaN(date.getTime()) ? null : date;
};

const addDays = (iso, days) => {
  const base = toUtc(iso);
  const shift = Number(days);
  if (!base || !Number.isFinite(shift)) return "";
  return new Date(base.getTime() + shift * DAY_MS).toISOString().slice(0, 10);
};

const daysBetween = (fromIso, toIso) => {
  const from = toUtc(fromIso);
  const to = toUtc(toIso);
  if (!from || !to) return null;
  return Math.round((to.getTime() - from.getTime()) / DAY_MS);
};

// برنامهٔ هفتهٔ بعدی: شماره + بازهٔ ۷ روزه + سن گله
// ------------------------------------------------------------
//  ✅ ۱۴.۲ — این تابع آینهٔ دقیق `services/farm/weekSchedule.js` است:
//    start = placement_date + (n - 1) * 7
//    end   = start + 6  (برای هفتهٔ جاری تا امروز بریده می‌شود)
//    age   = daysBetween(placement_date, end) + 1
//  ⚠️ پیش از این سن با «شروع هفته + سن ورود» حساب می‌شد و با عددی که
//     سرور ذخیره می‌کرد یکی نبود (کاربر ۱ می‌دید، سرور ۷ می‌نوشت).
// ============================================
export const weekPlanFor = ({ placement = {}, weeks = [], today = null } = {}) => {
  const rows = Array.isArray(weeks) ? weeks : [];

  const numbers = rows
    .map((row) => Number(row && row.week_number))
    .filter((value) => Number.isInteger(value) && value > 0);
  const weekNumber = numbers.length ? Math.max(...numbers) + 1 : 1;

  const placementDate = isoDateOf(placement.placement_date);
  const todayIso = isoDateOf(today) || isoDateOf(new Date());
  const base = placementDate || todayIso;
  const start = addDays(base, (weekNumber - 1) * 7);
  const naturalEnd = addDays(start, 6);
  const end = naturalEnd && naturalEnd > todayIso ? todayIso : naturalEnd;

  const ageFromPlacement = placementDate ? daysBetween(placementDate, end) : null;
  const flockAge =
    ageFromPlacement === null ? null : Math.max(1, ageFromPlacement + 1);

  return {
    week_number: weekNumber,
    week_start_date: start,
    week_end_date: end,
    flock_age_days: flockAge,
  };
};

// ✅ ۱۴.۳ — سقف نمایش هفته‌ها (آینهٔ PORTAL_MAX_WEEKS سرور)
//  چرخهٔ پرورش عملاً از ۱۰ هفته بیشتر نمی‌شود؛ ساختن ردیف خالی تا
//  «امروز» برای گله‌های قدیمی/رهاشده بی‌معنا بود.
//  ⚠️ هفتهٔ **ثبت‌شده** هرگز پنهان نمی‌شود (max با آن بالا می‌رود).
export const PORTAL_MAX_WEEKS = 10;

// بزرگ‌ترین شمارهٔ هفتهٔ ثبت‌شده
const lastRecordedWeekOf = (rows = []) =>
  (Array.isArray(rows) ? rows : []).reduce((max, row) => {
    const number = Number(row && row.week_number);
    return Number.isInteger(number) && number > max ? number : max;
  }, 0);

// بزرگ‌ترین «پایان هفتهٔ ثبت‌شده»
const lastWeekEndOf = (rows = []) =>
  (Array.isArray(rows) ? rows : []).reduce((latest, row) => {
    const value = isoDateOf(row && row.week_end_date);
    if (!value) return latest;
    return !latest || value > latest ? value : latest;
  }, "");

// خط زمانی کامل هفته‌های یک گله/سالن — هم‌قاعده با calculateWeeks کارشناس.
// هفته‌های تولیدشده فقط نمایشی‌اند؛ رکورد DB فقط با ثبت/تأیید ساخته می‌شود.
export const buildWeekPlan = ({
  placement = {},
  weeks = [],
  today = null,
  endDate = null,
  // ✅ ۱۴.۳
  isEnded = false,
  endedOnReal = null,
  maxWeeks = PORTAL_MAX_WEEKS,
} = {}) => {
  const rows = Array.isArray(weeks) ? weeks : [];
  const start = isoDateOf(placement.placement_date);
  const todayIso = isoDateOf(today) || isoDateOf(new Date());
  if (!start) return [];

  const lastRecorded = lastRecordedWeekOf(rows);
  const lastRecordedEnd = lastWeekEndOf(rows);

  // سقف زمانی: ۱) پایان واقعی گله ۲) آخرین هفتهٔ ثبت‌شده (برای گلهٔ بستهٔ
  // بی‌تاریخ) ۳) امروز. برای گلهٔ بسته‌ای که هیچ‌کدام را ندارد، هیچ ردیفی
  // ساخته نمی‌شود (پیش از این تا «امروز» هفته می‌ساخت).
  let cap = todayIso;
  if (isEnded) {
    const realEnd = isoDateOf(endedOnReal);
    const hardEnd = isoDateOf(endDate);
    if (realEnd) {
      cap = realEnd < todayIso ? realEnd : todayIso;
    } else if (hardEnd && !lastRecordedEnd) {
      // سازگاری: فراخوان‌های قدیمی فقط endDate می‌دهند
      cap = hardEnd < todayIso ? hardEnd : todayIso;
    } else if (lastRecordedEnd) {
      cap = lastRecordedEnd < todayIso ? lastRecordedEnd : todayIso;
    } else {
      return [];
    }
  } else if (endDate) {
    const hardEnd = isoDateOf(endDate);
    if (hardEnd && hardEnd < todayIso) cap = hardEnd;
  }

  const totalDays = daysBetween(start, cap);
  if (totalDays === null || totalDays < 0) return [];

  const ageInDays = totalDays + 1;
  // ✅ سقف: هرگز بیشتر از maxWeeks ردیف خالی؛ هفتهٔ ثبت‌شده همیشه می‌ماند
  const allowed = Math.max(Number(maxWeeks) || PORTAL_MAX_WEEKS, lastRecorded);
  const weekCount = Math.min(Math.ceil(ageInDays / 7), allowed);

  const byWeek = new Map();
  rows.forEach((row) => {
    const number = Number(row && row.week_number);
    if (Number.isInteger(number) && number > 0) byWeek.set(number, row);
  });

  return Array.from({ length: weekCount }, (_, index) => {
    const weekNumber = index + 1;
    const startDay = (weekNumber - 1) * 7 + 1;
    const endDay = Math.min(weekNumber * 7, ageInDays);
    const weekStart = addDays(start, startDay - 1);
    const weekEnd = addDays(start, endDay - 1);
    const saved = byWeek.get(weekNumber) || null;
    const recorded = Boolean(saved && saved.id);
    const hasWeight = recorded && Number(saved.weekly_weight) > 0;
    const hasFeed = recorded && Number(saved.weekly_feed_intake) > 0;
    const isCurrent = weekEnd >= todayIso;

    return {
      week_number: weekNumber,
      week_start_date: weekStart,
      week_end_date: weekEnd,
      flock_age_days: endDay,
      week_id: saved ? saved.id || null : null,
      recorded,
      status: recorded
        ? hasWeight && hasFeed
          ? "recorded"
          : "partial"
        : isCurrent
          ? "current"
          : "missing",
      suggestions: saved && Array.isArray(saved.suggestions) ? saved.suggestions : [],
      source: saved || null,
    };
  });
};
export const weeklyDateError = ({ week_start_date, week_end_date } = {}) => {
  const start = isoDateOf(week_start_date);
  const end = isoDateOf(week_end_date);
  if (!start || !end) return "";
  if (end < start) return "پایان هفته نمی‌تواند پیش از شروع آن باشد";
  if (daysBetween(start, end) > 13) {
    return "بازهٔ هفته بیش از حد طولانی است؛ بازهٔ ۷ روزه را بررسی کنید";
  }
  return "";
};

// برچسب فارسی بازهٔ هفته برای فهرست کشویی (بدون وابستگی به رندرر)
export const weekOptionText = (row = {}) => {
  const number = Number(row.week_number);
  const label = Number.isInteger(number) && number > 0 ? `هفته ${number}` : "هفته";
  const start = isoDateOf(row.week_start_date);
  const end = isoDateOf(row.week_end_date);
  if (!start && !end) return label;
  return `${label} — ${start || "?"} تا ${end || "?"}`;
};
