import { apiService } from "./api.service.js";
import { API_CONSTANTS } from "./../constants/api.const.js";
import { CONFIG } from "./../constants/config.const.js";
// ✅ «حضور کاربران» (Presence) — چه کسی آنلاین است
// ⚠️ direction: auth → presence (presence هرگز auth را import نمی‌کند)
import { presenceService } from "./presence.service.js";
class AuthService {
  constructor() {
    this.token = localStorage.getItem(CONFIG.TOKEN_KEY);
    this.user = JSON.parse(localStorage.getItem(CONFIG.USER_KEY) || "null");
    this.allowedAdminRoles = ["super_admin", "admin", "sub_admin"];
    this.allowedExpertRoles = ["expert", "super_admin", "admin", "sub_admin"];
    this.allowedCustomerRoles = [
      "customer",
      "super_admin",
      "admin",
      "sub_admin",
    ];
  }

  // ===== مدیریت توکن =====
  getToken() {
    return this.token || localStorage.getItem(CONFIG.TOKEN_KEY);
  }

  setToken(token) {
    this.token = token;
    if (token) {
      localStorage.setItem(CONFIG.TOKEN_KEY, token);
    } else {
      localStorage.removeItem(CONFIG.TOKEN_KEY);
    }
  }

  // ===== مدیریت کاربر =====
  getUser() {
    return (
      this.user || JSON.parse(localStorage.getItem(CONFIG.USER_KEY) || "null")
    );
  }

  setUser(user) {
    this.user = user;
    if (user) {
      localStorage.setItem(CONFIG.USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(CONFIG.USER_KEY);
    }
  }

  isLoggedIn() {
    return !!(this.getToken() && this.getUser());
  }

  // ===== بررسی نقش‌ها =====
  hasRole(allowedRoles) {
    const user = this.getUser();
    if (!user) return false;
    const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
    return roles.includes(user.role);
  }

  isAdmin() {
    return this.hasRole(this.allowedAdminRoles);
  }

  isExpert() {
    return this.hasRole(this.allowedExpertRoles);
  }

  isCustomer() {
    return this.hasRole(this.allowedCustomerRoles);
  }

  getUserRole() {
    return this.getUser()?.role || null;
  }

  getUserFullName() {
    const user = this.getUser();
    if (!user) return "کاربر ناشناس";
    if (user.fullName) return user.fullName;
    if (user.first_name && user.last_name) {
      return `${user.first_name} ${user.last_name}`;
    }
    return user.username || "کاربر ناشناس";
  }

  getUserId() {
    return this.getUser()?.id || null;
  }

  getRoleText(role) {
    const roles = {
      super_admin: "مدیر اصلی",
      admin: "مدیر",
      sub_admin: "مدیر میانی",
      expert: "کارشناس",
      customer: "مشتری",
    };
    return roles[role] || "کاربر";
  }

  // ===== لاگین و خروج =====
  // core/services/auth.service.js

  /**
   * مرحلهٔ ۱ ورود: شناسه (نام کاربری/ایمیل/موبایل) + رمز + کپچا
   * ------------------------------------------------------------
   * ⭐ فاز ۱۳.۱: اگر سرور ورود دومرحله‌ای را اجباری کرده باشد،
   *    هیچ توکنی برنمی‌گردد؛ خروجی چنین است:
   *      { requiresOtp: true, challengeId, maskedMobile, expiresIn, resendAfter }
   *    و فراخوان باید مرحلهٔ ۲ را با verifyLoginOtp انجام دهد.
   *    اگر دومرحله‌ای خاموش باشد، همان رفتار قبلی (ورود کامل) است
   *    تا این تابع برای همهٔ فراخوان‌های موجود سازگار بماند.
   */
  async login(username, password, captcha = null) {
    try {
      const payload = { username, password };

      // ✅ کپچا (در صورت فعال بودن در سرور + وجود پاسخ)
      if (captcha && captcha.id && captcha.answer) {
        payload.captcha_id = captcha.id;
        payload.captcha_answer = captcha.answer;
      }

      const response = await apiService.post(
        API_CONSTANTS.ENDPOINTS.AUTH.LOGIN,
        payload,
      );

      if (!response.success) {
        throw new Error(response.message || "خطا در ورود");
      }

      // 🔐 مرحلهٔ ۲ لازم است: توکن/نشستی صادر نشده است
      if (response.data?.requires_otp) {
        return {
          requiresOtp: true,
          challengeId: response.data.challenge_id,
          maskedMobile: response.data.masked_mobile || "",
          expiresIn: Number(response.data.expires_in) || 180,
          resendAfter: Number(response.data.resend_after) || 60,
          message: response.message || "",
        };
      }

      // ✅ دومرحله‌ای خاموش است ⇒ ورود مستقیم (مسیر قدیمی)
      return await this._finishLogin(response.data);
    } catch (error) {
      console.error("❌ Login error:", error);
      throw error;
    }
  }

  /**
   * مرحلهٔ ۲ ورود: تایید کد پیامکی و دریافت توکن/نشست
   */
  async verifyLoginOtp(challengeId, code) {
    try {
      const response = await apiService.post(
        API_CONSTANTS.ENDPOINTS.AUTH.LOGIN_VERIFY,
        { challenge_id: challengeId, code: String(code || "").trim() },
      );

      if (!response.success) {
        throw new Error(response.message || "کد وارد‌شده معتبر نیست");
      }

      return await this._finishLogin(response.data);
    } catch (error) {
      console.error("❌ Login OTP verify error:", error);
      throw error;
    }
  }

  /**
   * ارسال مجدد کد ورود (با فاصلهٔ اجباری سمت سرور)
   */
  async resendLoginOtp(challengeId) {
    const response = await apiService.post(
      API_CONSTANTS.ENDPOINTS.AUTH.LOGIN_RESEND,
      { challenge_id: challengeId },
    );

    if (!response.success) {
      const wait = response.errors?.wait_seconds;
      const error = new Error(response.message || "ارسال مجدد ناموفق بود");
      error.waitSeconds = Number(wait) || null;
      throw error;
    }

    return {
      expiresIn: Number(response.data?.expires_in) || 180,
      resendAfter: Number(response.data?.resend_after) || 60,
      maskedMobile: response.data?.masked_mobile || "",
    };
  }

  /**
   * لغو چالش ورود (بازگشت به مرحلهٔ ۱)
   */
  async cancelLoginOtp(challengeId) {
    try {
      await apiService.post(API_CONSTANTS.ENDPOINTS.AUTH.LOGIN_CANCEL, {
        challenge_id: challengeId,
      });
    } catch (error) {
      // لغو نباید هرگز کاربر را زمین‌گیر کند
      console.warn("⚠️ لغو چالش ورود ناموفق بود:", error?.message);
    }
    return true;
  }

  /**
   * پایان ورود: ذخیرهٔ توکن/کاربر + اعلام آنلاین + شروع heartbeat
   * (تنها جایی که «ورود موفق» واقعاً ثبت می‌شود)
   */
  async _finishLogin(data) {
    if (!data?.token || !data?.user) {
      throw new Error("پاسخ سرور برای ورود کامل نبود");
    }

    this.setToken(data.token);
    this.setUser(data.user);

    await this.updateOnlineStatus(data.user.id, true);

    // ✅ «حضور»: حلقهٔ heartbeat شروع می‌شود (سرور هم نرخ نوشتن را می‌کاهد)
    presenceService.start();

    return data;
  }
  logout(redirectUrl = "/login") {
    const user = this.getUser();
    if (user?.id) {
      this.updateOnlineStatus(user.id, false).catch(() => {});
    }

    // ✅ «حضور»: اعلام آفلاین + توقف حلقهٔ heartbeat.
    // باید قبل از پاک‌شدن توکن اجرا شود (درخواست آفلاین به توکن نیاز دارد).
    presenceService.logout();

    // ✅ باطل کردن توکن در سرور (بهترین تلاش — حتی اگر شکست بخورد، خروج انجام می‌شود)
    apiService.post(API_CONSTANTS.ENDPOINTS.AUTH.LOGOUT).catch(() => {});

    this.setToken(null);
    this.setUser(null);
    sessionStorage.clear();

    if (redirectUrl) {
      window.location.href = redirectUrl;
    }
  }

  // ===== وضعیت آنلاین =====
  async updateOnlineStatus(userId, status) {
    try {
      const endpoint = API_CONSTANTS.ENDPOINTS.USERS.ONLINE_STATUS.replace(
        ":id",
        userId,
      );
      await apiService.put(endpoint, { online_status: status });
    } catch (error) {
      console.error("❌ Error updating online status:", error);
    }
  }

  // ===== بررسی ادمین =====
  async checkAdminExists() {
    try {
      const response = await apiService.get(
        API_CONSTANTS.ENDPOINTS.AUTH.CHECK_ADMIN,
      );
      return response.success && response.data?.hasAdmin === true;
    } catch (error) {
      console.error("❌ Error checking admin:", error);
      return false;
    }
  }

  // ===== ساخت ادمین اولیه =====
  async setupAdmin(data) {
    try {
      const response = await apiService.post(
        API_CONSTANTS.ENDPOINTS.AUTH.SETUP_ADMIN,
        data,
      );
      if (response.success) {
        this.setToken(response.data.token);
        this.setUser(response.data.user);
        return response.data;
      }
      throw new Error(response.message || "خطا در ساخت ادمین");
    } catch (error) {
      console.error("❌ Setup admin error:", error);
      throw error;
    }
  }

  // ===== تغییر رمز =====
  async changePassword(currentPassword, newPassword) {
    const userId = this.getUserId();
    if (!userId) throw new Error("کاربر لاگین نیست");

    const endpoint = API_CONSTANTS.ENDPOINTS.AUTH.CHANGE_PASSWORD.replace(
      ":id",
      userId,
    );
    try {
      const response = await apiService.put(endpoint, {
        currentPassword,
        newPassword,
      });
      return response.data;
    } catch (error) {
      console.error("❌ Change password error:", error);
      throw error;
    }
  }

  // ===== بررسی دسترسی صفحات =====
  async checkAdminPageAccess() {
    const hasAdmin = await this.checkAdminExists();
    if (!hasAdmin) {
      if (
        window.location.pathname.includes("admin") ||
        window.location.pathname.includes("AdminPanel")
      ) {
        window.location.href = "/setup-admin";
      }
      return false;
    }

    if (!this.isLoggedIn()) {
      window.location.href = "/login";
      return false;
    }

    // ✅ مجوزمحور (موج ۱۴.۶.۱): تا پیش از این فقط `super_admin`/`admin`
    //    اجازهٔ ورود داشتند و «مدیر میانی» — حتی وقتی مدیر اصلی کلید
    //    «ورود به پنل مدیریت» را از ماتریس نقش‌ها برایش روشن می‌کرد —
    //    همان اول به «/» پس زده می‌شد. قاعدهٔ مشترک در permissionService
    //    است (نقش مدیریتی **یا** کلید `admin.panel.access`).
    if (!(await this.canAccessAdminPanel())) {
      const user = this.getUser();
      if (user?.role === "sub_admin" || user?.role === "expert") {
        window.location.href = "/";
      } else if (user?.role === "customer") {
        // ✅ فاز ۱۳.۳: نقش مشتری به پورتال خودش می‌رود (نه پروندهٔ مشتری)
        window.location.href = "/portal";
      } else {
        window.location.href = "/login";
      }
      return false;
    }

    return true;
  }

  // ============================================================
  // ✅ پل «آیا این کاربر مجاز به ورود به پنل مدیریت است؟»
  // ------------------------------------------------------------
  //  قاعده در `permissionService.canAccessAdminPanel()` است تا
  //  دروازهٔ صفحه، init پنل و منوی هدر یک تصمیم بگیرند.
  //  ⚠️ import داینامیک: permissionService خودش authService را import
  //     می‌کند؛ import ایستا چرخه می‌ساخت.
  // ============================================================
  async canAccessAdminPanel() {
    if (this.hasRole(["super_admin", "admin"])) return true;
    try {
      const { permissionService } = await import("./permission.service.js");
      if (!permissionService.hasData()) {
        // داده نداریم ⇒ یک‌بار بخوان تا «مجوز تازه‌داده‌شده» فوراً اثر کند
        try {
          await permissionService.load();
        } catch {
          /* بی‌صدا — تصمیم با همان وضعیت فعلی */
        }
      }
      return permissionService.canAccessAdminPanel();
    } catch {
      return false;
    }
  }

  async checkExpertPageAccess() {
    const hasAdmin = await this.checkAdminExists();
    if (!hasAdmin) {
      if (
        window.location.pathname.includes("dashboard") ||
        window.location.pathname.includes("expert")
      ) {
        window.location.href = "/setup-admin";
      }
      return false;
    }

    if (!this.isLoggedIn()) {
      window.location.href = "/login";
      return false;
    }

    if (!this.isExpert() && !this.isAdmin()) {
      const user = this.getUser();
      if (user?.role === "customer") {
        // ✅ فاز ۱۳.۳: مقصد مشتری پورتال است
        window.location.href = "/portal";
      } else {
        window.location.href = "/login";
      }
      return false;
    }

    return true;
  }

  async checkCustomerPageAccess() {
    const hasAdmin = await this.checkAdminExists();
    if (!hasAdmin) {
      if (window.location.pathname.includes("customer")) {
        window.location.href = "/setup-admin";
      }
      return false;
    }

    if (!this.isLoggedIn()) {
      window.location.href = "/login";
      return false;
    }

    return true;
  }

  // ===== دیباگ =====
  debug() {
    console.group("🔍 AuthService Debug");
    console.log("📌 Token exists:", !!this.getToken());
    console.log("📌 User:", this.getUser());
    console.log("📌 Is Logged In:", this.isLoggedIn());
    console.log("📌 User Role:", this.getUserRole());
    console.log("📌 Is Admin:", this.isAdmin());
    console.log("📌 Is Expert:", this.isExpert());
    console.log("📌 Is Customer:", this.isCustomer());
    console.groupEnd();
  }
}

export const authService = new AuthService();
// ===== ✅ این خط رو اضافه کن =====
if (typeof window !== "undefined") {
  window.authService = authService;
  window.AuthService = AuthService;
}
