# مایگریشن‌های دیتابیس (Sequelize Migrations)

از این پس هر تغییری در **ساختار دیتابیس** (اضافه/حذف ستون، جدول، ایندکس…)
باید به‌صورت «مایگریشن» ثبت شود؛ نه دستی روی دیتابیس.

## چرا؟
- روی سرور، دیتابیس با یک دستور هم‌سطح کد می‌شود: `npm run db:migrate`
- تاریخچهٔ تغییرات ساختار مشخص است و روی چند محیط (تست/اصلی) قابل تکرار است.
- `sequelize.sync` در این پروژه **غیرفعال** است تا دستی/تصادفی جدول‌ها تغییر نکنند.

## دستورها

```bash
npm run db:migrate      # اعمال مایگریشن‌های جدید
npm run db:status       # دیدن وضعیت (کدام‌ها اجرا شده‌اند)
npm run db:rollback     # برگرداندن آخرین مایگریشن
npm run db:verify       # ✅ تأیید خواندنی ساختار: جدول‌ها، ستون‌ها، ایندکس‌ها، مایگریشن‌ها
npm run db:seed         # اجرای seedها (داده‌های اولیه)
npm run db:schema       # گرفتن اسنپ‌شات ساختار فعلی دیتابیس (db/schema-*.sql)
```

## ⛔ هرگز `sequelize.sync` نزنید
`sync({ alter: true })` می‌تواند ستون/ایندکس را حذف یا نوع را عوض کند.
هر تغییر ساختار **فقط** با مایگریشن انجام می‌شود. (توضیح کامل در `db/README.md`)

## چک‌لیست استقرار روی سرور
```bat
:: ویندوز
backup.bat          :: ۱) بکاپ
deploy.bat          :: ۲) کد + پکیج‌ها + db:migrate + db:verify
                    ::    (روی سرور آفلاین:  deploy.bat --no-git --no-npm)
npm run db:verify   :: ۳) تأیید ساختار دیتابیس
:: ۴) ری‌استارت بک‌اند و فرانت
```

```bash
# لینوکس / PM2 (توصیه‌شده)
bash deploy.sh      # git pull + npm ci + db:migrate + db:verify + pm2 restart
npm run db:verify   # فقط تأیید ساختار
```

## مایگریشن‌های فعال (خلاصه)

| فایل | ساختار |
|---|---|
| `20260915120000-create-suggestions.js` | `suggestions` + `suggestion_messages` (گفتگوی کاربر ↔ ادمین) |
| `20260916130000-create-release-notes.js` | `release_notes` + `release_note_items` + `release_note_views` («تغییرات جدید / What's New») |
| `20260919120000-customer-type-and-national-code.js` | `customer_types` (دیکشنری «انواع مشتری» + ۴ آیتم پیش‌فرض: گوشتی/تخم‌گذار/مرغ مادر/سایر) و افزودن `national_code` و `customer_type_id` به `customer_personal_information` |
| `20260920120000-permissions.js` | `role_permissions` + `user_permissions` + `permission_audit_logs` («سطوح دسترسی نقش‌ها و کاربران» — کاتالوگ مجوزها در `config/permissions.js` است و این جدول‌ها فقط استثناها را نگه می‌دارند؛ بدون seed) |
| `20261003000000-add-user-preferences.js` | افزودن ستون `preferences` (JSONB) به `users` — تنظیمات شخصی کاربر (توست/اعلان‌ها/چیدمان نمودار/تم) برای صفحه‌های «پروفایل» و «تنظیمات حساب» |
| `20261007000000-add-users-customer-id.js` | افزودن `users.customer_id` (یکتا، FK به `customer_personal_information` با `ON DELETE SET NULL`) — پیوند حساب با پروندهٔ مشتری |
| `20261108000000-create-registration-requests.js` | **جدول مستقل صف ثبت‌نام عمومی** (`registration_requests`) + سه ایندکس یکتای جزئی `WHERE status='pending'` + ایندکس `(status, created_at)` — تا تأیید مدیر هیچ ردیفی در `users` ساخته نمی‌شود (فاز ۱۳.۶) |
| `20261108000001-add-customer-link-to-registration-requests.js` | افزودن دو ستون ممیزی به `registration_requests`: `created_customer_id` (پروندهٔ مشتری‌ای که در تأیید به حساب متصل شد) و `customer_created` (آیا در همان تأیید **پروندهٔ تازه** ساخته شد؟) — مسیر «تأیید با ساخت پروندهٔ مشتری جدید» (موج ۱۳.۷) |
| `20261108000002-add-customer-fields-to-registration-requests.js` | افزودن پنج ستون «اطلاعات پروندهٔ مشتری» به `registration_requests`: `customer_type_id`، `national_code`، `farm_name`، `province`، `county` (همه NULL-پذیر، بدون FK) — تا متقاضی همهٔ فیلدهای پرونده را در فرم عمومی `/register` پر کند و تأیید مدیر آن‌ها را به پروندهٔ مشتری منتقل کند (موج ۱۳.۷.۲) |
| `20261108000003-add-auto-approval-to-registration-requests.js` | افزودن دو ستون ممیزی «تأیید خودکار» به `registration_requests`: `auto_approved` (BOOLEAN NOT NULL DEFAULT false — آیا بدون بازبینی مدیر تأیید شد؟) و `auto_approve_error` (VARCHAR(200) NULL — دلیل ناموفق‌بودن تأیید خودکار؛ ردیف در این حالت `pending` می‌ماند) — سوییچ `registration_auto_approve` (موج ۱۳.۷.۳) |
| `20261108000004-add-payload-to-login-challenges.js` | افزودن ستون `payload` (JSONB، NULL) به `login_challenges` — دادهٔ همراه چالش (فقط `purpose='profile_mobile'`: شمارهٔ جدید در انتظار تأیید). ⚠️ هرگز کد خام ذخیره نمی‌شود (موج ۱۳.۸) |
| `20261109000000-create-portal-documents.js` | جدول `portal_documents` (مدارک آپلودی مشتری از پورتال: کارت ملی/جواز/فاکتور) + سه ایندکس (`portal_documents_customer_created`، `portal_documents_customer_kind`، `portal_documents_deleted_at`). حذف **نرم** با `deleted_at`/`deleted_by` (بدون FK) — فایل در `Backend/private/portal_documents` می‌ماند (موج ۱۳.۱۰) |
| `20261110000000-create-portal-requests.js` | جدول `portal_requests` (صف «درخواست مشتری ⇒ تأیید کارشناس»: `unit_create`/`hall_create`/`placement_create`) + سه ایندکس (`portal_requests_customer_status_created`، `portal_requests_status_created`، `portal_requests_type_status`). ستون‌های کلیدی: `customer_id` (فقط از توکن)، `request_type`، `status` (`pending`/`approved`/`rejected`/`cancelled`)، `payload` (JSONB — فقط کلیدهای سفید)، `reviewed_by`/`reviewed_at`/`reject_reason`، `applied_at`/`result_entity_id`/`result_summary`. بدون FK برای `submitted_by`/`reviewed_by` (تاریخچه می‌ماند) و **بدون حذف** (لغو = `status='cancelled'`) — موج ۱۳.۱۱ |
| `20261115000000-add-auto-applied-to-portal-requests.js` | افزودن ستون `auto_applied` (BOOLEAN NOT NULL DEFAULT false) به `portal_requests` — از موج ۱۴.۲ نوشتن‌های پورتال **بی‌درنگ** اعمال می‌شوند (بدون صف تأیید) و این ستون «ثبت خودکار» را از «تأیید دستیِ یک کارشناسِ حذف‌شده» (`reviewed_by = NULL`) تفکیک می‌کند؛ ردیف‌های قدیمی صف تأیید پیش‌فرض `false` می‌مانند. idempotent — موج ۱۴.۲ |



همهٔ مایگریشن‌ها **idempotent** هستند (اگر جدول/ستون موجود باشد، دست نمی‌زنند) تا اجرای دوباره روی سرور خطا ندهد.

## ساخت مایگریشن جدید

```bash
npx sequelize-cli migration:generate --name add-some-column-to-halls
```
سپس فایل ساخته‌شده در همین پوشه را باز کن و `up`/`down` را کامل کن، مثلاً:

```js
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("halls", "new_field", {
      type: Sequelize.STRING(50),
      allowNull: true,
    });
  },
  async down(queryInterface) {
    await queryInterface.removeColumn("halls", "new_field");
  },
};
```
و در آخر روی سرور: `npm run db:migrate`

## وضعیت فعلی پروژه

- جدول `SequelizeMeta` فقط برای ثبت «کدام مایگریشن اجرا شده» ساخته می‌شود.
- اسکیما فعلی (baseline) به‌صورت فایل SQL در `Backend/db/` نگه‌داری می‌شود
  (برای نصب روی سرور جدید یا مقایسهٔ تغییرات). راهنمای بازیابی در `db/README.md`.
- برای سرور جدید: ابتدا اسنپ‌شات را restore کن (`db/schema-*.sql`) و بعد
  `npm run db:migrate` را بزن تا مایگریشن‌های بعدی هم اعمال شوند.
