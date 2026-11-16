// ============================================================
// controllers/siteContentController.js
// «محتوای پورتال» — خواندن عمومی + ویرایش مدیریتی (فاز ۱۴.۰)
// ------------------------------------------------------------
//  🔑 دو خانوادهٔ مسیر:
//    عمومی  (بدون احراز هویت، فقط محتوای تأییدشده):
//      GET /api/public/site-content
//      GET /api/public/site-content/:page
//    مدیریتی (protect + requirePermission):
//      GET  /api/site-content
//      PUT  /api/site-content/:key
//      POST /api/site-content/:key/reset
//      POST /api/site-content/upload
//
//  🔒 قواعد تغییرناپذیر:
//   ۱) خروجی عمومی **هرگز** مقدار خام DB نیست: همیشه از
//      mergeWithDefaults می‌آید (whitelist + پیش‌فرض).
//   ۲) هر نوشتن، اعتبارسنجی validateSiteContent را رد می‌کند؛ خطا
//      ⇒ 400 با فهرست فیلدهای مشکل‌دار (نه 500).
//   ۳) هر نوشتن کش را invalidate می‌کند تا تغییر بی‌درنگ دیده شود.
//   ۴) «ریست» یعنی is_active=false (رجوع به پیش‌فرض کد)، نه حذف ردیف.
//   ۵) ورودی آپلود فقط تصویر و فقط از مسیر middleware/upload می‌آید.
// ============================================================
"use strict";

const { successResponse, errorResponse } = require("../utils/response");
const {
  SITE_CONTENT_DEFAULTS,
  SITE_CONTENT_KEYS,
  SITE_CONTENT_PAGES,
  SITE_CONTENT_SCHEMA,
  PAGE_KEYS,
  keysForPage,
  mergeWithDefaults,
  pageOfKey,
  validateSiteContent,
} = require("../config/siteContentDefaults");
const cache = require("../services/siteContentCache");
const SiteContent = require("../models/SiteContent");

const actorIdOf = (req) => (req.user && req.user.id ? req.user.id : null);

const hasOwn = (object, name) =>
  Boolean(object) && Object.prototype.hasOwnProperty.call(object, name);

// مقایسهٔ If-None-Match با ETag فعلی (Weak و فهرست چندتایی هم پشتیبانی می‌شود)
const isFresh = (req, etag) => {
  const header = req.headers && req.headers["if-none-match"];
  if (!header) return false;
  return String(header)
    .split(",")
    .map((part) => part.trim())
    .some((value) => value === etag || value === `W/${etag}` || value === "*");
};

const sendCachedJson = (req, res, { etag, body }) => {
  res.setHeader("ETag", etag);
  res.setHeader("Cache-Control", `public, max-age=${cache.maxAgeSeconds()}`);
  res.setHeader("Vary", "Accept-Encoding");
  if (isFresh(req, etag)) {
    return res.status(304).end();
  }
  return successResponse(res, body, "محتوای پورتال دریافت شد");
};

const latestUpdate = (contents, keys) => {
  let latest = null;
  keys.forEach((key) => {
    const at = contents[key] && contents[key].updatedAt;
    if (!at) return;
    const time = new Date(at).getTime();
    if (!Number.isFinite(time)) return;
    if (!latest || time > latest) latest = time;
  });
  return latest ? new Date(latest).toISOString() : null;
};

// ============================================================
//  عمومی: کل محتوای فعال
// ============================================================
const getPublicContent = async (req, res) => {
  try {
    const snap = await cache.snapshot();
    const content = {};
    SITE_CONTENT_KEYS.forEach((key) => {
      content[key] = snap.contents[key].value;
    });

    return sendCachedJson(req, res, {
      etag: snap.etag,
      body: {
        version: snap.etag.replace(/"/g, ""),
        updatedAt: latestUpdate(snap.contents, SITE_CONTENT_KEYS),
        keys: SITE_CONTENT_KEYS,
        content,
      },
    });
  } catch (error) {
    console.error("❌ خطا در خواندن محتوای پورتال:", error.message);
    return errorResponse(res, "خواندن محتوای پورتال ناموفق بود", 500);
  }
};

// ============================================================
//  عمومی: محتوای یک صفحه (global | login | register | about | contact | help)
// ============================================================
const getPublicContentByPage = async (req, res) => {
  const page = String(req.params.page || "").trim().toLowerCase();
  if (!PAGE_KEYS.includes(page)) {
    return errorResponse(res, "صفحهٔ درخواستی معتبر نیست", 404);
  }

  try {
    const snap = await cache.snapshot();
    const keys = keysForPage(page);
    const content = {};
    keys.forEach((key) => {
      content[key] = snap.contents[key].value;
    });

    return sendCachedJson(req, res, {
      etag: snap.etag,
      body: {
        page,
        version: snap.etag.replace(/"/g, ""),
        updatedAt: latestUpdate(snap.contents, keys),
        keys,
        content,
      },
    });
  } catch (error) {
    console.error("❌ خطا در خواندن محتوای صفحه:", error.message);
    return errorResponse(res, "خواندن محتوای پورتال ناموفق بود", 500);
  }
};

// ============================================================
//  مدیریتی: فهرست کامل سندها (پایهٔ پنل ادمین فاز ۱۴.۰)
// ------------------------------------------------------------
//  برای هر کلید هر سه چیز برمی‌گردد تا UI بتواند فرم بسازد:
//    value        ⇒ سند مؤثر (ذخیره‌شده یا پیش‌فرض)
//    storedValue  ⇒ فقط مقدار ذخیره‌شده (null اگر ردیف غیرفعال/نبود)
//    defaults     ⇒ مقدار پیش‌فرض کد (برای دکمهٔ «بازگشت»)
// ============================================================
const listContent = async (req, res) => {
  try {
    const rows = await SiteContent.findAll({ order: [["key", "ASC"]], raw: true });
    const merged = mergeWithDefaults(rows);
    const byKey = new Map(rows.map((row) => [String(row.key), row]));

    const items = SITE_CONTENT_KEYS.map((key) => {
      const row = byKey.get(key);
      return {
        key,
        page: pageOfKey(key),
        isActive: merged[key].isActive,
        value: merged[key].value,
        storedValue: row && row.is_active ? row.value : null,
        defaults: SITE_CONTENT_DEFAULTS[key],
        fields: Object.keys(SITE_CONTENT_SCHEMA[key].fields),
        updatedAt: merged[key].updatedAt,
        updatedBy: merged[key].updatedBy,
      };
    });

    return successResponse(res, {
      items,
      keys: SITE_CONTENT_KEYS,
      pages: SITE_CONTENT_PAGES,
    });
  } catch (error) {
    console.error("❌ خطا در فهرست محتوای سایت:", error.message);
    return errorResponse(res, "خواندن فهرست محتوای سایت ناموفق بود", 500);
  }
};

const findKeyOrFail = (req, res) => {
  const key = String(req.params.key || "").trim();
  if (!hasOwn(SITE_CONTENT_SCHEMA, key)) {
    errorResponse(res, "کلید محتوای سایت معتبر نیست", 404);
    return null;
  }
  return key;
};

// ============================================================
//  مدیریتی: ذخیرهٔ یک سند (PUT /api/site-content/:key)
// ------------------------------------------------------------
//  بدنهٔ پذیرفته‌شده:
//    { "value": { ... } }   ← شکل توصیه‌شده
//    { ... }                ← همان سند، برای راحتی کلاینت
//  فیلدهای غایب از سند فعلی/پیش‌فرض پر می‌شوند ⇒ ذخیره همیشه کامل است.
// ============================================================
const updateContent = async (req, res) => {
  const key = findKeyOrFail(req, res);
  if (!key) return undefined;

  const raw = hasOwn(req.body, "value") ? req.body.value : req.body;

  try {
    const existing = await SiteContent.findOne({ where: { key } });
    const base =
      existing && existing.is_active ? existing.value : SITE_CONTENT_DEFAULTS[key];
    const result = validateSiteContent(key, raw, base);

    if (!result.ok) {
      return errorResponse(
        res,
        "محتوای ارسال‌شده معتبر نیست؛ فیلدهای مشخص‌شده را اصلاح کنید",
        400,
        result.errors,
      );
    }

    const payload = {
      page: pageOfKey(key),
      value: result.value,
      is_active: true,
      schema_version: 1,
      updated_by: actorIdOf(req),
    };

    let row;
    if (existing) {
      row = await existing.update(payload);
    } else {
      try {
        row = await SiteContent.create({ key, ...payload });
      } catch (error) {
        // مسابقهٔ نادر دو مدیر هم‌زمان: ردیف را دوباره می‌خوانیم و به‌روز می‌کنیم
        if (error.name !== "SequelizeUniqueConstraintError") throw error;
        await SiteContent.update(payload, { where: { key } });
        row = await SiteContent.findOne({ where: { key } });
      }
    }

    cache.invalidate();

    return successResponse(
      res,
      {
        key,
        page: pageOfKey(key),
        isActive: true,
        value: result.value,
        updatedAt: row ? row.updated_at || row.updatedAt || null : null,
        updatedBy: actorIdOf(req),
      },
      "محتوای سایت ذخیره شد",
    );
  } catch (error) {
    console.error("❌ خطا در ذخیرهٔ محتوای سایت:", error.message);
    return errorResponse(res, "ذخیرهٔ محتوای سایت ناموفق بود", 500);
  }
};

// ============================================================
//  مدیریتی: بازگشت به پیش‌فرض (POST /api/site-content/:key/reset)
// ------------------------------------------------------------
//  ردیف حذف نمی‌شود؛ فقط is_active=false تا سابقهٔ ویرایش بماند.
// ============================================================
const resetContent = async (req, res) => {
  const key = findKeyOrFail(req, res);
  if (!key) return undefined;

  try {
    const existing = await SiteContent.findOne({ where: { key } });
    if (existing && existing.is_active) {
      await existing.update({ is_active: false, updated_by: actorIdOf(req) });
    }

    cache.invalidate();

    return successResponse(
      res,
      {
        key,
        page: pageOfKey(key),
        isActive: false,
        value: SITE_CONTENT_DEFAULTS[key],
        updatedAt: existing
          ? existing.updated_at || existing.updatedAt || null
          : null,
      },
      "محتوای سایت به حالت پیش‌فرض بازگشت",
    );
  } catch (error) {
    console.error("❌ خطا در بازگشت به پیش‌فرض محتوای سایت:", error.message);
    return errorResponse(res, "بازگشت به پیش‌فرض ناموفق بود", 500);
  }
};

// ============================================================
//  مدیریتی: آپلود تصویر (POST /api/site-content/upload)
//  خروجی فقط مسیر نسبی است؛ ذخیره در سند با PUT انجام می‌شود.
// ============================================================
const uploadAsset = (req, res) => {
  if (!req.file || !req.siteAssetRelativeUrl) {
    return errorResponse(res, "فایلی برای آپلود انتخاب نشده است", 400);
  }

  return successResponse(
    res,
    {
      url: req.siteAssetRelativeUrl,
      fileName: req.siteAssetFileName || req.file.filename,
      size: req.file.size,
      mimeType: req.file.mimetype,
    },
    "تصویر ذخیره شد",
    201,
  );
};

module.exports = {
  getPublicContent,
  getPublicContentByPage,
  listContent,
  updateContent,
  resetContent,
  uploadAsset,
};
