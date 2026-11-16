// ============================================================
// routes/publicRoutes.js
// مسیرهای عمومی (بدون احراز هویت)
// ------------------------------------------------------------
// ⚠️ فقط تنظیمات «نمایشی» اینجا سرو می‌شوند (لودر سیستمی و …)
//    هیچ دادهٔ کاربری/حساسی نباید به این مسیرها اضافه شود.
// دلیل وجود: سرور فرانت‌اند باید پیش از اجرای هر JS و برای کاربر
// واردنشده هم بداند کدام لودر انتخاب شده است.
//
// ✅ فاز ۱۴.۰ — «محتوای پورتال» هم اینجاست:
//    GET /api/public/site-content           کل سندهای فعال
//    GET /api/public/site-content/:page     فقط یک صفحه (global/login/…)
//    🔒 خروجی از mergeWithDefaults می‌آید ⇒ whitelist + پیش‌فرض کد؛
//    مقدار خام دیتابیس هرگز مستقیم سرو نمی‌شود.
// ============================================================
const express = require("express");
const router = express.Router();
const settingsController = require("../controllers/settingsController");
const siteContentController = require("../controllers/siteContentController");

// تنظیمات نمایشی UI: { loader_style: "classic" | "logo" }
router.get("/ui-settings", settingsController.getPublicSettings);

// محتوای پورتال — عمومی و کش‌شده (ETag/304)
router.get("/site-content", siteContentController.getPublicContent);
router.get("/site-content/:page", siteContentController.getPublicContentByPage);

module.exports = router;
