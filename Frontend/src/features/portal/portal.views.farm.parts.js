// ============================================================
// features/portal/portal.views.farm.parts.js
// ✅ بازبینی UI — سازنده‌های خالص نمای «واحد/سالن»
// ------------------------------------------------------------
//  چرا جدا شد؟
//   portal.views.js هنوز ۱۹۰۰+ خط است و «نمای واحدها» با چند
//   سازندهٔ خالص شروع می‌شود. این توابع هیچ وابستگی به `this`، DOM
//   یا API ندارند: ورودی می‌گیرند و رشتهٔ HTML امن برمی‌گردانند
//   ⇒ مستقل قابل تست و تغییرند.
//
//  🔒 قواعد:
//   ۱) هر متن/شناسه از `escapeHtml` می‌گذرد (داده از DB می‌آید).
//   ۲) برچسب‌ها از `portal.views.parts.js` (که خودش از
//      `portal.payload.js` می‌خواند) می‌آیند — نه فهرست دستی.
//   ۳) هیچ دکمه‌ای فرم نمی‌سازد؛ همه `type="button"` و وصل به
//      «شیت درخواست» موجود (`data-farm-action`) هستند.
// ============================================================
import { escapeHtml } from "../../core/utils/string.utils.js";
import { labelFor, valueOf } from "./portal.views.parts.js";

// اطلاعات تکمیلی واحد (فقط فیلدهای موجود در پاسخ options)
export const unitMetaRows = (unit) => {
  const rows = [
    ["capacity", unit.capacity],
    ["manager_name", unit.manager_name],
    ["manager_phone", unit.manager_phone],
    ["address", unit.address],
    ["longitude", unit.longitude],
    ["latitude", unit.latitude],
    ["is_active", unit.is_active],
  ]
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .map(
      ([key, value]) =>
        `<span>${escapeHtml(labelFor(key))}: <strong>${valueOf(key, value)}</strong></span>`,
    )
    .join("");

  return rows
    ? `<div class="portal-views__meta">${rows}</div>`
    : `<div class="portal-views__note">اطلاعات تکمیلی این واحد ثبت نشده است.</div>`;
};

// دکمه‌های اقدام هر ردیف — همه به «فرم درون‌خطی» وصل می‌شوند (بدون فرم تازه)
// ✅ ۱۴.۷ — «آکشن‌چیپ» یکدست: رنگ و آیکون بر اساس نوع عمل
//  ثبت (سبز/برند) · ویرایش (آبی) · حذف (سرخ) · فعال/پایان (کهربایی) · مشاهده (خاکستری)
//  🔒 برچسب همیشه در `title`/`aria-label` هست؛ در صفحه‌های باریک
//     (≤۴۰۰px) فقط آیکون می‌ماند ولی برای صفحه‌خوان خوانا است.
const ACTION_TONE_BY_SUFFIX = {
  create: "create",
  update: "edit",
  delete: "delete",
  activate: "warn",
  deactivate: "warn",
};

export const actionToneOf = (action) =>
  ACTION_TONE_BY_SUFFIX[String(action || "").split("_").pop()] || "view";

export const farmActionButton = (action, label, icon, attrs = "") => {
  const tone = actionToneOf(action);
  const text = escapeHtml(label);
  return `<button type="button" class="portal-btn portal-btn--sm portal-action portal-action--${tone}" data-farm-action="${escapeHtml(
    action,
  )}"${attrs ? " " + attrs : ""} title="${text}" aria-label="${text}"><i class="fas ${escapeHtml(
    icon,
  )}" aria-hidden="true"></i> <span class="portal-action__label">${text}</span></button>`;
};

// ============================================
// ✅ ۱۴.۲ — نشانگرهای فشردهٔ «چه چیزی ثبت شده» (خوانایی واحد/سالن)
// ------------------------------------------------------------
//  چرا این‌ها؟
//   کاربر در فهرست سالن‌ها باید بدون باز کردن هر سالن بداند کدام
//   بخش‌ها (فیزیکی/سیستم/آب‌دان/بهداشت) ثبت شده‌اند و چه گلهٔ بازی
//   دارد؛ پیش از این همه‌چیز داخل آکاردئون تودرتو پنهان بود.
//  🔒 فقط از همان فیلدهای پاسخ options (has_* و flock_summary) و
//     کلاس‌های موجود CSS استفاده می‌کند (هیچ استایل تازه‌ای لازم نیست).
// ============================================
const HALL_DETAIL_PARTS = [
  ["فیزیکی", "has_physical"],
  ["سیستم", "has_system"],
  ["آب/دان", "has_water_feed"],
  ["بهداشت", "has_hygiene"],
];

export const hallDetailChips = (raw = {}) => {
  const source = raw && typeof raw === "object" ? raw : {};
  const done = HALL_DETAIL_PARTS.filter(([, key]) => source[key]).length;
  const chips = HALL_DETAIL_PARTS.map(
    ([label, key]) =>
      `<span class="portal-chip">${source[key] ? "✓" : "✗"} ${escapeHtml(label)}</span>`,
  ).join("");
  return `<span class="portal-acc__row-chips" title="${done} از ${HALL_DETAIL_PARTS.length} بخش ثبت شده">${chips}</span>`;
};

export const unitFlockChips = (raw = {}) => {
  const summary = raw && typeof raw === "object" ? raw.flock_summary : null;
  if (!summary) return "";
  const open = Number(summary.open_flocks) || 0;
  const ended = Number(summary.ended_flocks) || 0;
  if (!open && !ended) return "";

  const chips = [
    open ? `<span class="portal-chip">${open} گلهٔ باز</span>` : "",
    ended ? `<span class="portal-chip">${ended} پایان‌یافته</span>` : "",
    summary.has_stale_flock
      ? `<span class="portal-chip">⚠️ گلهٔ بیش از ۱۰ هفته</span>`
      : "",
  ]
    .filter(Boolean)
    .join("");

  return `<div class="portal-acc__row-chips">${chips}</div>`;
};

// یک سالن داخل آکاردئون واحد: نام + دکمه‌های اقدام + پرش به آکاردئون سالن
export const hallRow = (hall, canWrite) => {
  const id = escapeHtml(hall.id);
  const actions = canWrite
    ? `<div class="portal-acc__row-actions">
        ${farmActionButton("hall_update", "ویرایش", "fa-pen-to-square", `data-farm-hall="${id}"`)}
        ${farmActionButton("hall_delete", "حذف", "fa-trash-can", `data-farm-hall="${id}"`)}
      </div>`
    : "";
  return `<li class="portal-acc__row" data-hall-id="${id}">
    <span class="portal-acc__row-title">
      <i class="fas fa-warehouse" aria-hidden="true"></i>
      ${escapeHtml(hall.name)}
    </span>
    ${hallDetailChips(hall.raw)}
    <a class="portal-acc__row-link" href="#/farm/halls" data-hall-focus="${id}">جزئیات سالن</a>
    ${actions}
  </li>`;
};
