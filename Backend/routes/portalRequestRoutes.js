// ============================================================
// routes/portalRequestRoutes.js
// صف «درخواست‌های پورتال» — مسیرهای کارکنان (موج ۱۳.۱۱)
// ------------------------------------------------------------
//  ⚠️ این روتر **`authorize("customer")` ندارد**: نقش مشتری از راه
//  پورتال درخواست می‌فرستد، نه از راه صف بازبینی. برعکس، هر مسیر
//  این‌جا با کلید مجوز کارکنان محافظت می‌شود:
//     GET  /                → portal.requests.view
//     GET  /pending-count   → portal.requests.view
//     GET  /dictionaries    → portal.requests.view   (✅ ۱۳.۱۶)
//     GET  /logs            → portal.requests.logs   (✅ ۱۴.۲ — لاگ ثبت مشتریان)
//     GET  /:id             → portal.requests.view
//     POST /:id/approve     → portal.requests.review
//     POST /:id/reject      → portal.requests.review
//
//  🔒 چرا مسیر approve/reject در همین روتر است و نه در
//  /api/units یا /api/halls؟ چون «تأیید درخواست» عملیات مختص همین
//  صف است؛ گذاشتنش زیر روتر موجود، آن مسیرها را برای نقش‌های دیگر
//  باز می‌کرد (چیزی که کل پروژه عمداً از آن پرهیز کرده).
// ============================================================
"use strict";

const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/auth");
const { requirePermission } = require("../middleware/permissions");
const controller = require("../controllers/portalRequestAdminController");

// ✅ همهٔ مسیرها پشت احراز هویت
router.use(protect);

// ✅ کل صف: دیدن (فهرست/جزئیات/شمارنده)
const viewChain = [requirePermission("portal.requests.view")];

// ✅ تصمیم‌گیری: تأیید → اعمال واقعی در داده‌ها
const reviewChain = [requirePermission("portal.requests.review")];

router.get("/pending-count", ...viewChain, controller.getPendingCount);

// ✅ ۱۳.۱۶: دیکشنری‌های بازبینی — **قبل از** `/:id` ثبت می‌شود؛
// وگرنه Express مقدار «dictionaries» را به‌عنوان شناسهٔ درخواست
// می‌گیرد و مسیر هرگز اجرا نمی‌شود.
router.get("/dictionaries", ...viewChain, controller.getDictionaries);

// ============================================
// ✅ ۱۴.۲ — «لاگ ثبت مشتریان»
// ------------------------------------------------------------
//  با حذف صف تأیید، این مسیر جای «صف» را می‌گیرد: چه کسی، کِی، برای
//  کدام مشتری/گله/هفته چه ثبت کرده است.
//  🔒 کلید جدا (`portal.requests.logs`) تا مشاهدهٔ لاگ پرونده‌ها
//     خودکار برای همهٔ کارشناسان باز نشود؛ مدیر می‌تواند آن را
//     per-user به یک کارشناس بدهد.
//  ⚠️ **قبل از** `/:id` ثبت می‌شود؛ وگرنه Express «logs» را شناسه
//     می‌گیرد و مسیر هرگز اجرا نمی‌شود.
// ============================================
const logsChain = [requirePermission("portal.requests.logs")];

router.get("/logs", ...logsChain, controller.listLogs);

router.get("/", ...viewChain, controller.listRequests);

router.get("/:id", ...viewChain, controller.getRequest);

router.post("/:id/approve", ...reviewChain, controller.approveRequest);

router.post("/:id/reject", ...reviewChain, controller.rejectRequest);

module.exports = router;
