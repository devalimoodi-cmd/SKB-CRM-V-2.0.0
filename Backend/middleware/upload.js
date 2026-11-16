const multer = require("multer");
const path = require("path");
const fs = require("fs");
// ✅ موج ۱۳.۱۰ — قواعد خالص «مدارک من» (سقف‌ها/فهرست سفید/مسیر خصوصی)
const {
  DOCUMENT_MAX_FILE_BYTES,
  DOCUMENT_MESSAGES,
  DOCUMENT_FILE_PREFIX,
  documentCustomerDir,
  mimeDecision,
} = require("../services/portalDocumentRules");

// تابع ایجاد پوشه به صورت بازگشتی
function ensureDirectoryExists(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

// ============================================
// تنظیمات ذخیره فایل
// ============================================
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    try {
      // دریافت اطلاعات از body (قبل از multer باید تنظیم شود)
      const customerId = req.body.customer_id || "unknown";
      const visitDate =
        req.body.visit_date || new Date().toISOString().split("T")[0];

      // ایجاد مسیر: uploads/visit_reports/customer_{id}/YYYY/MM/DD/
      const baseDir = "uploads/visit_reports";
      const customerDir = path.join(baseDir, `customer_${customerId}`);
      const dateDir = path.join(customerDir, visitDate);

      // ایجاد پوشهها
      ensureDirectoryExists(dateDir);

      // ذخیره مسیر در req برای استفاده بعدی
      req.uploadPath = dateDir;

      cb(null, dateDir);
    } catch (error) {
      console.error("❌ خطا در ایجاد مسیر:", error);
      cb(error, "uploads/visit_reports");
    }
  },
  filename: function (req, file, cb) {
    try {
      const customerId = req.body.customer_id || "unknown";
      const visitDate =
        req.body.visit_date || new Date().toISOString().split("T")[0];
      const timestamp = Date.now();
      const random = Math.round(Math.random() * 1e9);
      const ext = path.extname(file.originalname);

      // نام فایل: customer_{id}_{date}_{timestamp}_{random}{ext}
      const fileName = `customer_${customerId}_${visitDate}_${timestamp}_${random}${ext}`;

      req.fileName = fileName;
      req.originalName = file.originalname;

      cb(null, fileName);
    } catch (error) {
      console.error("❌ خطا در ساخت نام فایل:", error);
      cb(error, file.originalname);
    }
  },
});

// ============================================
// فیلتر فایل
// ============================================
const fileFilter = (req, file, cb) => {
  const allowed = [
    "image/jpeg",
    "image/png",
    "image/jpg",
    "image/gif",
    "image/webp",
    "application/pdf",
    "video/mp4",
    "video/webm",
    "video/x-msvideo",
    "video/quicktime",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.oasis.opendocument.spreadsheet",
    "text/csv",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/zip",
    "application/x-rar-compressed",
    "application/x-7z-compressed",
    "text/plain",
  ];

  if (allowed.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error(`فرمت فایل ${file.mimetype} مجاز نیست`), false);
  }
};

// تابع اصلاح نام فارسی (رفع مشکل encoding)
const fixUnicodeName = (name) => {
  if (!name) return name;
  try {
    const fixed = Buffer.from(name, "latin1").toString("utf8");
    if (!fixed.includes("\uFFFD")) return fixed;
  } catch (e) {}
  return name;
};

// ============================================
// ایجاد multer با محدودیتهای جداگانه:
// - ویدیو: حداکثر 500 مگابایت
// - سایر فایلها: حداکثر 15 مگابایت
// ============================================
const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 500 * 1024 * 1024, // حداکثر ۵۰۰MB برای ویدیو
    files: 10, // حداکثر ۱۰ فایل در هر درخواست
    fields: 60, // حداکثر ۶۰ فیلد متنی
  },
});

// ============================================================
// ✅ multer عکس پروفایل کاربران (جدا و امن‌تر)
// - ذخیره در uploads/profile_images
// - فقط تصویر، حداکثر ۵ مگابایت، فقط یک فایل
// ============================================================
const profileDir = "uploads/profile_images";
ensureDirectoryExists(profileDir);

const profileStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, profileDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `profile_${Date.now()}_${Math.round(Math.random() * 1e9)}${ext}`);
  },
});

const imageOnlyFilter = (req, file, cb) => {
  const allowed = [
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "image/gif",
  ];
  if (allowed.includes(file.mimetype)) cb(null, true);
  else cb(new Error("فقط تصویر (JPG/PNG/WEBP/GIF) مجاز است"), false);
};

const uploadProfile = multer({
  storage: profileStorage,
  fileFilter: imageOnlyFilter,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

// ============================================================
// ✅ موج ۱۳.۱۰ — multer «مدارک من» (پورتال مشتری)
// ------------------------------------------------------------
//  تفاوت‌های عمدی با upload / uploadProfile بالا:
//   ۱) پوشهٔ مقصد **خصوصی** است: Backend/private/portal_documents
//      (هیچ‌کدام از این فایل‌ها از /uploads سرو نمی‌شوند؛ فقط
//      GET /api/portal/documents/:id/file با توکن).
//   ۲) پوشه از `req.body.customer_id` ساخته **نمی‌شود** — مثل multer
//      بازدیدها که ورودی کلاینت را می‌خواند. اینجا فقط
//      `req.customerScopeId` معتبر است (requireCustomerLink از
//      توکن ساخته است) ⇒ دستکاری بدنه درخواست بی‌اثر است.
//   ۳) نام فایل تصادفی و پسوند از نگاشت mime مجاز ساخته می‌شود،
//      نه از `file.originalname` (که می‌تواند `.php`/مسیر باشد).
//   ۴) فهرست سفید باریک: jpeg/png/webp/pdf · ۵MB · یک فایل.
// ============================================================
const portalDocumentStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    try {
      const scopeId = Number(req.customerScopeId || req.portalScopeId || 0);
      if (!Number.isInteger(scopeId) || scopeId <= 0) {
        // پرونده‌ای متصل نیست ⇒ هیچ پوشه‌ای ساخته نمی‌شود
        return cb(new Error("scope_missing"));
      }
      const dir = documentCustomerDir(scopeId);
      ensureDirectoryExists(dir);
      req.portalDocumentDir = dir;
      return cb(null, dir);
    } catch (error) {
      console.error("❌ خطا در ساخت مسیر مدارک پورتال:", error.message);
      return cb(error);
    }
  },
  filename: (req, file, cb) => {
    try {
      const decision = mimeDecision(file.mimetype);
      if (!decision.ok) return cb(new Error("bad_mime"));

      const scopeId = Number(req.customerScopeId || req.portalScopeId || 0);
      const random = Math.round(Math.random() * 1e9);
      const fileName = `${DOCUMENT_FILE_PREFIX}_${Date.now()}_${random}${decision.ext}`;

      req.portalDocumentFileName = fileName;
      // مسیر نسبی (برای ستون file_path) — همیشه با «/» تا در ویندوز و
      // لینوکس یکسان ذخیره شود
      req.portalDocumentRelativePath = `customer_${scopeId}/${fileName}`;
      return cb(null, fileName);
    } catch (error) {
      console.error("❌ خطا در ساخت نام فایل مدرک:", error.message);
      return cb(error);
    }
  },
});

// فقط تصویر/PDF — همان فهرست سفید سرویس قواعد
const documentOnlyFilter = (req, file, cb) => {
  const decision = mimeDecision(file.mimetype);
  if (decision.ok) return cb(null, true);
  return cb(new Error("bad_mime"));
};

const uploadPortalDocument = multer({
  storage: portalDocumentStorage,
  fileFilter: documentOnlyFilter,
  limits: {
    fileSize: DOCUMENT_MAX_FILE_BYTES, // ۵MB
    files: 1,
    fields: 6, // title / kind و چند فیلد کمکی
  },
});

// ============================================================
// پوشش خطاهای multer ⇒ پاسخ فارسی JSON (بدون stack برای کلاینت)
// ------------------------------------------------------------
// چرا لازم است؟ بدون این پوشش، خطای فیلتر/حجم به error handler
// سراسری می‌رود و مشتری پیام نامفهوم می‌بیند. همچنین هیچ فایلی
// برای درخواست رد‌شده باقی نمی‌ماند: multer فایل نیمه‌کارهٔ
// LIMIT_FILE_SIZE را خودش پاک می‌کند و فیلتر mime پیش از نوشتن
// اجرا می‌شود.
// ============================================================
const uploadPortalDocumentSingle = (req, res, next) => {
  uploadPortalDocument.single("file")(req, res, (error) => {
    if (!error) return next();

    const reason =
      error.code === "LIMIT_FILE_SIZE"
        ? "too_large"
        : error.code === "LIMIT_FILE_COUNT" || error.code === "LIMIT_UNEXPECTED_FILE"
          ? "bad_mime"
          : error.message === "bad_mime"
            ? "bad_mime"
            : error.message === "scope_missing"
              ? "unlinked"
              : "upload_failed";

    console.warn(
      `⚠️ [portal] آپلود مدرک رد شد: ${reason} (${error.code || error.message})`,
    );

    return res.status(400).json({
      success: false,
      code: String(reason).toUpperCase(),
      message: DOCUMENT_MESSAGES[reason] || "آپلود فایل ناموفق بود",
      timestamp: new Date().toISOString(),
    });
  });
};

// ============================================================
// ✅ فاز ۱۴.۰ — آپلود «دارایی‌های پورتال» (لوگو/تصویر هدر)
// ------------------------------------------------------------
// 🔒 چرا سخت‌گیرانه:
//   • فقط تصویر (jpeg/png/webp) — نه SVG: سرور استاتیک پسوند svg را
//     عمداً ۴۰۴ می‌کند (اجرای اسکریپت در مبدأ برنامه) و آپلود svg
//     یعنی فایل بی‌مصرف روی دیسک.
//   • سقف ۲MB (کوچک‌تر از مدارک) چون فقط برای لوگو/بنر است.
//   • نام فایل کامل تصادفی است؛ هیچ بخشی از نام کاربر در مسیر نمی‌آید
//     ⇒ path traversal ممکن نیست.
//   • خروجی، مسیر نسبی «/uploads/site/<name>» است (همان شکلی که
//     validateSiteContent برای فیلدهای asset می‌پذیرد).
// ============================================================
const SITE_ASSET_MAX_BYTES = 2 * 1024 * 1024; // ۲MB
const SITE_ASSET_DIR = path.join("uploads", "site");
const SITE_ASSET_MIME = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const siteAssetStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    try {
      ensureDirectoryExists(SITE_ASSET_DIR);
      req.siteAssetDir = SITE_ASSET_DIR;
      return cb(null, SITE_ASSET_DIR);
    } catch (error) {
      console.error("❌ خطا در ساخت مسیر دارایی پورتال:", error.message);
      return cb(error);
    }
  },
  filename: (req, file, cb) => {
    try {
      const ext = SITE_ASSET_MIME[file.mimetype];
      if (!ext) return cb(new Error("bad_mime"));

      const fileName = `site_${Date.now()}_${Math.round(Math.random() * 1e9)}${ext}`;
      req.siteAssetFileName = fileName;
      req.siteAssetRelativeUrl = `/uploads/site/${fileName}`;
      return cb(null, fileName);
    } catch (error) {
      console.error("❌ خطا در ساخت نام دارایی پورتال:", error.message);
      return cb(error);
    }
  },
});

const siteAssetFilter = (req, file, cb) => {
  if (SITE_ASSET_MIME[file.mimetype]) return cb(null, true);
  return cb(new Error("bad_mime"));
};

const uploadSiteAssetRaw = multer({
  storage: siteAssetStorage,
  fileFilter: siteAssetFilter,
  limits: { fileSize: SITE_ASSET_MAX_BYTES, files: 1, fields: 4 },
});

// پوشش خطاها ⇒ پاسخ فارسی JSON (بدون stack برای کلاینت)
const uploadSiteAsset = (req, res, next) => {
  uploadSiteAssetRaw.single("file")(req, res, (error) => {
    if (!error) return next();

    const reason =
      error.code === "LIMIT_FILE_SIZE"
        ? "too_large"
        : error.message === "bad_mime" ||
            error.code === "LIMIT_UNEXPECTED_FILE" ||
            error.code === "LIMIT_FILE_COUNT"
          ? "bad_mime"
          : "upload_failed";

    console.warn(
      `⚠️ [site-content] آپلود دارایی رد شد: ${reason} (${error.code || error.message})`,
    );

    return res.status(400).json({
      success: false,
      code: String(reason).toUpperCase(),
      message:
        reason === "too_large"
          ? "حجم تصویر بیشتر از ۲ مگابایت است"
          : reason === "bad_mime"
            ? "فقط تصویر JPG، PNG یا WEBP مجاز است"
            : "آپلود فایل ناموفق بود",
      timestamp: new Date().toISOString(),
    });
  });
};

module.exports = {
  upload,
  uploadProfile,
  uploadPortalDocument,
  uploadPortalDocumentSingle,
  uploadSiteAsset,
  SITE_ASSET_MAX_BYTES,
  SITE_ASSET_MIME,
  fixUnicodeName,
};

