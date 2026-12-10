// ============================================================
// services/portalRequestService.js
// «درخواست مشتری ⇒ تأیید کارشناس» — لایهٔ دیتابیس   (موج ۱۳.۱۱)
// ------------------------------------------------------------
//  چرا لایهٔ جدا از کنترلر؟
//   همین سرویس هم از کنترلر مشتری (ثبت/لغو) و هم از کنترلر کارشناس
//   (تأیید/رد) صدا زده می‌شود. اگر منطق «اعمال درخواست» در کنترلر
//   می‌نشست، خطر دوباره‌نویسی و واگرایی امنیتی داشتیم.
//
//  🔒 قواعد تغییرناپذیر:
//   ۱) `customerId` همیشه پارامتر صریح است و از توکن می‌آید؛ این
//      سرویس هرگز آن را از بدنهٔ کلاینت نمی‌خواند.
//   ۲) اعتبارسنجی/پاک‌سازی فقط از services/portalRequestRules
//      می‌آید (هیچ اعتبارسنجی محلی دومی وجود ندارد).
//   ۳) تأیید = یک تراکنش: قفل ردیف ← اعتبارسنجی مجدد ← ساخت ردیف
//      واقعی ← به‌روزرسانی وضعیت. اگر هر مرحله شکست بخورد، هیچ
//      ردیفی در units/halls/chick_placements نمی‌ماند.
//   ۴) قفل ردیف (SELECT … FOR UPDATE) + شرط status='pending' مانع
//      «تأیید دوباره» توسط دو کارشناس هم‌زمان است.
//   ۵) از ۱۳.۱۳ نوشتن واقعی از `services/farm/*` می‌آید (واحد، سالن،
//      جزئیات سالن، جوجه‌ریزی) — همان کدی که ماژول کارشناس اجرا می‌کند؛
//      این سرویس فقط مالکیت/تراکنش/خلاصه را اضافه می‌کند و گله همچنان
//      داخل همان هسته با flockResolver حل می‌شود.
// ============================================================
"use strict";

const { Op } = require("sequelize");
const { sequelize } = require("../config/database");
const PortalRequest = require("../models/PortalRequest");
const Unit = require("../models/Unit");
const Hall = require("../models/Hall");
const ChickPlacement = require("../models/ChickPlacement");
const WeeklyManagement = require("../models/WeeklyManagement");
const Flock = require("../models/Flock");
const ChickSource = require("../models/ChickSource");
const ChickenBreed = require("../models/ChickenBreed");
const HallType = require("../models/HallType");
const CustomerPersonalInfo = require("../models/CustomerPersonalInfo");
// ✅ ۱۳.۱۳: دیکشنری‌های چهار حوزهٔ جزئیات سالن + خود جدول‌ها
// (فقط برای پیش‌پرکردن فرم مشتری و پرچم «قبلاً ثبت شده»)
const FloorType = require("../models/FloorType");
const HeatingSystemType = require("../models/HeatingSystemType");
const CoolingSystemType = require("../models/CoolingSystemType");
const VentilationType = require("../models/VentilationType");
const WaterInletType = require("../models/WaterInletType");
const LightingSystemType = require("../models/LightingSystemType");
const WatererType = require("../models/WatererType");
const FeederType = require("../models/FeederType");
// ✅ ۱۳.۱۴: دیکشنری‌های آیتم‌های هفتگی
const Disease = require("../models/Disease");
const Vaccine = require("../models/Vaccine");
const Medicine = require("../models/Medicine");
const FeedType = require("../models/FeedType");
const SuggestionType = require("../models/SuggestionType");
const HallPhysicalInfo = require("../models/HallPhysicalInfo");
const HallSystem = require("../models/HallSystem");
const HallSystemItem = require("../models/HallSystemItem");
const HallWaterFeed = require("../models/HallWaterFeed");
const HallHygiene = require("../models/HallHygiene");
// ✅ ۱۴.۲ — تقویم گله (گلهٔ بسته / سن / آلارم ۱۰ هفته) و پایان دوره‌های ثبت‌شده
const FlockCompletion = require("../models/FlockCompletion");
const flockTimeline = require("./farm/flockTimeline");
// ============================================
// ✅ ۱۳.۱۶ — دیکشنری‌های «فقط-خواندنی» از **یک** فهرست
// ------------------------------------------------------------
//  چرا یک فهرست ثابت؟
//   ۱) فهرست ۱۶ دیکشنری در `optionsFor` (پورتال) و در مسیر تازهٔ
//      «دیکشنری‌های صف» (کارشناس) باید یکی باشد؛ اگر دو نسخه شود،
//      یک نام تازه/غیرفعال در یکی دیده و در دیگری دیده نمی‌شود.
//   ۲) نمایش «نامدار» payload (نام نژاد به‌جای `breed_id: 3`) بدون
//      این فهرست ناممکن است.
//
//  🔒 فقط مدل‌های دیکشنری — هیچ مدل «دادهٔ مشتری» (Unit/Hall/
//  ChickPlacement/WeeklyManagement/CustomerPersonalInfo) این‌جا نیست،
//  پس مسیر صف نمی‌تواند دادهٔ عملیاتی مشتری را از این راه ببیند.
// ============================================
const DICTIONARY_MODELS = [
  ["chick_sources", ChickSource],
  ["breeds", ChickenBreed],
  ["hall_types", HallType],
  ["floor_types", FloorType],
  ["heating_systems", HeatingSystemType],
  ["cooling_systems", CoolingSystemType],
  ["ventilation_types", VentilationType],
  ["water_inlet_types", WaterInletType],
  ["lighting_systems", LightingSystemType],
  ["waterer_types", WatererType],
  ["feeder_types", FeederType],
  ["diseases", Disease],
  ["vaccines", Vaccine],
  ["medicines", Medicine],
  ["feed_types", FeedType],
  ["suggestion_types", SuggestionType],
];

// فقط ردیف‌های فعال و فقط {id,name} — همان شکلی که کلاینت می‌خواند
const dictionaryOf = (rows) =>
  rows.map((row) => ({ id: Number(row.id), name: row.name }));

// ۱۶ کوئری موازی دیکشنری (بدون هیچ کوئری ردیف مشتری)
const loadDictionaries = async () => {
  const lists = await Promise.all(
    DICTIONARY_MODELS.map(([, model]) =>
      model.findAll({
        where: { active: true },
        attributes: ["id", "name"],
        order: [["name", "ASC"]],
      }),
    ),
  );

  return DICTIONARY_MODELS.reduce((acc, [key], index) => {
    acc[key] = dictionaryOf(lists[index]);
    return acc;
  }, {});
};

// دیکشنری‌های صف کارشناس (همان منبع پورتال)
const staffDictionariesFor = async () => loadDictionaries();

const { validateUnitData } = require("../validations/unitValidation");
// ✅ ۱۳.۱۳: نوشتن واقعی از هستهٔ مشترک فارم (همان کدی که کارشناس اجرا
// می‌کند). این سرویس فقط «مالکیت + تراکنش + خلاصهٔ فارسی» را اضافه می‌کند.
const unitWrite = require("./farm/unitWrite");
const hallWrite = require("./farm/hallWrite");
const hallDetailsWrite = require("./farm/hallDetailsWrite");
const placementWrite = require("./farm/placementWrite");
const weeklyWrite = require("./farm/weeklyWrite");
// ✅ ۱۴.۶ — ویرایش/حذف «گله» (گروه دوره‌های یک واحد) با cascade امن
const flockWrite = require("./farm/flockWrite");
const {
  weekScheduleFor,
  nextWeekNumberFor,
} = require("./farm/weekSchedule");
const {
  finalizeFlockCompletion,
} = require("../controllers/flockCompletionController");
const {
  MAX_PENDING_REQUESTS,
  MAX_PAYLOAD_BYTES,
  PENDING_STATUS,
  REQUEST_MESSAGES,
  approvalPatch,
  cancelPatch,
  canCancel,
  canReview,
  // ✅ ۱۴.۲ — ثبت بی‌درنگ (بدون صف تأیید)
  isDirectType,
  // ✅ ۱۴.۴ (رفع ۵۰۰) — نمای خروجی لاگ؛ فراموش شده بود و listLogs را می‌شکست
  adminRequestView,
  rejectionPatch,
  sanitizePayload,
  validatePayload,
  validateReason,
  payloadSizeBytes,
  isPayloadEmpty,
  isRequestType,
} = require("./portalRequestRules");

// ============================================
// خطای ساختاریافته (کنترلر code/status را به HTTP نگاشت می‌کند)
// ============================================
const serviceError = (code, status = 400, message = null, errors = null) => {
  const error = new Error(message || REQUEST_MESSAGES[code] || code);
  error.code = code;
  error.status = status;
  if (Array.isArray(errors) && errors.length) error.errors = errors;
  return error;
};

// شمارش درخواست‌های در انتظار یک پرونده (سقف صف)
const pendingCountOf = async (customerId) =>
  PortalRequest.count({
    where: { customer_id: customerId, status: PENDING_STATUS },
  });

// شمارنده‌های صفحهٔ «درخواست‌های من» برای UI
// ✅ ۱۳.۲۳ — `types` اختیاری: شمارنده‌ها با فیلتر گروه همان بخش می‌آیند
//  تا عدد «در انتظار» بیرون از بخش، دروغ نباشد.
const countsOf = async (customerId, { types = null } = {}) => {
  const where = { customer_id: customerId };
  if (Array.isArray(types) && types.length) {
    where.request_type = { [Op.in]: types };
  }
  const rows = await PortalRequest.findAll({
    where,
    attributes: [
      "status",
      [sequelize.fn("COUNT", sequelize.col("id")), "total"],
    ],
    group: ["status"],
    raw: true,
  });
  const counts = {
    pending: 0,
    approved: 0,
    rejected: 0,
    cancelled: 0,
    total: 0,
  };
  for (const row of rows) {
    const total = Number(row.total) || 0;
    if (Object.prototype.hasOwnProperty.call(counts, row.status)) {
      counts[row.status] = total;
    }
    counts.total += total;
  }
  return counts;
};

// کلید طبیعی هر نوع برای تشخیص «درخواست تکراری باز»
// ✅ ۱۳.۱۳: انواع تازه هم کلید طبیعی دارند تا مشتری نتواند ده درخواست
// روی همان ردیف باز کند.
const duplicateKeyOf = (type, payload = {}) => {
  if (type === "unit_create") return [payload.unit_name];
  if (type === "hall_create") return [payload.unit_id, payload.hall_name];
  if (type === "placement_create") return [payload.hall_id];
  if (type === "unit_update" || type === "unit_delete") return [payload.unit_id];
  if (type === "hall_update" || type === "hall_delete") return [payload.hall_id];
  if (type === "hall_physical_save") return [payload.hall_id, "physical"];
  if (type === "hall_system_save") return [payload.hall_id, "system"];
  if (type === "hall_water_feed_save") return [payload.hall_id, "water_feed"];
  if (type === "hall_hygiene_save") return [payload.hall_id, "hygiene"];
  // ✅ ۱۳.۱۴
  if (
    type === "placement_update" ||
    type === "placement_delete" ||
    type === "placement_activate" ||
    type === "placement_deactivate"
  ) {
    return [payload.placement_id];
  }
  // ✅ ۱۴.۶ — گله (کلید طبیعی = شناسهٔ گله)
  if (type === "flock_update" || type === "flock_delete") {
    return [payload.flock_id];
  }
  if (type === "weekly_create") {
    return [payload.chick_placement_id, payload.week_number];
  }
  if (type === "weekly_update" || type === "weekly_delete") {
    return [payload.weekly_id];
  }
  if (type === "completion_submit") return [payload.flock_id];
  return null;
};

const sameNaturalKey = (type, payloadA = {}, payloadB = {}) => {
  const keyA = duplicateKeyOf(type, payloadA);
  const keyB = duplicateKeyOf(type, payloadB);
  if (!keyA || !keyB) return false;
  return keyA.every(
    (value, index) => String(value ?? "") === String(keyB[index] ?? ""),
  );
};

// ============================================
// ۲) ثبت درخواست (سمت مشتری)
// ------------------------------------------------------------
//  ترتیب بررسی‌ها عمدی است: نوع ← پاک‌سازی ← اعتبارسنجی ← حجم ←
//  سقف صف ← تکرار. کم‌هزینه‌ترین بررسی‌ها اول‌اند تا با درخواست
//  نامعتبر به دیتابیس فشار نیاید.
// ============================================
const createRequest = async ({
  customerId,
  userId = null,
  type,
  body = {},
  ip = null,
  userAgent = null,
}) => {
  if (!customerId) throw serviceError("unlinked", 403);
  if (!isRequestType(type)) throw serviceError("invalid_type", 400);

  const payload = sanitizePayload(type, body);
  if (isPayloadEmpty(payload)) throw serviceError("payload_empty", 400);

  if (payloadSizeBytes(payload) > MAX_PAYLOAD_BYTES) {
    throw serviceError("payload_too_large", 400);
  }

  const validation = validatePayload(type, payload);
  if (!validation.isValid) {
    throw serviceError(
      "validation_failed",
      400,
      validation.errors[0],
      validation.errors,
    );
  }

  // ✅ ۱۴.۲ — همهٔ نوع‌ها «بی‌واسطه»اند؛ مسیر قدیمی (صف) فقط برای
  // سازگاری و انواعی که روزی برگردانده شوند نگه داشته می‌شود.
  if (!isDirectType(type)) {
    const pending = await pendingCountOf(customerId);
    if (pending >= MAX_PENDING_REQUESTS) {
      throw serviceError("too_many_pending", 429);
    }

    // تکرار: همان نوع + همان کلید طبیعی، هنوز در انتظار
    if (duplicateKeyOf(type, payload)) {
      const openRows = await PortalRequest.findAll({
        where: {
          customer_id: customerId,
          request_type: type,
          status: PENDING_STATUS,
        },
        attributes: ["id", "payload"],
      });
      const clash = openRows.find((row) =>
        sameNaturalKey(type, row.payload || {}, payload),
      );
      if (clash) throw serviceError("duplicate_pending", 409);
    }

    const queued = await PortalRequest.create({
      customer_id: customerId, // 🔒 فقط از توکن
      request_type: type,
      status: PENDING_STATUS,
      payload,
      submitted_by: userId,
      submitted_ip: ip ? String(ip).slice(0, 45) : null,
      submitted_user_agent: userAgent ? String(userAgent).slice(0, 255) : null,
    });

    console.info(
      `📝 [portal-requests] درخواست ${queued.id} (${type}) پرونده ${customerId} ثبت شد`,
    );

    return queued;
  }

  // ============================================
  // ✅ ۱۴.۲ — ثبت بی‌درنگ (بدون صف تأیید کارشناس)
  // ------------------------------------------------------------
  //  🔒 چرا ردیف و اعمال در **یک تراکنش**؟
  //   اگر اعمال شکست بخورد، ردیف «سابقه» هم نباید بماند (وگرنه لاگ
  //   کارشناس چیزی را نشان می‌دهد که در داده وجود ندارد).
  //  🔒 مالکیت/اعتبارسنجی/قیدهای یکتایی همان مسیر تأیید است
  //   (`applyRequest`) — مسیر نوشتن دوم ساخته نمی‌شود.
  // ============================================
  const transaction = await sequelize.transaction();
  try {
    const now = new Date();
    const request = await PortalRequest.create(
      {
        customer_id: customerId, // 🔒 فقط از توکن
        request_type: type,
        status: PENDING_STATUS, // موقت — در همین تراکنش به approved می‌رسد
        payload,
        submitted_by: userId,
        submitted_ip: ip ? String(ip).slice(0, 45) : null,
        submitted_user_agent: userAgent ? String(userAgent).slice(0, 255) : null,
      },
      { transaction },
    );

    const applied = await applyRequest({
      type,
      customerId,
      payload,
      transaction,
    });

    await request.update(
      {
        ...approvalPatch({
          reviewerId: null,
          now,
          entityId: applied.entityId,
          summary: applied.summary,
          autoApplied: true,
        }),
        // ✅ مقادیر محاسبه‌شده در سرور (نام/شمارهٔ سالن، سن و تاریخ‌های هفته)
        //    در سابقهٔ همان ثبت می‌نشیند تا لاگ کارشناس دقیق باشد.
        payload: mergePayloadPatch(payload, applied.payloadPatch),
      },
      { transaction },
    );

    await transaction.commit();
    console.info(
      `✅ [portal-farm] ثبت بی‌واسطه ${request.id} (${type}) پرونده ${customerId} اعمال شد (entity=${applied.entityId})`,
    );
    return request;
  } catch (error) {
    await safeRollback(transaction);
    throw error;
  }
};

// ادغام مقادیر محاسبه‌شدهٔ سرور در payload سابقه
//  🔒 `undefined` نادیده، `null` حذف، بقیه جایگزین.
const mergePayloadPatch = (payload = {}, patch = null) => {
  if (!patch || typeof patch !== "object") return payload;
  const out = { ...(payload || {}) };
  Object.keys(patch).forEach((key) => {
    const value = patch[key];
    if (value === undefined) return;
    if (value === null) {
      delete out[key];
      return;
    }
    out[key] = value;
  });
  return out;
};

// ============================================
// ۳) فهرست درخواست‌های خودم
// ------------------------------------------------------------
//  ✅ ۱۳.۲۳ — `types`: فهرست سفید نوع‌ها (از فیلتر گروه همان بخش
//  پورتال). نبودِ آن ⇒ همهٔ نوع‌ها (رفتار ۱۳.۱۱ دست‌نخورده).
//  🔒 customer_id فقط از توکن می‌آید و هرگز از query خوانده نمی‌شود.
// ============================================
const listMyRequests = async ({
  customerId,
  status = null,
  types = null,
  limit = 20,
  offset = 0,
}) => {
  const where = { customer_id: customerId };
  if (status) where.status = status;
  if (Array.isArray(types) && types.length) {
    where.request_type = { [Op.in]: types };
  }

  const { rows, count } = await PortalRequest.findAndCountAll({
    where,
    order: [
      ["created_at", "DESC"],
      ["id", "DESC"],
    ],
    limit,
    offset,
  });

  return {
    rows,
    count: Number(count) || 0,
    counts: await countsOf(customerId, { types }),
  };
};

// ============================================
// ۴) لغو درخواست توسط خود مشتری
// ------------------------------------------------------------
//  🔒 فقط pending و فقط ردیف خودم. ردیف مشتری دیگر یا ناموجود ⇒
//  ۴۰۴ یکسان (با requireOwnedRow در مسیر هم سنجیده می‌شود).
// ============================================
const cancelMyRequest = async ({ customerId, requestId }) => {
  const row = await PortalRequest.findOne({
    where: { id: requestId, customer_id: customerId },
  });
  if (!row) throw serviceError("not_found", 404);
  if (!canCancel(row.status)) throw serviceError("cancel_only_pending", 409);

  await row.update(cancelPatch());
  console.info(
    `🚫 [portal-requests] درخواست ${row.id} پرونده ${customerId} توسط مشتری لغو شد`,
  );
  return row;
};

// ============================================
// ۵) صف کارشناس
// ------------------------------------------------------------
//  ⚠️ این توابع عمداً اسکوپ مشتری ندارند: فقط با کلید مجوز
//  portal.requests.view/review از روتر کارکنان صدا زده می‌شوند.
// ============================================
const listQueue = async ({
  status = null,
  type = null,
  search = "",
  limit = 20,
  offset = 0,
}) => {
  const where = {};
  if (status) where.status = status;
  if (type) where.request_type = type;

  // جست‌وجو: فقط اگر ورودی عددی باشد، شناسهٔ پرونده؛ وگرنه کد/نام
  // مشتری با یک کوئری محدود حل می‌شود (بدون join سنگین).
  const term = String(search || "").trim();
  if (term) {
    if (/^[0-9]+$/.test(term)) {
      where.customer_id = Number(term);
    } else {
      const customers = await CustomerPersonalInfo.findAll({
        where: {
          [Op.or]: [
            { full_name: { [Op.iLike]: `%${term}%` } },
            { customer_code: { [Op.iLike]: `%${term}%` } },
            { farm_name: { [Op.iLike]: `%${term}%` } },
          ],
        },
        attributes: ["id"],
        limit: 50,
      });
      const ids = customers.map((row) => Number(row.id)).filter(Boolean);
      where.customer_id = ids.length ? { [Op.in]: ids } : -1;
    }
  }

  const { rows, count } = await PortalRequest.findAndCountAll({
    where,
    order: [
      ["created_at", "DESC"],
      ["id", "DESC"],
    ],
    limit,
    offset,
  });

  return {
    rows,
    count: Number(count) || 0,
    pending: await pendingQueueCount(),
  };
};

// تعداد کل در انتظار (نشان صف در منوی پنل ادمین)
const pendingQueueCount = async () =>
  PortalRequest.count({ where: { status: PENDING_STATUS } });

// یک درخواست برای صفحهٔ بازبینی
const getRequest = async (requestId) => {
  const row = await PortalRequest.findByPk(requestId);
  if (!row) throw serviceError("not_found", 404);
  return row;
};

// ============================================
// ۶) تأیید درخواست (کارشناس/مدیر)
// ------------------------------------------------------------
//  🔒 ترتیب: قفل ردیف ← وضعیت pending؟ ← (اصلاح payload اختیاری) ←
//  اعتبارسنجی ← اعمال در جدول اصلی ← نوشتن نتیجه.
//  هر خطای اعمال ⇒ rollback کامل (تراکنش) + پیام روشن به کارشناس.
// ============================================
const approveRequest = async ({ requestId, reviewerId = null, payloadOverride = null }) => {
  const transaction = await sequelize.transaction();
  try {
    const row = await PortalRequest.findOne({
      where: { id: requestId },
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    if (!row) throw serviceError("not_found", 404);
    if (!canReview(row.status)) throw serviceError("already_reviewed", 409);

    // اصلاح پیش از تأیید: فقط با همان فیلتر سفید و همان اعتبارسنجی
    let payload = row.payload || {};
    if (payloadOverride && typeof payloadOverride === "object") {
      payload = {
        ...payload,
        ...sanitizePayload(row.request_type, payloadOverride),
      };
    }

    const validation = validatePayload(row.request_type, payload);
    if (!validation.isValid) {
      throw serviceError(
        "validation_failed",
        400,
        validation.errors[0],
        validation.errors,
      );
    }

    const applied = await applyRequest({
      type: row.request_type,
      customerId: row.customer_id,
      payload,
      transaction,
    });

    await row.update(
      {
        ...approvalPatch({
          reviewerId,
          now: new Date(),
          entityId: applied.entityId,
          summary: applied.summary,
        }),
        // اگر کارشناس اصلاح کرد همان نسخه می‌ماند؛ مقادیر محاسبه‌شدهٔ سرور
        // (نام/شمارهٔ سالن، تقویم هفته) هم روی آن می‌نشیند — ✅ ۱۴.۲
        payload: mergePayloadPatch(payload, applied.payloadPatch),
      },
      { transaction },
    );

    await transaction.commit();
    console.info(
      `✅ [portal-requests] درخواست ${row.id} (${row.request_type}) تأیید و اعمال شد (entity=${applied.entityId})`,
    );
    return row;
  } catch (error) {
    await safeRollback(transaction);
    throw error;
  }
};

// ============================================
// ۷) رد درخواست
// ------------------------------------------------------------
//  دلیل رد اجباری است و همان‌جا (در سرویس قواعد) پاک‌سازی می‌شود.
// ============================================
const rejectRequest = async ({ requestId, reviewerId = null, reason }) => {
  const decision = validateReason(reason);
  if (!decision.isValid) throw serviceError("reason_required", 400);

  const transaction = await sequelize.transaction();
  try {
    const row = await PortalRequest.findOne({
      where: { id: requestId },
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    if (!row) throw serviceError("not_found", 404);
    if (!canReview(row.status)) throw serviceError("already_reviewed", 409);

    await row.update(
      rejectionPatch({ reviewerId, now: new Date(), reason: decision.value }),
      { transaction },
    );
    await transaction.commit();
    console.info(
      `⛔ [portal-requests] درخواست ${row.id} رد شد (بازبین=${reviewerId ?? "-"})`,
    );
    return row;
  } catch (error) {
    await safeRollback(transaction);
    throw error;
  }
};

// rollback ایمن (اگر تراکنش قبلاً بسته شده باشد خطا ندهد)
const safeRollback = async (transaction) => {
  if (!transaction) return;
  try {
    await transaction.rollback();
  } catch {
    /* تراکنش قبلاً بسته شده — کاری لازم نیست */
  }
};

// ============================================
// ۸) اعمال درخواست در جدول اصلی
// ------------------------------------------------------------
//  ⚠️ این توابع فقط داخل تراکنش approveRequest اجرا می‌شوند؛
//  هیچ‌کدام خودشان commit نمی‌کنند.
//
//  ✅ ۱۳.۱۳: نوشتن واقعی از `services/farm/*` می‌آید (یک منبع برای
//  کارشناس و پورتال). این لایه فقط سه کار دارد:
//    ۱) اثبات مالکیت ردیف هدف **داخل همان تراکنش** (FOR UPDATE)
//    ۲) عبور همان تراکنش به هستهٔ فارم
//    ۳) ساخت خلاصهٔ فارسی نتیجه برای مشتری/کارشناس
//  🔒 قاعده: هرگز `customer_id` یا `unit_id` از payload گرفته نمی‌شود؛
//  مالکیت از توکن و اتصال ردیف‌ها می‌آید.
// ============================================

// ردیف واحد در پروندهٔ همین مشتری (قفل ردیف تا دو تأیید هم‌زمان نسازد)
const requireOwnedUnit = async ({ customerId, unitId, transaction }) => {
  const unit = await Unit.findOne({
    where: {
      id: unitId,
      customer_personal_information_id: customerId,
    },
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  if (!unit) throw serviceError("unit_not_found", 404);
  return unit;
};

// ردیف سالن در پروندهٔ همین مشتری (قفل ردیف؛ سالن حذف‌شده دیده نمی‌شود)
const requireOwnedHall = async ({ customerId, hallId, transaction }) => {
  const hall = await Hall.findOne({
    where: { id: hallId, customer_id: customerId },
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  if (!hall) throw serviceError("hall_not_found", 404);
  return hall;
};

const applyRequest = async ({ type, customerId, payload, transaction }) => {
  if (HALL_DETAIL_APPLIERS[type]) {
    return applyHallDetailSave({ type, customerId, payload, transaction });
  }
  const apply = APPLIERS[type];
  if (!apply) throw serviceError("invalid_type", 400);
  return apply({ customerId, payload, transaction });
};

// --------------------------------------------
// ۸.۱) ثبت واحد
// --------------------------------------------
const applyUnitCreate = async ({ customerId, payload, transaction }) => {
  const customer = await CustomerPersonalInfo.findByPk(customerId, {
    transaction,
  });

  const duplicate = await Unit.findOne({
    where: {
      customer_personal_information_id: customerId,
      unit_name: payload.unit_name,
    },
    transaction,
  });
  if (duplicate) throw serviceError("unit_name_taken", 409);

  // فیلدهایی که مشتری پر نکرده از پروندهٔ خودش تکمیل می‌شود
  const data = {
    customer_personal_information_id: customerId,
    unit_name: payload.unit_name,
    address: payload.address || (customer && customer.farm_address) || null,
    hall_count: payload.hall_count,
    capacity: payload.capacity,
    longitude: payload.longitude ?? null,
    latitude: payload.latitude ?? null,
    manager_name:
      payload.manager_name || (customer && customer.full_name) || null,
    manager_phone:
      payload.manager_phone || (customer && customer.mobile_number) || null,
  };

  if (!data.manager_name || !data.manager_phone) {
    throw serviceError("manager_info_missing", 400);
  }

  // ✅ دفاع لایه‌دوم: همان اعتبارسنجی رسمی واحد روی دادهٔ نهایی
  const validation = validateUnitData(data);
  if (!validation.isValid) {
    throw serviceError(
      "validation_failed",
      400,
      validation.errors[0],
      validation.errors,
    );
  }

  // ✅ ۱۳.۱۳: ردیف واقعی با هستهٔ مشترک ساخته می‌شود (نام سالن‌ها،
  // وضعیت پیش‌فرض واحد و قاعدهٔ نام واحد یک منبع دارد).
  const { unit } = await unitWrite.createUnit(data, { transaction });
  return {
    entityId: unit.id,
    summary: `واحد «${unit.unit_name}» ثبت شد`,
  };
};

// --------------------------------------------
// ۸.۱.۱) ویرایش واحد  (✅ ۱۳.۱۳)
// --------------------------------------------
const UNIT_PORTAL_UPDATE_FIELDS = [
  "unit_name",
  "address",
  "hall_count",
  "capacity",
  "longitude",
  "latitude",
  "manager_name",
  "manager_phone",
];

const applyUnitUpdate = async ({ customerId, payload, transaction }) => {
  const unit = await requireOwnedUnit({
    customerId,
    unitId: payload.unit_id,
    transaction,
  });

  // نام تکراری در همان پرونده (فقط اگر نام واقعاً عوض شده باشد)
  if (payload.unit_name && payload.unit_name !== unit.unit_name) {
    const duplicate = await Unit.findOne({
      where: {
        customer_personal_information_id: customerId,
        unit_name: payload.unit_name,
      },
      transaction,
    });
    if (duplicate && Number(duplicate.id) !== Number(unit.id)) {
      throw serviceError("unit_name_taken", 409);
    }
  }

  const data = {};
  for (const field of UNIT_PORTAL_UPDATE_FIELDS) {
    if (payload[field] !== undefined) data[field] = payload[field];
  }

  const result = await unitWrite.updateUnit(unit.id, data, { transaction });
  const renamedHalls = Number(result.renamedHalls) || 0;

  return {
    entityId: result.unit.id,
    summary:
      renamedHalls > 0
        ? `واحد «${result.unit.unit_name}» ویرایش شد (نام ${renamedHalls} سالن بازتولید شد)`
        : `واحد «${result.unit.unit_name}» ویرایش شد`,
  };
};

// --------------------------------------------
// ۸.۱.۲) حذف واحد  (✅ ۱۳.۱۳)
// ------------------------------------------------------------
//  ⚠️ حذف آبشاری است (هفته‌ها/گله‌ها/بازدیدها/سالن‌ها).
//  ✅ ۱۴.۴ — بازتایپ نام (`confirm_name`) حذف شد: مالکیت/قفل ردیف
//  (`requireOwnedUnit`) و «تأیید دوم UI» (بنر قرمز + دکمهٔ بله) تنها
//  محافظ‌ها هستند. نام فعلی فقط برای خلاصهٔ فارسی خوانده می‌شود.
// --------------------------------------------
const applyUnitDelete = async ({ customerId, payload, transaction }) => {
  const unit = await requireOwnedUnit({
    customerId,
    unitId: payload.unit_id,
    transaction,
  });

  const currentName = String(unit.unit_name || "").trim();

  await unitWrite.deleteUnit(unit.id, { transaction });

  return {
    entityId: unit.id,
    summary: `واحد «${currentName}» با همهٔ سوابق وابسته حذف شد`,
  };
};

// --------------------------------------------
// ۸.۲) ثبت سالن
// ------------------------------------------------------------
//  ✅ ۱۳.۱۳: شماره/ترتیب خودکار و همگام‌سازی `hall_count` از
//  `services/farm/hallWrite` می‌آید — همان کدی که ماژول کارشناس
//  اجرا می‌کند. نسخهٔ محلیِ این سرویس (nextHallNumber/nextHallOrder/
//  syncUnitHallCount) حذف شد تا شماره‌گذاری دو پیاده‌سازی نداشته باشد.
// --------------------------------------------
const applyHallCreate = async ({ customerId, payload, transaction }) => {
  const unit = await requireOwnedUnit({
    customerId,
    unitId: payload.unit_id,
    transaction,
  });

  if (payload.hall_number) {
    const duplicate = await Hall.findOne({
      where: {
        customer_id: customerId,
        unit_id: unit.id,
        hall_number: String(payload.hall_number),
      },
      transaction,
    });
    if (duplicate) throw serviceError("hall_number_taken", 409);
  }

  // ✅ ۱۴.۲ — نام و شمارهٔ سالن **همیشه** از سرور می‌آید:
  //   نام = «سالن A - <نام واحد>» و شماره = شمارهٔ بعدیِ همان واحد.
  //   ورودی کلاینت (hall_name/hall_number) عمداً نادیده گرفته می‌شود تا
  //   نام‌گذاری هم‌شکل بماند و دو سالن هم‌شماره ساخته نشود.
  const nextOrder = await hallWrite.nextHallOrder({
    customerId,
    unitId: unit.id,
    transaction,
  });
  const nextNumber = await hallWrite.nextHallNumber({
    customerId,
    unitId: unit.id,
    transaction,
  });
  const hallName = unitWrite.autoHallName(nextOrder - 1, unit.unit_name);

  const { hall } = await hallWrite.createHall(
    {
      customer_id: customerId,
      unit_id: unit.id,
      hall_name: hallName,
      hall_number: String(nextNumber),
      nominal_capacity: payload.nominal_capacity,
      altitude_above_sea: payload.altitude_above_sea,
      hall_type_id: payload.hall_type_id,
      construction_year: payload.construction_year,
      operator_name: payload.operator_name,
    },
    { transaction },
  );

  return {
    entityId: hall.id,
    summary: `سالن «${hall.hall_name}» در واحد «${unit.unit_name}» ثبت شد`,
    // مقادیر محاسبه‌شده در سابقهٔ ثبت می‌نشیند (لاگ کارشناس دقیق باشد)
    payloadPatch: {
      hall_name: hall.hall_name,
      hall_number: String(hall.hall_number),
    },
  };
};

// --------------------------------------------
// ۸.۲.۱) ویرایش سالن  (✅ ۱۳.۱۳)
// ------------------------------------------------------------
//  ⚠️ `unit_id` عمداً در فهرست نیست ⇒ انتقال سالن بین واحدها از
//  پورتال ممکن نیست (عملیات کارشناس می‌ماند) و شمارش سالن‌های دو
//  واحد از دو مسیر مختلف تغییر نمی‌کند.
// --------------------------------------------
const HALL_PORTAL_UPDATE_FIELDS = [
  "hall_name",
  "hall_number",
  "nominal_capacity",
  "altitude_above_sea",
  "hall_type_id",
  "construction_year",
  "operator_name",
];

const applyHallUpdate = async ({ customerId, payload, transaction }) => {
  const hall = await requireOwnedHall({
    customerId,
    hallId: payload.hall_id,
    transaction,
  });

  if (
    payload.hall_number &&
    String(payload.hall_number) !== String(hall.hall_number || "")
  ) {
    const duplicate = await Hall.findOne({
      where: {
        customer_id: customerId,
        unit_id: hall.unit_id,
        hall_number: String(payload.hall_number),
      },
      transaction,
    });
    if (duplicate && Number(duplicate.id) !== Number(hall.id)) {
      throw serviceError("hall_number_taken", 409);
    }
  }

  const data = {};
  for (const field of HALL_PORTAL_UPDATE_FIELDS) {
    if (payload[field] !== undefined) data[field] = payload[field];
  }

  const result = await hallWrite.updateHall(hall.id, data, { transaction });

  return {
    entityId: result.hall.id,
    summary: `سالن «${result.hall.hall_name}» ویرایش شد`,
  };
};

// --------------------------------------------
// ۸.۲.۲) حذف سالن  (✅ ۱۳.۱۳)
// ------------------------------------------------------------
//  حذف «منطقی» است (deletedAt) و `hall_count` واحد همگام می‌شود؛
//  سوابق بازدید/هفته‌ها همان‌جا می‌مانند (رفتار ماژول کارشناس).
// --------------------------------------------
const applyHallDelete = async ({ customerId, payload, transaction }) => {
  const hall = await requireOwnedHall({
    customerId,
    hallId: payload.hall_id,
    transaction,
  });

  const hallName = hall.hall_name;
  await hallWrite.deleteHall(hall.id, { transaction });

  return {
    entityId: hall.id,
    summary: `سالن «${hallName}» حذف شد`,
  };
};


// --------------------------------------------
// ۸.۳) ثبت جوجه‌ریزی
// ------------------------------------------------------------
//  گله از flockResolver حل می‌شود (همان قاعدهٔ ماژول کارشناسان)؛
//  خطاهای آن به کدهای این سرویس نگاشت می‌شوند تا پیام فارسی یکدست
//  بماند.
// --------------------------------------------
const FLOCK_ERROR_CODES = {
  "گله یافت نشد": "flock_not_found",
  "گله متعلق به این واحد نیست": "flock_unit_mismatch",
  "گله مورد نظر فعال نیست": "flock_not_active",
};

const applyPlacementCreate = async ({ customerId, payload, transaction }) => {
  const unit = await requireOwnedUnit({
    customerId,
    unitId: payload.unit_id,
    transaction,
  });

  const hall = await requireOwnedHall({
    customerId,
    hallId: payload.hall_id,
    transaction,
  });

  if (hall.unit_id && Number(hall.unit_id) !== Number(unit.id)) {
    throw serviceError("hall_unit_mismatch", 400);
  }

  // ✅ ۱۳.۱۳: ساخت ردیف واقعی با هستهٔ مشترک انجام می‌شود؛ همان‌جا
  // «تک‌فعال‌بودن جوجه‌ریزی سالن» و حل گله (flockResolver) اجرا می‌شود.
  let result;
  try {
    result = await placementWrite.createPlacement(
      {
        customer_id: customerId,
        unit_id: unit.id,
        hall_id: hall.id,
        placement_date: payload.placement_date,
        flock_id: payload.flock_id || null,
        start_new_flock: Boolean(payload.start_new_flock),
        chick_source_id: payload.chick_source_id,
        breed_id: payload.breed_id,
        chick_age_on_arrival: payload.chick_age_on_arrival || 1,
        avg_initial_weight: payload.avg_initial_weight,
        total_chicks_count: payload.total_chicks_count,
        placement_density: payload.placement_density,
      },
      { transaction },
    );
  } catch (error) {
    // نگاشت خطاهای هستهٔ فارم به کدهای همین سرویس (پیام فارسی یکدست)
    const code = FLOCK_ERROR_CODES[error.message];
    if (code) {
      throw serviceError(code, error.status === 404 ? 404 : 400, error.message);
    }
    if (String(error.message || "").includes("جوجه‌ریزی فعال")) {
      throw serviceError("hall_busy", 409);
    }
    if (String(error.message || "").includes("متعلق به این واحد نیست")) {
      throw serviceError("hall_unit_mismatch", 400);
    }
    throw error;
  }

  const { placement, flock } = result;

  // ✅ سالن‌های اضافی همین گله — همه در همان تراکنش و زیر همان flock_id
  const extraHalls = Array.isArray(payload.extra_halls)
    ? payload.extra_halls
    : [];
  let extraCreated = 0;
  for (const row of extraHalls) {
    const extraHall = await requireOwnedHall({
      customerId,
      hallId: row.hall_id,
      transaction,
    });
    if (
      extraHall.unit_id &&
      Number(extraHall.unit_id) !== Number(unit.id)
    ) {
      throw serviceError("hall_unit_mismatch", 400);
    }
    try {
      await placementWrite.createPlacement(
        {
          customer_id: customerId,
          unit_id: unit.id,
          hall_id: extraHall.id,
          placement_date: payload.placement_date,
          flock_id: flock.id,
          start_new_flock: false,
          chick_source_id: payload.chick_source_id,
          breed_id: payload.breed_id,
          chick_age_on_arrival: payload.chick_age_on_arrival || 1,
          avg_initial_weight: payload.avg_initial_weight,
          total_chicks_count: row.total_chicks_count,
          placement_density: null,
        },
        { transaction },
      );
      extraCreated += 1;
    } catch (error) {
      if (String(error.message || "").includes("جوجه‌ریزی فعال")) {
        throw serviceError("hall_busy", 409);
      }
      throw error;
    }
  }

  return {
    entityId: placement.id,
    summary: `جوجه‌ریزی در «${hall.hall_name}» با ${
      placement.total_chicks_count ?? "-"
    } قطعه ثبت شد${
      extraCreated > 0 ? ` و ${extraCreated} سالن دیگر به همین گله افزوده شد` : ""
    } (گله ${flock.flock_number})`,
  };
};

// --------------------------------------------
// ۸.۳.۱) ذخیرهٔ اطلاعات تکمیلی سالن  (✅ ۱۳.۱۳)
// ------------------------------------------------------------
//  چهار حوزه، همه با هستهٔ مشترک `hallDetailsWrite` (upsert + جایگزینی
//  ردیف‌های تجهیزات در همان تراکنش). مالکیت از راه خود سالن اثبات
//  می‌شود، چون `hall_physical_info` / `hall_systems` / `hall_water_feed`
//  ستون `customer_id` ندارند.
// --------------------------------------------
const HALL_DETAIL_APPLIERS = {
  hall_physical_save: hallDetailsWrite.savePhysicalInfo,
  hall_system_save: hallDetailsWrite.saveSystem,
  hall_water_feed_save: hallDetailsWrite.saveWaterFeed,
  hall_hygiene_save: hallDetailsWrite.saveHygiene,
};

const HALL_DETAIL_SUMMARIES = {
  hall_physical_save: "اطلاعات فیزیکی سالن ثبت شد",
  hall_system_save: "سیستم‌های سالن ثبت شد",
  hall_water_feed_save: "اطلاعات آب‌خوری/دان‌خوری ثبت شد",
  hall_hygiene_save: "اطلاعات بهداشت سالن ثبت شد",
};

const applyHallDetailSave = async ({
  type,
  customerId,
  payload,
  transaction,
}) => {
  const hall = await requireOwnedHall({
    customerId,
    hallId: payload.hall_id,
    transaction,
  });

  const save = HALL_DETAIL_APPLIERS[type];
  if (!save) throw serviceError("invalid_type", 400);

  // 🔒 `unit_id` هرگز از payload نمی‌آید؛ از خود ردیف سالن
  const body = {
    ...payload,
    hall_id: hall.id,
    unit_id: hall.unit_id || null,
  };
  // ستون customer_id فقط در جدول بهداشت وجود دارد و اجباری است
  if (type === "hall_hygiene_save") body.customer_id = customerId;

  const { created } = await save(body, { transaction });

  return {
    entityId: hall.id,
    summary: `${HALL_DETAIL_SUMMARIES[type]} «${hall.hall_name}»${
      created ? " (ثبت تازه)" : ""
    }`,
  };
};

// --------------------------------------------
// ۸.۵) مدیریت دوره/جوجه‌ریزی  (✅ ۱۳.۱۴)
// ------------------------------------------------------------
//  🔒 مالکیت از `ChickPlacement.customer_id` (همان کوئری + قفل ردیف).
//  `unit_id`/`hall_id` عمداً از payload خوانده نمی‌شوند (از ردیف دوره).
// --------------------------------------------
const requireOwnedPlacement = async ({
  customerId,
  placementId,
  transaction,
}) => {
  const placement = await ChickPlacement.findOne({
    where: { id: placementId, customer_id: customerId },
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  if (!placement) throw serviceError("placement_not_found", 404);
  return placement;
};

const PLACEMENT_PORTAL_FIELDS = [
  "placement_date",
  "flock_number",
  "chick_source_id",
  "breed_id",
  "chick_age_on_arrival",
  "avg_initial_weight",
  "total_chicks_count",
  "placement_density",
];

const placementLabel = (placement) =>
  `دورهٔ ${placement.placement_date || "-"}${
    placement.flock_number ? ` (گله ${placement.flock_number})` : ""
  }`;

const applyPlacementUpdate = async ({ customerId, payload, transaction }) => {
  const placement = await requireOwnedPlacement({
    customerId,
    placementId: payload.placement_id,
    transaction,
  });

  const data = {};
  for (const field of PLACEMENT_PORTAL_FIELDS) {
    if (payload[field] !== undefined) data[field] = payload[field];
  }

  const result = await placementWrite.updatePlacement(placement.id, data, {
    transaction,
  });

  return {
    entityId: result.placement.id,
    summary: `${placementLabel(result.placement)} ویرایش شد`,
  };
};

const applyPlacementDelete = async ({ customerId, payload, transaction }) => {
  const placement = await requireOwnedPlacement({
    customerId,
    placementId: payload.placement_id,
    transaction,
  });

  await placementWrite.deletePlacement(placement.id, { transaction });

  return {
    entityId: placement.id,
    summary: `${placementLabel(placement)} حذف شد`,
  };
};

const applyPlacementActivate = async ({ customerId, payload, transaction }) => {
  const placement = await requireOwnedPlacement({
    customerId,
    placementId: payload.placement_id,
    transaction,
  });

  if (placement.is_active) throw serviceError("placement_already_active", 409);

  const result = await placementWrite.activatePlacement(placement.id, {
    transaction,
  });

  return {
    entityId: result.placement.id,
    summary: `${placementLabel(result.placement)} فعال شد${
      result.deactivatedCount > 0
        ? ` (${result.deactivatedCount} دورهٔ فعال قبلی غیرفعال شد)`
        : ""
    }`,
  };
};

const applyPlacementDeactivate = async ({
  customerId,
  payload,
  transaction,
}) => {
  const placement = await requireOwnedPlacement({
    customerId,
    placementId: payload.placement_id,
    transaction,
  });

  if (!placement.is_active) {
    throw serviceError("placement_already_inactive", 409);
  }

  const result = await placementWrite.deactivatePlacement(placement.id, {
    transaction,
  });

  return {
    entityId: result.placement.id,
    summary: `${placementLabel(result.placement)} پایان یافت`,
  };
};

// --------------------------------------------
// ✅ ۱۴.۶) «گله» — ویرایش و حذف (گروه همهٔ دوره‌های یک واحد)
// ------------------------------------------------------------
//  🔒 مالکیت از `Flock.customer_id` (همان کوئری + قفل ردیف)؛
//  `unit_id`/`customer_id` هرگز از payload خوانده نمی‌شوند.
//  ⚠️ حذف گله = حذف همهٔ دوره‌ها + هفته‌ها + پایان دوره + آزمون کشتار
//     + نشان‌ها، در **یک تراکنش** (services/farm/flockWrite).
// --------------------------------------------
const requireOwnedFlock = async ({ customerId, flockId, transaction }) => {
  const flock = await Flock.findOne({
    where: { id: flockId, customer_id: customerId },
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  if (!flock) throw serviceError("flock_not_found", 404);
  return flock;
};

const applyFlockUpdate = async ({ customerId, payload, transaction }) => {
  const flock = await requireOwnedFlock({
    customerId,
    flockId: payload.flock_id,
    transaction,
  });

  let result;
  try {
    result = await flockWrite.updateFlockGroup(flock.id, payload, {
      transaction,
    });
  } catch (error) {
    // کدهای سرویس (flock_has_weeks / flock_number_taken / nothing_to_change)
    if (error && error.code) {
      throw serviceError(
        error.code,
        Number(error.status) || 400,
        error.message,
      );
    }
    throw error;
  }

  const renamed = Number(result.renamedPlacements) || 0;
  return {
    entityId: result.flock.id,
    summary: `گلهٔ ${result.flock.flock_number} ویرایش شد${
      renamed > 0 ? ` (${renamed} دوره همگام شد)` : ""
    }`,
  };
};

const applyFlockDelete = async ({ customerId, payload, transaction }) => {
  const flock = await requireOwnedFlock({
    customerId,
    flockId: payload.flock_id,
    transaction,
  });

  let result;
  try {
    result = await flockWrite.deleteFlockGroup(flock.id, { transaction });
  } catch (error) {
    if (error && error.code) {
      throw serviceError(
        error.code,
        Number(error.status) || 400,
        error.message,
      );
    }
    throw error;
  }

  return {
    entityId: flock.id,
    summary: `گلهٔ ${flock.flock_number} همراه ${result.removedPlacements} دوره و ${result.removedWeeks} هفته حذف شد`,
  };
};

// --------------------------------------------
// ۸.۶) اطلاعات هفتگی  (✅ ۱۳.۱۴)
// ------------------------------------------------------------
//  🔒 مالکیت: `WeeklyManagement.customer_id` برای ویرایش/حذف و
//  `ChickPlacement.customer_id` برای ثبت (هفته هنوز وجود ندارد).
//  `hall_id`/`unit_id`/`customer_id` از ردیف دوره می‌آیند، نه payload.
// --------------------------------------------
const requireOwnedWeekly = async ({ customerId, weeklyId, transaction }) => {
  const weekly = await WeeklyManagement.findOne({
    where: { id: weeklyId, customer_id: customerId },
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  if (!weekly) throw serviceError("weekly_not_found", 404);
  return weekly;
};

const requireActivePlacement = async ({
  customerId,
  placementId,
  transaction,
}) => {
  const placement = await requireOwnedPlacement({
    customerId,
    placementId,
    transaction,
  });
  if (!placement.is_active) throw serviceError("flock_inactive", 400);
  return placement;
};

const WEEKLY_ID_LIST_KEYS = [
  "disease_ids",
  "vaccine_ids",
  "medicine_ids",
  "feed_type_ids",
  "suggestion_ids",
];

const WEEKLY_PORTAL_UPDATE_FIELDS = [
  "week_start_date",
  "week_end_date",
  "week_number",
  "flock_age_days",
  "daily_feed_intake",
  "weekly_feed_intake",
  "weekly_weight",
  "weekly_mortality",
  "blackout_hours",
  "additional_notes",
];

// فقط کلیدهایی که واقعاً ارسال شده‌اند (آرایه‌های شناسه هم شامل)
const weeklyWriteDataOf = (payload) => {
  const data = {};
  for (const field of WEEKLY_PORTAL_UPDATE_FIELDS) {
    if (payload[field] !== undefined) data[field] = payload[field];
  }
  for (const key of WEEKLY_ID_LIST_KEYS) {
    if (payload[key] !== undefined) data[key] = payload[key];
  }
  return data;
};

// نگاشت خطاهای فارسی هستهٔ هفتگی به کدهای همین سرویس
const mapWeeklyError = (error) => {
  if (error && error.code) return error;
  const message = String((error && error.message) || "");
  if (message.includes("قبلاً ثبت شده")) {
    return serviceError("week_duplicate", 409, message);
  }
  if (message.includes("باید هفته")) {
    return serviceError("week_order", 400, message);
  }
  if (message.includes("غیرفعال")) {
    return serviceError("flock_inactive", 400, message);
  }
  return error;
};

const applyWeeklyCreate = async ({ customerId, payload, transaction }) => {
  const placement = await requireActivePlacement({
    customerId,
    placementId: payload.chick_placement_id,
    transaction,
  });

  const existingWeeks = await WeeklyManagement.findAll({
    where: { chick_placement_id: placement.id },
    attributes: ["week_number"],
    transaction,
  });
  const weekNumber =
    Number(payload.week_number) || nextWeekNumberFor(existingWeeks);
  const today = new Date().toISOString().slice(0, 10);
  const schedule = weekScheduleFor({
    placementDate: placement.placement_date,
    weekNumber,
    capDate: today,
  });
  if (!schedule) throw serviceError("validation_failed", 400, "تاریخ هفته معتبر نیست");
  if (schedule.week_start_date > today) {
    throw serviceError("validation_failed", 400, "هنوز شروع این هفته نرسیده است");
  }

  let result;
  try {
    result = await weeklyWrite.createWeekly(
      {
        // 🔒 شناسه‌ها از ردیف دوره — نه از payload
        customer_id: customerId,
        unit_id: placement.unit_id || null,
        hall_id: placement.hall_id,
        chick_placement_id: placement.id,
        ...weeklyWriteDataOf(payload),
        // ✅ تاریخ‌ها و سن همیشه از تقویم سیستم (نه ورودی کلاینت)
        ...schedule,
      },
      { transaction },
    );
  } catch (error) {
    throw mapWeeklyError(error);
  }

  return {
    entityId: result.id,
    summary: `هفتهٔ ${weekNumber} برای ${placementLabel(placement)} ثبت شد`,
    // ✅ ۱۴.۲ — تاریخ‌ها/سن/شمارهٔ هفته همیشه از تقویم سیستم‌اند؛ همان
    //  مقادیر در سابقهٔ ثبت می‌نشیند (لاگ کارشناس با دادهٔ واقعی یکی باشد).
    payloadPatch: {
      week_number: schedule.week_number,
      week_start_date: schedule.week_start_date,
      week_end_date: schedule.week_end_date,
      flock_age_days: schedule.flock_age_days,
    },
  };
};

const applyWeeklyUpdate = async ({ customerId, payload, transaction }) => {
  const weekly = await requireOwnedWeekly({
    customerId,
    weeklyId: payload.weekly_id,
    transaction,
  });

  const placement = await requireActivePlacement({
    customerId,
    placementId: weekly.chick_placement_id,
    transaction,
  });

  const today = new Date().toISOString().slice(0, 10);
  const schedule = weekScheduleFor({
    placementDate: placement.placement_date,
    weekNumber: weekly.week_number,
    capDate: today,
  });
  if (!schedule) throw serviceError("validation_failed", 400, "تاریخ هفته معتبر نیست");

  let result;
  try {
    result = await weeklyWrite.updateWeekly(
      weekly.id,
      {
        ...weeklyWriteDataOf(payload),
        ...schedule,
      },
      { transaction },
    );
  } catch (error) {
    throw mapWeeklyError(error);
  }

  return {
    entityId: weekly.id,
    summary: `اطلاعات هفتهٔ ${result.record.week_number} ویرایش شد`,
  };
};

const applyWeeklyDelete = async ({ customerId, payload, transaction }) => {
  const weekly = await requireOwnedWeekly({
    customerId,
    weeklyId: payload.weekly_id,
    transaction,
  });

  await requireActivePlacement({
    customerId,
    placementId: weekly.chick_placement_id,
    transaction,
  });

  await weeklyWrite.deleteWeekly(weekly.id, { transaction });

  return {
    entityId: weekly.id,
    summary: `اطلاعات هفتهٔ ${weekly.week_number} حذف شد`,
  };
};

// --------------------------------------------
// ۸.۷) پایان دوره — درخواست مشتری؛ اعمال پس از تأیید کارشناس
// --------------------------------------------
const applyCompletionSubmit = async ({ customerId, payload, transaction }) => {
  const flock = await Flock.findOne({
    where: { id: payload.flock_id, customer_id: customerId },
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  if (!flock) throw serviceError("flock_not_found", 404);
  if (flock.status !== "active") {
    throw serviceError(
      "flock_inactive",
      400,
      "این گله فعال نیست؛ پایان دورهٔ آن قبلاً ثبت شده است",
    );
  }

  const shared = { ...payload };
  delete shared.flock_id;
  delete shared.note;

  let completion;
  try {
    completion = await finalizeFlockCompletion(
      flock,
      { shared_data: shared, completedBy: null },
      transaction,
    );
  } catch (error) {
    throw serviceError(
      "completion_failed",
      Number(error.status) || 400,
      error.message || "ثبت پایان دوره ناموفق بود",
    );
  }

  return {
    entityId: completion.id,
    summary: `پایان دورهٔ گله ${flock.flock_number} ثبت شد`,
  };
};

// ============================================
// ۸.۴) نقشهٔ اعمال (یک منبع — هر نوع تازه باید این‌جا بیاید)
// ------------------------------------------------------------
//  ⚠️ `portal-request-test.mjs` بررسی می‌کند که هر کلید
//  `REQUEST_TYPE_KEYS` یک applier داشته باشد؛ پس فراموش‌کردن یک نوع
//  در تست شکست می‌خورد، نه در زمان اجرا.
// ============================================
const APPLIERS = {
  unit_create: applyUnitCreate,
  unit_update: applyUnitUpdate,
  unit_delete: applyUnitDelete,
  hall_create: applyHallCreate,
  hall_update: applyHallUpdate,
  hall_delete: applyHallDelete,
  placement_create: applyPlacementCreate,
  // ✅ ۱۳.۱۴
  placement_update: applyPlacementUpdate,
  placement_delete: applyPlacementDelete,
  placement_activate: applyPlacementActivate,
  placement_deactivate: applyPlacementDeactivate,
  // ✅ ۱۴.۶ — گله
  flock_update: applyFlockUpdate,
  flock_delete: applyFlockDelete,
  weekly_create: applyWeeklyCreate,
  weekly_update: applyWeeklyUpdate,
  weekly_delete: applyWeeklyDelete,
  completion_submit: applyCompletionSubmit,
};

// ============================================
// ۹) گزینه‌های فرم درخواست (فقط دادهٔ خودِ مشتری + دیکشنری حداقلی)
// ------------------------------------------------------------
//  🔒 برخلاف مسیرهای کارکنان، این‌جا هیچ لیست مشتری/کارشناسی
//  نمی‌آید: واحد/سالن/گله با customer_id فیلتر می‌شوند و دیکشنری‌ها
//  فقط id+name فعال‌ها را برمی‌گردانند.
// ============================================
const optionsFor = async (customerId) => {
  // ✅ ۱۳.۱۶: دیکشنری‌ها از فهرست مشترک `DICTIONARY_MODELS` می‌آیند
  // (همان منبعی که صف کارشناس استفاده می‌کند) ⇒ ۱۶ کوئری دستی این‌جا
  // تکرار نمی‌شود و دیکشنری هفدهم خودبه‌خود در هر دو مسیر می‌آید.
  const [
    units,
    halls,
    flocks,
    placements,
    completions,
    weekEnds,
    dictionaries,
  ] = await Promise.all([
    Unit.findAll({
      where: { customer_personal_information_id: customerId },
      // ✅ ۱۳.۱۳: فیلدهای لازم برای پیش‌پرکردن فرم «ویرایش واحد»
      attributes: [
        "id",
        "unit_name",
        "hall_count",
        "is_active",
        "address",
        "capacity",
        "manager_name",
        "manager_phone",
        "longitude",
        "latitude",
      ],
      order: [["unit_name", "ASC"]],
    }),
    Hall.findAll({
      where: { customer_id: customerId },
      // ✅ ۱۳.۱۳: فیلدهای لازم برای فرم «ویرایش سالن»
      attributes: [
        "id",
        "unit_id",
        "hall_name",
        "hall_number",
        "hall_order",
        "is_active",
        "nominal_capacity",
        "altitude_above_sea",
        "hall_type_id",
        "construction_year",
        "operator_name",
      ],
      order: [["hall_order", "ASC"]],
    }),
      Flock.findAll({
        where: { customer_id: customerId },
        // ✅ ۱۴.۶ — `notes` برای پیش‌پرکردن فرم «ویرایش گله»
        attributes: [
          "id",
          "unit_id",
          "flock_number",
          "placement_date",
          "status",
          "ended_at",
          "notes",
        ],
        order: [["placement_date", "DESC"]],
      }),
      // ✅ ۱۳.۱۴: دوره‌های خودم (برای ثبت هفته/ویرایش دوره)
      ChickPlacement.findAll({
        where: { customer_id: customerId },
        attributes: [
          "id",
          "flock_id",
          "unit_id",
          "hall_id",
          "placement_date",
          "flock_number",
          "total_chicks_count",
          "is_active",
        ],
        order: [
          ["is_active", "DESC"],
          ["placement_date", "DESC"],
        ],
      }),
      // ✅ ۱۴.۲ — پایان دوره‌های ثبت‌شده (برای «گلهٔ بسته» شدن حتی بدون ended_at)
      //  ✅ ۱۴.۳ — `hall_id` هم لازم است: دادهٔ قدیمی `flock_id` ندارد و
      //  پایان دوره فقط با سالن قابل تشخیص است.
      FlockCompletion.findAll({
        where: { customer_id: customerId },
        attributes: [
          "id",
          "flock_id",
          "hall_id",
          "completion_date",
          "slaughter_date",
          "slaughter_end_date",
        ],
        raw: true,
      }),
      // ✅ ۱۴.۲ — پایان هفته‌های ثبت‌شده (سقف محافظه‌کارانهٔ خط زمانی)
      WeeklyManagement.findAll({
        where: { customer_id: customerId },
        attributes: ["chick_placement_id", "week_number", "week_end_date"],
        raw: true,
      }),
      // ✅ ۱۳.۱۶: ۱۶ دیکشنری از فهرست مشترک `DICTIONARY_MODELS`
      // (یک منبع با مسیر صف کارشناس — بدون کوئری تکراری این‌جا)
      loadDictionaries(),
    ]);

  // ✅ ۱۳.۱۳: پرچم «کدام بخش جزئیات قبلاً ثبت شده» (چهار کوئری گروهی،
  // نه N+1). فرم پورتال با همین پرچم «ثبت» یا «ویرایش» نشان می‌دهد.
  const hallIds = halls.map((row) => Number(row.id));
  const [physicalRows, systemRows, waterFeedRows, hygieneRows] = hallIds.length
    ? await Promise.all([
        HallPhysicalInfo.findAll({
          where: { hall_id: { [Op.in]: hallIds } },
          attributes: ["hall_id"],
          raw: true,
        }),
        HallSystem.findAll({
          where: { hall_id: { [Op.in]: hallIds } },
          attributes: ["hall_id"],
          raw: true,
        }),
        HallWaterFeed.findAll({
          where: { hall_id: { [Op.in]: hallIds } },
          attributes: ["hall_id"],
          raw: true,
        }),
        HallHygiene.findAll({
          where: { hall_id: { [Op.in]: hallIds } },
          // ✅ فعال‌سازی پنل «ضدعفونی دوره» — فقط وضعیت فعلی هر سالن.
          //    (جدول تاریخچه ندارد؛ همین چهار فیلد آخرین وضعیت ثبت‌شده است.)
          attributes: [
            "hall_id",
            "last_wash_date",
            "last_disinfect_date",
            "disinfectant_type",
            "description",
          ],
          raw: true,
        }),
      ])
    : [[], [], [], []];

  const hallIdSet = (rows) => new Set(rows.map((row) => Number(row.hall_id)));
  const physicalSet = hallIdSet(physicalRows);
  const systemSet = hallIdSet(systemRows);
  const waterFeedSet = hallIdSet(waterFeedRows);
  const hygieneSet = hallIdSet(hygieneRows);

  // آخرین وضعیت بهداشت هر سالن (بدون تاریخچه — همان ردیف فعلی جدول)
  const hygieneByHall = new Map(
    hygieneRows.map((row) => [
      Number(row.hall_id),
      {
        last_wash_date: row.last_wash_date || null,
        last_disinfect_date: row.last_disinfect_date || null,
        disinfectant_type: row.disinfectant_type || null,
        description: row.description || null,
      },
    ]),
  );

  const numberOrNull = (value) =>
    value === null || value === undefined || value === ""
      ? null
      : Number(value);

  // ============================================
  // ✅ ۱۴.۲ — تقویم گله (یک منبع: services/farm/flockTimeline)
  // ------------------------------------------------------------
  //  خروجی‌های تازهٔ options:
  //    • هر گله/دوره: is_ended · ended_on · age_days · age_weeks ·
  //      cap_date · should_warn_10w  ⇒ کلاینت هیچ فرمولی از خودش ندارد.
  //    • هر واحد: next_hall_number · next_hall_name (پیش‌نمایش بستهٔ فرم
  //      «ثبت سالن») + خلاصهٔ وضعیت گله‌ها (آلارم ۱۰ هفته).
  // ============================================
  const timelines = flockTimeline.buildFlockTimelines({
    flocks: flocks.map((row) => plainRow(row)),
    placements: placements.map((row) => plainRow(row)),
    completions: Array.isArray(completions) ? completions : [],
    weeks: Array.isArray(weekEnds) ? weekEnds : [],
  });

  // پیش‌نمایش «سالن بعدی» هر واحد (همان قاعدهٔ hallWrite: بیشترین+۱)
  const nextHallByUnit = new Map();
  halls.forEach((row) => {
    const unitId = Number(row.unit_id);
    if (!Number.isInteger(unitId) || unitId <= 0) return;
    const current = nextHallByUnit.get(unitId) || { order: 0, number: 0 };
    const order = Number(row.hall_order) || 0;
    const number = parseInt(row.hall_number, 10) || 0;
    nextHallByUnit.set(unitId, {
      order: Math.max(current.order, order),
      number: Math.max(current.number, number),
    });
  });

  const nextHallOf = (unit) => {
    const current = nextHallByUnit.get(Number(unit.id)) || { order: 0, number: 0 };
    const nextOrder = current.order + 1;
    return {
      next_hall_number: current.number + 1,
      next_hall_name: unitWrite.autoHallName(nextOrder - 1, unit.unit_name),
    };
  };

  const timelineOfFlock = (flockId) =>
    timelines.byFlock.get(Number(flockId)) || null;
  const timelineOfPlacement = (placementId) =>
    timelines.byPlacement.get(Number(placementId)) || null;

  return {
    units: units.map((row) => ({
      id: Number(row.id),
      unit_name: row.unit_name,
      hall_count: Number(row.hall_count) || 0,
      is_active: Boolean(row.is_active),
      address: row.address || null,
      capacity: numberOrNull(row.capacity),
      manager_name: row.manager_name || null,
      manager_phone: row.manager_phone || null,
      longitude: numberOrNull(row.longitude),
      latitude: numberOrNull(row.latitude),
      // ✅ ۱۴.۲ — پیش‌نمایش بستهٔ «ثبت سالن» (نام/شماره از سرور)
      ...nextHallOf(row),
      // ✅ ۱۴.۲ — خلاصهٔ وضعیت گله‌های همین واحد (آلارم ۱۰ هفته)
      flock_summary: flockTimeline.summarizeUnitTimelines(
        timelines.byUnit.get(Number(row.id)) || [],
      ),
    })),
    halls: halls.map((row) => ({
      id: Number(row.id),
      unit_id: row.unit_id == null ? null : Number(row.unit_id),
      hall_name: row.hall_name,
      hall_number: row.hall_number || null,
      hall_order: Number(row.hall_order) || 0,
      is_active: Boolean(row.is_active),
      nominal_capacity: numberOrNull(row.nominal_capacity),
      altitude_above_sea: numberOrNull(row.altitude_above_sea),
      hall_type_id: numberOrNull(row.hall_type_id),
      construction_year: numberOrNull(row.construction_year),
      operator_name: row.operator_name || null,
      has_physical: physicalSet.has(Number(row.id)),
      has_system: systemSet.has(Number(row.id)),
      has_water_feed: waterFeedSet.has(Number(row.id)),
      has_hygiene: hygieneSet.has(Number(row.id)),
      // ✅ ثبت‌شده بودن یعنی «همهٔ چهار بخش» — برای نشانگر فشردهٔ لیست‌ها
      details_count:
        (physicalSet.has(Number(row.id)) ? 1 : 0) +
        (systemSet.has(Number(row.id)) ? 1 : 0) +
        (waterFeedSet.has(Number(row.id)) ? 1 : 0) +
        (hygieneSet.has(Number(row.id)) ? 1 : 0),
      // ✅ پنل «ضدعفونی دوره»: آخرین وضعیت ثبت‌شدهٔ همین سالن (یا null)
      hygiene: hygieneByHall.get(Number(row.id)) || null,
    })),
    flocks: flocks.map((row) => {
      const timeline = timelineOfFlock(row.id);
      return {
        id: Number(row.id),
        unit_id: row.unit_id == null ? null : Number(row.unit_id),
        flock_number: row.flock_number,
        placement_date: row.placement_date || null,
        status: row.status || null,
        ended_at: row.ended_at || null,
        // ✅ ۱۴.۶ — توضیح گله (فرم ویرایش)
        notes: row.notes || null,
        // ✅ ۱۴.۲ — تقویم گله (همان خروجی سرور برای خط زمانی/آلارم)
        ...(timeline || {}),
      };
    }),
    // ✅ ۱۳.۱۶: دیکشنری‌ها همان خروجی فهرست مشترک (بدون بازسازی این‌جا)
    dictionaries,
    // ✅ ۱۴.۳ — سقف نمایش هفته‌ها (یک عدد مشترک با سرور/کلاینت/تست)
    flock_limits: { max_weeks: flockTimeline.PORTAL_MAX_WEEKS },
    // ✅ ۱۳.۱۴: دوره‌های خودم (پیش‌پرکردن فرم هفته/ویرایش دوره)
    placements: placements.map((row) => {
      const timeline = timelineOfPlacement(row.id);
      return {
        id: Number(row.id),
        flock_id: row.flock_id == null ? null : Number(row.flock_id),
        unit_id: row.unit_id == null ? null : Number(row.unit_id),
        hall_id: row.hall_id == null ? null : Number(row.hall_id),
        placement_date: row.placement_date || null,
        flock_number: row.flock_number == null ? null : Number(row.flock_number),
        total_chicks_count: numberOrNull(row.total_chicks_count),
        is_active: Boolean(row.is_active),
        // ✅ ۱۴.۲ — تقویم گله (همان خروجی سرور برای خط زمانی/آلارم)
        ...(timeline || {}),
      };
    }),
  };
};

// ============================================
// ۱۰) جزئیات یک سالن (پیش‌پرکردن فرم ویرایش)  — ✅ ۱۳.۱۳
// ------------------------------------------------------------
//  🔒 مالکیت در همان کوئری سنجیده می‌شود (`customer_id`)؛ ردیف غیرخودی
//  ۴۰۴ می‌گیرد تا وجودش لو نرود و `customer_id` هرگز پارامتر نمی‌شود.
// ============================================
const plainRow = (row) =>
  row && typeof row.get === "function" ? row.get({ plain: true }) : row || null;

const hallDetailsFor = async ({ customerId, hallId }) => {
  const hall = await Hall.findOne({
    where: { id: hallId, customer_id: customerId },
    attributes: [
      "id",
      "unit_id",
      "hall_name",
      "hall_number",
      "nominal_capacity",
      "altitude_above_sea",
      "hall_type_id",
      "construction_year",
      "operator_name",
      "is_active",
    ],
  });
  if (!hall) throw serviceError("hall_not_found", 404);

  const [physical, system, waterFeed, hygiene] = await Promise.all([
    HallPhysicalInfo.findOne({ where: { hall_id: hall.id } }),
    HallSystem.findOne({
      where: { hall_id: hall.id },
      include: [
        {
          model: HallSystemItem,
          attributes: hallDetailsWrite.SYSTEM_ITEM_ATTRIBUTES,
          required: false,
        },
      ],
    }),
    HallWaterFeed.findOne({ where: { hall_id: hall.id } }),
    HallHygiene.findOne({ where: { hall_id: hall.id } }),
  ]);

  const hallPlain = plainRow(hall);

  return {
    hall: {
      ...hallPlain,
      id: Number(hallPlain.id),
      unit_id: hallPlain.unit_id == null ? null : Number(hallPlain.unit_id),
    },
    details: {
      physical: plainRow(physical),
      system: plainRow(system),
      water_feed: plainRow(waterFeed),
      hygiene: plainRow(hygiene),
    },
    flags: {
      has_physical: Boolean(physical),
      has_system: Boolean(system),
      has_water_feed: Boolean(waterFeed),
      has_hygiene: Boolean(hygiene),
    },
  };
};

// ============================================
// ۱۱) جزئیات یک دوره (پیش‌پرکردن فرم هفته/ویرایش)  — ✅ ۱۳.۱۴
// ------------------------------------------------------------
//  🔒 مالکیت در همان کوئری (`customer_id`)؛ دورهٔ غیرخودی ⇒ ۴۰۴.
// ============================================
const placementDetailsFor = async ({ customerId, placementId }) => {
  const placement = await ChickPlacement.findOne({
    where: { id: placementId, customer_id: customerId },
    attributes: [
      "id",
      "unit_id",
      "hall_id",
      "placement_date",
      "flock_number",
      "chick_source_id",
      "breed_id",
      "chick_age_on_arrival",
      "avg_initial_weight",
      "total_chicks_count",
      "placement_density",
      "is_active",
    ],
  });
  if (!placement) throw serviceError("placement_not_found", 404);

  const weeklies = await WeeklyManagement.findAll({
    where: { chick_placement_id: placement.id },
    attributes: [
      "id",
      "week_number",
      "week_start_date",
      "week_end_date",
      "flock_age_days",
      "weekly_mortality",
      "weekly_weight",
      "is_active",
    ],
    order: [["week_number", "ASC"]],
  });

  const placementPlain = plainRow(placement);

  return {
    placement: {
      ...placementPlain,
      id: Number(placementPlain.id),
      unit_id:
        placementPlain.unit_id == null ? null : Number(placementPlain.unit_id),
      hall_id:
        placementPlain.hall_id == null ? null : Number(placementPlain.hall_id),
    },
    weeklies: weeklies.map((row) => {
      const plain = plainRow(row);
      return { ...plain, id: Number(plain.id) };
    }),
  };
};

// ============================================
// ۱۲) جزئیات یک هفتهٔ خودم (پیش‌پرکردن فرم ویرایش)  — ✅ ۱۳.۱۵
// ------------------------------------------------------------
//  چرا لازم شد؟
//   `placementDetailsFor` عمداً فقط ستون‌های سبک هفته را برمی‌گرداند
//   (فهرست هفته‌ها برای انتخاب). فرم «ویرایش هفته» به اعداد دان/خاموشی/
//   توضیحات و **پنج آرایهٔ شناسه** نیاز دارد؛ بدون این مسیر، مشتری باید
//   همهٔ مقادیر را دستی دوباره وارد کند (و `validateWeeklyData` هم
//   شمارهٔ هفته/تاریخ‌ها/تلفات/وزن را اجباری می‌داند).
//
//  🔒 مالکیت در همان کوئری (`customer_id`) سنجیده می‌شود ⇒ هفتهٔ
//  غیرخودی ۴۰۴ می‌گیرد و `customer_id` هرگز پارامتر نمی‌شود.
//  ✅ خواندن و شکل‌دهی از `services/farm/weeklyWrite` می‌آید
//  (`loadWeeklyRecord`/`formatWeeklyRecord`) — نسخهٔ دوم ساخته نشد.
// ============================================
const weeklyDetailsFor = async ({ customerId, weeklyId }) => {
  const row = await WeeklyManagement.findOne({
    where: { id: weeklyId, customer_id: customerId },
    include: weeklyWrite.WEEKLY_ITEM_GROUPS.map((group) => ({
      model: group.model,
      as: group.alias,
      attributes: [group.foreignKey],
    })),
  });
  if (!row) throw serviceError("weekly_not_found", 404);

  const record = weeklyWrite.formatWeeklyRecord(row);

  return {
    weekly: {
      ...record,
      id: Number(record.id),
      chick_placement_id:
        record.chick_placement_id == null
          ? null
          : Number(record.chick_placement_id),
    },
  };
};

// ============================================
// ۱۳) «زمینهٔ درخواست» برای کارشناس — ✅ ۱۳.۱۶
// ------------------------------------------------------------
//  مسئله: مودال بازبینی `hall_id: 12` نشان می‌داد و کارشناس نمی‌دانست
//  کدام سالن/دوره/هفته تغییر می‌کند (تأیید روی ردیف اشتباه).
//  اکنون نام کوتاه همان ردیف‌ها هم می‌آید.
//
//  🔒 قواعد:
//   ۱) فقط ردیف‌هایی که شناسه‌شان در payload **همین درخواست** است.
//   ۲) اسکوپ با `customer_id` همان درخواست است، نه ورودی کلاینت
//      (شناسهٔ مشتری هرگز پارامتر این تابع نیست).
//   ۳) فقط برچسب کوتاه: نام واحد/سالن، تاریخ دوره، شمارهٔ گله/هفته —
//      بدون تلفن، کد ملی، آدرس یا هر دادهٔ شخصی.
//   ۴) فقط خواندن؛ هیچ نوشتنی در این مسیر نیست.
// ============================================
const idsOfPayload = (payload, keys) => [
  ...new Set(
    keys
      .map((key) => Number(payload && payload[key]))
      .filter((id) => Number.isInteger(id) && id > 0),
  ),
];

const contextForRequest = async (row) => {
  const context = {
    units: {},
    halls: {},
    placements: {},
    weeklies: {},
    flocks: {},
  };

  const customerId = Number(row && row.customer_id);
  if (!Number.isInteger(customerId) || customerId <= 0) return context;

  const payload = (row && row.payload) || {};
  const unitIds = idsOfPayload(payload, ["unit_id"]);
  const hallIds = idsOfPayload(payload, ["hall_id"]);
  const placementIds = idsOfPayload(payload, ["placement_id", "chick_placement_id"]);
  const weeklyIds = idsOfPayload(payload, ["weekly_id"]);
  const flockIds = idsOfPayload(payload, ["flock_id"]);

  const [units, halls, placements, weeklies, flocks] = await Promise.all([
    unitIds.length
      ? Unit.findAll({
          where: {
            id: { [Op.in]: unitIds },
            customer_personal_information_id: customerId,
          },
          attributes: ["id", "unit_name"],
        })
      : [],
    hallIds.length
      ? Hall.findAll({
          where: { id: { [Op.in]: hallIds }, customer_id: customerId },
          attributes: ["id", "hall_name", "hall_number"],
        })
      : [],
    placementIds.length
      ? ChickPlacement.findAll({
          where: { id: { [Op.in]: placementIds }, customer_id: customerId },
          attributes: ["id", "placement_date", "flock_number"],
        })
      : [],
    weeklyIds.length
      ? WeeklyManagement.findAll({
          where: { id: { [Op.in]: weeklyIds }, customer_id: customerId },
          attributes: ["id", "week_number"],
        })
      : [],
    flockIds.length
      ? Flock.findAll({
          where: { id: { [Op.in]: flockIds }, customer_id: customerId },
          attributes: ["id", "flock_number"],
        })
      : [],
  ]);

  units.forEach((item) => {
    context.units[Number(item.id)] = item.unit_name || `واحد ${item.id}`;
  });
  halls.forEach((item) => {
    context.halls[Number(item.id)] = item.hall_name || `سالن ${item.id}`;
  });
  placements.forEach((item) => {
    context.placements[Number(item.id)] = placementLabel(item);
  });
  weeklies.forEach((item) => {
    context.weeklies[Number(item.id)] = `هفتهٔ ${item.week_number}`;
  });
  flocks.forEach((item) => {
    context.flocks[Number(item.id)] = `گلهٔ ${item.flock_number}`;
  });

  return context;
};

// ============================================
// ۱۴) «لاگ ثبت مشتریان» برای کارشناس/مدیر — ✅ ۱۴.۲
// ------------------------------------------------------------
//  چرا این تابع؟
//   از ۱۴.۲ هیچ درخواستی در صف نمی‌ماند؛ کارشناس باید ببیند «هر
//   مشتری برای هر گله/هفته چه ثبت کرده است». این تابع همان ردیف‌های
//   portal_requests را به‌صورت لاگ برمی‌گرداند.
//
//  🔒 قواعد:
//   ۱) این تابع اسکوپ مشتری ندارد؛ فقط با کلید مجوز
//      portal.requests.logs از روتر کارکنان صدا زده می‌شود.
//   ۲) نام مشتری و زمینهٔ ردیف‌ها (واحد/سالن/دوره/هفته) **گروهی**
//      گرفته می‌شود (چند کوئری برای هر صفحه، نه N+1).
//   ۳) هیچ دادهٔ شخصی‌ای جز نام/کد پرونده/نام واحد برنمی‌گردد.
// ============================================
const BATCH_ID_KEYS = {
  units: ["unit_id"],
  halls: ["hall_id"],
  placements: ["placement_id", "chick_placement_id"],
  weeklies: ["weekly_id"],
  flocks: ["flock_id"],
};

const collectIds = (rows, keys) => [
  ...new Set(
    rows
      .flatMap((row) => idsOfPayload((row && row.payload) || {}, keys))
      .filter((id) => Number.isInteger(id) && id > 0),
  ),
];

// زمینهٔ نام‌دار برای یک صفحه از لاگ‌ها (تعداد کوئری مستقل از تعداد ردیف)
const batchContextFor = async (rows = []) => {
  const list = Array.isArray(rows) ? rows : [];
  const unitIds = collectIds(list, BATCH_ID_KEYS.units);
  const hallIds = collectIds(list, BATCH_ID_KEYS.halls);
  const placementIds = collectIds(list, BATCH_ID_KEYS.placements);
  const weeklyIds = collectIds(list, BATCH_ID_KEYS.weeklies);
  const flockIds = collectIds(list, BATCH_ID_KEYS.flocks);

  // 🔒 هم‌اسکوپ با پروندهٔ همان ردیف‌ها (اتحاد customer_id های همین صفحه)
  const customerIds = [
    ...new Set(
      list
        .map((row) => Number(row && row.customer_id))
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  ];
  const scope = { [Op.in]: customerIds.length ? customerIds : [-1] };

  const [units, halls, placements, weeklies, flocks] = await Promise.all([
    unitIds.length
      ? Unit.findAll({
          where: { id: { [Op.in]: unitIds }, customer_personal_information_id: scope },
          attributes: ["id", "unit_name"],
          raw: true,
        })
      : [],
    hallIds.length
      ? Hall.findAll({
          where: { id: { [Op.in]: hallIds }, customer_id: scope },
          attributes: ["id", "hall_name", "hall_number"],
          raw: true,
        })
      : [],
    placementIds.length
      ? ChickPlacement.findAll({
          where: { id: { [Op.in]: placementIds }, customer_id: scope },
          attributes: ["id", "placement_date", "flock_number"],
          raw: true,
        })
      : [],
    weeklyIds.length
      ? WeeklyManagement.findAll({
          where: { id: { [Op.in]: weeklyIds }, customer_id: scope },
          attributes: ["id", "week_number"],
          raw: true,
        })
      : [],
    flockIds.length
      ? Flock.findAll({
          where: { id: { [Op.in]: flockIds }, customer_id: scope },
          attributes: ["id", "flock_number"],
          raw: true,
        })
      : [],
  ]);

  const unitMap = new Map(units.map((item) => [Number(item.id), item.unit_name]));
  const hallMap = new Map(halls.map((item) => [Number(item.id), item.hall_name]));
  const placementMap = new Map(
    placements.map((item) => [Number(item.id), placementLabel(item)]),
  );
  const weeklyMap = new Map(
    weeklies.map((item) => [Number(item.id), `هفتهٔ ${item.week_number}`]),
  );
  const flockMap = new Map(
    flocks.map((item) => [Number(item.id), `گلهٔ ${item.flock_number}`]),
  );

  const contextOfRow = (row) => {
    const payload = (row && row.payload) || {};
    const pick = (map, keys) =>
      idsOfPayload(payload, keys)
        .map((id) => map.get(id))
        .filter(Boolean);
    return {
      units: pick(unitMap, BATCH_ID_KEYS.units),
      halls: pick(hallMap, BATCH_ID_KEYS.halls),
      placements: pick(placementMap, BATCH_ID_KEYS.placements),
      weeklies: pick(weeklyMap, BATCH_ID_KEYS.weeklies),
      flocks: pick(flockMap, BATCH_ID_KEYS.flocks),
    };
  };

  return { contextOfRow };
};

// فیلتر بازهٔ تاریخ (ISO) — فقط اگر معتبر باشد اعمال می‌شود
const dateRangeWhere = (from, to) => {
  const start = String(from || "").slice(0, 10);
  const end = String(to || "").slice(0, 10);
  const isValid = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value);
  const range = {};
  if (isValid(start)) range[Op.gte] = `${start} 00:00:00`;
  if (isValid(end)) range[Op.lte] = `${end} 23:59:59`;
  return Object.keys(range).length ? range : null;
};

// فهرست لاگ ثبت مشتریان (فیلتر: مشتری/نوع/خودکار/بازه/جست‌وجو)
const listLogs = async ({
  customerId = null,
  type = null,
  autoApplied = null,
  search = "",
  from = null,
  to = null,
  limit = 20,
  offset = 0,
} = {}) => {
  const where = {};
  if (type) where.request_type = type;
  if (autoApplied === true) where.auto_applied = true;
  if (autoApplied === false) where.auto_applied = false;

  const numericCustomer = Number(customerId);
  const term = String(search || "").trim();
  if (Number.isInteger(numericCustomer) && numericCustomer > 0) {
    where.customer_id = numericCustomer;
  } else if (term) {
    if (/^[0-9]+$/.test(term)) {
      where.customer_id = Number(term);
    } else {
      const customers = await CustomerPersonalInfo.findAll({
        where: {
          [Op.or]: [
            { full_name: { [Op.iLike]: `%${term}%` } },
            { customer_code: { [Op.iLike]: `%${term}%` } },
            { farm_name: { [Op.iLike]: `%${term}%` } },
          ],
        },
        attributes: ["id"],
        limit: 50,
        raw: true,
      });
      const ids = customers.map((row) => Number(row.id)).filter(Boolean);
      where.customer_id = ids.length ? { [Op.in]: ids } : -1;
    }
  }

  const range = dateRangeWhere(from, to);
  if (range) where.created_at = range;

  const { rows, count } = await PortalRequest.findAndCountAll({
    where,
    order: [
      ["created_at", "DESC"],
      ["id", "DESC"],
    ],
    limit,
    offset,
  });

  const list = Array.isArray(rows) ? rows : [];
  const { contextOfRow } = await batchContextFor(list);

  // نام مشتری برای همان صفحه (یک کوئری)
  const customerIds = [
    ...new Set(
      list
        .map((row) => Number(row && row.customer_id))
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  ];
  const customers = customerIds.length
    ? await CustomerPersonalInfo.findAll({
        where: { id: { [Op.in]: customerIds } },
        attributes: ["id", "full_name", "customer_code", "farm_name"],
        raw: true,
      })
    : [];
  const customerMap = new Map(
    customers.map((row) => [
      Number(row.id),
      {
        id: Number(row.id),
        full_name: row.full_name || null,
        customer_code: row.customer_code || null,
        farm_name: row.farm_name || null,
      },
    ]),
  );

  return {
    items: list.map((row) => ({
      ...adminRequestView(row),
      customer: customerMap.get(Number(row.customer_id)) || null,
      context: contextOfRow(row),
    })),
    count: Number(count) || 0,
  };
};

module.exports = {
  approveRequest,
  cancelMyRequest,
  countsOf,
  createRequest,
  getRequest,
  hallDetailsFor,
  placementDetailsFor,
  // ✅ ۱۳.۱۵: جزئیات یک هفته (پیش‌پرکردن فرم ویرایش)
  weeklyDetailsFor,
  listMyRequests,
  listQueue,
  // ✅ ۱۴.۲ — لاگ ثبت مشتریان (جایگزین صف تأیید برای کارشناس/مدیر)
  listLogs,
  optionsFor,
  pendingCountOf,
  pendingQueueCount,
  rejectRequest,
  // ✅ ۱۳.۱۶: نمایش نامدار payload در صف کارشناس
  contextForRequest,
  staffDictionariesFor,
};
