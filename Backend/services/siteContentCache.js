// ============================================================
// services/siteContentCache.js
// کش «محتوای پورتال» + ساخت ETag (فاز ۱۴.۰)
// ------------------------------------------------------------
//  🔑 چرا کش؟
//    محتوای هدر/فوتر در **هر بار** لود شدن پورتال خوانده می‌شود؛
//    بدون کش، هر بازدید یک کوئری به site_contents می‌زند. این‌جا یک
//    snapshot کامل حداکثر هر ۵ دقیقه یک‌بار تازه می‌شود.
//
//  🔒 نکات امنیتی/رفتاری:
//   • خروجی همیشه از mergeWithDefaults می‌آید ⇒ کلید/فیلد ناشناخته
//     هرگز به کلاینت نمی‌رسد (حتی اگر ردیف دستی در DB دستکاری شود).
//   • خطای دیتابیس، سایت را نمی‌شکند: پیش‌فرض‌های کد سرو می‌شوند و
//     وضعیت degraded=true فقط در لاگ سرور دیده می‌شود.
//   • ETag از محتوای نهایی ساخته می‌شود (نه از زمان) ⇒ با تغییر
//     محتوا قطعاً عوض می‌شود.
// ============================================================
"use strict";

const crypto = require("crypto");
const SiteContent = require("../models/SiteContent");
const {
  mergeWithDefaults,
  SITE_CONTENT_KEYS,
} = require("../config/siteContentDefaults");

const DEFAULT_TTL_MS = 5 * 60 * 1000; // ۵ دقیقه
const DEFAULT_MAX_AGE_SECONDS = 60; // Cache-Control مرورگر

const readPositiveInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
};

// قابل تغییر از .env برای تست/استقرار (SITE_CONTENT_CACHE_MS)
const ttlMs = () =>
  readPositiveInt(process.env.SITE_CONTENT_CACHE_MS, DEFAULT_TTL_MS);

const maxAgeSeconds = () =>
  Math.min(
    600,
    readPositiveInt(process.env.SITE_CONTENT_MAX_AGE, DEFAULT_MAX_AGE_SECONDS),
  );

let cache = null; // { contents, etag, loadedAt, degraded }
let inFlight = null;

const buildEtag = (contents) => {
  const hash = crypto
    .createHash("sha1")
    .update(JSON.stringify(contents))
    .digest("base64url");
  // https:// ... ETag باید در کوتیشن باشد تا Weak/Strong درست باشد
  return `"sc-${hash}"`;
};

const defaultsSnapshot = () => {
  const contents = mergeWithDefaults([]);
  return {
    contents,
    etag: buildEtag(contents),
    loadedAt: Date.now(),
    degraded: true,
  };
};

const load = async () => {
  try {
    const rows = await SiteContent.findAll({ raw: true });
    const contents = mergeWithDefaults(rows);
    return {
      contents,
      etag: buildEtag(contents),
      loadedAt: Date.now(),
      degraded: false,
    };
  } catch (error) {
    // ⚠️ پیام کامل فقط در لاگ سرور (سایت باید بالا بماند)
    console.warn(
      `⚠️ [site-content] خواندن از دیتابیس ناموفق بود؛ پیش‌فرض سرو می‌شود (${error.message})`,
    );
    return defaultsSnapshot();
  }
};

// ============================================================
//  snapshot({ force })
//  خروجی: { contents, etag, loadedAt, degraded }
//  درخواست‌های هم‌زمان یک بار load را به اشتراک می‌گذارند (ثاندرینگ).
// ============================================================
const snapshot = async ({ force = false } = {}) => {
  const fresh = cache && !force && Date.now() - cache.loadedAt < ttlMs();
  if (fresh) return cache;

  if (!inFlight) {
    inFlight = load().finally(() => {
      inFlight = null;
    });
  }

  const result = await inFlight;
  // خطای موقت نباید ۵ دقیقه باقی بماند: فقط نتیجهٔ موفق کش می‌شود
  if (!result.degraded) cache = result;
  return result;
};

// پس از هر نوشتن/ریست، کش باید فوراً بی‌اعتبار شود
const invalidate = () => {
  cache = null;
  inFlight = null;
};

// فقط برای تست‌ها
const stats = () => ({
  cached: Boolean(cache),
  ageMs: cache ? Date.now() - cache.loadedAt : null,
  ttlMs: ttlMs(),
  keys: SITE_CONTENT_KEYS.length,
});

module.exports = {
  snapshot,
  invalidate,
  stats,
  maxAgeSeconds,
  DEFAULT_TTL_MS,
};
