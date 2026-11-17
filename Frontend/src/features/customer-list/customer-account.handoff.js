// ============================================================
// customer-account.handoff.js
// ------------------------------------------------------------
// پل یک‌بارمصرف «لیست مشتریان → پنل مدیریت» برای ساخت حساب مشتری.
//
// • فقط شناسهٔ مشتری و کد مشتری منتقل می‌شوند (نه اطلاعات شخصی).
// • دادهٔ sessionStorage از بیرون قابل دستکاری است ⇒ allowlist + اعتبارسنجی.
// • هر ورودی نامعتبر ⇒ null (نه استثنا)؛ همان الگوی
//   HISTORY_HANDOFF_KEY در activity-log.view.js.
// ============================================================

export const CUSTOMER_ACCOUNT_HANDOFF_KEY = "skb_customer_account";

const MAX_HANDOFF_LENGTH = 200;

// شناسهٔ معتبر: عدد صحیح مثبت و امن (هم‌راستا با idهای دیتابیس)
//   ⚠️ رشته فقط «رقم خالص» است تا مقادیری مثل true/[5] به id تبدیل نشوند.
const toPositiveId = (value) => {
  if (typeof value !== "number" && typeof value !== "string") return null;

  const normalized = typeof value === "string" ? value.trim() : value;
  const invalidString =
    typeof normalized === "string" && !/^\d+$/.test(normalized);
  if (normalized === "" || invalidString) return null;

  const id = Number(normalized);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

export const packCustomerAccountHandoff = (customerId, customerCode) => {
  const id = toPositiveId(customerId);
  if (!id) return "";

  // ✅ کد مشتری برای پیش‌پرکردن «نام کاربری» در فرم حساب مشتری است.
  //    اگر نامعتبر/خالی باشد، تنها شناسه منتقل می‌شود (سازگار با قبل).
  const code = toPositiveId(customerCode);

  try {
    const raw = JSON.stringify(
      code ? { customerId: id, customerCode: code } : { customerId: id },
    );
    return raw.length <= MAX_HANDOFF_LENGTH ? raw : "";
  } catch {
    return "";
  }
};

export const readCustomerAccountHandoff = (raw) => {
  if (typeof raw !== "string") return null;

  const value = raw.trim();
  if (!value || value.length > MAX_HANDOFF_LENGTH || value[0] !== "{") {
    return null;
  }

  try {
    const parsed = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }

    const customerId = toPositiveId(parsed.customerId);
    if (!customerId) return null;

    // کد مشتری اختیاری است؛ خرابی آن نباید کل پل را باطل کند.
    const customerCode = toPositiveId(parsed.customerCode);
    return customerCode ? { customerId, customerCode } : { customerId };
  } catch {
    return null;
  }
};
