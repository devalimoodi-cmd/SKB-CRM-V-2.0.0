// ✅ محافظ‌های سراسری پروسه (خطای مدیریت‌نشده / Promise ردشده)
// باید قبل از هر require دیگری نصب شود تا خطاهای زمان راه‌اندازی هم لاگ شوند.
const { installProcessGuards } = require("./utils/processGuards");
installProcessGuards();

const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");

// ✅ بارگذاری .env در همان ابتدا (قبل از هر require دیگر)
// بعضی ماژولها (مثل middleware/rateLimit) در زمان import از process.env میخوانند
// و اگر dotenv دیرتر اجرا شود، مقادیر .env نادیده گرفته میشوند.
// (dotenv در بالای فایل اجرا میشود)
dotenv.config({ quiet: true });

const { connectDB, sequelize } = require("./config/database");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { protect, authorize } = require("./middleware/auth");
const { errorResponse } = require("./utils/response");
// ✅ موج ۱۳.۲۴ — مبدأهای مجاز CORS از .env خوانده می‌شوند
// (ALLOWED_ORIGINS / CORS_ALLOW_LAN؛ پیش‌فرض‌ها همان فهرست قبلی است)
const { resolveCorsOrigins } = require("./utils/corsOrigins");
const {
  applySecurityHeaders,
  apiLimiter,
} = require("./middleware/rateLimit");

// Routes
const customerRegistrationRoutes = require("./routes/customerRegistrationRoutes");
// ✅ «ثبت‌نام عمومی مشتری + صف تأیید» (فاز ۱۳.۶)
const registrationRoutes = require("./routes/registrationRoutes");
const cityRoutes = require("./routes/cityRoutes");
const userRoutes = require("./routes/userRoutes");
const unitRoutes = require("./routes/unitRoutes");
const dictionaryRoutes = require("./routes/dictionaryRoutes");
// ✅ «سطوح دسترسی» (نقش‌ها و کاربران)
const permissionRoutes = require("./routes/permissionRoutes");
const hallRoutes = require("./routes/hallRoutes");
const hallPhysicalInfoRoutes = require("./routes/hallPhysicalInfoRoutes");
const hallSystemRoutes = require("./routes/hallSystemRoutes");
const hallWaterFeedRoutes = require("./routes/hallWaterFeedRoutes");
const hallHygieneRoutes = require("./routes/hallHygieneRoutes");
const chickPlacementRoutes = require("./routes/chickPlacementRoutes");
const flockRoutes = require("./routes/flockRoutes");
const weeklyRoutes = require("./routes/weeklyRoutes");
const breedStandardRoutes = require("./routes/breedStandardRoutes");

const weatherRoutes = require("./routes/weatherRoutes");
const smsRoutes = require("./routes/smsRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");

const bookmarkRoutes = require("./routes/bookmarkRoutes");
const customerHeaderRoutes = require("./routes/customerHeaderRoutes");
const flockCompletionRoutes = require("./routes/flockCompletionRoutes");
const settingsRoutes = require("./routes/settingsRoutes");
const visitReportRoutes = require("./routes/visitReportRoutes");
const captchaRoutes = require("./routes/captchaRoutes");
const suggestionRoutes = require("./routes/suggestionRoutes");
// ✅ «تغییرات جدید / What's New»
const releaseNoteRoutes = require("./routes/releaseNoteRoutes");
const publicRoutes = require("./routes/publicRoutes");
// ✅ «حضور کاربران» (Presence) — چه کسی آنلاین است
const presenceRoutes = require("./routes/presenceRoutes");
// ✅ «نشست‌های کاربران» (فاز ۱۲.۱)
const sessionRoutes = require("./routes/sessionRoutes");
// ✅ «ردّ فعالیت» (فاز ۱۲.۲): ثبت خودکار تغییرات + مسیر مشاهدهٔ مدیران
const activityRoutes = require("./routes/activityRoutes");
// ✅ «پورتال مشتری» (فاز ۱۳.۲): تنها مسیر تازه — خلاصهٔ پروندهٔ خودِ مشتری
const portalRoutes = require("./routes/portalRoutes");
// ✅ موج ۱۳.۱۱: صف تأیید «درخواست‌های پورتال» — فقط کارکنان
//    (کلید مجوز portal.requests.view / .review)
const portalRequestRoutes = require("./routes/portalRequestRoutes");
// ✅ فاز ۱۴.۰: «محتوای سایت» — نوشتن از پنل ادمین (کلید site.content.*)
//    خواندن عمومی از /api/public/site-content انجام می‌شود.
const siteContentRoutes = require("./routes/siteContentRoutes");
const activityLog = require("./middleware/activityLog");
const activityService = require("./services/activityService");
// ✅ ورود دومرحله‌ای (فاز ۱۳.۱) — پاک‌سازی چالش‌های ورود
const otpService = require("./services/otpService");

// ================== ###==========

// ارتباط بین جداول دیتابیس
require("./models/associations");
// ===

const app = express();

// ✅ این سرور پشت پروکسی فرانت‌اند (هم‌ماشین) است
// با این تنظیم، آی‌پی واقعی کاربر از X-Forwarded-For خوانده می‌شود
// (لازم برای Rate Limit و لاگ‌های درست)
app.set("trust proxy", "loopback");

// ============================================
// Middlewareها -
// ============================================

// CORS - باید اول باشد
// ✅ هدرهای امنیتی (بدون پکیج خارجی - در middleware/rateLimit.js)
app.use(applySecurityHeaders);

// ✅ موج ۱۳.۲۴ — فهرست مبدأها دیگر هاردکد نیست:
//    پیش‌فرض‌ها + هرچه در ALLOWED_ORIGINS بیاید + (با CORS_ALLOW_LAN=true)
//    خودکار همهٔ IPv4های محلی روی پورت ۳۰۰۰/۵۰۰۰.
//    مسیر پیاده‌سازی: utils/corsOrigins.js (خالص و تست‌شده)
app.use(
  cors({
    origin: resolveCorsOrigins(process.env),
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

// برای دریافت JSON
app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: true, limit: "5mb" }));

// ✅ محدودیت نرخ درخواست برای همهٔ APIها (ضد Brute-force / سوءاستفاده)
// قابل غیرفعال‌سازی در تست با RATE_LIMIT_DISABLED=true
app.use("/api", apiLimiter);

// ============================================
// ✅ «ردّ فعالیت» (فاز ۱۲.۲): ثبت هر تغییر وضعیت
// ------------------------------------------------------------
// • روی `res.on("finish")` کار می‌کند ⇒ هیچ تأخیری در پاسخ کاربر نیست
// • فقط POST/PUT/PATCH/DELETE (+ ورود/خروج) — خواندن‌ها خاموش
// • خودِ /api/activity و heartbeat حضور در skip list هستند (ضد حلقه)
// • خاموش‌کردن کامل: ACTIVITY_LOG_ENABLED=false در .env
// ============================================
app.use("/api", activityLog);

// ============================================
// ✅ سرو فایل‌های آپلودی (تصاویر/پیوست‌های گزارش بازدید)
// نکته: این مسیر «عمومی» است چون در <img>/<video>/<iframe> داخل برنامه
// استفاده می‌شود و مرورگر روی این درخواست‌ها هدر Authorization نمی‌فرستد.
// برای کم‌کردن ریسک:
//   ۱) پسوندهای اجرایی/اسکریپتی هرگز سرو نمی‌شوند (۴۰۴)
//   ۲) nosniff → مرورگر نوع فایل را حدس نزند
//   ۳) انواع غیرتصویری به‌صورت دانلود (attachment) فرستاده می‌شوند تا
//      محتوای آپلودشده داخل مبدأ برنامه اجرا نشود
//   ۴) لیست‌کردن پوشه‌ها و فایل‌های مخفی غیرفعال است
// ============================================
const UPLOADS_BLOCKED_EXT = new Set([
  ".html",
  ".htm",
  ".xhtml",
  ".shtml",
  ".js",
  ".mjs",
  ".cjs",
  ".jsx",
  ".ts",
  ".tsx",
  ".css",
  ".xml",
  ".xsl",
  ".svg",
  ".svgz",
  ".php",
  ".asp",
  ".aspx",
  ".jsp",
  ".cgi",
  ".pl",
  ".py",
  ".rb",
  ".sh",
  ".bat",
  ".cmd",
  ".ps1",
  ".vbs",
  ".wsf",
  ".jar",
  ".exe",
  ".dll",
  ".msi",
  ".scr",
  ".com",
  ".pif",
]);

const UPLOADS_INLINE_EXT = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".gif",
  ".webp",
  ".bmp",
  ".ico",
  ".avif",
  ".pdf",
  ".mp4",
  ".webm",
  ".mov",
  ".m4v",
  ".mp3",
  ".wav",
  ".ogg",
  ".txt",
  ".csv",
]);

app.use(
  "/uploads",
  (req, res, next) => {
    let urlPath = (req.path || "").split("?")[0];
    try {
      urlPath = decodeURIComponent(urlPath);
    } catch {
      /* مسیر انکود‌نشده نامعتبر → مثل قبل ادامه بده */
    }
    const ext = path.extname(urlPath).toLowerCase();

    if (UPLOADS_BLOCKED_EXT.has(ext)) {
      return errorResponse(res, "این نوع فایل قابل سرو نیست", 404);
    }

    res.setHeader("X-Content-Type-Options", "nosniff");
    if (!UPLOADS_INLINE_EXT.has(ext)) {
      // فایل‌های ناشناخته/غیرتصویری: دانلود به‌جای اجرا در مرورگر
      res.setHeader("Content-Disposition", "attachment");
    }
    return next();
  },
  express.static(path.join(__dirname, "uploads"), {
    index: false,
    dotfiles: "deny",
  }),
);

// ============================================================
// ✅ وضعیت ساختار دیتابیس (برای عیب‌یابی سریع پس از استقرار)
// ------------------------------------------------------------
// فقط برای ادمین‌ها در /api/server-status نمایش داده می‌شود.
// توجه: بررسی کامل (ستون‌ها/ایندکس‌ها/مایگریشن‌ها) با:
//     npm run db:verify
// ============================================================
const CRITICAL_TABLES = [
  "users",
  "customer_personal_information",
  "app_settings",
  "suggestions",
  "suggestion_messages",
  // ✅ «تغییرات جدید / What's New»
  "release_notes",
  "release_note_items",
  "release_note_views",
  // ✅ «سطوح دسترسی»
  "role_permissions",
  "user_permissions",
  "permission_audit_logs",
  // ✅ «نشست‌های کاربران» (فاز ۱۲.۱)
  "user_sessions",
  // ✅ «ردّ فعالیت» (فاز ۱۲.۲)
  "activity_logs",
  // ✅ «محتوای پورتال» (فاز ۱۴.۰) — برندینگ/هدر/فوتر/صفحه‌ها
  "site_contents",
  "SequelizeMeta",
];

const getSchemaStatus = async () => {
  try {
    const [tableRows] = await sequelize.query(
      "SELECT tablename AS name FROM pg_tables WHERE schemaname='public'",
    );
    const tables = new Set(tableRows.map((row) => row.name));
    const missingTables = CRITICAL_TABLES.filter((name) => !tables.has(name));

    let applied = [];
    if (tables.has("SequelizeMeta")) {
      const [rows] = await sequelize.query('SELECT name FROM "SequelizeMeta"');
      applied = rows.map((row) => String(row.name));
    }

    let migrationFiles = [];
    try {
      migrationFiles = fs
        .readdirSync(path.join(__dirname, "migrations"))
        .filter((file) => file.endsWith(".js"));
    } catch {
      /* پوشه در دسترس نیست */
    }

    const pendingMigrations = migrationFiles.filter(
      (file) => !applied.includes(file),
    );

    return {
      ok: missingTables.length === 0 && pendingMigrations.length === 0,
      missingTables,
      appliedMigrations: applied.length,
      totalMigrations: migrationFiles.length,
      pendingMigrations,
      hint:
        missingTables.length || pendingMigrations.length
          ? "روی سرور اجرا کن:  npm run db:migrate  سپس  npm run db:verify"
          : null,
    };
  } catch (error) {
    return {
      ok: false,
      error: error.message,
      hint: "اتصال به دیتابیس برقرار نشد؛ Backend/.env را بررسی کن",
    };
  }
};

// ============================================
// ✅ بررسی سلامت سرویس (عمومی - بدون احراز هویت)
// برای تست پروکسی فرانت‌اند و دسترسی از بیرون شبکه
// ============================================
// ✅ کپچای صفحهٔ ورود (عمومی - بدون احراز هویت)
app.use("/api/captcha", captchaRoutes);

// ============================================
// ✅ تنظیمات نمایشی UI (عمومی — بدون احراز هویت)
// فقط کلیدهای غیرحساس مثل loader_style (لودر سیستمی)
// ============================================
app.use("/api/public", publicRoutes);

// ============================================
// ✅ «محتوای سایت» (فاز ۱۴.۰)
//    نوشتن: /api/site-content (protect + authorize کارکنان + کلید مجوز)
//    خواندن عمومی: /api/public/site-content (فقط سند فعال/پیش‌فرض)
// ============================================
app.use("/api/site-content", siteContentRoutes);

// ============================================
// ✅ «نظرات و پیشنهادات» (فقط کاربران لاگین‌شده)
// ============================================
app.use("/api/suggestions", suggestionRoutes);

// ============================================
// ✅ «تغییرات جدید / What's New»
//    - مودال کاربر + مدیریت در پنل (فقط سوپر ادمین برای تغییرات)
// ============================================
app.use("/api/releases", releaseNoteRoutes);

app.get("/api/ping", (req, res) => {
  res.json({
    success: true,
    message: "SKB-CRM API is running",
    port: Number(process.env.PORT || 5000),
    time: new Date().toISOString(),
  });
});

// اتصال به دیتابیس
connectDB();

// ============================================
// مسیرهای API
// ============================================
app.use("/api/customers", customerRegistrationRoutes);
// ✅ «ثبت‌نام عمومی مشتری + صف تأیید» (فاز ۱۳.۶ / فرم کامل پرونده ۱۳.۷.۲)
//    عمومی: GET /api/registrations/config · GET /api/registrations/customer-types · POST /api/registrations
//    مدیریت: فهرست/شمارش/تأیید/رد با کلیدهای users.registrations.*
app.use("/api/registrations", registrationRoutes);
app.use("/api/cities", cityRoutes);
app.use("/api/users", userRoutes);
// ✅ «حضور کاربران» (Presence): heartbeat / خروج صریح / خلاصهٔ آنلاین‌ها
app.use("/api/presence", presenceRoutes);
// ✅ «نشست‌های کاربران» (فاز ۱۲.۱): فهرست نشست‌ها + بستن یک/همهٔ دستگاه‌ها
app.use("/api/sessions", sessionRoutes);
// ✅ «ردّ فعالیت» (فاز ۱۲.۲): فهرست/خلاصه/جزئیات (مدیر + کلید users.activity.view)
app.use("/api/activity", activityRoutes);

// مسیرهای تست
app.get("/", (req, res) => {
  res.json({ message: "Server is running!" });
});

app.get(
  "/health",
  protect,
  authorize("admin", "super_admin", "sub_admin", "expert"),
  (req, res) => {
    res.json({ status: "OK", timestamp: new Date().toISOString() });
  },
);

// تنظیمات سراسری برنامه
app.use("/api/settings", settingsRoutes);

// =================
// مسیرهای جداول دیکشنری
// =================
app.use("/api/dictionary", dictionaryRoutes);
// =================

// =================
// ✅ مسیرهای «سطوح دسترسی» (مدیریت نقش‌ها و دسترسی کاربران)
// =================
app.use("/api/permissions", permissionRoutes);
// =================

// ================مسیر تعریف و مدیریت واحدهای مرغداری============
app.use("/api/units", unitRoutes);
// ===============مسیر تعریف و مدیریت واحدهای مرغداری ============

// ==================== روت‌های مدیریت سالن ====================
app.use("/api/halls", hallRoutes);
app.use("/api/hall-physical-info", hallPhysicalInfoRoutes);
app.use("/api/hall-systems", hallSystemRoutes);
app.use("/api/hall-water-feed", hallWaterFeedRoutes);
app.use("/api/hall-hygiene", hallHygieneRoutes);
// ==================================================

// ================================  تعریف دوره جوجه ریزی ها =========
app.use("/api/chick-placements", chickPlacementRoutes);

// ================================  گله (دوره پرورش) =========
app.use("/api/flocks", flockRoutes);

// ========================================================================

// =========================== مدیریت هفتگی ======================
app.use("/api/weekly", weeklyRoutes);
// ===============

// ==================== استانداردهای وزنی نژادها ====================
app.use("/api/breed-standards", breedStandardRoutes);
// ===================================================================

//================  گزارش بازدید ===================
app.use("/api/visit-reports", visitReportRoutes);

// ================================================

// ============================مسیرهای تست و مانیتورینگ============================

// مانیتورینگ ساده سرور (فقط نقش‌های مدیریتی)
app.get(
  "/api/server-status",
  protect,
  authorize("admin", "super_admin", "sub_admin"),
  async (req, res) => {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const uptime = process.uptime();
  const days = Math.floor(uptime / 86400);
  const hours = Math.floor((uptime % 86400) / 3600);
  const minutes = Math.floor((uptime % 3600) / 60);
  const seconds = Math.floor(uptime % 60);

  res.json({
    success: true,
    timestamp: new Date().toISOString(),
    data: {
      // ✅ وضعیت ساختار دیتابیس (عیب‌یابی سریع پس از استقرار)
      //    اگر جدولی غایب بود یا مایگریشنی اجرا نشده باشد، همینجا دیده می‌شود.
      schema: await getSchemaStatus(),
      uptime: {
        seconds: uptime,
        human: `${days} روز ${hours} ساعت ${minutes} دقیقه ${seconds} ثانیه`,
      },
      memory: {
        total: (totalMem / 1024 / 1024 / 1024).toFixed(2) + " GB",
        used: (usedMem / 1024 / 1024 / 1024).toFixed(2) + " GB",
        free: (freeMem / 1024 / 1024 / 1024).toFixed(2) + " GB",
        percent: ((usedMem / totalMem) * 100).toFixed(1) + "%",
      },
      cpu: {
        cores: os.cpus().length,
        model: os.cpus()[0]?.model,
        loadAverage: {
          "1min": os.loadavg()[0]?.toFixed(2) || 0,
          "5min": os.loadavg()[1]?.toFixed(2) || 0,
          "15min": os.loadavg()[2]?.toFixed(2) || 0,
        },
      },
      node: {
        version: process.version,
        env: process.env.NODE_ENV || "development",
        memoryUsage: process.memoryUsage(),
      },
    },
  });
});
// ============================مسیرهای تست و مانیتورینگ============================

// ================== اطلاعات آب و هوایی==============
// اضافه کردن در فایل اصلی
app.use("/api/weather", weatherRoutes);
// ========================اطلاعات آب و هوایی=========

// =========================== سرویس پیامک--------------
app.use("/api/sms", smsRoutes);

// --------------------------سرویس پیامک----------------

// -------- داشبورد کارشناس-----------
// در فایل server.js، بعد از سایر روت‌ها اضافه کن:

app.use("/api/dashboard", dashboardRoutes);
// ----------

// ----------- روت بوکمارک ها -------------
// در server.js، بعد از سایر روت‌ها اضافه کن:

app.use("/api/bookmarks", bookmarkRoutes);
// ------------------بوکمارک ها#-----------

// =============================== روت مربوط به اطلاعات هدر صفحه پروفایل =============
// (mount دوبارهٔ /api/customers، /api/cities و /api/users حذف شد — قبلاً بالای فایل mount شده‌اند)
app.use("/api/customer-header", customerHeaderRoutes);
// =========

// =============================== روت اطلاعات پایان دوره (Flock Completion) =============
app.use("/api/flock-completions", flockCompletionRoutes);
// =========

// =============================== روت «پورتال مشتری» (فاز ۱۳.۲) =============
// • تنها ورودی کلاینت: توکن (Bearer) — هیچ ?id= یا بدنه‌ای خوانده نمی‌شود
// • نرخ‌بندی: از apiLimiter سراسری /api ارث می‌برد (بالاتر در همین فایل)
// • اسکوپ: auth.js ستون customer_id را می‌خواند و customerScope.js
//   آن را به req.customerScopeId تبدیل می‌کند
app.use("/api/portal", portalRoutes);
// =========

// =============================== روت «صف درخواست‌های پورتال» (موج ۱۳.۱۱) =============
// • فقط کارکنان: protect + requirePermission(portal.requests.view/review)
// • مشتری از راه پورتال «درخواست» می‌فرستد؛ تأیید/رد این‌جاست
// • هر تأیید = تراکنش (قفل ردیف + ساخت ردیف واقعی + ثبت نتیجه)
app.use("/api/portal-requests", portalRequestRoutes);
// =========

// ============================================
// ✅ مدیریت خطاهای عمومی (به‌صورت JSON، نه HTML)
// مخصوصاً خطاهای multer تا پیام واضح به کاربر برسد
// ============================================
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);

  // خطاهای آپلود فایل (multer)
  if (error && error.name === "MulterError") {
    const messages = {
      LIMIT_FILE_SIZE: "حجم فایل بیش از حد مجاز است",
      LIMIT_FILE_COUNT: "تعداد فایل‌های ارسالی بیش از حد مجاز است",
      LIMIT_UNEXPECTED_FILE: `فیلد فایل ناشناخته: ${error.field || ""}`,
      LIMIT_PART_COUNT: "تعداد بخش‌های درخواست بیش از حد مجاز است",
      LIMIT_FIELD_COUNT: "تعداد فیلدهای درخواست بیش از حد مجاز است",
    };
    return errorResponse(res, messages[error.code] || "خطا در آپلود فایل", 400);
  }

  // خطای فیلتر نوع فایل (فرمت غیرمجاز)
  if (error && /مجاز (نیست|است)/.test(String(error.message || ""))) {
    return errorResponse(res, error.message, 400);
  }

  // بدنهٔ JSON نامعتبر یا خیلی بزرگ
  if (error && error.type === "entity.parse.failed") {
    return errorResponse(res, "ساختار دادهٔ ارسالی معتبر نیست", 400);
  }
  if (error && error.type === "entity.too.large") {
    return errorResponse(res, "حجم دادهٔ ارسالی بیش از حد مجاز است", 413);
  }

  console.error("❌ Unhandled error:", error);
  return errorResponse(res, error?.message || "خطای غیرمنتظره", 500);
});

const PORT = process.env.PORT || 5000;
const server = app.listen(PORT, () => {
  console.log(`✅ Server running on port ${PORT}`);
  console.log(`💚 Health check: http://localhost:${PORT}/health`);
  console.log(`📊 Server status: http://localhost:${PORT}/api/server-status`);

  // ✅ «ردّ فعالیت» (فاز ۱۲.۲): پاک‌سازی دوره‌ای ردیف‌های قدیمی
  //    (ACTIVITY_PURGE_INTERVAL_HOURS=0 ⇒ خاموش · خطا هرگز سرور را نمی‌خواباند)
  try {
    if (activityService.startHousekeeping()) {
      console.log(
        `🧹 پاک‌سازی ردّ فعالیت فعال شد (نگهداشت ${activityService.status().retention_days} روز)`,
      );
    }
  } catch (error) {
    console.warn("⚠️ خطا در راه‌اندازی پاک‌سازی ردّ فعالیت:", error.message);
  }

  // ✅ «چالش‌های ورود» (فاز ۱۳.۱): پاک‌سازی دوره‌ای کدهای منقضی/کهنه
  //    (LOGIN_OTP_PURGE_INTERVAL_HOURS=0 ⇒ خاموش نیست؛ حداقل ۱ ساعت)
  try {
    otpService.startHousekeeping();
    console.log(
      `🔐 ورود دومرحله‌ای ${otpService.isEnforced() ? "فعال" : "غیرفعال"} است (TTL کد: ${otpService.ttlSeconds()} ثانیه)`,
    );

    // ⚠️ بدون فلفل، هشِ کد در دیتابیس با یک دیتابیس بیرونی قابل تطبیق است
    if (otpService.isEnforced() && !String(process.env.OTP_PEPPER || "").trim()) {
      console.warn(
        "⚠️ OTP_PEPPER تنظیم نشده است؛ برای امنیت کامل کد ورود، یک رشتهٔ تصادفی طولانی در .env بگذارید.",
      );
    }
  } catch (error) {
    console.warn("⚠️ خطا در راه‌اندازی پاک‌سازی چالش‌های ورود:", error.message);
  }

  // ✅ ایندکس کش‌شدهٔ داشبورد کارشناس را در پس‌زمینه گرم می‌کنیم
  //    (بدون بلاک‌کردن listen؛ خطا فقط هشدار است)
  try {
    require("./services/dashboardQueueService").warm();
  } catch (error) {
    console.warn("⚠️ خطا در warm-up داشبورد:", error.message);
  }
});

// ✅ خطاهای سطح سرور (مثلاً پورت اشغال) با پیام واضح، نه خروج بی‌صدا
server.on("error", (error) => {
  if (error && error.code === "EADDRINUSE") {
    console.error(
      `❌ پورت ${PORT} در حال استفاده است. یک نمونهٔ دیگر از سرور در حال اجراست یا پورت را در .env تغییر دهید (PORT=5001).`,
    );
  } else {
    console.error("❌ خطای سرور:", error);
  }
  process.exit(1);
});

// --------------------
