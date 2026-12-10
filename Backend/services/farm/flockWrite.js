// ============================================================
// services/farm/flockWrite.js
// نوشتن «گله» (گروه دوره‌های یک واحد) — موج ۱۴.۶
// ------------------------------------------------------------
//  چرا فایل تازه؟
//   پورتال مشتری از این پس می‌تواند «گله» را ویرایش یا حذف کند.
//   حذف گله یعنی حذف **همهٔ دوره‌های** آن (همهٔ سالن‌ها) همراه سوابق
//   وابسته؛ ترتیب حذف باید با FKهای دیتابیس هم‌خوان باشد، وگرنه تراکنش
//   با خطای قید می‌شکند. `placementWrite.deleteFlockGroup` قدیمی فقط
//   دوره‌ها و ردیف گله را حذف می‌کرد و هفته‌ها/پایان دوره/آزمون کشتار/
//   نشان‌ها را جا می‌گذاشت ⇒ آن تابع دست‌نخورده می‌ماند (مصرف‌کنندهٔ
//   کارشناس) و این نسخهٔ امن فقط از پورتال صدا زده می‌شود.
//
//  🔒 قواعد:
//   ۱) مالکیت ردیف در لایهٔ بالاتر (پورتال) سنجیده می‌شود؛ این فایل
//      فقط «نوشتن اتمیک» است.
//   ۲) همهٔ حذف‌ها در **یک تراکنش** و به ترتیب فرزند → والد.
//   ۳) تغییر `placement_date` فقط وقتی مجاز است که هیچ هفته‌ای برای آن
//      گله ثبت نشده باشد (وگرنه تاریخ‌های ذخیره‌شدهٔ هفته‌ها ناهمخوان
//      می‌شوند).
//   ۴) `flock_number` یکتا به ازای (مشتری، واحد) است؛ خطای قید به پیام
//      فارسی نگاشت می‌شود.
// ============================================================
"use strict";

const { Op } = require("sequelize");
const Flock = require("../../models/Flock");
const ChickPlacement = require("../../models/ChickPlacement");
const WeeklyManagement = require("../../models/WeeklyManagement");
const WeeklyDisease = require("../../models/WeeklyDisease");
const WeeklyVaccine = require("../../models/WeeklyVaccine");
const WeeklyMedicine = require("../../models/WeeklyMedicine");
const WeeklyFeed = require("../../models/WeeklyFeed");
const WeeklySuggestion = require("../../models/WeeklySuggestion");
const FlockCompletion = require("../../models/FlockCompletion");
const FlockCompletionHall = require("../../models/FlockCompletionHall");
const CropTest = require("../../models/CropTest");
const Bookmark = require("../../models/Bookmark");
const { fail, throwIfUnique } = require("./writeErrors");
const { runInTransaction } = require("./transaction");

// خطای ساختاریافته با کد (لایهٔ پورتال آن را به HTTP نگاشت می‌کند)
const flockError = (code, message, status = 400) => {
  const error = new Error(message);
  error.code = code;
  error.status = status;
  return error;
};

// شناسهٔ همهٔ دوره‌های یک گله
const placementIdsOf = async (flockId, transaction = null) => {
  const rows = await ChickPlacement.findAll({
    where: { flock_id: flockId },
    attributes: ["id"],
    transaction,
  });
  return rows.map((row) => Number(row.id)).filter((id) => Number.isInteger(id));
};

// تعداد هفته‌های ثبت‌شدهٔ یک گله (روی همهٔ دوره‌هایش)
const weeksCountOf = async (flockId, transaction = null) => {
  const ids = await placementIdsOf(flockId, transaction);
  if (!ids.length) return 0;
  return WeeklyManagement.count({
    where: { chick_placement_id: { [Op.in]: ids } },
    transaction,
  });
};

// ============================================
// حذف کل گله (همهٔ دوره‌ها + سوابق وابسته)
// ------------------------------------------------------------
//  خروجی: { flock, removedPlacements, removedWeeks, removedCompletions }
// ============================================
const deleteFlockGroup = async (
  flockId,
  { transaction: existingTransaction = null } = {},
) =>
  runInTransaction(async (transaction) => {
    const flock = await Flock.findByPk(flockId, { transaction });
    if (!flock) fail("گله یافت نشد", 404);

    const placementIds = await placementIdsOf(flock.id, transaction);

    // ۱) اطلاعات هفتگی: فرزندان → مدیریت
    let removedWeeks = 0;
    if (placementIds.length) {
      const weeklyRows = await WeeklyManagement.findAll({
        where: { chick_placement_id: { [Op.in]: placementIds } },
        attributes: ["id"],
        transaction,
      });
      const weeklyIds = weeklyRows
        .map((row) => Number(row.id))
        .filter((id) => Number.isInteger(id));
      removedWeeks = weeklyIds.length;

      if (weeklyIds.length) {
        await WeeklyDisease.destroy({
          where: { weekly_management_id: { [Op.in]: weeklyIds } },
          transaction,
        });
        await WeeklyVaccine.destroy({
          where: { weekly_management_id: { [Op.in]: weeklyIds } },
          transaction,
        });
        await WeeklyMedicine.destroy({
          where: { weekly_management_id: { [Op.in]: weeklyIds } },
          transaction,
        });
        await WeeklyFeed.destroy({
          where: { weekly_management_id: { [Op.in]: weeklyIds } },
          transaction,
        });
        await WeeklySuggestion.destroy({
          where: { weekly_management_id: { [Op.in]: weeklyIds } },
          transaction,
        });
        await WeeklyManagement.destroy({
          where: { id: { [Op.in]: weeklyIds } },
          transaction,
        });
      }
    }

    // ۲) پایان دوره: ریز سالن‌ها → رکورد پایان دوره
    const completionWhere = placementIds.length
      ? {
          [Op.or]: [
            { flock_id: flock.id },
            { chick_placement_id: { [Op.in]: placementIds } },
          ],
        }
      : { flock_id: flock.id };

    const completions = await FlockCompletion.findAll({
      where: completionWhere,
      attributes: ["id"],
      transaction,
    });
    const completionIds = completions
      .map((row) => Number(row.id))
      .filter((id) => Number.isInteger(id));

    if (completionIds.length) {
      await FlockCompletionHall.destroy({
        where: { flock_completion_id: { [Op.in]: completionIds } },
        transaction,
      });
      await FlockCompletion.destroy({
        where: { id: { [Op.in]: completionIds } },
        transaction,
      });
    }

    // ۳) آزمون کشتار و نشان‌ها (وابسته به دوره/گله)
    if (placementIds.length) {
      await CropTest.destroy({
        where: { chick_placement_id: { [Op.in]: placementIds } },
        transaction,
      });
    }
    await Bookmark.destroy({ where: { flock_id: flock.id }, transaction });

    // ۴) دوره‌ها → خود گله
    if (placementIds.length) {
      await ChickPlacement.destroy({
        where: { id: { [Op.in]: placementIds } },
        transaction,
      });
    }
    await flock.destroy({ transaction });

    return {
      flock,
      removedPlacements: placementIds.length,
      removedWeeks,
      removedCompletions: completionIds.length,
    };
  }, existingTransaction);

// ============================================
// ویرایش گله (شماره / تاریخ جوجه‌ریزی / توضیح)
// ------------------------------------------------------------
//  خروجی: { flock, renamedPlacements }
//  ⚠️ تغییر تاریخ فقط بدون هفتهٔ ثبت‌شده مجاز است (`flock_has_weeks`).
// ============================================
const updateFlockGroup = async (
  flockId,
  body = {},
  { transaction: existingTransaction = null } = {},
) =>
  runInTransaction(async (transaction) => {
    const flock = await Flock.findByPk(flockId, { transaction });
    if (!flock) fail("گله یافت نشد", 404);

    const updateData = {};

    // شمارهٔ گله (یکتا به ازای مشتری + واحد)
    if (body.flock_number !== undefined && body.flock_number !== null) {
      const number = Number(body.flock_number);
      if (!Number.isInteger(number) || number < 1) {
        throw flockError("validation_failed", "شمارهٔ گله باید عددی مثبت باشد", 400);
      }
      if (number !== Number(flock.flock_number)) {
        const duplicate = await Flock.findOne({
          where: {
            customer_id: flock.customer_id,
            unit_id: flock.unit_id,
            flock_number: number,
            id: { [Op.ne]: flock.id },
          },
          transaction,
        });
        if (duplicate) {
          throw flockError(
            "flock_number_taken",
            "گله‌ای با این شماره در این واحد وجود دارد",
            409,
          );
        }
      }
      updateData.flock_number = number;
    }

    // تاریخ جوجه‌ریزی (فقط وقتی هیچ هفته‌ای ثبت نشده)
    let placementDate = null;
    const rawDate = String(body.placement_date || "").trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      if (rawDate !== String(flock.placement_date || "").slice(0, 10)) {
        const weeks = await weeksCountOf(flock.id, transaction);
        if (weeks > 0) {
          throw flockError(
            "flock_has_weeks",
            "برای این گله هفته ثبت شده است؛ تاریخ جوجه‌ریزی قابل تغییر نیست",
            409,
          );
        }
        placementDate = rawDate;
        updateData.placement_date = rawDate;
      }
    } else if (body.placement_date !== undefined && String(body.placement_date).trim()) {
      throw flockError("validation_failed", "تاریخ جوجه‌ریزی معتبر نیست", 400);
    }

    // توضیح گله
    if (body.notes !== undefined) {
      const notes = String(body.notes || "").trim();
      updateData.notes = notes ? notes.slice(0, 300) : null;
    }

    if (!Object.keys(updateData).length) {
      throw flockError(
        "nothing_to_change",
        "هیچ تغییری برای ثبت ارسال نشده است",
        400,
      );
    }

    try {
      await flock.update(updateData, { transaction });
    } catch (error) {
      throwIfUnique(error, "گله‌ای با این شماره در این واحد وجود دارد", 409);
      throw error;
    }

    // همگام‌سازی دوره‌های همان گله (برچسب‌ها و تقویم هفته‌ها)
    const placementPatch = {};
    if (updateData.flock_number !== undefined) {
      placementPatch.flock_number = updateData.flock_number;
    }
    if (placementDate) placementPatch.placement_date = placementDate;

    let renamedPlacements = 0;
    if (Object.keys(placementPatch).length) {
      const [affected] = await ChickPlacement.update(placementPatch, {
        where: { flock_id: flock.id },
        transaction,
      });
      renamedPlacements = Number(affected) || 0;
    }

    return { flock, renamedPlacements };
  }, existingTransaction);

module.exports = {
  deleteFlockGroup,
  updateFlockGroup,
};
