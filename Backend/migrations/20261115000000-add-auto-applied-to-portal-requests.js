"use strict";

// ============================================================
//  ستون «ثبت خودکار» روی portal_requests — موج ۱۴.۲
// ------------------------------------------------------------
//  چه چیزی اضافه می‌شود؟
//    • auto_applied : آیا این ثبت **بدون بازبینی کارشناس** در جداول
//      اصلی اعمال شد؟ (reviewed_by در این حالت NULL است)
// ------------------------------------------------------------
//  چرا لازم است؟
//    • از موج ۱۴.۲ نوشتن‌های پورتال بی‌درنگ اعمال می‌شوند و جدول
//      portal_requests نقش «سند ثبت + لاگ کارشناس» را دارد.
//      بدون این ستون، «ثبت خودکار» از «تأیید دستیِ یک کارشناسِ
//      حذف‌شده» (reviewed_by = NULL) قابل تفکیک نیست.
//    • ردیف‌های قدیمی (صف تأیید ۱۳.۱۱ تا ۱۴.۰) پیش‌فرض false
//      می‌مانند ⇒ تاریخچه بی‌تغییر و سازگار است.
// ------------------------------------------------------------
//  idempotent است: اگر ستون موجود باشد کاری نمی‌کند.
//  اجرا:   npm run db:migrate     سپس  npm run db:verify
//  برگشت:  npm run db:rollback
//  ⛔ هرگز sequelize.sync نزن — رجوع: Backend/migrations/README.md
// ============================================================

const TABLE = "portal_requests";

const COLUMNS = [
  {
    name: "auto_applied",
    definition: (Sequelize) => ({
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      comment:
        "آیا این ثبت بدون بازبینی کارشناس (بی‌درنگ) اعمال شد؟ (reviewed_by در این حالت NULL است)",
    }),
  },
];

const columnNames = async (queryInterface) => {
  try {
    const description = await queryInterface.describeTable(TABLE);
    return Object.keys(description || {});
  } catch {
    // جدول هنوز ساخته نشده است (مایگریشن ۱۳.۱۱ اجرا نشده) ⇒ کاری برای انجام نیست
    return [];
  }
};

module.exports = {
  async up(queryInterface, Sequelize) {
    const columns = await columnNames(queryInterface);
    if (columns.length === 0) return;

    for (const column of COLUMNS) {
      if (columns.includes(column.name)) continue;
      await queryInterface.addColumn(TABLE, column.name, column.definition(Sequelize));
    }
  },

  async down(queryInterface) {
    const columns = await columnNames(queryInterface);
    for (const column of [...COLUMNS].reverse()) {
      if (!columns.includes(column.name)) continue;
      await queryInterface.removeColumn(TABLE, column.name);
    }
  },
};
