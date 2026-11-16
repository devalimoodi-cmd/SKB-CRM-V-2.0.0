"use strict";

// ============================================================
//  جدول «محتوای پورتال» (site_contents) — فاز ۱۴.۰
// ------------------------------------------------------------
//  چه چیزی می‌سازد؟
//    یک ردیف برای هر «سند محتوا»ی قابل ویرایش از پنل ادمین:
//      global.branding · global.header · global.footer
//      page.login · page.register · page.about · page.contact · page.help
//
//  🔑 چرا جدول key/value و نه ستون‌های ثابت؟
//    • فهرست فیلدهای هر سند در config/siteContentDefaults.js نگه داشته
//      می‌شود؛ افزودن یک فیلد جدید در آینده **بدون مایگریشن** ممکن است.
//    • هر سند یک JSONB است ⇒ خواندن کل پورتال با یک کوئری.
//
//  🔒 اصول امنیتی رعایت‌شده در ساختار:
//   • `key` یکتاست (unique index) ⇒ هیچ‌گاه دو سند هم‌نام ذخیره نمی‌شود.
//   • `value` فقط پس از اعتبارسنجی سرویس ذخیره می‌شود؛ این‌جا فقط
//     JSONB است تا شکل داده محدود نماند.
//   • `is_active=false` یعنی «همان پیش‌فرض کد» — نه حذف ردیف؛ پس
//     تاریخچهٔ ویرایش (`updated_by`/`updated_at`) باقی می‌ماند.
//   • `updated_by` بدون FOREIGN KEY (هم‌الگو با registration_requests)
//     تا سابقه پس از حذف کاربر باقی بماند.
//   • `schema_version` برای مهاجرت شکل داده در آینده (پیش‌فرض ۱).
//
//  ⚠️ در این مایگریشن هیچ ردیفی seed نمی‌شود: نبودِ ردیف ⇒ پیش‌فرضِ کد.
//     (اجرای دوباره هیچ داده‌ای را بازنویسی نمی‌کند.)
// ------------------------------------------------------------
//  idempotent است: اگر جدول/ایندکس موجود باشد کاری نمی‌کند.
//  اجرا:   npm run db:migrate     سپس  npm run db:verify
//  برگشت:  npm run db:rollback
//  ⛔ هرگز sequelize.sync نزن — رجوع: Backend/migrations/README.md
// ============================================================

const TABLE = "site_contents";

const INDEXES = [
  {
    name: "site_contents_key_unique",
    sql: `("key")`,
    unique: true,
    comment: "یک سند برای هر کلید (پایهٔ UPSERT)",
  },
  {
    name: "site_contents_page",
    sql: `("page")`,
    comment: "خواندن همهٔ سندهای یک صفحه (global / login / …)",
  },
];

const tableNames = async (queryInterface) => {
  const tables = await queryInterface.showAllTables();
  return tables.map((t) => (typeof t === "string" ? t : t.tableName));
};

const indexNames = async (queryInterface, table) => {
  try {
    const indexes = await queryInterface.showIndex(table);
    return (indexes || []).map((index) => index.name);
  } catch {
    return [];
  }
};

module.exports = {
  async up(queryInterface, Sequelize) {
    const existing = await tableNames(queryInterface);

    if (!existing.includes(TABLE)) {
      await queryInterface.createTable(TABLE, {
        id: {
          type: Sequelize.INTEGER,
          primaryKey: true,
          autoIncrement: true,
          allowNull: false,
        },
        key: {
          type: Sequelize.STRING(80),
          allowNull: false,
          comment: "شناسهٔ سند: global.branding | page.login | …",
        },
        page: {
          type: Sequelize.STRING(30),
          allowNull: false,
          comment: "صفحهٔ مالک سند: global | login | register | about | contact | help",
        },
        value: {
          type: Sequelize.JSONB,
          allowNull: false,
          defaultValue: {},
          comment: "سند اعتبارسنجی‌شده (فیلدها در config/siteContentDefaults)",
        },
        is_active: {
          type: Sequelize.BOOLEAN,
          allowNull: false,
          defaultValue: false,
          comment: "false ⇒ همان پیش‌فرض کد (ردیف حذف نمی‌شود)",
        },
        schema_version: {
          type: Sequelize.INTEGER,
          allowNull: false,
          defaultValue: 1,
          comment: "نسخهٔ شکل داده — برای مهاجرت آیندهٔ ساختار سند",
        },
        updated_by: {
          type: Sequelize.INTEGER,
          allowNull: true,
          comment: "آخرین ویرایش‌کننده (بدون FK — سابقه می‌ماند)",
        },
        created_at: { type: Sequelize.DATE, allowNull: false },
        updated_at: { type: Sequelize.DATE, allowNull: false },
      });
    }

    const indexes = await indexNames(queryInterface, TABLE);
    for (const item of INDEXES) {
      if (indexes.includes(item.name)) continue;
      const unique = item.unique ? "UNIQUE " : "";
      await queryInterface.sequelize.query(
        `CREATE ${unique}INDEX IF NOT EXISTS "${item.name}" ON "${TABLE}" ${item.sql}`,
      );
    }
  },

  async down(queryInterface) {
    const existing = await tableNames(queryInterface);
    if (existing.includes(TABLE)) {
      await queryInterface.dropTable(TABLE);
    }
  },
};
