// ============================================================
// scripts/verify-db.js
// تأیید ساختار دیتابیس — «فقط خواندنی» (مناسب اجرا روی سرور)
// ------------------------------------------------------------
// اجرا:  npm run db:verify      (یا: node scripts/verify-db.js --json)
// ------------------------------------------------------------
// بررسی می‌کند:
//   ۱) وجود جدول‌های کلیدی
//   ۲) وجود ستون‌های کلیدی
//   ۳) وجود ایندکس‌های جدول‌های «نظرات و پیشنهادات»
//   ۴) اعمال‌شدن همهٔ فایل‌های migrations (مقایسه با جدول SequelizeMeta)
//   ۵) شمارندهٔ اطلاعاتی چند جدول
// ⚠️ هیچ INSERT/UPDATE/DELETE/DROP انجام نمی‌دهد؛ امن برای production.
// ============================================================
const fs = require("node:fs");
const path = require("node:path");

require("dotenv").config({
  path: path.join(__dirname, "..", ".env"),
  quiet: true,
});

const { sequelize } = require("../config/database");

const AS_JSON = process.argv.includes("--json");
const MIGRATIONS_DIR = path.join(__dirname, "..", "migrations");

const EXPECTED_TABLES = [
  "users",
  "customer_personal_information",
  "units",
  "unit_statuses",
  "unit_experts",
  "halls",
  "hall_physical_info",
  "hall_systems",
  "hall_water_feed",
  "hall_hygiene",
  "chick_placements",
  "flocks",
  "weekly_management",
  "weekly_diseases",
  "weekly_vaccines",
  "weekly_medicines",
  "weekly_feeds",
  "weekly_suggestions",
  "flock_completions",
  "flock_completion_halls",
  "visit_reports",
  "visit_report_attachments",
  "bookmarks",
  "sms_logs",
  "app_settings",
  "breed_weight_standards",
  "diseases",
  "vaccines",
  "medicines",
  "feed_types",
  "suggestion_types",
  "cities",
  "suggestions",
  "suggestion_messages",
  // ✅ «تغییرات جدید / What's New»
  "release_notes",
  "release_note_items",
  "release_note_views",
  // ✅ «نوع مشتری» (جدول دیکشنری)
  "customer_types",
  // ✅ «سطوح دسترسی» (نقش‌ها و کاربران)
  "role_permissions",
  "user_permissions",
  "permission_audit_logs",
  // ✅ «نشست‌های کاربران» (فاز ۱۲.۱)
  "user_sessions",
  // ✅ «ردّ فعالیت» (فاز ۱۲.۲)
  "activity_logs",
  // ✅ «چالش‌های ورود» (فاز ۱۳.۱)
  "login_challenges",
  // ✅ «درخواست‌های ثبت‌نام» (فاز ۱۳.۶)
  "registration_requests",
  // ✅ «مدارک من» — آپلود مشتری از پورتال (موج ۱۳.۱۰)
  "portal_documents",
  // ✅ «درخواست‌های فارم» — صف درخواست مشتری + تأیید کارشناس (موج ۱۳.۱۱)
  "portal_requests",
  // ✅ «محتوای پورتال» — برندینگ/هدر/فوتر/صفحه‌ها (فاز ۱۴.۰)
  "site_contents",
  "SequelizeMeta",
];

const EXPECTED_COLUMNS = {
  users: [
    "profile_image",
    "role",
    "status",
    "failed_login_attempts",
    "locked_until",
    "online_status",
    // ✅ تنظیمات شخصی کاربر (مایگریشن 20261003000000)
    "preferences",
    // ✅ حضور کاربران (مایگریشن 20261004000000)
    "last_seen_at",
    // ✅ پیوند حساب کاربر با پروندهٔ مشتری (مایگریشن 20261007000000)
    "customer_id",
  ],
  customer_personal_information: [
    "customer_code",
    "full_name",
    "active",
    "province",
    "county",
    // ✅ فیلدهای جدید (مایگریشن 20260919120000)
    "national_code",
    "customer_type_id",
  ],
  units: ["customer_personal_information_id", "unit_name", "is_active"],
  halls: ["unit_id", "is_active"],
  chick_placements: ["flock_id", "hall_id", "is_active"],
  flocks: ["customer_id", "unit_id", "flock_number", "status"],
  weekly_management: [
    "chick_placement_id",
    "week_number",
    "weekly_weight",
    "weekly_mortality",
  ],
  visit_report_attachments: ["visit_report_id", "file_name", "file_path", "mime_type"],
  suggestions: [
    "user_id",
    "subject",
    "title",
    "status",
    "admin_unread",
    "user_unread",
    "messages_count",
    "last_message_at",
    "last_sender",
  ],
  suggestion_messages: [
    "suggestion_id",
    "sender_type",
    "sender_id",
    "body",
    "read_at",
  ],
  release_notes: [
    "version",
    "title",
    "description",
    "status",
    "audience",
    "published_at",
    "created_by",
    "updated_by",
  ],
  release_note_items: [
    "release_note_id",
    "category",
    "title",
    "description",
    "tag",
    "sort_order",
  ],
  release_note_views: [
    "release_note_id",
    "user_id",
    "seen_at",
    "dont_show_again",
  ],
  customer_types: ["name", "description", "sort_order", "active"],
  // ✅ «سطوح دسترسی»
  role_permissions: ["role", "permission_key", "allowed", "updated_by"],
  user_permissions: ["user_id", "permission_key", "allowed", "updated_by"],
  permission_audit_logs: [
    "actor_id",
    "target_type",
    "target_id",
    "permission_key",
    "old_value",
    "new_value",
    "batch_id",
    "note",
  ],
  // ✅ «نشست‌های کاربران» (فاز ۱۲.۱)
  user_sessions: [
    "user_id",
    "username",
    "role",
    "sid",
    "ip",
    "user_agent",
    "started_at",
    "last_activity_at",
    "ended_at",
    "end_reason",
    "ended_by",
  ],
  // ✅ «ردّ فعالیت» (فاز ۱۲.۲)
  activity_logs: [
    "user_id",
    "username",
    "role",
    "action",
    "method",
    "path",
    "route",
    "entity",
    "entity_id",
    // ✅ موج ۱۲.۵ — «همهٔ تغییرات یک مشتری»
    "customer_id",
    "status_code",
    "success",
    "ip",
    "user_agent",
    "session_id",
    "fields",
    "summary",
    "duration_ms",
    "created_at",
    "updated_at",
  ],
  // ✅ «چالش‌های ورود» (فاز ۱۳.۱)
  //    ⚠️ هیچ ستون «code» ی وجود ندارد — فقط code_hash.
  //    اگر روزی کسی ستون خام اضافه کرد، همین لیست آن را آشکار می‌کند.
  login_challenges: [
    "challenge_id",
    "user_id",
    "username",
    "role",
    "purpose",
    "code_hash",
    "attempts",
    "max_attempts",
    "resend_count",
    "expires_at",
    "last_sent_at",
    "mobile_masked",
    "ip",
    "ua_hash",
    "status",
    "used_at",
    // ✅ موج ۱۳.۸ — دادهٔ همراه چالش (تغییر موبایل از پورتال)
    "payload",
    "created_at",
    "updated_at",
  ],
  // ✅ «درخواست‌های ثبت‌نام» (فاز ۱۳.۶)
  //    ⚠️ هیچ ستون «password» خامی وجود ندارد — فقط password_hash.
  //    اگر روزی کسی ستون رمز خام اضافه کرد، همین لیست آن را آشکار می‌کند.
  registration_requests: [
    "first_name",
    "last_name",
    "username",
    "email",
    "mobile_number",
    "password_hash",
    "requested_customer_code",
    "note",
    "status",
    "reject_reason",
    "reviewed_by",
    "reviewed_at",
    "created_user_id",
    // ✅ موج ۱۳.۷ — ممیزی پروندهٔ مشتری (اتصال یا ساخت تازه)
    "created_customer_id",
    "customer_created",
    // ✅ موج ۱۳.۷.۳ — ممیزی «تأیید خودکار» (بدون بازبینی مدیر)
    "auto_approved",
    "auto_approve_error",
    // ✅ موج ۱۳.۷.۲ — اطلاعات پروندهٔ مشتری از فرم عمومی
    "customer_type_id",
    "national_code",
    "farm_name",
    "province",
    "county",
    "ip",
    "user_agent",
    "created_at",
    "updated_at",
  ],
  // ✅ «مدارک من» (موج ۱۳.۱۰)
  //    ⚠️ هیچ ستون «مسیر عمومی» ندارد: file_path نسبی و خصوصی است و
  //    deleted_at/deleted_by نشانهٔ حذف نرم‌اند (فایل روی دیسک می‌ماند).
  //    اگر روزی کسی ستون public_url اضافه کرد، همین لیست آن را آشکار می‌کند.
  portal_documents: [
    "customer_id",
    "uploaded_by",
    "title",
    "kind",
    "file_name",
    "file_path",
    "file_size",
    "mime_type",
    "deleted_by",
    "created_at",
    "updated_at",
    "deleted_at",
  ],
  // ✅ «درخواست‌های فارم» (موج ۱۳.۱۱)
  //    ⚠️ ستون customer_id فقط از توکن پر می‌شود؛ payload فیلدهای
  //    سفیدِ همان نوع را نگه می‌دارد و ستون‌های result_*/reviewed_*
  //    سابقهٔ تصمیم کارشناس‌اند (حذف نداریم — فقط status='cancelled').
  portal_requests: [
    "customer_id",
    "request_type",
    "status",
    "payload",
    "submitted_by",
    "submitted_ip",
    "submitted_user_agent",
    "reviewed_by",
    "reviewed_at",
    "reject_reason",
    "applied_at",
    "result_entity_id",
    "result_summary",
    "created_at",
    "updated_at",
  ],
  // ✅ «محتوای پورتال» (فاز ۱۴.۰)
  //    ⚠️ کلید یکتاست (whitelist در config/siteContentDefaults)؛ حذف
  //    نداریم — خاموش‌کردن سند = is_active=false. اگر روزی کسی ستون
  //    خامِ عمومی (مثل public_html) اضافه کرد، همین لیست آن را آشکار می‌کند.
  site_contents: [
    "key",
    "page",
    "value",
    "is_active",
    "schema_version",
    "updated_by",
    "created_at",
    "updated_at",
  ],
};

const EXPECTED_INDEXES = [
  "suggestions_user_id",
  "suggestions_status",
  "suggestions_admin_unread",
  "suggestions_user_unread",
  "suggestions_last_message_at",
  "suggestion_messages_suggestion_id",
  "suggestion_messages_created_at",
  // ✅ «تغییرات جدید / What's New»
  "release_notes_status",
  "release_notes_audience",
  "release_notes_published_at",
  "release_note_items_release_note_id",
  "release_note_items_category",
  "release_note_views_release_note_id",
  "release_note_views_user_id",
  "release_note_views_release_user_unique",
  // ✅ «سطوح دسترسی»
  "role_permissions_role",
  "role_permissions_permission_key",
  "role_permissions_role_key_unique",
  "user_permissions_user_id",
  "user_permissions_user_key_unique",
  "permission_audit_logs_actor_id",
  "permission_audit_logs_target",
  "permission_audit_logs_created_at",
  // ✅ «نشست‌های کاربران» (فاز ۱۲.۱)
  "user_sessions_sid_unique",
  "user_sessions_user_id_ended_at",
  "user_sessions_last_activity_at",
  // ✅ «ردّ فعالیت» (فاز ۱۲.۲)
  "activity_logs_user_id_created_at",
  "activity_logs_entity",
  "activity_logs_created_at",
  "activity_logs_action",
  // ✅ موج ۱۲.۵ — «تازه‌ترین تغییرات این مشتری»
  "activity_logs_customer",
  // ✅ «چالش‌های ورود» (فاز ۱۳.۱)
  "login_challenges_challenge_id_unique",
  "login_challenges_user_status",
  "login_challenges_expires_at",
  // ✅ «پیوند حساب کاربر با پروندهٔ مشتری» (فاز ۱۳.۰)
  "users_customer_id_unique",
  // ✅ «درخواست‌های ثبت‌نام» (فاز ۱۳.۶)
  "registration_requests_pending_username_unique",
  "registration_requests_pending_email_unique",
  "registration_requests_pending_mobile_unique",
  "registration_requests_status_created_at",
  // ✅ «مدارک من» (موج ۱۳.۱۰)
  "portal_documents_customer_created",
  "portal_documents_customer_kind",
  "portal_documents_deleted_at",
  // ✅ «درخواست‌های فارم» (موج ۱۳.۱۱)
  "portal_requests_customer_status_created",
  "portal_requests_status_created",
  "portal_requests_type_status",
  // ✅ «محتوای پورتال» (فاز ۱۴.۰)
  "site_contents_key_unique",
  "site_contents_page",
];

const COUNT_TABLES = [
  "suggestions",
  "suggestion_messages",
  "release_notes",
  "release_note_items",
  "release_note_views",
  "customer_types",
  // ✅ «سطوح دسترسی»
  "role_permissions",
  "user_permissions",
  // ✅ «نشست‌های کاربران» (فاز ۱۲.۱)
  "user_sessions",
  // ✅ «ردّ فعالیت» (فاز ۱۲.۲)
  "activity_logs",
  // ✅ «چالش‌های ورود» (فاز ۱۳.۱)
  "login_challenges",
  // ✅ «درخواست‌های ثبت‌نام» (فاز ۱۳.۶)
  "registration_requests",
  // ✅ «درخواست‌های فارم» (موج ۱۳.۱۱) — صف مشتری ⇒ تأیید کارشناس
  "portal_requests",
  // ✅ «محتوای پورتال» (فاز ۱۴.۰) — ۸ سند برندینگ/هدر/فوتر/صفحه‌ها
  "site_contents",
];

// ============================================
// ابزار گزارش
// ============================================
const results = { pass: [], fail: [], info: [] };

const log = (msg) => {
  if (!AS_JSON) console.log(msg);
};
const ok = (name, extra = "") => {
  results.pass.push(name);
  log(`${extra ? extra + " :: " : ""}PASS - ${name}`);
};
const bad = (name, extra = "") => {
  results.fail.push(name);
  log(`${extra ? extra + " :: " : ""}FAIL - ${name}`);
};
const info = (name) => {
  results.info.push(name);
  log(`ℹ️  ${name}`);
};
const query = (sql) => sequelize.query(sql);

// ============================================
// اجرای بررسی‌ها
// ============================================
const main = async () => {
  try {
    await sequelize.authenticate();
    ok("اتصال به دیتابیس برقرار شد");
  } catch (error) {
    bad(`اتصال به دیتابیس ناموفق بود (${error.message})`);
    return;
  }

  const [tableRows] = await query(
    "SELECT tablename AS name FROM pg_tables WHERE schemaname='public'",
  );
  const tables = new Set(tableRows.map((row) => row.name));

  // ===== ۱) جدول‌ها =====
  const missingTables = EXPECTED_TABLES.filter((name) => !tables.has(name));
  if (missingTables.length === 0) {
    ok(`همهٔ ${EXPECTED_TABLES.length} جدول کلیدی موجود است`);
  } else {
    bad(`جدول‌های غایب: ${missingTables.join(", ")}`);
    if (missingTables.includes("suggestions")) {
      info("راهنما: مایگریشن را اجرا کن → npm run db:migrate");
    }
  }

  // ===== ۲) ستون‌ها =====
  const [columnRows] = await query(
    "SELECT table_name AS t, column_name AS c FROM information_schema.columns WHERE table_schema='public'",
  );
  const columns = new Set(columnRows.map((row) => `${row.t}.${row.c}`));

  const missingColumns = [];
  Object.entries(EXPECTED_COLUMNS).forEach(([table, cols]) => {
    cols.forEach((col) => {
      if (!columns.has(`${table}.${col}`)) missingColumns.push(`${table}.${col}`);
    });
  });
  if (missingColumns.length === 0) {
    ok("همهٔ ستون‌های کلیدی موجود است");
  } else {
    bad(`ستون‌های غایب: ${missingColumns.join(", ")}`);
  }

  // ===== ۳) ایندکس‌های «نظرات و پیشنهادات» =====
  const [indexRows] = await query(
    "SELECT indexname FROM pg_indexes WHERE schemaname='public'",
  );
  const indexes = new Set(indexRows.map((row) => row.indexname));
  const missingIndexes = EXPECTED_INDEXES.filter((name) => !indexes.has(name));
  if (missingIndexes.length === 0) {
    ok("ایندکس‌های «نظرات و پیشنهادات» موجود است");
  } else {
    bad(`ایندکس‌های غایب: ${missingIndexes.join(", ")}`);
  }

  // ===== ۴) مایگریشن‌ها =====
  let migrationFiles = [];
  try {
    migrationFiles = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((file) => file.endsWith(".js"))
      .sort();
  } catch {
    info("پوشهٔ migrations خوانده نشد");
  }

  let applied = [];
  if (tables.has("SequelizeMeta")) {
    const [rows] = await query('SELECT name FROM "SequelizeMeta" ORDER BY name');
    applied = rows.map((row) => String(row.name));
  }

  const pending = migrationFiles.filter((file) => !applied.includes(file));
  if (pending.length === 0) {
    ok(`همهٔ ${migrationFiles.length} مایگریشن اعمال شده است`);
  } else {
    bad(`مایگریشن‌های اعمال‌نشده: ${pending.join(", ")}`);
    info("راهنما: npm run db:migrate");
  }

  // ===== ۴ب) شمارهٔ مشتری (customer_code) =====
  // ✅ ترتیبی‌سازی: هیچ مشتری بدون شماره نباشد و هیچ شماره‌ای تکراری نباشد
  if (tables.has("customer_personal_information")) {
    try {
      const [rows] = await query(
        `SELECT COUNT(*)::int AS total,
                COUNT("customer_code")::int AS with_code,
                COUNT(DISTINCT "customer_code")::int AS distinct_codes,
                COALESCE(MIN("customer_code"), 0)::int AS min_code,
                COALESCE(MAX("customer_code"), 0)::int AS max_code
           FROM customer_personal_information`,
      );
      const row = rows[0] || {};
      const total = Number(row.total || 0);
      const withCode = Number(row.with_code || 0);
      const distinctCodes = Number(row.distinct_codes || 0);

      if (total === withCode && withCode === distinctCodes) {
        ok(
          `شمارهٔ مشتری: هر ${total} مشتری شمارهٔ یکتا دارد (${row.min_code} تا ${row.max_code})`,
        );
      } else {
        bad(
          `شمارهٔ مشتری: بدون‌شماره=${total - withCode} تکراری=${withCode - distinctCodes}`,
        );
        info("راهنما: npm run db:migrate  (ترتیبی‌سازی شمارهٔ مشتری)");
      }
    } catch (error) {
      bad(`بررسی شمارهٔ مشتری انجام نشد: ${error.message}`);
    }
  }

  // ===== ۴ج) نوع مشتری (جدول دیکشنری customer_types) =====
  // ✅ چهار نوع پیش‌فرض باید موجود باشد و هیچ مشتری به نوع ناموجود ارجاع ندهد
  if (tables.has("customer_types")) {
    try {
      const [typeRows] = await query(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE active)::int AS active_count
           FROM customer_types`,
      );
      const row = typeRows[0] || {};
      const total = Number(row.total || 0);
      const activeCount = Number(row.active_count || 0);

      if (total > 0) {
        ok(`انواع مشتری: ${total} نوع ثبت شده (${activeCount} فعال)`);
      } else {
        bad("جدول customer_types خالی است (۴ نوع پیش‌فرض باید وجود داشته باشد)");
        info("راهنما: npm run db:migrate");
      }

      if (tables.has("customer_personal_information")) {
        const [refRows] = await query(
          `SELECT COUNT(*)::int AS broken
             FROM customer_personal_information c
            WHERE c.customer_type_id IS NOT NULL
              AND NOT EXISTS (
                SELECT 1 FROM customer_types t WHERE t.id = c.customer_type_id
              )`,
        );
        const broken = Number(refRows[0]?.broken || 0);
        if (broken === 0) {
          ok("ارجاع‌های «نوع مشتری» مشتریان معتبر است");
        } else {
          bad(`ارجاع «نوع مشتری» نامعتبر برای ${broken} مشتری`);
        }
      }
    } catch (error) {
      bad(`بررسی نوع مشتری انجام نشد: ${error.message}`);
    }
  }

  // ===== ۵) شمارنده‌های اطلاعاتی =====
  for (const table of COUNT_TABLES) {
    if (!tables.has(table)) continue;
    try {
      const [rows] = await query(`SELECT COUNT(*)::int AS n FROM "${table}"`);
      info(`تعداد رکورد «${table}»: ${rows[0]?.n ?? 0}`);
    } catch {
      /* بی‌صدا */
    }
  }
};

// ============================================
// اجرا + جمع‌بندی
// ============================================
main()
  .catch((error) => {
    bad(`خطای غیرمنتظره در بررسی: ${error.message}`);
  })
  .finally(async () => {
    const failed = results.fail.length;

    if (AS_JSON) {
      process.stdout.write(
        JSON.stringify(
          {
            ok: failed === 0,
            pass: results.pass,
            fail: results.fail,
            info: results.info,
          },
          null,
          2,
        ) + "\n",
      );
    } else {
      log("");
      log(failed === 0 ? "✅ ALL PASS" : `❌ ${failed} FAILED`);
      if (failed > 0) {
        log("   راهنما: اگر جدول/ستون غایب است → npm run db:migrate");
      }
    }

    try {
      await sequelize.close();
    } catch {
      /* بی‌صدا */
    }
    process.exitCode = failed === 0 ? 0 : 1;
  });

