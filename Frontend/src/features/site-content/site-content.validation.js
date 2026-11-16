// ============================================================
// features/site-content/site-content.validation.js
// «محتوای سایت» — اعتبارسنجی سمت کلاینت (فاز ۱۴.۰)
// ------------------------------------------------------------
//  🎯 هدف: پیش از رفت‌وبرگشت شبکه، خطای واضح فارسی نشان بده.
//  ⚠️ این فایل **جایگزین** اعتبارسنجی سرور نیست؛ آینهٔ سبک آن است.
//     `validateSiteContent` در بک‌اند همچنان whitelist، سقف اندازهٔ
//     سند و قواعد کامل را اعمال می‌کند و پاسخ ۴۰۰ آن مرجع است.
//
//  توابع خالص‌اند (بدون DOM) تا در تست Node هم قابل اجرا باشند.
// ============================================================

const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const HTML_TAG = /[<>]/;
const SAFE_INTERNAL_PATH = /^\/(?!\/)[A-Za-z0-9\-._~%/]*$/;
const SAFE_EXTERNAL_URL = /^https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+$/i;
const SAFE_LOCAL_ASSET = /^\/(?:uploads|assets)\/[A-Za-z0-9\-._~/]+$/;
const SAFE_ICON = /^fa[srltdb] fa-[a-z0-9-]+$/;

const MESSAGES = {
  required: "این فیلد الزامی است",
  too_long: "مقدار بیش از سقف کاراکتر مجاز است",
  too_many: "تعداد موارد بیش از سقف مجاز است",
  unsafe_text: "استفاده از «<» یا «>» در متن مجاز نیست",
  unsafe_link: "نشانی مجاز نیست (فقط /مسیر، # یا http(s)://)",
  unsafe_asset: "مسیر تصویر مجاز نیست (فقط assets/، uploads/ یا http(s))",
  bad_icon: "کلاس آیکون معتبر نیست (نمونه: fas fa-home)",
  not_allowed: "این مقدار در فهرست مجاز نیست",
  not_boolean: "مقدار باید روشن/خاموش باشد",
  not_list: "ساختار فهرست نامعتبر است",
  not_object: "ساختار آیتم نامعتبر است",
};

export const siteContentErrorText = (code) =>
  MESSAGES[code] || "مقدار واردشده نامعتبر است";

const textOf = (raw) => String(raw === null || raw === undefined ? "" : raw).trim();

const pushError = (errors, field, code) => {
  errors.push({ field, code, message: siteContentErrorText(code) });
};

const isLinkLike = (value, spec) => {
  if (spec.type === "link") {
    return value === "#" || SAFE_INTERNAL_PATH.test(value) || SAFE_EXTERNAL_URL.test(value);
  }
  if (value.includes("..") || /[\s"'<>]/.test(value)) return false;
  return SAFE_LOCAL_ASSET.test(value) || SAFE_EXTERNAL_URL.test(value);
};

// ===== یک فیلد سادهٔ متنی/لینک/تصویر/آیکون/انتخابی =====
const validateSimple = (spec, raw, field, errors) => {
  const value = textOf(raw);

  if (!value) {
    if (spec.required) pushError(errors, field, "required");
    return;
  }

  if (spec.type === "link" || spec.type === "asset") {
    if (spec.max && value.length > spec.max) pushError(errors, field, "too_long");
    if (!isLinkLike(value, spec)) {
      pushError(errors, field, spec.type === "link" ? "unsafe_link" : "unsafe_asset");
    }
    return;
  }

  if (spec.max && value.length > spec.max) {
    pushError(errors, field, "too_long");
    return;
  }

  if (CONTROL_CHARS.test(value) || HTML_TAG.test(value)) {
    pushError(errors, field, "unsafe_text");
    return;
  }

  if (spec.type === "icon" && !SAFE_ICON.test(value)) {
    pushError(errors, field, "bad_icon");
    return;
  }

  if (spec.type === "enum" && (!spec.values || !spec.values.includes(value))) {
    pushError(errors, field, "not_allowed");
  }
};

// ===== فهرست رشته‌ها (هر خط یک مورد) =====
const validateTexts = (spec, raw, field, errors) => {
  if (!Array.isArray(raw)) {
    pushError(errors, field, "not_list");
    return;
  }
  if (spec.max && raw.length > spec.max) pushError(errors, field, "too_many");

  raw.forEach((entry, index) => {
    const value = textOf(entry);
    if (!value) return;
    if (spec.itemMax && value.length > spec.itemMax) {
      pushError(errors, `${field}[${index}]`, "too_long");
      return;
    }
    if (CONTROL_CHARS.test(value) || HTML_TAG.test(value)) {
      pushError(errors, `${field}[${index}]`, "unsafe_text");
    }
  });
};

// ===== فهرست آبجکت‌ها (لینک‌ها/شبکه‌ها/پرسش‌ها/بخش‌ها) =====
const validateItems = (spec, raw, field, errors) => {
  if (!Array.isArray(raw)) {
    pushError(errors, field, "not_list");
    return;
  }
  if (spec.max && raw.length > spec.max) pushError(errors, field, "too_many");

  const itemFields = spec.itemFields || {};

  raw.forEach((entry, index) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      pushError(errors, `${field}[${index}]`, "not_object");
      return;
    }

    Object.keys(itemFields).forEach((name) => {
      const itemSpec = itemFields[name];
      const path = `${field}[${index}].${name}`;
      const rawValue = entry[name];

      if (itemSpec.type === "bool") {
        if (rawValue !== undefined && typeof rawValue !== "boolean") {
          pushError(errors, path, "not_boolean");
        }
        return;
      }

      validateSimple(itemSpec, rawValue, path, errors);
    });
  });
};

// ============================================================
//  نقطهٔ ورود: اعتبارسنجی کل سند بر اساس فرادادهٔ UI
//  خروجی: { ok, errors: [{ field, code, message }] }
// ============================================================
export const siteContentValidate = (meta, value) => {
  const errors = [];
  const doc = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const fields = (meta && meta.fields) || {};

  Object.keys(fields).forEach((name) => {
    const spec = fields[name];
    const raw = doc[name];

    if (spec.type === "bool") {
      if (raw !== undefined && typeof raw !== "boolean") {
        pushError(errors, name, "not_boolean");
      }
      return;
    }

    if (spec.type === "texts") {
      validateTexts(spec, raw === undefined ? [] : raw, name, errors);
      return;
    }

    if (spec.type === "list") {
      validateItems(spec, raw === undefined ? [] : raw, name, errors);
      return;
    }

    validateSimple(spec, raw, name, errors);
  });

  return { ok: errors.length === 0, errors };
};

export default siteContentValidate;
