import { apiService } from "../../core/services/api.service.js";
import { API_CONSTANTS } from "../../core/constants/api.const.js";

export const adminPanelApi = {
  // ===== تنظیمات سیستم =====

  // دریافت همه تنظیمات سراسری
  async getSettings() {
    return apiService.get("/settings");
  },

  // بروزرسانی یک تنظیم (فقط مدیر میانی/اصلی)
  async updateSetting(key, value) {
    return apiService.put(`/settings/${key}`, { value });
  },

  // ===== مدیریت کاربران =====
  // دریافت لیست کاربران
  async getUsers(params = {}) {
    return apiService.get(API_CONSTANTS.ENDPOINTS.USERS.LIST, params);
  },

  // دریافت کاربران بر اساس نقش
  async getUsersByRole(role) {
    const endpoint = API_CONSTANTS.ENDPOINTS.USERS.BY_ROLE.replace(
      ":role",
      role,
    );
    return apiService.get(endpoint);
  },

  // ✅ فاز ۱۳.۰: فهرست مشتریان برای انتخاب «پروندهٔ مشتری» در فرم کاربر
  // (همان مسیر لیست مشتریان با جستجوی زنده؛ سقف ۱۰۰ رکورد در هر درخواست)
  async getCustomers(params = {}) {
    return apiService.get(API_CONSTANTS.ENDPOINTS.CUSTOMERS.LIST, params);
  },

  // ✅ پیش‌پرکردن فرم حساب مشتری: پروندهٔ کامل یک مشتری
  async getCustomer(id) {
    const endpoint = API_CONSTANTS.ENDPOINTS.CUSTOMERS.DETAIL.replace(
      ":id",
      id,
    );
    return apiService.get(endpoint);
  },

  // دریافت اطلاعات یک کاربر
  async getUser(id) {
    const endpoint = API_CONSTANTS.ENDPOINTS.USERS.UPDATE.replace(":id", id);
    return apiService.get(endpoint);
  },

  // ثبت نام کاربر جدید
  async registerUser(data) {
    return apiService.post(API_CONSTANTS.ENDPOINTS.USERS.REGISTER, data);
  },

  // بروزرسانی کاربر
  async updateUser(id, data) {
    const endpoint = API_CONSTANTS.ENDPOINTS.USERS.UPDATE.replace(":id", id);
    return apiService.put(endpoint, data);
  },

  // تغییر وضعیت کاربر (PATCH - فقط فیلدهای ارسال‌شده)
  async toggleUserStatus(id, data) {
    const endpoint = API_CONSTANTS.ENDPOINTS.USERS.UPDATE.replace(":id", id);
    return apiService.patch(endpoint, data);
  },

  // حذف کاربر
  async deleteUser(id) {
    const endpoint = API_CONSTANTS.ENDPOINTS.USERS.DELETE.replace(":id", id);
    return apiService.delete(endpoint);
  },

  // بازنشانی توکن کاربر
  async resetUserToken(id) {
    const endpoint = API_CONSTANTS.ENDPOINTS.USERS.RESET_TOKEN.replace(
      ":id",
      id,
    );
    return apiService.post(endpoint);
  },

  // بروزرسانی وضعیت آنلاین
  async updateOnlineStatus(id, status) {
    const endpoint = API_CONSTANTS.ENDPOINTS.USERS.ONLINE_STATUS.replace(
      ":id",
      id,
    );
    return apiService.put(endpoint, { online_status: status });
  },

  // ===== مدیریت چت عمومی =====

  // ===== نظرات و پیشنهادات (جای «چت عمومی» قبلی) =====
  // فهرست گفتگوهای کاربران
  async getSuggestions(params = {}) {
    return apiService.get(API_CONSTANTS.ENDPOINTS.SUGGESTIONS.ADMIN_LIST, params);
  },

  // یک گفتگو + علامت خوانده‌شدن توسط ادمین
  async getSuggestionThread(id) {
    return apiService.get(
      API_CONSTANTS.ENDPOINTS.SUGGESTIONS.ADMIN_THREAD.replace(":id", id),
    );
  },

  // پاسخ ادمین
  async replySuggestion(id, body) {
    return apiService.post(
      API_CONSTANTS.ENDPOINTS.SUGGESTIONS.ADMIN_REPLY.replace(":id", id),
      { body },
    );
  },

  // تغییر وضعیت گفتگو
  async updateSuggestionStatus(id, payload) {
    return apiService.patch(
      API_CONSTANTS.ENDPOINTS.SUGGESTIONS.UPDATE.replace(":id", id),
      payload,
    );
  },

  // حذف گفتگو
  async deleteSuggestion(id) {
    return apiService.delete(
      API_CONSTANTS.ENDPOINTS.SUGGESTIONS.DELETE.replace(":id", id),
    );
  },

  // ✅ حذف یک پیام از گفتگو
  async deleteSuggestionMessage(id, messageId) {
    return apiService.delete(
      API_CONSTANTS.ENDPOINTS.SUGGESTIONS.DELETE_MESSAGE.replace(
        ":id",
        id,
      ).replace(":messageId", messageId),
    );
  },

  // ===== بررسی ادمین =====

  // بررسی وجود ادمین
  async checkAdminExists() {
    return apiService.get(API_CONSTANTS.ENDPOINTS.AUTH.CHECK_ADMIN);
  },

  // ساخت ادمین اولیه
  async setupAdmin(data) {
    return apiService.post(API_CONSTANTS.ENDPOINTS.AUTH.SETUP_ADMIN, data);
  },

  // ===== ✅ «درخواست‌های ثبت‌نام» (فاز ۱۳.۶) =====
  //  ⚠️ دسترسی سرور: فهرست/شمارش = users.registrations.view
  //     تأیید/رد = users.registrations.review (+ users.customer.link برای تأیید)

  // فهرست صف ثبت‌نام (پیش‌فرض: pending)
  async getRegistrations(params = {}) {
    const endpoints = API_CONSTANTS.ENDPOINTS.REGISTRATIONS;
    return apiService.get(endpoints.LIST, params);
  },

  // تعداد در انتظار تأیید (بج منو)
  async getRegistrationPendingCount() {
    const endpoints = API_CONSTANTS.ENDPOINTS.REGISTRATIONS;
    return apiService.get(endpoints.PENDING_COUNT);
  },

  // تأیید + ساخت حساب مشتری
  // ------------------------------------------------------------
  // payload (موج ۱۳.۷):
  //   { customer_mode: "existing", customer_id: 12 }
  //   { customer_mode: "new", customer: { customer_type_id, full_name, ... } }
  // ⚠️ بدنه همین‌جا ساخته نمی‌شود؛ سرویس پنل آن را از فرم می‌سازد تا
  //    اعتبارسنجی کلاینت پیش از ارسال انجام شود.
  async approveRegistration(id, payload = {}) {
    const endpoints = API_CONSTANTS.ENDPOINTS.REGISTRATIONS;
    return apiService.post(endpoints.APPROVE(id), payload);
  },

  // ✅ موج ۱۳.۷ — انواع مشتری (برای فرم «ثبت پروندهٔ مشتری جدید»)
  // همان منبع فرم مشتری (دیکشنری customer_types) — فقط انواع فعال.
  async getCustomerTypes() {
    return apiService.get(API_CONSTANTS.ENDPOINTS.DICTIONARY.CUSTOMER_TYPES);
  },

  // ===== ✅ موج ۱۳.۷.۱ — دیکشنری استان/شهرستان (همان منبع فرم مشتری) =====
  //  ⚠️ این دو مسیر در سرور عمومی هستند (routes/cityRoutes.js) و فقط
  //     به احراز هویت نیازی ندارند؛ پس ادمین میانی هم می‌تواند بخواند.

  // فهرست استان‌ها
  async getProvinces() {
    return apiService.get(API_CONSTANTS.ENDPOINTS.CITIES.PROVINCES);
  },

  // شهرستان‌های یک استان (نام استان، نه کد)
  async getCitiesByProvince(stateName) {
    const endpoint = API_CONSTANTS.ENDPOINTS.CITIES.CITIES_BY_PROVINCE.replace(
      ":state",
      encodeURIComponent(stateName),
    );
    return apiService.get(endpoint);
  },

  // ===== ✅ موج ۱۳.۷.۳ — تنظیمات صف (سوییچ «تأیید خودکار») =====
  //  ⚠️ دسترسی سرور: خواندن = users.registrations.view
  //     نوشتن = users.registrations.review (+ customers.register برای روشن‌کردن)

  // { auto_approve, can_review, can_register_customer, can_toggle }
  async getRegistrationSettings() {
    const endpoints = API_CONSTANTS.ENDPOINTS.REGISTRATIONS;
    return apiService.get(endpoints.SETTINGS);
  },

  // { auto_approve: true | false }
  async updateRegistrationSettings(payload = {}) {
    const endpoints = API_CONSTANTS.ENDPOINTS.REGISTRATIONS;
    return apiService.put(endpoints.SETTINGS, payload);
  },

  // رد درخواست با دلیل اجباری
  async rejectRegistration(id, reason) {
    const endpoints = API_CONSTANTS.ENDPOINTS.REGISTRATIONS;
    return apiService.post(endpoints.REJECT(id), { reason });
  },
};
