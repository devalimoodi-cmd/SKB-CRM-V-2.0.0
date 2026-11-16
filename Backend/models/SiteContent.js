// ============================================================
// models/SiteContent.js
// «محتوای پورتال» — یک ردیف برای هر سند محتوا (فاز ۱۴.۰)
// ------------------------------------------------------------
// 🔒 قواعد تغییرناپذیر:
//  ۱) دامنهٔ کلید بسته است: فقط کلیدهای config/siteContentDefaults
//     (FIELDS) پذیرفته می‌شوند؛ مدل هم همان whitelist را اعتبارسنجی
//     می‌کند تا حتی یک مسیر آیندهٔ ناقص نتواند کلید دلخواه بسازد.
//  ۲) فیلدهای ناشناخته در `value` ذخیره نمی‌شوند: پاک‌سازی در
//     validateSiteContent انجام می‌شود، نه در کنترلر.
//  ۳) حذف نداریم: خاموش‌کردن یک سند = `is_active=false` (پس بازگشت
//     به پیش‌فرض همیشه ممکن است).
//  ۴) `updated_by` بدون FOREIGN KEY است تا سابقه پس از حذف کاربر
//     باقی بماند (هم‌الگو با registration_requests).
// ============================================================
const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database");
const {
  FIELDS,
  PAGE_KEYS,
  SITE_CONTENT_KEYS,
} = require("../config/siteContentDefaults");

const SiteContent = sequelize.define(
  "SiteContent",
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    key: {
      type: DataTypes.STRING(80),
      allowNull: false,
      unique: true,
      validate: {
        isIn: {
          args: [SITE_CONTENT_KEYS],
          msg: "کلید محتوای سایت معتبر نیست",
        },
      },
      comment: "شناسهٔ سند: global.branding | page.login | …",
    },
    page: {
      type: DataTypes.STRING(30),
      allowNull: false,
      validate: {
        isIn: {
          args: [PAGE_KEYS],
          msg: "صفحهٔ محتوای سایت معتبر نیست",
        },
      },
      comment: "صفحهٔ مالک سند — برای فهرست صفحه‌ای",
    },
    value: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: {},
      comment: "سند اعتبارسنجی‌شده (whitelist در config/siteContentDefaults)",
    },
    is_active: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      comment: "false ⇒ پیش‌فرض کد سرو می‌شود",
    },
    schema_version: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1,
      comment: "نسخهٔ شکل داده",
    },
    updated_by: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: "آخرین ویرایش‌کننده (بدون FK)",
    },
  },
  {
    tableName: "site_contents",
    timestamps: true,
    underscored: true,
    indexes: [
      { name: "site_contents_key_unique", unique: true, fields: ["key"] },
      { name: "site_contents_page", fields: ["page"] },
    ],
  },
);

// فهرست کلیدهای شناخته‌شده — برای مسیرها/کنترلر (بدون کوئری دیتابیس)
SiteContent.KNOWN_KEYS = SITE_CONTENT_KEYS;
SiteContent.PAGE_KEYS = PAGE_KEYS;
SiteContent.FIELD_NAMES = Object.keys(FIELDS);

module.exports = SiteContent;
