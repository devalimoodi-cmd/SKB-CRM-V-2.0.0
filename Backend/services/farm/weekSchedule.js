// ============================================================
// services/farm/weekSchedule.js
// «تقویم هفته‌های گله» — منبع یکتای تاریخ شروع/پایان/سن هفته
// ------------------------------------------------------------
//  هفتهٔ n از تاریخ جوجه‌ریزی شروع می‌شود:
//    start = placement_date + (n - 1) * 7
//    end   = start + 6
//  برای هفتهٔ جاری، پایان حداکثر تا امروز بریده می‌شود؛ همان
//  قاعدهٔ calculateWeeks در مدیریت هفتگی کارشناس.
// ============================================================
"use strict";

const DAY_MS = 24 * 60 * 60 * 1000;

const isoDateOf = (value) => {
  const raw = String(value === null || value === undefined ? "" : value).trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : "";
};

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

// برنامهٔ یک هفتهٔ مشخص
const weekScheduleFor = ({
  placementDate,
  weekNumber,
  capDate = null,
} = {}) => {
  const placement = isoDateOf(placementDate);
  const number = Number(weekNumber);
  if (!placement || !Number.isInteger(number) || number < 1) return null;

  const start = addDays(placement, (number - 1) * 7);
  if (!start) return null;
  const naturalEnd = addDays(start, 6);
  const cap = isoDateOf(capDate);
  const end = cap && naturalEnd > cap ? cap : naturalEnd;
  const age = daysBetween(placement, end);
  return {
    week_number: number,
    week_start_date: start,
    week_end_date: end,
    flock_age_days: age === null ? null : Math.max(0, age + 1),
  };
};

// برنامهٔ هفتهٔ بعد بر اساس آخرین هفتهٔ ثبت‌شده
const nextWeekNumberFor = (weeks = []) => {
  const numbers = (Array.isArray(weeks) ? weeks : [])
    .map((row) => Number(row && row.week_number))
    .filter((value) => Number.isInteger(value) && value > 0);
  return numbers.length ? Math.max(...numbers) + 1 : 1;
};

module.exports = {
  isoDateOf,
  addDays,
  daysBetween,
  weekScheduleFor,
  nextWeekNumberFor,
};
