#!/usr/bin/env node
// ============================================================
// build/build-coverage-plan.mjs  (G4, step 1)
// Turns the static endpoint matrix + the seeded fixtures into an executable
// plan for k6/coverage/01-endpoint-sweep.js.
// ------------------------------------------------------------
// Every executed GET gets:
//   url     — path params substituted from real fixture rows
//   actor   — which token to send ("anonymous" | sa | ad | sub | ex1 | ex2 | ro
//             | pairA | pairB | nolink | inactive | pending | blocked | c0001)
//   expect  — the statuses that count as correct (array; 2xx rows may also be
//             404 when the entity type has no fixture rows, e.g. hall_hygiene)
//   why     — human-readable justification, copied into golden.json review
//
// 9 GETs are skipped from matrix.skipRegister (external SMS/weather + GETs that
// mutate state). They are carried into the plan with a skip reason so nothing
// disappears silently — the sweep asserts `executed + skipped === matrix total`.
//
// Usage: node tools/load-tests/build/build-coverage-plan.mjs
// Output: tools/load-tests/fixtures/coverage-plan.json
// ============================================================
"use strict";

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { loadEnv, parseEnvFile, ROOT, LOADTEST_DIR } from "../lib/env.mjs";
import { assertSafeTarget } from "../lib/guards.mjs";
import { withPg } from "../lib/pg.mjs";

const env = loadEnv();
assertSafeTarget(env);

const MATRIX_FILE = path.join(ROOT, "docs", "load-tests", "endpoint-matrix.json");
const PLAN_FILE = path.join(LOADTEST_DIR, "fixtures", "coverage-plan.json");
const PROBE_PASSWORD_HASH = '$2b$10$lCE4giDKiksFiwwQjPvOzupLaYaI9fzO/MllZbfVwSZKaGy3nwvJy';

// Any id in this range is guaranteed absent: fixture ids are 3-digit and bulk
// customers start at 1_000_001.
const MISSING_ID = 999999999;

// module:param → fixture key. Only entities that actually have rows after the
// seed are mapped; everything else falls back to MISSING_ID + expect 404.
const PARAM_MAP = {
  "publicRoutes:page": "pageKey",
  "cityRoutes:stateName": "stateName",
  "userRoutes:role": "roleName",
  "hallRoutes:customerId": "customerId",
  "visitReportRoutes:customerId": "customerId",
  "dashboardRoutes:id": "customerId",
  "customerHeaderRoutes:id": "customerId",
  "smsRoutes:customerId": "customerId",
  "smsRoutes:flockId": "flockId",
  "userRoutes:id": "staffUserId",
  "permissionRoutes:id": "staffUserId",
  "unitRoutes:id": "unitId",
  "unitRoutes:unitId": "unitId",
  "hallRoutes:id": "hallId",
  "hallPhysicalInfoRoutes:hall_id": "hallId",
  "hallSystemRoutes:hall_id": "hallId",
  "hallWaterFeedRoutes:hall_id": "hallId",
  "hallHygieneRoutes:hall_id": "hallId",
  "chickPlacementRoutes:hall_id": "hallId",
  "chickPlacementRoutes:id": "placementId",
  "flockRoutes:id": "flockId",
  "weeklyRoutes:chick_placement_id": "placementId",
  "weeklyRoutes:id": "weeklyId",
  "visitReportRoutes:id": "visitId",
  "flockCompletionRoutes:flockId": "flockId",
  "flockCompletionRoutes:unitId": "unitId",
  "flockCompletionRoutes:id": "completionId",
  "portalRoutes:id": "portalWeeklyId",
  "portalRequestRoutes:id": "portalRequestId",
  "suggestionRoutes:id": "missingId",
  "releaseNoteRoutes:id": "missingId",
  "customerRegistrationRoutes:id": "missingId",
  "activityRoutes:id": "missingId",
  "breedStandardRoutes:id": "missingId",
  "bookmarkRoutes:id": "missingId",
};

// GETs whose :param is not the entity the module's PARAM_MAP would pick.
// Keyed by endpoint id → { param: fixture key } (see fixtureIds()).
const ENDPOINT_PARAMS = {
  "GET /api/portal/weeks/:id": { id: "portalWeeklyId" },
  "GET /api/portal/visits/:id": { id: "visitId" },
  // :id is the visit, :attachmentId is the attachment row itself (the
  // controller does VisitReportAttachment.findByPk), not a portal_document.
  "GET /api/portal/visits/:id/attachments/:attachmentId": { id: "visitId", attachmentId: "attachmentId" },
  "GET /api/portal/documents/:id/file": { id: "documentId" },
  "GET /api/portal/farm/halls/:id": { id: "hallId" },
  "GET /api/portal/farm/placements/:id": { id: "placementId" },
  "GET /api/portal/farm/weeklies/:id": { id: "portalWeeklyId" },
  "GET /api/portal/completions/:id": { id: "completionId" },
  // visit-report download takes the attachment id, not the visit id.
  "GET /api/visit-reports/download/:id": { id: "attachmentId" },
};

// Query parameters a controller requires but the route path cannot carry.
const ENDPOINT_QUERY = {
  "GET /api/portal/completions/preview": (ids) => `?flock_id=${ids.flockId}`,
};

// Modules whose table is empty in dataset S: the list endpoints answer 200 with
// an empty array, the by-id endpoints answer 404. buildPlan checks the live
// counts and tolerates both instead of treating a missing row as a regression.
const EMPTY_TABLE_MODULES = {
  hallHygieneRoutes: "hall_hygiene",
  hallPhysicalInfoRoutes: "hall_physical_info",
  hallSystemRoutes: "hall_systems",
  hallWaterFeedRoutes: "hall_water_feed",
  flockCompletionRoutes: "flock_completions",
  suggestionRoutes: "suggestions",
  releaseNoteRoutes: "release_notes",
  bookmarkRoutes: "bookmarks",
};

function readJson(file, what) {
  if (!fs.existsSync(file)) throw new Error(`${what} missing: ${file}`);
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

async function fixtureIds(env, customerId, portalUserId = null) {
  return withPg(
    env,
    async (client) => {
      const one = async (sql, params = [customerId]) => {
        const { rows } = await client.query(sql, params);
        return rows[0]?.id ?? null;
      };
      const chain = await client.query(
        `select u.id as unit_id, h.id as hall_id, f.id as flock_id, p.id as placement_id
           from units u
           join halls h on h.unit_id = u.id
           join flocks f on f.unit_id = u.id
           join chick_placements p on p.flock_id = f.id and p.hall_id = h.id
          where u.customer_personal_information_id = $1
          order by p.id
          limit 1`,
        [customerId],
      );
      const row = chain.rows[0] || {};
      // ✅ جوجه‌ریزی probe «فعال» (flock_number 990002) — ثبت هفتگی روی گلهٔ
      //    غیرفعال با 400 رد می‌شود، پس گروه هفتگی به ردیف فعال نیاز دارد.
      //    هر ران ردیف تازه می‌سازد (هفتگی‌های وابسته هم پاک می‌شوند).
      await one(
        "delete from weekly_management where chick_placement_id in (select id from chick_placements where flock_number = 990002) returning id",
        [],
      );
      await one(
        "delete from chick_placements where flock_number = 990002 returning id",
        [],
      );
      // ✅ سالن probe اختصاصی برای جایگیری ۹۹۰۰۰۲ — سالن اصلی مشتری باید برای
      //    زنجیرهٔ جایگیری (POST /api/chick-placements) آزاد بماند، چون فقط یک
      //    جوجه‌ریزی فعال در هر سالن مجاز است. سالن probe از روی سالن مشتری ساخته
      //    می‌شود (unit_id ارث می‌برد) و hall_number یکتای خودش را دارد.
      const probeHallName = `lt${String(env.runTag).replace(/[^0-9]/g, "")}_probe_hall`;
      await client.query(
        "delete from chick_placements where hall_id in (select id from halls where hall_name = $1)",
        [probeHallName],
      );
      await client.query("delete from halls where hall_name = $1", [probeHallName]);
      const probeHallId = (
        await client.query(
          // hall_number هم در قید یکتا (customer_id, unit_id, hall_number) است،
          // پس همان نام یکتای probe را می‌گیرد؛ بقیهٔ ستون‌ها پیش‌فرض/nullable‌اند.
          `insert into halls
             (customer_id, unit_id, hall_name, hall_number, hall_order, is_active, created_at, updated_at)
           select customer_id, unit_id, $2::varchar, $2::varchar, 0, true, now(), now()
             from halls
            where customer_id = $1
            order by id limit 1
           returning id`,
          [customerId, probeHallName],
        )
      ).rows[0]?.id;
      if (!probeHallId) throw new Error(`cannot create a probe hall for customer ${customerId}`);
      const probeActivePlacementId = await one(
        `insert into chick_placements
           (customer_id, hall_id, placement_date, flock_number, chick_source_id, breed_id,
            chick_age_on_arrival, total_chicks_count, is_active, created_at, updated_at)
         select $1,
                $2,
                current_date, 990002,
                (select chick_source_id from chick_placements where chick_source_id is not null limit 1),
                (select breed_id from chick_placements where breed_id is not null limit 1),
                1, 1000, true, now(), now()
         returning id`,
        [customerId, probeHallId],
      );
      // 🛡 تضمین صریح: ثبت هفتگی فقط روی ردیف فعال ممکن است
      await one(
        "update chick_placements set is_active = true where id = $1 returning id",
        [probeActivePlacementId],
      );
      const probeActiveHallId = await one(
        "select hall_id as id from chick_placements where id = $1",
        [probeActivePlacementId],
      );
      // ✅ شناسه‌های واقعی زنجیرهٔ فارم برای بدنهٔ POSTها
      const realPlacementId = await one(
        "select id from chick_placements where customer_id = $1 and hall_id is not null and is_active = true order by id desc limit 1",
        [customerId],
      );
      const realHallId = await one(
        "select hall_id as id from chick_placements where customer_id = $1 and hall_id is not null and is_active = true order by id desc limit 1",
        [customerId],
      );
      const freeWeekNumber = await one(
        "select coalesce(max(week_number), 0) + 1 as id from weekly_management where chick_placement_id = $1",
        [realPlacementId],
      );
      // ✅ جوجه‌ریزی probe (flock_number ثابت 990001) برای کیس‌های وضعیت
      const probePlacementId = await one(
        `insert into chick_placements
           (customer_id, hall_id, placement_date, flock_number, chick_source_id, breed_id,
            chick_age_on_arrival, total_chicks_count, is_active, created_at, updated_at)
         select $1,
                coalesce(
                  (select hall_id from chick_placements where customer_id = $1 and hall_id is not null limit 1),
                  (select id from halls order by id limit 1)
                ),
                current_date, 990001,
                (select chick_source_id from chick_placements where chick_source_id is not null limit 1),
                (select breed_id from chick_placements where breed_id is not null limit 1),
                1, 1000, false, now(), now()
         returning id`,
        [customerId],
      );
      // 🧹 janitor: جوجه‌ریزی/گلهٔ باقی‌ماندهٔ زنجیرهٔ جایگیری ران قبل (فعال +
      //    دارای flock_id — تنها ردیف‌هایی که خودِ سوئیت می‌سازد). سالن باید
      //    برای POST آزاد باشد، پس پیش از انتخاب سالن آزاد پاک‌سازی می‌شود.
      const staleFlocks = (
        await client.query(
          "select distinct flock_id from chick_placements where customer_id = $1 and is_active = true and flock_id is not null",
          [customerId],
        )
      ).rows
        .map((row) => row.flock_id)
        .filter((id) => id !== null);
      if (staleFlocks.length) {
        await client.query(
          "delete from weekly_management where chick_placement_id in (select id from chick_placements where flock_id = any($1::int[]))",
          [staleFlocks],
        );
        await client.query(
          "delete from flock_completion_halls where chick_placement_id in (select id from chick_placements where flock_id = any($1::int[]))",
          [staleFlocks],
        );
        await client.query("delete from flock_completions where flock_id = any($1::int[])", [staleFlocks]);
        await client.query("delete from chick_placements where flock_id = any($1::int[])", [staleFlocks]);
        await client.query("delete from flocks where id = any($1::int[])", [staleFlocks]);
      }
      // ✅ سالن آزاد (بدون جوجه‌ریزی فعال) برای زنجیرهٔ جایگیری → پایان دوره
      const freeHall = (
        await client.query(
          `select h.id as hall_id, h.unit_id
             from halls h
            where h.customer_id = $1
              and not exists (select 1 from chick_placements p where p.hall_id = h.id and p.is_active = true)
            order by h.id limit 1`,
          [customerId],
        )
      ).rows[0];
      if (!freeHall) throw new Error(`no free hall for customer ${customerId} — placement chain needs one`);
      const freeHallId = freeHall.hall_id;
      const freeUnitId = freeHall.unit_id;
      // ✅ جایگیری probe غیرفعال (flock_number 990003) برای PUT /api/chick-placements/:id
      await one("delete from chick_placements where flock_number = 990003 returning id", []);
      const chainPlacementId = await one(
        `insert into chick_placements
           (customer_id, hall_id, placement_date, flock_number, chick_source_id, breed_id,
            chick_age_on_arrival, total_chicks_count, is_active, created_at, updated_at)
         select $1, $2, current_date, 990003,
                (select chick_source_id from chick_placements where chick_source_id is not null limit 1),
                (select breed_id from chick_placements where breed_id is not null limit 1),
                1, 500, false, now(), now()
         returning id`,
        [customerId, freeHallId],
      );
      // ✅ مبدا جوجه برای بدنهٔ POST /api/chick-placements (الزامی در اعتبارسنجی)
      const chickSourceId = await one(
        "select chick_source_id as id from chick_placements where chick_source_id is not null order by id limit 1",
        [],
      );
      // ✅ نوع مشتری معتبر برای فرم ثبت‌نام عمومی (اولین ردیف دیکشنری)
      let regCustomerTypeId = await one(
        "select id from customer_types order by id limit 1",
        [],
      );
      if (!regCustomerTypeId) {
        regCustomerTypeId = await one(
          "select customer_type_id as id from units where customer_type_id is not null order by id limit 1",
          [],
        );
      }
      // ✅ کاربر probe برای کیس‌های مدیریت کاربران (رمز در هر ران بازنشانی می‌شود)
      const probeUsername = 'lt' + env.runTag.replace(/[^0-9]/g, '') + '_probe_user';
      const probeUserExisting = await one(
        'select id from users where username = $1',
        [probeUsername],
      );
      const probeUserId =
        probeUserExisting ||
        (await one(
          'insert into users (first_name, last_name, username, email, password, mobile_number, role, created_at, updated_at) values ($1, $2, $3, $4, $5, $6, $7, now(), now()) returning id',
          ['lt', 'probe', probeUsername, probeUsername + '@loadtest.local', PROBE_PASSWORD_HASH, '09120000001', 'sub_admin'],
        ));
      await one(
        'update users set password = $1 where id = $2 returning id',
        [PROBE_PASSWORD_HASH, probeUserId],
      );
      // ✅ گزارش بازدید ساختگی برای کیس‌های نوشتن (خودِ سوئیت حذفش می‌کند)
      const probeVisitMarker = `lt${String(env.runTag).replace(/[^0-9]/g, "")}_probe_visit`;
      const probeVisitExisting = await one(
        "select id from visit_reports where customer_id = $1 and report_text = $2 order by id limit 1",
        [customerId, probeVisitMarker],
      );
      const probeVisitId =
        probeVisitExisting ||
        (await one(
          `insert into visit_reports (customer_id, visit_date, report_text, status, created_at, updated_at)
           values ($1, current_date, $2, 'unread', now(), now())
           returning id`,
          [customerId, probeVisitMarker],
        ));
      // ✅ پیوست probe برای DELETE /api/visit-reports/attachment/:id — فایل روی
      //    دیسک وجود ندارد و کنترلر با existsSync تحمل می‌کند (404 نمی‌دهد).
      const probeAttachmentName = `lt${String(env.runTag).replace(/[^0-9]/g, "")}_probe_attachment.txt`;
      await one("delete from visit_report_attachments where file_name = $1 returning id", [probeAttachmentName]);
      const probeAttachmentId = await one(
        `insert into visit_report_attachments (visit_report_id, file_name, file_path, file_size, mime_type)
         values ($1, $2, $3, 16, $4) returning id`,
        [probeVisitId, probeAttachmentName, `uploads/${probeAttachmentName}`, "text/plain"],
      );
      // ✅ گفتگو + یک پیام probe برای DELETE /api/suggestions/:id/messages/:messageId
      // subject در suggestions فقط varchar(20) است؛ عنوان می‌تواند بلندتر باشد.
      const probeSuggestionSubject = `lt${String(env.runTag).replace(/[^0-9]/g, "")}_sug`;
      const probeSuggestionTitle = `lt${String(env.runTag).replace(/[^0-9]/g, "")}_probe_suggestion`;
      await one(
        "delete from suggestion_messages where suggestion_id in (select id from suggestions where user_id = $1 and subject = $2) returning id",
        [probeUserId, probeSuggestionSubject],
      );
      await one("delete from suggestions where user_id = $1 and subject = $2 returning id", [probeUserId, probeSuggestionSubject]);
      const probeSuggestionId = await one(
        `insert into suggestions (user_id, subject, title, status, messages_count, last_message_at, last_sender, created_at, updated_at)
         values ($1, $2, $3, $4, 1, now(), $5, now(), now()) returning id`,
        [probeUserId, probeSuggestionSubject, probeSuggestionTitle, "open", "user"],
      );
      // ⚠️ پیام اول گفتگو قابل حذف نیست (کنترلر 400 می‌دهد)، پس دو پیام درج
      //    می‌شود و کیس حذف روی پیام دوم اجرا می‌شود.
      await one(
        `insert into suggestion_messages (suggestion_id, sender_type, sender_id, sender_name, body, created_at)
         values ($1, $2, $3, $4, $5, now() - interval '1 minute') returning id`,
        [probeSuggestionId, "user", probeUserId, "probe", "load-test first message"],
      );
      const probeMessageId = await one(
        `insert into suggestion_messages (suggestion_id, sender_type, sender_id, sender_name, body, created_at)
         values ($1, $2, $3, $4, $5, now()) returning id`,
        [probeSuggestionId, "user", probeUserId, "probe", "load-test second message"],
      );
      // ✅ استان فعلی پروندهٔ پورتال — PATCH /api/portal/profile همان مقدار را
      //    می‌نویسد تا کیس آپلودها بدون drift اجرا شود (خالی ⇒ مقدار معتبر).
      const portalProvince = await one(
        "select coalesce(nullif(province, ''), 'تهران') as id from customer_personal_information where id = $1",
        [customerId],
      );
      // ✅ شمارهٔ موبایل پروندهٔ پورتال + دو شمارهٔ probe برای زنجیرهٔ
      //    request → confirm → request → confirm.
      //    ⚠️ چرا به مقدار seed برنمی‌گردیم؟ seed شمارهٔ ۱۰ رقمی می‌سازد
      //    (setup/seed-portal.mjs: mobile("7", seq)) و validateMobileChange
      //    «شمارهٔ جدید» را ۱۱ رقمی و با ۰۹ می‌خواهد ⇒ درخواست بازگشت به آن
      //    مقدار ۴۰۰ می‌گیرد. پس هر ران به یک شمارهٔ معتبر probe تمام می‌شود.
      //    قرارداد: اولی ≠ مقدار فعلی (وگرنه «یکسان است» ۴۰۰)، دومی ≠ اولی.
      //    نتیجه: از ران دوم به بعد هر ران همان‌جا تمام می‌شود که شروع شده
      //    (نقطهٔ ثابت A↔A و B↔B؛ فقط ران اول از seed ده‌رقمی به B می‌رسد).
      const portalMobileCurrent = await one(
        "select mobile_number as id from customer_personal_information where id = $1",
        [customerId],
      );
      // 🧹 janitor: چالش‌های purpose=profile_mobile برای همین کاربر (سقف ۸ در
      //    ساعت + هر چالش pending جامانده از ران کرش‌شده) و لاگ پیامک همان
      //    purpose (sendCode آن را بدون customer_id می‌نویسد).
      if (portalUserId) {
        await client.query(
          "delete from login_challenges where purpose = 'profile_mobile' and user_id = $1",
          [portalUserId],
        );
      }
      await client.query("delete from sms_logs where type = 'otp_profile_mobile'");

      const MOBILE_CANDIDATES = ["09120000011", "09120000012"];
      // «آزاد» = هیچ پرونده/کاربرِ دیگری این شماره را ندارد (خودِ همین پرونده
      // و همین کاربر استثنا هستند، وگرنه شمارهٔ فعلی همیشه «اشغال» می‌شد).
      const mobileFree = async (mobile) => {
        const { rows } = await client.query(
          `select (select count(1) from customer_personal_information
                    where mobile_number = $1 and id <> $2)
                + (select count(1) from users
                    where mobile_number = $1 and id <> $3) as n`,
          [mobile, customerId, portalUserId ?? 0],
        );
        return Number(rows[0]?.n || 0) === 0;
      };
      const freeMobiles = [];
      for (const candidate of MOBILE_CANDIDATES) {
        if (await mobileFree(candidate)) freeMobiles.push(candidate);
      }
      const currentMobile = String(portalMobileCurrent || "").trim();
      const portalMobile = freeMobiles.find((mobile) => mobile !== currentMobile);
      const portalMobileAlt = freeMobiles.find((mobile) => mobile !== portalMobile);
      if (!portalMobile || !portalMobileAlt) {
        throw new Error(
          `portal mobile chain needs two free probe numbers (${MOBILE_CANDIDATES.join(", ")}); ` +
            `current profile mobile="${currentMobile}" free=[${freeMobiles.join(", ")}]`,
        );
      }
      // ✅ دو چالشِ «تغییر موبایل» با کدِ معلوم، دقیقاً با همان ستون‌هایی که
      //    otpService.createChallenge می‌نویسد — ولی بدون ارسال پیامک.
      //    چرا لازم است؟ در این محیط میزبان sandbox سرویس پیامک resolve نمی‌شود
      //    (getaddrinfo ENOTFOUND) و createChallenge با sms_failed برمی‌گردد؛
      //    پس ردیف چالشی ساخته نمی‌شد و مسیر confirm هرگز به 2xx نمی‌رسید.
      //    کد OTP همان OTP_TEST_CODE است و code_hash با همان فلفلی ساخته می‌شود
      //    که بک‌اند از Backend/.env می‌خواند ⇒ مقایسهٔ هش واقعی سنجیده می‌شود.
      const tagDigits = String(env.runTag).replace(/[^0-9]/g, "");
      const mobileChallengeId = `lt${tagDigits}_mobile_a`;
      const mobileRestoreChallengeId = `lt${tagDigits}_mobile_b`;
      const backendEnv = parseEnvFile(path.join(ROOT, "Backend", ".env"));
      const otpPepper = String(process.env.OTP_PEPPER ?? backendEnv.OTP_PEPPER ?? "");
      const otpTestCode = String(env.otpTestCode);
      const codeHash = crypto
        .createHash("sha256")
        .update(`${otpTestCode}:${otpPepper}`)
        .digest("hex");
      const stageMobileChallenge = async (challengeId, mobile) => {
        await one(
          `insert into login_challenges
             (challenge_id, user_id, username, role, purpose, code_hash, expires_at,
              mobile_masked, status, payload)
           values ($1, $2, $3, $4, 'profile_mobile', $5, now() + interval '10 minutes',
                   $6, 'pending', $7::jsonb)
           returning challenge_id as id`,
          [
            challengeId,
            portalUserId,
            `lt${tagDigits}_c0001`,
            "customer",
            codeHash,
            mobile.length >= 8 ? `${mobile.slice(0, 4)}***${mobile.slice(-4)}` : null,
            JSON.stringify({ mobile_number: mobile, staged_by: "build-coverage-plan" }),
          ],
        );
      };
      await stageMobileChallenge(mobileChallengeId, portalMobile);
      await stageMobileChallenge(mobileRestoreChallengeId, portalMobileAlt);
      // 🧹 کاربر probe آپلودها (POST /api/users/register) هر ران تازه ساخته
      //    می‌شود؛ وگرنه نام کاربری/ایمیل یکتا در ران دوم ۴۰۰ می‌گیرد.
      await one(
        "delete from users where username = $1 returning id",
        [`lt${String(env.runTag).replace(/[^0-9]/g, "")}_probe_upload_user`],
      );
      // ✅ ثبت‌نام عمومی در دیتاست بسته است؛ این کیس‌ها فقط با پرچم باز اجرا
      //    می‌شوند و cleanup.mjs در teardown همین ردیف را پاک می‌کند.
      await one(
        "insert into app_settings (key, value, created_at, updated_at) select $1::varchar, $2::text, now(), now() where not exists (select 1 from app_settings where key = $1::varchar) returning id",
        ["registration_enabled", "true"],
      );
      await one("update app_settings set value = $2, updated_at = now() where key = $1 returning id", [
        "registration_enabled",
        "true",
      ]);
      const digits = String(env.runTag).replace(/[^0-9]/g, "");
      const regProbeUser = `lt${digits}_probe_reg_approve`;
      await one("delete from registration_requests where username = $1 returning id", [regProbeUser]);
      const probeRegistrationId = await one(
        `insert into registration_requests
           (first_name, last_name, username, email, mobile_number, password_hash, status,
            customer_type_id, province, county, farm_name, note, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, now(), now())
         returning id`,
        [
          "lt",
          "probe",
          regProbeUser,
          `${digits}_reg_approve@loadtest.local`,
          "09120000003",
          PROBE_PASSWORD_HASH,
          "pending",
          regCustomerTypeId,
          "تهران",
          "تهران",
          `${digits}_reg_farm`,
          "load-test registration",
        ],
      );
      // 🧹 خروجیِ تأییدها: approve ثبت‌نام یک کاربر (و در حالت new یک پروندهٔ
      //    مشتری) می‌سازد و approve پورتال یک واحد — همه با نام/نام‌کاربری تگ‌دار.
      //    بدون این پاک‌سازی، ران دوم به ۴۰۰/۴۰۹ یکتایی می‌خورد.
      await one("delete from users where username = $1 returning id", [`lt${digits}_probe_reg_approve`]);
      await one("delete from customer_personal_information where full_name = $1 returning id", [
        `lt${digits}_probe_reg_customer`,
      ]);
      await one("delete from units where unit_name like $1 returning id", [`lt${digits}_probe_portal_%`]);
      const regProbeRejectUser = `lt${digits}_probe_reg_reject`;
      await one("delete from registration_requests where username = $1 returning id", [regProbeRejectUser]);
      const probeRegistrationRejectId = await one(
        `insert into registration_requests
           (first_name, last_name, username, email, mobile_number, password_hash, status,
            customer_type_id, province, county, farm_name, note, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, now(), now())
         returning id`,
        [
          "lt",
          "probe",
          regProbeRejectUser,
          `${digits}_reg_reject@loadtest.local`,
          "09120000005",
          PROBE_PASSWORD_HASH,
          "pending",
          regCustomerTypeId,
          "تهران",
          "تهران",
          `${digits}_reg_farm2`,
          "load-test registration (reject)",
        ],
      );
      const portalProbeMarker = `lt${digits}_probe_portal_`;
      await one(
        "delete from portal_requests where customer_id = $1 and payload->>'unit_name' like $2 returning id",
        [customerId, `${portalProbeMarker}%`],
      );
      const probePortalApproveId = await one(
        `insert into portal_requests (customer_id, request_type, status, payload, created_at, updated_at)
         values ($1, $2, $3, $4::jsonb, now(), now()) returning id`,
        [customerId, "unit_create", "pending", JSON.stringify({
            unit_name: `${portalProbeMarker}unit_approve`,
            address: "load-test unit address",
            hall_count: 1,
            capacity: 1000,
            // شمارهٔ پروندهٔ مشتری همیشه ۱۱ رقمی نیست؛ اعتبارسنجی واحد
            // شمارهٔ ۱۱ رقمی می‌خواهد، پس صریح داده می‌شود.
            manager_name: "lt probe",
            manager_phone: "09120000006",
          })],
      );
      const probePortalRejectId = await one(
        `insert into portal_requests (customer_id, request_type, status, payload, created_at, updated_at)
         values ($1, $2, $3, $4::jsonb, now(), now()) returning id`,
        [customerId, "unit_create", "pending", JSON.stringify({ unit_name: `${portalProbeMarker}unit_reject` })],
      );
      const weekly = await one(
        "select id from weekly_management where customer_id = $1 order by week_number, id limit 1",
      );
      const portalWeekly = await one(
        `select w.id from weekly_management w
           join chick_placements p on p.id = w.chick_placement_id and p.customer_id = w.customer_id
          where w.customer_id = $1 order by w.week_number, w.id limit 1`,
      );
      return {
        unitId: row.unit_id ?? null,
        hallId: row.hall_id ?? null,
        flockId: row.flock_id ?? null,
        placementId: row.placement_id ?? null,
        weeklyId: weekly,
        portalWeeklyId: portalWeekly ?? weekly,
        visitId: await one("select id from visit_reports where customer_id = $1 order by id limit 1"),
        attachmentId: await one(
          `select a.id from visit_report_attachments a
             join visit_reports v on v.id = a.visit_report_id
            where v.customer_id = $1 order by a.id limit 1`,
        ),
        documentId: await one("select id from portal_documents where customer_id = $1 order by id limit 1"),
        completionId: await one("select id from flock_completions where customer_id = $1 order by id limit 1"),
        portalRequestId: await one("select id from portal_requests where customer_id = $1 order by id limit 1"),
        // breed standards and any write that needs a breed reference
        breedId: await one("select id from chicken_breeds order by id limit 1", []),
        probeVisitId,
        probeUserId,
        regCustomerTypeId,
        probePlacementId,
        chainPlacementId,
        probeAttachmentId,
        probeSuggestionId,
        probeMessageId,
        portalProvince,
        portalMobile,
        portalMobileAlt,
        mobileChallengeId,
        mobileRestoreChallengeId,
        probeRegistrationId,
        probeRegistrationRejectId,
        probePortalApproveId,
        probePortalRejectId,
        chickSourceId,
        freeHallId,
        freeUnitId,
        realPlacementId,
        realHallId,
        freeWeekNumber,
        probeActivePlacementId,
        probeActiveHallId,
        // نشست ساختگیِ make-jwt برای کیس «بستن یک نشست»
        probeSessionId: await one(
          "select id from user_sessions where sid like 'lt%probe_session' order by id desc limit 1",
          [],
        ),
      };
    },
    "coverage-plan",
  );
}


function actorFor(endpoint) {
  const expect = endpoint.access?.expect || {};
  const roles = endpoint.guards?.roles;
  if (endpoint.guards?.protect === false && (!roles || roles.length === 0)) return "anonymous";
  if (expect.super_admin === "2xx") return "sa";
  if (expect.customer === "2xx") return "c0001";
  if (expect.expert === "2xx") return "ex1";
  if (expect.admin === "2xx") return "ad";
  if (expect.sub_admin === "2xx") return "sub";
  if (expect.anonymous === "2xx") return "anonymous";
  // No role can succeed: exercise the guard with the most privileged actor and
  // let the expectation below carry the 401/403.
  return "sa";
}

const ROLE_OF = {
  sa: "super_admin",
  ad: "admin",
  sub: "sub_admin",
  ex1: "expert",
  ex2: "expert",
  ro: "admin",
  pairA: "customer",
  pairB: "customer",
  c0001: "customer",
  nolink: "customer",
  inactive: "customer",
  pending: "customer",
  blocked: "customer",
  anonymous: "anonymous",
};

function expectFor(endpoint, actor, paramsResolved, emptyModule) {
  const expect = endpoint.access?.expect || {};
  const wanted = expect[ROLE_OF[actor]] || expect.anonymous || "2xx";
  if (wanted === "401") return { list: [401], why: `role ${ROLE_OF[actor]} expects 401` };
  if (wanted === "403") return { list: [403], why: `role ${ROLE_OF[actor]} expects 403` };
  if (wanted === "404") return { list: [404], why: `role ${ROLE_OF[actor]} expects 404` };

  // 2xx: a resolved :id should return 200; an unseeded entity type may
  // legitimately 404 from the controller (row absent), and Express returns 404
  // for conditionally-mounted routes.
  const list = [200];
  if (!paramsResolved || endpoint.conditional || emptyModule) list.push(404);
  let why;
  if (!paramsResolved) {
    why = `role ${ROLE_OF[actor]} expects 2xx; no fixture rows for this entity type (404 tolerated)`;
  } else if (emptyModule) {
    why = `role ${ROLE_OF[actor]} expects 2xx; ${EMPTY_TABLE_MODULES[endpoint.module]} is empty in dataset S (404 tolerated)`;
  } else {
    why = `role ${ROLE_OF[actor]} expects 2xx with real fixture ids`;
  }
  return { list, why };
}

function resolvePath(endpoint, ids) {
  let unresolved = null;
  const overrides = ENDPOINT_PARAMS[endpoint.id] || {};

  const path = endpoint.fullPath.replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, (_, param) => {
    const key = overrides[param] || PARAM_MAP[`${endpoint.module}:${param}`];

    if (key === "pageKey") return "about";
    if (key === "stateName") return encodeURIComponent("Tehran");
    if (key === "roleName") return "expert";
    if (!key || key === "missingId") {
      unresolved = `${param} (${key === "missingId" ? "entity not seeded" : "no mapping"})`;
      return String(MISSING_ID);
    }
    const value = ids[key];
    if (value === null || value === undefined) {
      unresolved = `${param} (${key})`;
      return String(MISSING_ID);
    }
    return String(value);
  });

  const query = ENDPOINT_QUERY[endpoint.id] ? ENDPOINT_QUERY[endpoint.id](ids) : "";
  return { url: `${path}${query}`, unresolved };
}

function buildPlan(matrix, ids, skipIds, emptyModules) {
  const skipped = [];
  const entries = [];

  for (const endpoint of matrix.endpoints) {
    if (endpoint.method !== "GET") continue;
    const skip = skipIds.get(endpoint.id);
    if (skip) {
      skipped.push({ id: endpoint.id, module: endpoint.module, skip });
      continue;
    }
    const actor = actorFor(endpoint);
    const { url, unresolved } = resolvePath(endpoint, ids);
    const { list, why } = expectFor(endpoint, actor, !unresolved, emptyModules.has(endpoint.module));
    entries.push({
      id: endpoint.id,
      module: endpoint.module,
      url,
      actor,
      expect: list,
      why: unresolved ? `${why} [unresolved: ${unresolved}]` : why,
      conditional: Boolean(endpoint.conditional),
    });
  }

  return { entries, skipped };
}

// Which fixture-relevant tables are empty in dataset S. Data-driven on purpose:
// when a future seed starts populating hall_hygiene or flock_completions, the
// 404 tolerance disappears from the plan by itself.
async function emptyModuleTables(env) {
  return withPg(
    env,
    async (client) => {
      const empty = new Set();
      for (const [module, table] of Object.entries(EMPTY_TABLE_MODULES)) {
        const { rows } = await client.query(`select count(*)::int as n from ${table}`);
        if (!rows[0].n) empty.add(module);
      }
      return empty;
    },
    "coverage-plan",
  );
}

async function main() {
  const matrix = readJson(MATRIX_FILE, "endpoint matrix (run build/build-endpoint-matrix.mjs)");
  const fixtures = readJson(
    path.join(env.paths.runsDir, env.runTag, "fixtures.json"),
    "fixtures (run setup/seed-portal.mjs)",
  );
  const jwts = readJson(path.join(env.paths.runsDir, env.runTag, "jwts.json"), "tokens (run setup/make-jwt.mjs)");

  if (fixtures.runId !== env.runTag || jwts.runId !== env.runTag) {
    throw new Error(
      `run id mismatch: fixtures=${fixtures.runId} jwts=${jwts.runId} expected=${env.runTag}`,
    );
  }

  const portalUser = fixtures.portalUsers[0];
  const staffUser = jwts.staff.find((member) => member.key === "ex1");
  const ids = await fixtureIds(env, portalUser.customerId, portalUser.userId);

  const missing = Object.entries(ids)
    .filter(([, value]) => value === null || value === undefined)
    .map(([key]) => key);
  if (!ids.unitId || !ids.hallId || !ids.flockId || !ids.placementId) {
    throw new Error(`portal fixture chain incomplete for customer ${portalUser.customerId}: ${missing.join(", ")}`);
  }

  Object.assign(ids, {
    customerId: portalUser.customerId,
    staffUserId: staffUser.id,
  });

  const skipIds = new Map((matrix.skipRegister || []).map((entry) => [entry.id, entry]));
  const emptyModules = await emptyModuleTables(env);
  const { entries, skipped } = buildPlan(matrix, ids, skipIds, emptyModules);

  const gets = matrix.endpoints.filter((endpoint) => endpoint.method === "GET").length;
  if (entries.length + skipped.length !== gets) {
    throw new Error(`plan covers ${entries.length + skipped.length} GETs but the matrix has ${gets}`);
  }

  const plan = {
    schemaVersion: 1,
    runId: env.runTag,
    generatedAt: new Date().toISOString(),
    baseUrl: env.baseUrl,
    fixtures: {
      customerId: ids.customerId,
      staffUserId: ids.staffUserId,
      unitId: ids.unitId,
      hallId: ids.hallId,
      flockId: ids.flockId,
      placementId: ids.placementId,
      weeklyId: ids.weeklyId,
      portalWeeklyId: ids.portalWeeklyId,
      visitId: ids.visitId,
      documentId: ids.documentId,
      breedId: ids.breedId,
      probeSessionId: ids.probeSessionId,
      probeVisitId: ids.probeVisitId,
      probeUserId: ids.probeUserId,
      regCustomerTypeId: ids.regCustomerTypeId,
      probePlacementId: ids.probePlacementId,
      chainPlacementId: ids.chainPlacementId,
      probeAttachmentId: ids.probeAttachmentId,
      probeSuggestionId: ids.probeSuggestionId,
      probeMessageId: ids.probeMessageId,
      portalProvince: ids.portalProvince,
      portalMobile: ids.portalMobile,
      portalMobileAlt: ids.portalMobileAlt,
      mobileChallengeId: ids.mobileChallengeId,
      mobileRestoreChallengeId: ids.mobileRestoreChallengeId,
      probeRegistrationId: ids.probeRegistrationId,
      probeRegistrationRejectId: ids.probeRegistrationRejectId,
      probePortalApproveId: ids.probePortalApproveId,
      probePortalRejectId: ids.probePortalRejectId,
      chickSourceId: ids.chickSourceId,
      freeHallId: ids.freeHallId,
      freeUnitId: ids.freeUnitId,
      realPlacementId: ids.realPlacementId,
      realHallId: ids.realHallId,
      freeWeekNumber: ids.freeWeekNumber,
      probeActivePlacementId: ids.probeActivePlacementId,
      probeActiveHallId: ids.probeActiveHallId,
      attachmentId: ids.attachmentId,
      completionId: ids.completionId,
      portalRequestId: ids.portalRequestId,
    },
    counts: { gets, executed: entries.length, skipped: skipped.length },
    entries,
    skipped,
  };

  fs.mkdirSync(path.dirname(PLAN_FILE), { recursive: true });
  fs.writeFileSync(PLAN_FILE, `${JSON.stringify(plan, null, 2)}\n`, "utf8");

  const byActor = entries.reduce((acc, entry) => {
    acc[entry.actor] = (acc[entry.actor] || 0) + 1;
    return acc;
  }, {});

  console.log("");
  console.log(`SKB-CRM 2.0.0 — coverage plan (${env.runTag})`);
  console.log(`  matrix   : ${gets} GETs → ${entries.length} executed + ${skipped.length} skipped`);
  console.log(`  actors   : ${Object.entries(byActor).map(([key, n]) => `${key}=${n}`).join(" ")}`);
  console.log(
    `  fixtures : customer=${ids.customerId} unit=${ids.unitId} hall=${ids.hallId} flock=${ids.flockId} placement=${ids.placementId}`,
  );
  console.log(`  written  : ${path.relative(ROOT, PLAN_FILE).replace(/\\/g, "/")}`);
  console.log("");
}

main().catch((error) => {
  console.error(`[build-coverage-plan] ${error.message}`);
  process.exitCode = 1;
});
