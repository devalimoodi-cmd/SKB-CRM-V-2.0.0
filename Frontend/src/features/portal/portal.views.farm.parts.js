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

// دکمه‌های اقدام هر ردیف — همه به «شیت درخواست» وصل می‌شوند (بدون فرم تازه)
export const farmActionButton = (action, label, icon, attrs = "") =>
  `<button type="button" class="portal-btn portal-btn--sm" data-farm-action="${escapeHtml(
    action,
  )}"${attrs ? " " + attrs : ""}><i class="fas ${escapeHtml(icon)}" aria-hidden="true"></i> ${escapeHtml(
    label,
  )}</button>`;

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
    <a class="portal-acc__row-link" href="#/farm/halls" data-hall-focus="${id}">جزئیات سالن</a>
    ${actions}
  </li>`;
};
