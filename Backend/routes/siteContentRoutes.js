// ============================================================
// routes/siteContentRoutes.js
// «محتوای پورتال» — مسیرهای مدیریتی (فاز ۱۴.۰)
// ------------------------------------------------------------
//  ⚠️ این روتر **`authorize("customer")` ندارد** و هرگز نباید داشته
//  باشد: محتوای سایت از مسیر عمومی `/api/public/site-content` خوانده
//  می‌شود؛ آن‌چه این‌جا می‌آید «نوشتن» است.
//
//  🔐 زنجیرهٔ محافظت هر مسیر:
//     protect → authorize(کارکنان) → requirePermission(کلید)
//  یعنی حتی اگر کلید `site.content.edit` از ماتریس نقش‌ها به مشتری
//  داده شود، `authorize` جلوی او را می‌گیرد (دفاع لایه‌ای).
//
//  ترتیب ثبت مهم است:
//     POST /upload        ← پیش از `/:key/...` (وگرنه segment اشتباه)
//     POST /:key/reset
//     PUT  /:key
//     GET  /
// ============================================================
"use strict";

const express = require("express");
const router = express.Router();
const { protect, authorize } = require("../middleware/auth");
const { requirePermission } = require("../middleware/permissions");
const { uploadSiteAsset } = require("../middleware/upload");
const controller = require("../controllers/siteContentController");

// ✅ همهٔ مسیرها پشت احراز هویت
router.use(protect);

// ✅ فقط کارکنان (مشتری هرگز — حتی با کلید مجوز)
const staffChain = [authorize("admin", "super_admin", "sub_admin")];

const viewChain = [...staffChain, requirePermission("site.content.view")];
const editChain = [...staffChain, requirePermission("site.content.edit")];

// ✅ آپلود تصویر — باید قبل از مسیرهای `/:key` بیاید
router.post("/upload", ...editChain, uploadSiteAsset, controller.uploadAsset);

// ✅ بازگشت یک سند به پیش‌فرض کد (ردیف حذف نمی‌شود)
router.post("/:key/reset", ...editChain, controller.resetContent);

// ✅ ذخیرهٔ یک سند (اعتبارسنجی + کش‌شکنی در کنترلر)
router.put("/:key", ...editChain, controller.updateContent);

// ✅ فهرست کامل سندها (پایهٔ پنل ادمین)
router.get("/", ...viewChain, controller.listContent);

module.exports = router;
