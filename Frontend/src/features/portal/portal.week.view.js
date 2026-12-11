// ============================================================
// features/portal/portal.week.view.js
// ✅ موج ۱۴.۱۰ — «نمایش اطلاعات ثبت‌شدهٔ یک هفته» (فقط خواندن)
// ------------------------------------------------------------
//  چرا؟ مشتری می‌توانست هفته را «ویرایش» کند ولی مقدارهای ثبت‌شده
//  را نمی‌دید؛ برای دیدن تلفات/وزن/داروی یک هفتهٔ گذشته باید فرم
//  ویرایش را باز می‌کرد (و ریسک تغییر ناخواسته داشت).
//  اکنون هر کارت هفته یک «نمایش» دارد که با
//  `GET /portal/farm/weeklies/:id` (از قبل موجود) پر می‌شود.
//
//  🔒 قواعد:
//   ۱) خالص و بدون DOM/API ⇒ در Node تست می‌شود.
//   ۲) نام بیماری/واکسن/دارو از `dictionaries` می‌آید؛ شناسهٔ خام
//      نمایش داده نمی‌شود (fallback: «#شناسه»).
//   ۳) هر متن از `escapeHtml` می‌گذرد (توضیحات مشتری متن آزاد است).
// ============================================================
import { escapeHtml } from "../../core/utils/string.utils.js";
import { faNumber } from "./portal.renderer.js";

// ============================================================
// ۱) فیلدهای عددی/متنی کارت جزئیات
//    unit: پسوند واحد (اختیاری) · digits: تبدیل ارقام فارسی
// ============================================================
export const WEEK_DETAIL_FIELDS = [
  {
    key: "weekly_mortality",
    label: "تلفات هفته",
    icon: "fa-heart-crack",
    unit: "قطعه",
  },
  {
    key: "weekly_weight",
    label: "وزن هفته",
    icon: "fa-scale-balanced",
    unit: "کیلوگرم",
  },
  {
    key: "daily_feed_intake",
    label: "دان روزانه",
    icon: "fa-wheat-awn",
    unit: "کیلوگرم",
  },
  {
    key: "weekly_feed_intake",
    label: "دان هفتگی",
    icon: "fa-wheat-awn",
    unit: "کیلوگرم",
  },
  {
    key: "blackout_hours",
    label: "خاموشی",
    icon: "fa-moon",
    unit: "ساعت",
  },
  {
    key: "flock_age_days",
    label: "سن گله",
    icon: "fa-hourglass-half",
    unit: "روز",
  },
];

// ============================================================
// ۲) پنج گروه شناسه (همان کلیدهای payload)
// ============================================================
export const WEEK_DETAIL_GROUPS = [
  { key: "disease_ids", dict: "diseases", label: "بیماری‌ها", icon: "fa-virus" },
  { key: "vaccine_ids", dict: "vaccines", label: "واکسن‌ها", icon: "fa-syringe" },
  { key: "medicine_ids", dict: "medicines", label: "داروها", icon: "fa-pills" },
  {
    key: "feed_type_ids",
    dict: "feed_types",
    label: "نوع خوراک",
    icon: "fa-seedling",
  },
  {
    key: "suggestion_ids",
    dict: "suggestion_types",
    label: "پیشنهادها",
    icon: "fa-lightbulb",
  },
];

const isEmpty = (value) =>
  value === null || value === undefined || String(value).trim() === "";

// نگاشت شناسهٔ دیکشنری به نام (از همان پاسخ options)
const dictNameOf = (dictionaries = {}, dictKey = "", id) => {
  const rows = Array.isArray(dictionaries[dictKey]) ? dictionaries[dictKey] : [];
  const row = rows.find((item) => String(item && item.id) === String(id));
  const name = row && (row.name || row.title || row.label);
  return String(name || `#${id}`);
};

const listOf = (value) => (Array.isArray(value) ? value.filter((id) => !isEmpty(id)) : []);

// ============================================================
// ۳) ردیف‌های «عدد/متن» — فقط فیلدهایی که مقدار دارند
// ============================================================
export const weekDetailRows = (record = {}) =>
  WEEK_DETAIL_FIELDS.filter((field) => !isEmpty(record[field.key])).map(
    (field) => ({
      key: field.key,
      label: field.label,
      icon: field.icon,
      value: `${faNumber(record[field.key])}${field.unit ? ` ${field.unit}` : ""}`,
    }),
  );

// ============================================================
// ۴) گروه‌های شناسه به‌صورت نام‌های خوانا
// ============================================================
export const weekDetailGroups = (record = {}, dictionaries = {}) =>
  WEEK_DETAIL_GROUPS.map((group) => {
    const ids = listOf(record[group.key]);
    return {
      key: group.key,
      label: group.label,
      icon: group.icon,
      names: ids.map((id) => dictNameOf(dictionaries, group.dict, id)),
    };
  }).filter((group) => group.names.length);

// توضیحات هفته (متن آزاد مشتری)
export const weekDetailNote = (record = {}) =>
  isEmpty(record.additional_notes) ? "" : String(record.additional_notes).trim();

// ============================================================
// ۵) رندر کارت جزئیات
// ------------------------------------------------------------
//  record = همان `weekly` پاسخ `GET /portal/farm/weeklies/:id`
// ============================================================
export const renderWeekDetail = (record = {}, dictionaries = {}) => {
  const id = Number(record && record.id);
  if (!Number.isInteger(id) || id <= 0) {
    return renderWeekDetailError("اطلاعات این هفته در دسترس نیست.");
  }

  const rows = weekDetailRows(record);
  const groups = weekDetailGroups(record, dictionaries);
  const note = weekDetailNote(record);

  const numbers = rows.length
    ? `<ul class="portal-week-detail__kv">${rows
        .map(
          (row) => `<li>
            <span><i class="fas ${escapeHtml(row.icon)}" aria-hidden="true"></i> ${escapeHtml(
              row.label,
            )}</span>
            <strong>${escapeHtml(row.value)}</strong>
          </li>`,
        )
        .join("")}</ul>`
    : `<p class="portal-week-detail__empty">عددی برای این هفته ثبت نشده است.</p>`;

  const lists = groups.length
    ? `<div class="portal-week-detail__groups">${groups
        .map(
          (group) => `<div class="portal-week-detail__group">
            <span class="portal-week-detail__group-title">
              <i class="fas ${escapeHtml(group.icon)}" aria-hidden="true"></i>
              ${escapeHtml(group.label)}
            </span>
            <div class="portal-week-detail__tags">${group.names
              .map(
                (name) =>
                  `<span class="portal-week-detail__tag">${escapeHtml(name)}</span>`,
              )
              .join("")}</div>
          </div>`,
        )
        .join("")}</div>`
    : "";

  const notes = note
    ? `<p class="portal-week-detail__note">
         <i class="fas fa-comment-dots" aria-hidden="true"></i>
         ${escapeHtml(note)}
       </p>`
    : "";

  return `<div class="portal-week-detail" data-week-detail-body>
    ${numbers}${lists}${notes}
  </div>`;
};

export const renderWeekDetailLoading = () =>
  `<p class="portal-week-detail__loading" role="status">
     <i class="fas fa-circle-notch fa-spin" aria-hidden="true"></i>
     در حال خواندن اطلاعات این هفته…
   </p>`;

export const renderWeekDetailError = (message = "") =>
  `<p class="portal-week-detail__error" role="alert">
     <i class="fas fa-triangle-exclamation" aria-hidden="true"></i>
     ${escapeHtml(message || "خواندن اطلاعات این هفته ناموفق بود.")}
   </p>`;

