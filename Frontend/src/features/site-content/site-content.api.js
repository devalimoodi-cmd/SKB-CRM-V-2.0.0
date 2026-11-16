// ============================================================
// features/site-content/site-content.api.js
// «محتوای سایت» — لایهٔ ارتباط پنل ادمین با سرور (فاز ۱۴.۰)
// ------------------------------------------------------------
//  🔒 همهٔ این مسیرها پشت `protect + authorize(کارکنان) + کلید مجوز`
//     هستند:
//       GET  /site-content                → site.content.view
//       PUT  /site-content/:key           → site.content.edit
//       POST /site-content/:key/reset     → site.content.edit
//       POST /site-content/upload         → site.content.edit
//     فرستادن کلید نامعتبر حتی به شبکه نمی‌رسد (نگهبان سمت کلاینت).
//
//  ⚠️ بدنهٔ PUT همیشه `{ value }` است؛ سرور فیلدهای غایب را از سند
//     فعلی/پیش‌فرض پر می‌کند، پس ارسال سند کامل توصیه می‌شود (فرم همین
//     کار را می‌کند).
// ============================================================
import { apiService } from "../../core/services/api.service.js";
import { API_CONSTANTS } from "../../core/constants/api.const.js";

const KEY_PATTERN = /^(?:global|page)\.[A-Za-z][A-Za-z0-9]{1,30}$/;

export const siteContentDocKey = (value) => {
  const key = String(value === null || value === undefined ? "" : value).trim();
  if (!KEY_PATTERN.test(key)) {
    throw new Error("کلید محتوای سایت نامعتبر است");
  }
  return key;
};

export const siteContentApi = {
  // فهرست کامل سندها: value / storedValue / defaults / isActive / updatedAt
  async list() {
    return apiService.get(API_CONSTANTS.ENDPOINTS.SITE_CONTENT.LIST);
  },

  // ذخیرهٔ یک سند (بدنه: { value })
  async update(key, value) {
    const payload =
      value && typeof value === "object" && !Array.isArray(value) ? value : {};
    return apiService.put(
      API_CONSTANTS.ENDPOINTS.SITE_CONTENT.UPDATE(siteContentDocKey(key)),
      { value: payload },
    );
  },

  // بازگشت به پیش‌فرض کد (ردیف حذف نمی‌شود؛ is_active=false می‌شود)
  async reset(key) {
    return apiService.post(
      API_CONSTANTS.ENDPOINTS.SITE_CONTENT.RESET(siteContentDocKey(key)),
      {},
    );
  },

  // آپلود تصویر (JPG/PNG/WEBP تا ۲MB) — خروجی { url, fileName, size, mimeType }
  async upload(file) {
    if (!file) throw new Error("فایلی برای آپلود انتخاب نشده است");
    const form = new FormData();
    form.append("file", file);
    return apiService.postFormData(API_CONSTANTS.ENDPOINTS.SITE_CONTENT.UPLOAD, form);
  },
};

export default siteContentApi;
