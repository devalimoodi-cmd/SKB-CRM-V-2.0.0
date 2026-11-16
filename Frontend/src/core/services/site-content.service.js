// ============================================================
// core/services/site-content.service.js
// «محتوای پورتال» — خواندن عمومیِ متن/لوگو/لینک‌ها (فاز ۱۴.۰)
// ------------------------------------------------------------
//  🎯 قرارداد فاز ۲:
//     هدر و فوتر همین سندها را از API می‌خوانند، ولی اگر API نبود،
//     **هیچ** تغییری در ظاهر رخ نمی‌دهد (fallback بی‌صدا به مقادیر
//     فعلیِ هدر/فوتر). یعنی `load()` در بدترین حالت `null` می‌دهد و
//     مصرف‌کننده چیزی را بازنویسی نمی‌کند.
//
//  🔒 چرا `fetch` مستقیم و نه `apiService.get`؟
//     • این مسیر عمومی است و توکن لازم ندارد؛ فرستادن هدر
//       Authorization به یک اندپوینت عمومی بی‌فایده است.
//     • `apiService` روی خطای شبکه/۵۰۲ توست «ارتباط با سرور برقرار
//       نشد» نشان می‌دهد. صفحه‌های «درباره/تماس/راهنما» امروز هیچ
//       درخواستی نمی‌زنند؛ افزودن آن توست = تغییر دیدنی برای کاربر.
//       این‌جا هر خطا فقط «سکوت + استفاده از مقادیر فعلی» است.
//     • مسیر پایه از همان `apiService.baseURL` می‌آید تا قاعدهٔ
//       پروکسی هم‌مبدأ/دامنهٔ API دقیقاً مثل بقیهٔ سرویس‌ها بماند.
//
//  💾 کش:
//     • حافظه (طول عمر صفحه) ⇒ چند مصرف‌کننده (هدر/فوتر) یک درخواست.
//     • localStorage با TTL ۵ دقیقه (هم‌تراز با کش سمت سرور) ⇒
//       رفت‌وبرگشت بین صفحه‌ها درخواست تکراری نمی‌زند و اگر بک‌اند
//       در دسترس نباشد، همان سند معتبر قبلی استفاده می‌شود.
// ============================================================

import { API_CONSTANTS } from "../constants/api.const.js";
import { apiService } from "./api.service.js";
import { cacheService } from "./cache.service.js";

const CACHE_KEY = "site-content:all";
const CACHE_TTL = 5 * 60 * 1000; // ۵ دقیقه — هم‌تراز با SITE_CONTENT_CACHE_MS
const TIMEOUT_MS = 4000;

// نام کوتاه بخش‌ها ⇔ کلید سند در بک‌اند
const SECTION_KEYS = {
  branding: "global.branding",
  header: "global.header",
  footer: "global.footer",
  login: "page.login",
  register: "page.register",
  about: "page.about",
  contact: "page.contact",
  help: "page.help",
};

const asObject = (value) =>
  value && typeof value === "object" && !Array.isArray(value) ? value : null;

// ============================================================
//  🔒 آینهٔ قاعدهٔ سمت سرور (siteContentDefaults.js) — لایهٔ دفاعی دوم
//  ------------------------------------------------------------
//  مقادیر از دیتابیس می‌آیند و ممکن است (در بدترین حالت، با دستکاری
//  مستقیم جدول) از اعتبارسنجی رد نشده باشند. پیش از آنکه این مقادیر
//  داخل `href`/`src` بروند، همان قاعدهٔ سرور دوباره سنجیده می‌شود.
// ============================================================
const SAFE_HREF =
  /^(?:#|\/(?!\/)[A-Za-z0-9\-._~%/]*|https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+)$/i;
const SAFE_ASSET =
  /^(?:\/(?:uploads|assets)\/[A-Za-z0-9\-._~/]+|https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+)$/i;

// «#»، مسیر داخلی «/…»، یا http(s):// — هر چیز دیگر ⇒ رشتهٔ خالی
export const safeHref = (value) => {
  const href = String(value === null || value === undefined ? "" : value).trim();
  return SAFE_HREF.test(href) ? href : "";
};

// تصویر: فقط /uploads/…، /assets/… یا http(s)://
export const safeAsset = (value) => {
  const src = String(value === null || value === undefined ? "" : value).trim();
  if (!src || src.includes("..")) return "";
  return SAFE_ASSET.test(src) ? src : "";
};

class SiteContentService {
  constructor() {
    // آخرین سند معتبر: { version, content, fetchedAt }
    this.snapshot = null;
    // درخواست در حال انجام (ضدتکرار: هدر و فوتر هم‌زمان)
    this.pending = null;
    // شنونده‌های تغییر (فاز ۶: پنل ادمین بعد از ذخیره اطلاع می‌دهد)
    this.listeners = new Set();
  }

  get endpoint() {
    return API_CONSTANTS.ENDPOINTS.SITE_CONTENT.ALL;
  }

  // آدرس کامل با همان قاعدهٔ پایهٔ بقیهٔ سرویس‌ها (پروکسی یا دامنهٔ API)
  get url() {
    const base = String(apiService.baseURL || "").replace(/\/$/, "");
    return `${base}${this.endpoint}`;
  }

  get content() {
    return this.snapshot ? asObject(this.snapshot.content) : null;
  }

  get version() {
    return this.snapshot && this.snapshot.version
      ? String(this.snapshot.version)
      : "";
  }

  // سند یک بخش: branding | header | footer | login | register | about | ...
  getSection(name) {
    const key = SECTION_KEYS[name];
    const content = this.content;
    if (!key || !content) return null;
    return asObject(content[key]);
  }

  // ============================================================
  //  یک درخواست، بدون هیچ خطای دیدنی برای کاربر
  //  خروجی: { version, content, fetchedAt } یا null
  // ============================================================
  async fetchSnapshot() {
    const controller =
      typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => controller.abort(), TIMEOUT_MS)
      : null;

    try {
      const response = await fetch(this.url, {
        method: "GET",
        headers: { Accept: "application/json" },
        // ⚠️ هدر احراز هویت عمداً فرستاده نمی‌شود (مسیر عمومی)
        signal: controller ? controller.signal : undefined,
      });

      if (!response || !response.ok) return null;

      const payload = await response.json();
      const data = payload ? asObject(payload.data) : null;
      const content = data ? asObject(data.content) : null;
      if (!content) return null;

      return {
        version: data && data.version ? String(data.version) : "",
        content,
        fetchedAt: Date.now(),
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // ============================================================
  //  load()
  //  • force=false (پیش‌فرض): حافظه ← کش محلی ← شبکه
  //  • force=true: حتماً شبکه (پنل ادمین بعد از ذخیره)
  //  هرگز throw نمی‌کند؛ در نبود داده، snapshot قبلی (یا null).
  // ============================================================
  async load({ force = false } = {}) {
    if (!force && this.snapshot) return this.snapshot;
    if (this.pending) return this.pending;

    this.pending = (async () => {
      if (!force) {
        const cached = cacheService.get(CACHE_KEY);
        const cachedContent = cached ? asObject(cached.content) : null;
        if (cachedContent) {
          this.snapshot = { ...cached, content: cachedContent };
          this.emit();
          return this.snapshot;
        }
      }

      let fresh = null;
      try {
        fresh = await this.fetchSnapshot();
      } catch {
        // بی‌صدا: مقادیر فعلیِ صفحه دست‌نخورده می‌مانند
        fresh = null;
      }

      if (fresh) {
        this.snapshot = fresh;
        cacheService.set(CACHE_KEY, fresh, CACHE_TTL);
        this.emit();
      }

      return this.snapshot;
    })();

    try {
      return await this.pending;
    } finally {
      this.pending = null;
    }
  }

  // ===== شنونده‌های تغییر (بدون وابستگی به رویداد سراسری) =====
  onChange(listener) {
    if (typeof listener !== "function") return () => {};
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  offChange(listener) {
    this.listeners.delete(listener);
  }

  emit() {
    this.listeners.forEach((listener) => {
      try {
        listener(this.snapshot);
      } catch {
        // یک شنوندهٔ خراب نباید بقیه را متوقف کند
      }
    });
  }

  // پاک‌سازی کامل (فاز ۶: بعد از ذخیره در پنل ادمین)
  reset() {
    this.snapshot = null;
    this.pending = null;
    cacheService.remove(CACHE_KEY);
  }
}

// ===== Export =====
export const siteContentService = new SiteContentService();

// ===== Global (برای دیباگ در کنسول، هم‌سو با بقیهٔ سرویس‌ها) =====
if (typeof window !== "undefined") {
  window.siteContentService = siteContentService;
}
