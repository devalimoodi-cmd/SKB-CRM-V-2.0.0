// ============================================================
// features/portal/portal.views.parts.js
// ✅ بازبینی UI — هلپرهای خالصِ نمایش (از portal.views.js جدا شد)
// ------------------------------------------------------------
//  چرا جدا شد؟
//   portal.views.js به ۲۰۱۱ خط رسیده بود و هر تغییر کوچک، کل نمای
//   پورتال را در معرض خطر می‌گذاشت. این هلپرها هیچ وابستگی به
//   `this`/DOM/سرویس ندارند؛ فقط برچسب/نوع/عدد/تاریخ/مقدار را
//   برای رندر آماده می‌کنند ⇒ می‌توانند مستقل تست و تغییر کنند.
//
//  🔒 قواعد (همان قواعد portal.views.js):
//   ۱) تنها منبع برچسب و نوع: `portal.payload.js`
//      (هیچ برچسب فارسی دستی در این فایل نیست).
//   ۲) هر متنِ خروجی از `escapeHtml` می‌گذرد (داده از DB می‌آید).
//   ۳) خروجی `num()` برای مقدار نامعتبر رشتهٔ خالی است (قرارداد:
//      بعضی فراخوان‌ها `num(x) || escapeHtml(raw)` می‌نویسند).
// ============================================================
import { escapeHtml } from "../../core/utils/string.utils.js";
import { faNumber, jalaliDate } from "./portal.renderer.js";
import {
  PAYLOAD_LABEL,
  PAYLOAD_KIND,
  PAYLOAD_DICT_OF,
  dictionaryNameOf,
} from "./portal.payload.js";

// برچسب فارسی فیلدها — تنها منبع: portal.payload.js
export const labelOf = (key) => {
  const label = PAYLOAD_LABEL(key);
  return label ? String(label) : String(key || "");
};

// نوع فیلد (text/number/date/boolean/id) — تنها منبع: portal.payload.js
//  (داخلی: `valueOf` از آن استفاده می‌کند)
const kindOf = (key) => String(PAYLOAD_KIND(key) || "text");

// دادهٔ پاسخ API (پاسخ‌های استاندارد `{ success, data }`)
export const payloadDataOf = (payload) => (payload && payload.data ? payload.data : {});

// عدد خوانا — ارقام فارسی + جداکنندهٔ هزارگان (موج ۱۳.۲۵)
//  ⚠️ قبلاً `toLocaleString("en-US")` بود ⇒ در دل متن فارسی «1,234»
//  دیده می‌شد و با بقیهٔ صفحه (ارقام فارسی) ناهمگون بود.
export const num = (value) => {
  const out = faNumber(value);
  return out === "—" ? "" : out;
};

// تاریخ ISO → تاریخ شمسی کوتاه («۱۴۰۴/۰۸/۱۲»)
//  ⚠️ قبلاً ISO خام («2025-03-01») در دل متن فارسی چاپ می‌شد.
//  اگر ورودی ISO نباشد، همان مقدار پاک‌شده برمی‌گردد (بدون شکستن).
export const dateOf = (value) => {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const jalali = jalaliDate(raw);
  return jalali === "—" ? raw.slice(0, 10) : jalali;
};

// بله/خیر برای فیلدهای boolean (داخلی: `valueOf`)
const yesNo = (value) => {
  if (value === true) return "بله";
  if (value === false) return "خیر";
  return "";
};

// برچسب کلیدهایی که در «فهرست مشترک payload» نیستند
//  (مثل is_active که فقط در نمای واحد/سالن دیده می‌شود)
const EXTRA_LABELS = { is_active: "فعال" };
export const labelFor = (key) => EXTRA_LABELS[key] || labelOf(key);

// نمایش یک مقدار با توجه به نوع/دیکشنریِ همان کلید
export const valueOf = (key, raw, dictionaries) => {
  const kind = kindOf(key);
  if (raw === null || raw === undefined || raw === "") return "—";
  if (kind === "boolean") return yesNo(raw) || "—";
  if (kind === "date") return escapeHtml(dateOf(raw)) || "—";
  if (kind === "id") {
    const listKey = PAYLOAD_DICT_OF(key);
    const name = listKey
      ? dictionaryNameOf(dictionaries || {}, listKey, raw)
      : "";
    return name ? escapeHtml(name) : "—";
  }
  if (kind === "number") {
    const text = num(raw);
    return text || escapeHtml(raw);
  }
  return escapeHtml(raw);
};
