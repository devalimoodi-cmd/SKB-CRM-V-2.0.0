// ============================================================
// services/portalRequestRules.js
// قواعد خالصِ «درخواست‌های فارم» — موج ۱۳.۱۱
// ------------------------------------------------------------
//  این فایل هیچ کوئری‌ای نمی‌زند و هیچ ماژول دیتابیسی نمی‌شناسد؛
//  فقط تصمیم می‌گیرد «چه چیزی مجاز است» و «چه وضعیتی درست است».
//  چرا جدا؟
//   ۱) صف کارشناس و فرم مشتری باید **یک** منبع اعتبارسنجی داشته
//      باشند؛ اگر دو نسخه شود، تأیید کارشناس چیزی را می‌پذیرد که
//      فرم رد می‌کند (یا بدتر: برعکس).
//   ۲) تست بدون دیتابیس می‌تواند همین منطق را اجرا کند
//      (Backend/portal-request-test.mjs).
// ------------------------------------------------------------
// 🔒 قواعد تغییرناپذیر:
//  ۱) `sanitizePayload` فقط کلیدهای سفیدِ همان نوع را نگه می‌دارد؛
//     `customer_id` / `status` / `reviewed_by` / هر کلید دیگرِ بدنه
//     **حذف** می‌شود. هیچ کنترلری بدنهٔ خام را ذخیره نمی‌کند.
//  ۲) `validatePayload` برای واحد/جوجه‌ریزی به همان اعتبارسنجی‌های
//     موجود (validations/*) تکیه می‌کند تا قاعده دو نسخه نشود؛
//     فیلدهایی که مشتری پر نمی‌کند (مثل مدیر واحد) در لایهٔ اعمال
//     از پروندهٔ مشتری تکمیل می‌شوند (services/portalRequestService).
//  ۳) گذارهای وضعیت تابع‌اند، نه آرایهٔ مقادیر دمدستی: هر تغییری
//     باید از approvalPatch/rejectionPatch/cancelPatch بگذرد.
//  ۴) نمای خروجی مشتری هرگز ستون‌های ممیزی (IP/User-Agent/بازبین)
//     را برنمی‌گرداند.
// ============================================================
"use strict";

const { validateUnitData } = require("../validations/unitValidation");
const {
  validateChickPlacement,
} = require("../validations/chickPlacementValidation");
// ✅ ۱۳.۱۴: اعتبارسنجی هفتگیِ کارشناس (یک منبع — بدون نسخهٔ دوم)
const { validateWeeklyData } = require("../validations/weeklyValidation");
// ✅ ۱۳.۱۳: اعتبارسنجی/فهرست سفید «اطلاعات تکمیلی سالن» از یک منبع
// (همان ماژولی که مسیر کارشناس اجرا می‌کند ⇒ نسخهٔ دوم ساخته نمی‌شود).
const {
  HALL_DETAIL_VALIDATORS,
  HALL_DETAIL_FIELDS,
} = require("../validations/hallDetailValidation");

// ============================================
// ۱) انواع درخواست و برچسب‌ها
// ============================================
const REQUEST_TYPES = [
  {
    key: "unit_create",
    label: "ثبت واحد مرغداری",
    description: "افزودن یک واحد تازه به پروندهٔ خودتان",
    icon: "fa-building",
  },
  {
    key: "hall_create",
    label: "ثبت سالن",
    description: "افزودن سالن به یکی از واحدهای موجود شما",
    icon: "fa-warehouse",
  },
  {
    key: "placement_create",
    label: "ثبت جوجه‌ریزی",
    description: "ثبت دورهٔ تازه در یکی از سالن‌های شما",
    icon: "fa-egg",
  },
  // --------------------------------------------
  // ✅ ۱۳.۱۳ — ویرایش/حذف واحد و سالن
  // --------------------------------------------
  {
    key: "unit_update",
    label: "ویرایش واحد مرغداری",
    description: "اصلاح نام، آدرس، ظرفیت یا اطلاعات تماس واحد",
    icon: "fa-pen-to-square",
    destructive: false,
    target: "unit_id",
  },
  {
    key: "unit_delete",
    label: "حذف واحد مرغداری",
    description:
      "حذف واحد همراه همهٔ سالن‌ها، دوره‌ها، هفته‌ها و بازدیدهای آن (بازگشت‌ناپذیر)",
    icon: "fa-trash-can",
    destructive: true,
    target: "unit_id",
  },
  {
    key: "hall_update",
    label: "ویرایش سالن",
    description: "اصلاح نام، شماره، ظرفیت یا مشخصات ساختمانی سالن",
    icon: "fa-pen-to-square",
    destructive: false,
    target: "hall_id",
  },
  {
    key: "hall_delete",
    label: "حذف سالن",
    description: "حذف سالن از واحد (سوابق بازدید و هفته‌ها دست‌نخورده می‌ماند)",
    icon: "fa-trash-can",
    destructive: true,
    target: "hall_id",
  },
  // --------------------------------------------
  // ✅ ۱۳.۱۳ — اطلاعات تکمیلی سالن (چهار حوزه)
  // --------------------------------------------
  {
    key: "hall_physical_save",
    label: "ثبت اطلاعات فیزیکی سالن",
    description: "ابعاد، مساحت و نوع کف سالن",
    icon: "fa-ruler-combined",
    destructive: false,
    target: "hall_id",
  },
  {
    key: "hall_system_save",
    label: "ثبت سیستم‌های سالن",
    description: "گرمایش، سرمایش، تهویه، فن، روشنایی و ردیف‌های تجهیزات",
    icon: "fa-fan",
    destructive: false,
    target: "hall_id",
  },
  {
    key: "hall_water_feed_save",
    label: "ثبت آب‌خوری و دان‌خوری",
    description: "نوع آب‌خوری/دان‌خوری و تعداد خطوط آب و دان",
    icon: "fa-droplet",
    destructive: false,
    target: "hall_id",
  },
  {
    key: "hall_hygiene_save",
    label: "ثبت بهداشت سالن",
    description: "تاریخ شست‌وشو، ضدعفونی و نوع مادهٔ ضدعفونی",
    icon: "fa-pump-medical",
    destructive: false,
    target: "hall_id",
  },
  // --------------------------------------------
  // ✅ ۱۳.۱۴ — مدیریت دوره/جوجه‌ریزی
  // --------------------------------------------
  {
    key: "placement_update",
    label: "ویرایش جوجه‌ریزی",
    description: "اصلاح تاریخ، مبدأ، نژاد، وزن اولیه یا تعداد جوجه‌ریزی",
    icon: "fa-pen-to-square",
    destructive: false,
    target: "placement_id",
  },
  {
    key: "placement_delete",
    label: "حذف جوجه‌ریزی",
    description: "حذف دوره به‌همراه هفته‌های ثبت‌شدهٔ آن (بازگشت‌ناپذیر)",
    icon: "fa-trash-can",
    destructive: true,
    target: "placement_id",
  },
  {
    key: "placement_activate",
    label: "فعال‌سازی دوره",
    description: "دورهٔ جاری سالن را فعال کنید (دورهٔ فعال قبلی غیرفعال می‌شود)",
    icon: "fa-circle-play",
    destructive: false,
    target: "placement_id",
  },
  {
    key: "placement_deactivate",
    label: "پایان دوره",
    description: "دورهٔ جاری سالن را غیرفعال کنید (بدون جایگزین)",
    icon: "fa-circle-stop",
    destructive: false,
    target: "placement_id",
  },
  // --------------------------------------------
  // ✅ ۱۴.۶ — ویرایش/حذف «گله» (گروه همهٔ دوره‌های یک واحد)
  // --------------------------------------------
  {
    key: "flock_update",
    label: "ویرایش گله",
    description:
      "تغییر شمارهٔ گله یا توضیح آن (تاریخ جوجه‌ریزی فقط وقتی هفته‌ای ثبت نشده باشد)",
    icon: "fa-pen-to-square",
    destructive: false,
    target: "flock_id",
  },
  {
    key: "flock_delete",
    label: "حذف گله",
    description:
      "حذف گله همراه همهٔ دوره‌ها، هفته‌ها و سوابق پایان دورهٔ آن (بازگشت‌ناپذیر)",
    icon: "fa-trash-can",
    destructive: true,
    target: "flock_id",
  },
  // --------------------------------------------
  // ✅ ۱۳.۱۴ — اطلاعات هفتگی دوره
  // --------------------------------------------
  {
    key: "weekly_create",
    label: "ثبت اطلاعات هفتگی",
    description: "ثبت هفتهٔ تازه برای یکی از دوره‌های فعال شما",
    icon: "fa-calendar-plus",
    destructive: false,
    target: "chick_placement_id",
  },
  {
    key: "weekly_update",
    label: "ویرایش اطلاعات هفتگی",
    description: "اصلاح اعداد و توضیحات یک هفتهٔ ثبت‌شده",
    icon: "fa-calendar-check",
    destructive: false,
    target: "weekly_id",
  },
  {
    key: "weekly_delete",
    label: "حذف اطلاعات هفتگی",
    description: "حذف یک هفتهٔ ثبت‌شده و آیتم‌های وابستهٔ آن (بازگشت‌ناپذیر)",
    icon: "fa-calendar-xmark",
    destructive: true,
    target: "weekly_id",
  },
  {
    key: "completion_submit",
    label: "ثبت پایان دوره",
    description: "ثبت اطلاعات پایان دوره یک گله برای تأیید کارشناس",
    icon: "fa-flag-checkered",
    destructive: false,
    target: "flock_id",
  },
];

const REQUEST_TYPE_KEYS = REQUEST_TYPES.map((item) => item.key);

const typeOf = (key) => REQUEST_TYPES.find((item) => item.key === key) || null;

const typeLabel = (key) => {
  const found = typeOf(key);
  return found ? found.label : String(key || "");
};

const isRequestType = (key) => Boolean(typeOf(key));

// ✅ ۱۳.۱۳: انواع «حذف» برای هشدار مودال بازبینی و مستندات
const DESTRUCTIVE_TYPES = REQUEST_TYPES.filter((item) => item.destructive).map(
  (item) => item.key,
);

const isDestructiveType = (key) => DESTRUCTIVE_TYPES.includes(key);

// ============================================
// ✅ ۱۴.۲ — «ثبت بی‌واسطه» (بدون صف تأیید)
// ------------------------------------------------------------
//  تصمیم محصول (موج ۱۴.۲): هر ۱۹ نوع نوشتن پورتال **بی‌درنگ** اعمال
//  می‌شود و کارشناس «صف تأیید» ندارد؛ فقط «لاگ ثبت مشتریان» را
//  می‌بیند. بنابراین:
//    • DIRECT_TYPES = همهٔ نوع‌ها ⇒ هیچ ردیفی در وضعیت pending نمی‌ماند.
//    • APPROVAL_TYPES خالی است و فقط برای سازگاری/گاردها نگه داشته
//      می‌شود (ردیف‌های pending قدیمی همچنان با approve/reject
//      تعیین‌تکلیف می‌شوند).
//  🔒 این فهرست **مجوز** نمی‌دهد؛ فقط «چگونه اعمال شود» را تعیین
//     می‌کند. مالکیت/اعتبارسنجی/سقف‌ها همان مسیر قبلی‌اند.
// ============================================
const DIRECT_TYPES = REQUEST_TYPE_KEYS.slice();

const isDirectType = (key) => DIRECT_TYPES.includes(key);

const APPROVAL_TYPES = REQUEST_TYPE_KEYS.filter(
  (key) => !DIRECT_TYPES.includes(key),
);

// ستون شناسهٔ ردیف هدفِ هر نوع (برای بررسی مالکیت در لایهٔ اعمال)
const targetFieldOf = (key) => {
  const found = typeOf(key);
  return found ? found.target || null : null;
};

// ============================================
// ✅ ۱۳.۲۳ — گروه هر نوع («هر بخش، درخواست‌های خودش»)
// ------------------------------------------------------------
//  چرا نگاشت جدا و نه فیلد `group` در هر آیتم؟ چون آرایهٔ REQUEST_TYPES
//  آینهٔ چند گارد و سند است؛ نگاشت جدا صفر تغییر در شکل پاسخ می‌دهد و
//  همان پنج گروه `FARM_FORM_GROUPS` کلاینت را آینه می‌کند.
//  🔒 فیلتر گروه فقط «نمایش» را تنگ می‌کند؛ مالکیت و وضعیت دست‌نخورده.
// ============================================
const REQUEST_TYPE_GROUPS = {
  unit_create: "unit",
  unit_update: "unit",
  unit_delete: "unit",
  hall_create: "hall",
  hall_update: "hall",
  hall_delete: "hall",
  hall_physical_save: "hall_details",
  hall_system_save: "hall_details",
  hall_water_feed_save: "hall_details",
  hall_hygiene_save: "hall_details",
  placement_create: "placement",
  placement_update: "placement",
  placement_activate: "placement",
  placement_deactivate: "placement",
  placement_delete: "placement",
  // ✅ ۱۴.۶ — ویرایش/حذف گله در همان گروه «دوره»
  flock_update: "placement",
  flock_delete: "placement",
  weekly_create: "weekly",
  weekly_update: "weekly",
  weekly_delete: "weekly",
  completion_submit: "completion",
};

const REQUEST_GROUP_KEYS = [
  "unit",
  "hall",
  "hall_details",
  "placement",
  "weekly",
  "completion",
];

const groupOf = (key) => REQUEST_TYPE_GROUPS[key] || "";

const keysOfGroup = (group) =>
  Object.keys(REQUEST_TYPE_GROUPS).filter(
    (key) => REQUEST_TYPE_GROUPS[key] === group,
  );

// «unit,hall» یا «unit» ⇒ { groups:[…], keys:[…] } — ورودی نامعتبر ⇒ null
const normalizeGroupFilter = (value) => {
  const raw = String(value == null ? "" : value).trim();
  if (!raw || raw === "all" || raw === "همه") return null;
  const groups = raw
    .split(",")
    .map((item) => item.trim())
    .filter((item) => REQUEST_GROUP_KEYS.includes(item));
  if (!groups.length) return null;
  const keys = Object.keys(REQUEST_TYPE_GROUPS).filter((key) =>
    groups.includes(REQUEST_TYPE_GROUPS[key]),
  );
  return keys.length ? { groups, keys } : null;
};

// ============================================
// ۲) وضعیت‌ها
// ------------------------------------------------------------
//  pending   = در انتظار بازبینی کارشناس (تنها وضعیت قابل تأیید/رد)
//  approved  = تأیید و اعمال شد (ردیف واقعی ساخته شد)
//  rejected  = رد شد (دلیل اجباری است و به مشتری نشان داده می‌شود)
//  cancelled = خود مشتری پیش از بازبینی لغو کرد
// ============================================
const PENDING_STATUS = "pending";

const REQUEST_STATUSES = [
  { key: "pending", label: "در انتظار تأیید کارشناس", tone: "warning" },
  { key: "approved", label: "تأییدشده", tone: "success" },
  { key: "rejected", label: "ردشده", tone: "danger" },
  { key: "cancelled", label: "لغوشده", tone: "muted" },
];

const REQUEST_STATUS_KEYS = REQUEST_STATUSES.map((item) => item.key);

const statusOf = (key) =>
  REQUEST_STATUSES.find((item) => item.key === key) || null;

const statusLabel = (key) => {
  const found = statusOf(key);
  return found ? found.label : String(key || "");
};

const isStatus = (key) => Boolean(statusOf(key));

// فیلتر وضعیت/نوع: مقدار ناشناخته ⇒ «همه» (null)، نه خطا
const normalizeStatusFilter = (value) => {
  const raw = String(value == null ? "" : value).trim();
  if (!raw || raw === "all" || raw === "همه") return null;
  return isStatus(raw) ? raw : null;
};

const normalizeTypeFilter = (value) => {
  const raw = String(value == null ? "" : value).trim();
  if (!raw || raw === "all" || raw === "همه") return null;
  return isRequestType(raw) ? raw : null;
};
// ============================================
// ۳) سقف‌ها
// ------------------------------------------------------------
//  MAX_PENDING_REQUESTS: صف کارشناس نباید با ثبت انبوه پر شود؛
//  ۱۰ درخواست باز برای هر پرونده سقف منطقی است (بقیه اول تعیین
//  تکلیف شوند). MAX_PAYLOAD_BYTES: payload در یک ستون JSONB
//  می‌نشیند.
//  ⚠️ ۱۳.۱۳: سقف از ۴KB به ۸KB رفت؛ چون `hall_system_save` می‌تواند
//  تا ۶۰ ردیف تجهیزات داشته باشد (همان سقف اعتبارسنج کارشناس) و
//  ۴KB برای یک درخواست کامل کافی نبود. بقیهٔ انواع از همین سقف
//  مشترک استفاده می‌کنند و همچنان کران‌دار است.
// ============================================
const MAX_PENDING_REQUESTS = 10;
const MAX_PAYLOAD_BYTES = 32768;
// سقف ردیف‌های تجهیزات (همان سقف اعتبارسنج کارشناس) — این‌جا تعریف
// می‌شود تا هم پیام فارسی و هم sanitize از یک عدد بخوانند.
const MAX_LIST_ITEMS = 60;
const MIN_REASON_LENGTH = 3;
const MAX_REASON_LENGTH = 300;
const MAX_NOTE_LENGTH = 300;

const LIMITS = {
  max_pending: MAX_PENDING_REQUESTS,
  max_payload_bytes: MAX_PAYLOAD_BYTES,
  min_reason_length: MIN_REASON_LENGTH,
  max_reason_length: MAX_REASON_LENGTH,
  max_note_length: MAX_NOTE_LENGTH,
};

// ============================================
// ۴) پیام‌های فارسی (یک منبع — کنترلرها از همین‌ها می‌خوانند)
// ============================================
const REQUEST_MESSAGES = {
  unlinked:
    "حساب شما به پروندهٔ مشتری متصل نشده است؛ برای اتصال با مدیر سیستم تماس بگیرید",
  invalid_type: "نوع درخواست معتبر نیست",
  invalid_status: "وضعیت درخواست معتبر نیست",
  payload_empty: "هیچ داده‌ای برای ثبت ارسال نشده است",
  payload_too_large: "حجم اطلاعات درخواست بیش از حد مجاز است",
  validation_failed: "اطلاعات درخواست کامل یا معتبر نیست",
  too_many_pending: `حداکثر ${MAX_PENDING_REQUESTS} درخواست در انتظار تأیید می‌توانید داشته باشید؛ ابتدا وضعیت درخواست‌های قبلی مشخص شود`,
  duplicate_pending:
    "درخواست مشابهی از شما در انتظار تأیید است؛ تا تعیین تکلیف آن، درخواست تکراری ثبت نمی‌شود",
  not_found: "درخواست یافت نشد",
  already_reviewed: "این درخواست قبلاً بررسی شده است",
  reason_required: `دلیل رد الزامی است (حداقل ${MIN_REASON_LENGTH} کاراکتر)`,
  cancel_only_pending: "فقط درخواست‌های در انتظار تأیید قابل لغو هستند",
  apply_failed: "اعمال درخواست ناموفق بود؛ هیچ تغییری در داده‌ها ثبت نشد",
  unit_not_found: "واحد انتخاب‌شده در پروندهٔ شما نیست",
  hall_not_found: "سالن انتخاب‌شده در پروندهٔ شما نیست",
  hall_unit_mismatch: "سالن انتخاب‌شده متعلق به این واحد نیست",
  unit_name_taken: "واحدی با این نام در پروندهٔ شما ثبت شده است",
  hall_number_taken: "سالنی با این شماره در این واحد وجود دارد",
  hall_busy:
    "این سالن در حال حاضر جوجه‌ریزی فعال دارد؛ ابتدا دورهٔ فعلی را پایان دهید",
  flock_not_found: "گلهٔ انتخاب‌شده در پروندهٔ شما نیست",
  flock_not_active: "گلهٔ انتخاب‌شده فعال نیست",
  flock_unit_mismatch: "گلهٔ انتخاب‌شده متعلق به این واحد نیست",
  // ✅ ۱۴.۶ — ویرایش/حذف گله
  flock_number_taken: "گله‌ای با این شماره در این واحد وجود دارد",
  flock_has_weeks:
    "برای این گله هفته ثبت شده است؛ تاریخ جوجه‌ریزی قابل تغییر نیست",
  manager_info_missing:
    "نام و شمارهٔ مدیر واحد نه در درخواست بود و نه در پروندهٔ شما؛ لطفاً آن را در درخواست بنویسید",
  note_too_long: `توضیح درخواست حداکثر ${MAX_NOTE_LENGTH} کاراکتر است`,
  // ✅ ۱۳.۱۳ — ویرایش/حذف/جزئیات
  nothing_to_change: "هیچ تغییری برای ثبت ارسال نشده است",
  // ✅ ۱۴.۴ — پیام‌های «بازتایپ نام واحد» حذف شدند (فیلد از فرم و سرور رفت)
  hall_detail_hall_missing: "سالن انتخاب‌شده در پروندهٔ شما نیست",
  too_many_items: `حداکثر ${MAX_LIST_ITEMS} ردیف تجهیزات برای هر سالن مجاز است`,
  // ✅ ۱۳.۱۴ — دوره/جوجه‌ریزی و اطلاعات هفتگی
  placement_not_found: "جوجه‌ریزی انتخاب‌شده در پروندهٔ شما نیست",
  placement_already_active: "این دوره از قبل فعال است",
  placement_already_inactive: "این دوره از قبل غیرفعال است",
  placement_flock_missing: "این جوجه‌ریزی به گله‌ای متصل نیست",
  weekly_not_found: "اطلاعات هفتگی انتخاب‌شده در پروندهٔ شما نیست",
  week_duplicate: "این هفته برای دورهٔ انتخاب‌شده قبلاً ثبت شده است",
  week_order: "هفته‌ها باید به ترتیب ثبت شوند؛ ابتدا هفتهٔ قبل را ثبت کنید",
  flock_inactive:
    "دورهٔ انتخاب‌شده غیرفعال است؛ برای ثبت یا ویرایش هفته ابتدا آن را فعال کنید",
};
// ============================================
// ۵) فهرست سفید payload به‌ازای هر نوع
// ------------------------------------------------------------
//  ⚠️ هیچ‌کدام از این فهرست‌ها `customer_id`، `status`، `id`،
//  `reviewed_by` یا `unit_status_id` را ندارد؛ پس حتی اگر کلاینت
//  آن‌ها را بفرستد، در sanitizePayload حذف می‌شوند.
// ============================================
// ✅ ۱۳.۱۳: فهرست سفید چهار حوزهٔ جزئیات سالن از همان ماژول کارشناس
// می‌آید (`HALL_DETAIL_FIELDS`). فقط دو تغییر عمدی:
//   • `unit_id` حذف می‌شود ⇒ مشتری نمی‌تواند جزئیات را به واحد دیگری بچسباند
//     (لایهٔ اعمال آن را از خود ردیف سالن تکمیل می‌کند).
//   • `note` (توضیح درخواست) و در سیستم‌ها `items` اضافه می‌شوند.
const hallDetailPayloadKeys = (type, extra = []) => [
  ...(HALL_DETAIL_FIELDS[type] || []).filter((key) => key !== "unit_id"),
  ...extra,
  "note",
];

// ✅ ۱۳.۱۴: فیلدهای هفتگیِ قابل ارسال از پورتال.
// عمداً غایب: `customer_id`/`unit_id`/`hall_id` (از ردیف دوره)،
// `service_expert_id` (تخصیص کارشناس)، `status`/`is_active` (کارشناس).
const WEEKLY_PORTAL_KEYS = [
  "chick_placement_id",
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
  "disease_ids",
  "vaccine_ids",
  "medicine_ids",
  "feed_type_ids",
  "suggestion_ids",
  "note",
];

const ALLOWED_PAYLOAD_KEYS = {
  unit_create: [
    "unit_name",
    "address",
    "hall_count",
    "capacity",
    "longitude",
    "latitude",
    "manager_name",
    "manager_phone",
    "note",
  ],
  // ✅ ۱۴.۲ — نام و شمارهٔ سالن از این پس **سرور** می‌سازد
  // («سالن A - <نام واحد>» و شمارهٔ بعدی) ⇒ کلید ورودی کلاینت حذف شد
  // تا حتی اگر کسی بفرستد، در payload ذخیره نشود.
  hall_create: [
    "unit_id",
    "nominal_capacity",
    "altitude_above_sea",
    "hall_type_id",
    "construction_year",
    "operator_name",
    "note",
  ],
  placement_create: [
    "unit_id",
    "hall_id",
    "placement_date",
    "chick_source_id",
    "breed_id",
    "chick_age_on_arrival",
    "avg_initial_weight",
    "total_chicks_count",
    "placement_density",
    "flock_id",
    "start_new_flock",
    "extra_halls",
    "note",
  ],
  // ✅ ۱۳.۱۳ — ویرایش/حذف
  unit_update: [
    "unit_id",
    "unit_name",
    "address",
    "hall_count",
    "capacity",
    "longitude",
    "latitude",
    "manager_name",
    "manager_phone",
    "note",
  ],
  unit_delete: ["unit_id", "note"],
  hall_update: [
    "hall_id",
    "nominal_capacity",
    "altitude_above_sea",
    "hall_type_id",
    "construction_year",
    "operator_name",
    "note",
  ],
  hall_delete: ["hall_id", "note"],
  // ✅ ۱۳.۱۳ — اطلاعات تکمیلی سالن (بدون `unit_id`: از خود سالن مشتق می‌شود)
  hall_physical_save: hallDetailPayloadKeys("hall_physical_save"),
  hall_system_save: hallDetailPayloadKeys("hall_system_save", ["items"]),
  hall_water_feed_save: hallDetailPayloadKeys("hall_water_feed_save"),
  hall_hygiene_save: hallDetailPayloadKeys("hall_hygiene_save"),
  // ✅ ۱۳.۱۴ — دوره/جوجه‌ریزی (بدون unit_id/hall_id: از خود ردیف)
  placement_update: [
    "placement_id",
    "placement_date",
    "flock_number",
    "chick_source_id",
    "breed_id",
    "chick_age_on_arrival",
    "avg_initial_weight",
    "total_chicks_count",
    "placement_density",
    "note",
  ],
  placement_delete: ["placement_id", "note"],
  placement_activate: ["placement_id", "note"],
  placement_deactivate: ["placement_id", "note"],
  // ✅ ۱۴.۶ — گله (گروه دوره‌های یک واحد)
  flock_update: [
    "flock_id",
    "flock_number",
    "placement_date",
    "notes",
    "note",
  ],
  flock_delete: ["flock_id", "note"],
  // ✅ ۱۳.۱۴ — اطلاعات هفتگی (بدون service_expert_id/status/is_active)
  weekly_create: WEEKLY_PORTAL_KEYS,
  weekly_update: ["weekly_id", ...WEEKLY_PORTAL_KEYS],
  weekly_delete: ["weekly_id", "note"],
  // ✅ پایان دوره — تمام فیلدهای کارشناس (شامل اقتصادی)
  completion_submit: [
    "flock_id",
    "completion_date",
    "completion_type",
    "confirmed_by_customer",
    "slaughter_age_method",
    "slaughter_age_days",
    "slaughter_age_end_days",
    "slaughter_date",
    "slaughter_end_date",
    "slaughter_shipments",
    "slaughterhouse_name",
    "transport_mortality",
    "total_sent",
    "total_live_weight",
    "avg_live_weight",
    "total_feed_intake",
    "system_total_feed",
    "system_last_weight",
    "final_avg_weight",
    "farmer_total_feed",
    "farmer_total_weight",
    "farmer_total_meat",
    "feed_basis",
    "carcass_weight_kg",
    "carcass_yield_percent",
    "price_per_kg",
    "income_total",
    "chick_cost",
    "feed_cost",
    "medication_cost",
    "fuel_cost",
    "labor_cost",
    "other_cost",
    "total_cost",
    "net_profit",
    "profit_percent",
    "farmer_fcr",
    "farmer_epi",
    "farmer_adg_grams",
    "farmer_weight_gain_kg",
    "farmer_survival_percent",
    "final_fcr",
    "epi",
    "adg_grams",
    "total_weight_gain_kg",
    "survival_percent",
    "initial_chicks_count",
    "final_chicks_count",
    "final_week_number",
    "total_mortality",
    "mortality_rate",
    "system_fcr",
    "system_epi",
    "system_adg_grams",
    "system_weight_gain_kg",
    "system_survival_percent",
    "hall_data",
    "notes",
    "note",
  ],
};

// فیلدهای عددی (تبدیل + «خالی ⇒ حذف»)
const NUMERIC_FIELDS = {
  unit_create: ["hall_count", "capacity", "longitude", "latitude"],
  hall_create: [
    "unit_id",
    "nominal_capacity",
    "altitude_above_sea",
    "hall_type_id",
    "construction_year",
  ],
  placement_create: [
    "unit_id",
    "hall_id",
    "chick_source_id",
    "breed_id",
    "chick_age_on_arrival",
    "avg_initial_weight",
    "total_chicks_count",
    "placement_density",
    "flock_id",
  ],
  // ✅ ۱۳.۱۳
  unit_update: ["unit_id", "hall_count", "capacity", "longitude", "latitude"],
  unit_delete: ["unit_id"],
  hall_update: [
    "hall_id",
    "nominal_capacity",
    "altitude_above_sea",
    "hall_type_id",
    "construction_year",
  ],
  hall_delete: ["hall_id"],
  hall_physical_save: [
    "hall_id",
    "length",
    "width",
    "height",
    "area",
    "floor_type_id",
  ],
  hall_system_save: [
    "hall_id",
    "fan_count",
    "heater_count",
    "heating_system_id",
    "cooling_system_id",
    "ventilation_system_id",
    "water_inlet_system_id",
    "lighting_system_id",
  ],
  hall_water_feed_save: [
    "hall_id",
    "waterer_type_id",
    "feeder_type_id",
    "water_lines_count",
    "feed_lines_count",
  ],
  hall_hygiene_save: ["hall_id"],
  // ✅ ۱۳.۱۴
  placement_update: [
    "placement_id",
    "flock_number",
    "chick_source_id",
    "breed_id",
    "chick_age_on_arrival",
    "avg_initial_weight",
    "total_chicks_count",
    "placement_density",
  ],
  placement_delete: ["placement_id"],
  placement_activate: ["placement_id"],
  placement_deactivate: ["placement_id"],
  // ✅ ۱۴.۶ — گله
  flock_update: ["flock_id", "flock_number"],
  flock_delete: ["flock_id"],
  weekly_create: [
    "chick_placement_id",
    "week_number",
    "flock_age_days",
    "daily_feed_intake",
    "weekly_feed_intake",
    "weekly_weight",
    "weekly_mortality",
    "blackout_hours",
  ],
  weekly_update: [
    "weekly_id",
    "week_number",
    "flock_age_days",
    "daily_feed_intake",
    "weekly_feed_intake",
    "weekly_weight",
    "weekly_mortality",
    "blackout_hours",
  ],
  weekly_delete: ["weekly_id"],
  // ✅ پایان دوره — فقط فیلدهای عددی
  completion_submit: [
    "flock_id",
    "slaughter_age_days",
    "slaughter_age_end_days",
    "transport_mortality",
    "total_sent",
    "total_live_weight",
    "avg_live_weight",
    "total_feed_intake",
    "system_total_feed",
    "system_last_weight",
    "final_avg_weight",
    "farmer_total_feed",
    "farmer_total_weight",
    "farmer_total_meat",
    "carcass_weight_kg",
    "carcass_yield_percent",
    "price_per_kg",
    "income_total",
    "chick_cost",
    "feed_cost",
    "medication_cost",
    "fuel_cost",
    "labor_cost",
    "other_cost",
    "total_cost",
    "net_profit",
    "profit_percent",
    "farmer_fcr",
    "farmer_epi",
    "farmer_adg_grams",
    "farmer_weight_gain_kg",
    "farmer_survival_percent",
    "final_fcr",
    "epi",
    "adg_grams",
    "total_weight_gain_kg",
    "survival_percent",
    "initial_chicks_count",
    "final_chicks_count",
    "final_week_number",
    "total_mortality",
    "mortality_rate",
    "system_fcr",
    "system_epi",
    "system_adg_grams",
    "system_weight_gain_kg",
    "system_survival_percent",
  ],
};

// فیلدهای منطقی
const BOOLEAN_FIELDS = {
  unit_create: [],
  hall_create: [],
  placement_create: ["start_new_flock"],
  unit_update: [],
  unit_delete: [],
  hall_update: [],
  hall_delete: [],
  hall_physical_save: [],
  hall_system_save: [],
  hall_water_feed_save: ["auto_feed_system"],
  hall_hygiene_save: [],
  placement_update: [],
  placement_delete: [],
  placement_activate: [],
  placement_deactivate: [],
  weekly_create: [],
  weekly_update: [],
  weekly_delete: [],
  completion_submit: ["confirmed_by_customer"],
};

// فیلدهای تاریخ (رشتهٔ ISO — همان چیزی که سکوئلایز می‌پذیرد)
const DATE_FIELDS = {
  unit_create: [],
  hall_create: [],
  placement_create: ["placement_date"],
  unit_update: [],
  unit_delete: [],
  hall_update: [],
  hall_delete: [],
  hall_physical_save: [],
  hall_system_save: [],
  hall_water_feed_save: [],
  hall_hygiene_save: ["last_wash_date", "last_disinfect_date"],
  // ✅ ۱۳.۱۴
  placement_update: ["placement_date"],
  placement_delete: [],
  placement_activate: [],
  placement_deactivate: [],
  // ✅ ۱۴.۶ — گله
  flock_update: ["placement_date"],
  flock_delete: [],
  weekly_create: ["week_start_date", "week_end_date"],
  weekly_update: ["week_start_date", "week_end_date"],
  weekly_delete: [],
  completion_submit: [
    "completion_date",
    "slaughter_date",
    "slaughter_end_date",
  ],
};

// حداکثر طول رشته‌ها (کلیدهایی که اینجا نیستند: ۱۰۰)
const TEXT_LIMITS = {
  unit_name: 100,
  address: 500,
  manager_name: 100,
  manager_phone: 20,
  hall_name: 100,
  hall_number: 50,
  operator_name: 100,
  placement_date: 30,
  note: MAX_NOTE_LENGTH,
  // ✅ ۱۴.۴ — `confirm_name` حذف شد: حذف واحد فقط «تأیید دوم UI» دارد
  length: 20,
  width: 20,
  height: 20,
  area: 20,
  fan_size: 50,
  fan_capacity: 50,
  notes: 300,
  disinfectant_type: 100,
  description: 500,
  // ✅ ۱۳.۱۴
  week_start_date: 30,
  week_end_date: 30,
  flock_number: 20,
  additional_notes: 1000,
};

// ============================================
// ۵.۱) فیلدهای آرایه‌ای (ردیف‌های تجهیزات سالن)
// ------------------------------------------------------------
//  ✅ ۱۳.۱۳: تنها جایی که payload آرایه دارد `hall_system_save.items`
//  است. هر ردیف فقط کلیدهای سفیدِ خودش را دارد و ردیف بدون «دسته»
//  (همان قاعدهٔ hallDetailsWrite.normalizeItems) حذف می‌شود.
//  ⚠️ عمداً ردیف‌های با «دستهٔ ناشناخته» حذف نمی‌شوند؛ اعتبارسنج
//  همان ماژول کارشناس آن‌ها را با پیام روشن رد می‌کند.
// ============================================
// شناسه‌های آیتم‌های هفتگی (همان پنج گروه weeklyWrite.WEEKLY_ITEM_GROUPS)
const WEEKLY_ID_FIELDS = [
  "disease_ids",
  "vaccine_ids",
  "medicine_ids",
  "feed_type_ids",
  "suggestion_ids",
];

const LIST_FIELDS = {
  hall_system_save: ["items"],
  // ✅ ۱۳.۱۴: پنج گروه آیتم هفتگی، آرایه‌ای از «شناسه» (نه آبجکت)
  weekly_create: WEEKLY_ID_FIELDS,
  weekly_update: WEEKLY_ID_FIELDS,
};

// سقف شناسه در هر گروه (بیشتر از این عملاً معنا ندارد)
const MAX_ID_LIST_ITEMS = 100;

const LIST_ITEM_ALLOWED_KEYS = [
  "category",
  "type_id",
  "quantity",
  "spec",
  "size",
  "capacity",
];

const LIST_ITEM_NUMERIC_KEYS = ["type_id", "quantity"];

// ⚠️ سقف ردیف‌ها همان `MAX_LIST_ITEMS` بالاست (۶۰)؛ یکی بیشتر
// می‌خوانیم تا اگر کاربر بیشتر فرستاد، اعتبارسنج پیام «حداکثر ۶۰ ردیف»
// بدهد (نه اینکه اضافه‌ها بی‌صدا بریده شوند).

const MAX_ITEM_TEXT = {
  category: 20,
  spec: 100,
  size: 50,
  capacity: 50,
};

// ارقام فارسی/عربی ⇒ لاتین (کاربر موبایل معمولاً ارقام فارسی می‌فرستد)
const normalizeDigits = (value) =>
  String(value == null ? "" : value)
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));

// متن: trim + حذف کاراکترهای کنترلی + بریدن طول
// ⚠️ ارقام فارسی در متن آزاد (آدرس/توضیح) دست‌نخورده می‌مانند؛
//    تبدیل رقم فقط برای فیلدهای عددی/تاریخ انجام می‌شود.
const normalizeText = (value, maxLength = 100) => {
  if (value === null || value === undefined) return null;
  const clean = String(value)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return null;
  return clean.slice(0, maxLength);
};

// عدد: «۱۲۳» ⇒ 123 · «abc» ⇒ NaN (در اعتبارسنجی خطا می‌شود)
const toNumber = (value) => {
  const raw = normalizeDigits(value).replace(/[٫,]/g, ".").trim();
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : NaN;
};
// ============================================
// ۶) پاک‌سازی payload
// ------------------------------------------------------------
//  ورودی: بدنهٔ خام کلاینت — خروجی: فقط کلیدهای سفیدِ همان نوع.
//  ⚠️ این تابع تنها دروازهٔ ورود داده به ستون payload است.
// ============================================
// ✅ ۱۳.۱۳: فیلدهای متنی‌ای که «رقم» هستند و باید ارقام فارسی/عربی
// آن‌ها لاتین شود (کاربر موبایل معمولاً با صفحه‌کلید فارسی تایپ می‌کند).
// ⚠️ این فقط برای همین دو کلید است؛ متن‌های آزاد (آدرس/توضیح) دست‌نخورده
// می‌مانند — همان قاعدهٔ قبلی.
const DIGIT_TEXT_FIELDS = ["hall_number", "manager_phone"];

// پاک‌سازی یک ردیف تجهیزات (کلیدهای سفید + عددی‌ها + برش متن)
const sanitizeListItems = (value) => {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, MAX_LIST_ITEMS + 1)
    .map((item) => {
      const source = item && typeof item === "object" ? item : {};
      const row = {};
      for (const key of LIST_ITEM_ALLOWED_KEYS) {
        if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
        if (LIST_ITEM_NUMERIC_KEYS.includes(key)) {
          const parsed = toNumber(source[key]);
          if (parsed !== null) row[key] = parsed;
          continue;
        }
        const text = normalizeText(source[key], MAX_ITEM_TEXT[key] || 50);
        if (text !== null) row[key] = text;
      }
      // ردیف بدون دسته بی‌معناست (همان قاعدهٔ normalizeItems کارشناس)
      return row.category ? row : null;
    })
    .filter(Boolean);
};

// ✅ ۱۳.۱۴: پاک‌سازی آرایهٔ «شناسه» (پنج گروه هفتگی)
//  رشتهٔ عددی/فارسی ⇒ عدد مثبت، تکراری‌ها حذف، سقف ۱۰۰
const sanitizeIdList = (value) => {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (const item of value.slice(0, MAX_ID_LIST_ITEMS)) {
    const parsed = toNumber(item);
    if (!Number.isInteger(parsed) || parsed <= 0) continue;
    if (!out.includes(parsed)) out.push(parsed);
  }
  return out;
};

// ✅ جوجه‌ریزی چندسالنه: [{ hall_id, total_chicks_count }]
const sanitizeExtraHalls = (value) => {
  if (!Array.isArray(value)) return [];
  const out = [];
  const seen = new Set();
  for (const item of value.slice(0, MAX_LIST_ITEMS)) {
    const source = item && typeof item === "object" ? item : {};
    const hallId = toNumber(source.hall_id);
    const count = toNumber(source.total_chicks_count);
    if (!Number.isInteger(hallId) || hallId <= 0) continue;
    if (!Number.isInteger(count) || count <= 0) continue;
    if (seen.has(hallId)) continue;
    seen.add(hallId);
    out.push({ hall_id: hallId, total_chicks_count: count });
  }
  return out;
};

// ✅ پایان دوره: ریز هر سالن و ارسال‌های چندمرحله‌ای
const sanitizeHallData = (value) => {
  const source = value && typeof value === "object" ? value : {};
  const out = {};
  Object.keys(source)
    .slice(0, MAX_LIST_ITEMS)
    .forEach((key) => {
      const placementId = toNumber(key);
      if (!Number.isInteger(placementId) || placementId <= 0) return;
      const row = source[key] && typeof source[key] === "object" ? source[key] : {};
      const item = {};
      ["sent_count", "live_weight_kg", "declared_feed"].forEach((field) => {
        const parsed = toNumber(row[field]);
        if (parsed !== null) item[field] = parsed;
      });
      if (Object.keys(item).length) out[String(placementId)] = item;
    });
  return out;
};

const sanitizeShipments = (value) => {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, 20)
    .map((row) => {
      const source = row && typeof row === "object" ? row : {};
      const age = toNumber(source.age_days);
      const quantity = toNumber(source.quantity);
      const date = normalizeText(source.date, 30);
      if (!Number.isInteger(age) || age <= 0) return null;
      if (!Number.isInteger(quantity) || quantity <= 0) return null;
      return { age_days: age, quantity, date: date || null };
    })
    .filter(Boolean);
};

const sanitizePayload = (type, body) => {
  const allowed = ALLOWED_PAYLOAD_KEYS[type];
  if (!allowed) return {};

  const source = body && typeof body === "object" ? body : {};
  const numerics = NUMERIC_FIELDS[type] || [];
  const booleans = BOOLEAN_FIELDS[type] || [];
  const dates = DATE_FIELDS[type] || [];
  const lists = LIST_FIELDS[type] || [];

  const payload = {};
  for (const key of allowed) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
    const value = source[key];

    // ✅ جوجه‌ریزی چندسالنه — آرایهٔ آبجکت، نه شناسه/تجهیزات
    if (type === "placement_create" && key === "extra_halls") {
      payload[key] = sanitizeExtraHalls(value);
      continue;
    }

    // ✅ پایان دوره — ساختارهای تودرتو
    if (type === "completion_submit" && key === "hall_data") {
      payload[key] = sanitizeHallData(value);
      continue;
    }
    if (type === "completion_submit" && key === "slaughter_shipments") {
      payload[key] = sanitizeShipments(value);
      continue;
    }

    if (lists.includes(key)) {
      // آیتم‌های هفتگی = آرایهٔ شناسه؛ تجهیزات سالن = آرایهٔ آبجکت
      payload[key] = WEEKLY_ID_FIELDS.includes(key)
        ? sanitizeIdList(value)
        : sanitizeListItems(value);
      continue;
    }

    if (numerics.includes(key)) {
      const parsed = toNumber(value);
      if (parsed !== null) payload[key] = parsed;
      continue;
    }

    if (booleans.includes(key)) {
      payload[key] =
        value === true ||
        value === "true" ||
        value === "on" ||
        value === 1 ||
        value === "1";
      continue;
    }

    if (dates.includes(key)) {
      const text = normalizeText(value, TEXT_LIMITS[key] || 30);
      if (text) payload[key] = text;
      continue;
    }

    const text = normalizeText(
      DIGIT_TEXT_FIELDS.includes(key) ? normalizeDigits(value) : value,
      TEXT_LIMITS[key] || 100,
    );
    if (text !== null) payload[key] = text;
  }

  return payload;
};

// حجم payload به بایت (UTF-8) — همان چیزی که در JSONB می‌نشیند
const payloadSizeBytes = (payload) => {
  try {
    return Buffer.byteLength(JSON.stringify(payload || {}), "utf8");
  } catch {
    return 0;
  }
};

// آیا payload «خالی» است؟ (هیچ فیلد معناداری ندارد)
const isPayloadEmpty = (payload) =>
  !payload || Object.keys(payload).length === 0;

const isPositiveInt = (value) => Number.isInteger(value) && value > 0;

const isIntInRange = (value, min, max) =>
  Number.isInteger(value) && value >= min && value <= max;
// ============================================
// ۷) اعتبارسنجی payload
// ------------------------------------------------------------
//  خروجی همیشه { isValid, errors: [] } است (هم‌شکل با validations/*).
//  برای واحد/جوجه‌ریزی به همان اعتبارسنجی‌های موجود تکیه می‌کنیم تا
//  قاعدهٔ «چه چیزی معتبر است» دو نسخه نشود؛ فقط شناسهٔ مشتری و
//  فیلدهایی که مشتری پر نمی‌کند با مقدار خنثی پر می‌شوند.
// ============================================
const validateUnitPayload = (payload) => {
  // اعتبارسنجی موجود، وجود «مدیر» را الزامی می‌داند؛ مشتری آن را
  // همیشه نمی‌داند ⇒ در درخواست اختیاری است و در زمان اعمال از
  // پروندهٔ مشتری تکمیل می‌شود (portalRequestService).
  const probe = {
    ...payload,
    customer_personal_information_id: 1,
    manager_name: payload.manager_name || "درخواست پورتال",
    manager_phone: payload.manager_phone || "00000000000",
  };
  const errors = validateUnitData(probe).errors.slice();

  if (
    payload.manager_phone &&
    !/^[0-9]{11}$/.test(String(payload.manager_phone))
  ) {
    errors.push("شمارهٔ تماس مدیر باید ۱۱ رقم باشد");
  }

  // ✅ ۱۴.۱۵ — بازهٔ «پورتال» تنگ‌تر از اعتبارسنجی مشترک کارشناس است
  //  (کارشناس تا ۱٬۰۰۰٬۰۰۰ قطعه مجاز است؛ مشتری ۱..۱۰۰٬۰۰۰).
  if (
    payload.capacity !== undefined &&
    !isIntInRange(payload.capacity, 1, 100000)
  ) {
    errors.push("ظرفیت واحد باید عددی بین ۱ تا ۱۰۰٬۰۰۰ باشد");
  }

  return { isValid: errors.length === 0, errors };
};

// ------------------------------------------------------------
//  ✅ ۱۳.۱۳: این تابع به `validateHallFields` شکسته شد تا «ثبت سالن»
//  و «ویرایش سالن» یک قاعده داشته باشند؛ ثبت = unit و نام اجباری،
//  ویرایش = هیچ‌کدام اجباری نیست (فقط اگر فرستاده شدند بررسی می‌شوند).
// ------------------------------------------------------------
const validateHallFields = (
  payload,
  { requireUnit = true, requireName = true } = {},
) => {
  const errors = [];

  if (requireUnit && !isPositiveInt(payload.unit_id)) {
    errors.push("شناسهٔ واحد الزامی است");
  }
  if (!payload.hall_name) {
    if (requireName) errors.push("نام سالن الزامی است");
  } else if (payload.hall_name.length < 2) {
    errors.push("نام سالن باید حداقل ۲ کاراکتر باشد");
  }
  if (payload.hall_number !== undefined) {
    if (!/^[0-9]{1,3}$/.test(String(payload.hall_number))) {
      errors.push("شمارهٔ سالن باید عددی بین ۱ تا ۹۹۹ باشد");
    }
  }
  if (
    payload.nominal_capacity !== undefined &&
    !isIntInRange(payload.nominal_capacity, 1, 200000)
  ) {
    errors.push("ظرفیت اسمی سالن باید عددی بین ۱ تا ۲۰۰,۰۰۰ باشد");
  }
  if (
    payload.altitude_above_sea !== undefined &&
    !isIntInRange(payload.altitude_above_sea, -500, 9000)
  ) {
    errors.push("ارتفاع از سطح دریا باید عددی بین ۵۰۰- تا ۹,۰۰۰ باشد");
  }
  if (
    payload.hall_type_id !== undefined &&
    !isPositiveInt(payload.hall_type_id)
  ) {
    errors.push("نوع سالن معتبر نیست");
  }
  if (
    payload.construction_year !== undefined &&
    !isIntInRange(payload.construction_year, 1300, 2100)
  ) {
    errors.push("سال ساخت باید عددی بین ۱۳۰۰ تا ۲۱۰۰ باشد");
  }

  return { isValid: errors.length === 0, errors };
};

// ✅ ۱۴.۲ — نام/شمارهٔ سالن از این پس **سرور** می‌سازد
// («سالن A - <نام واحد>» و شمارهٔ بعدی)؛ پس نام از کلاینت اجباری نیست.
// اگر کلاینت نامی فرستاد، همان قاعدهٔ طول روی آن سنجیده می‌شود ولی
// لایهٔ اعمال آن را نادیده می‌گیرد (services/portalRequestService).
const validateHallPayload = (payload) =>
  validateHallFields(payload, { requireName: false });

const validatePlacementPayload = (payload) => {
  const errors = validateChickPlacement({
    ...payload,
    customer_id: 1,
  }).errors.slice();

  if (!isPositiveInt(payload.unit_id)) {
    errors.push("شناسهٔ واحد الزامی است");
  }
  if (payload.placement_density !== undefined) {
    if (!isIntInRange(payload.placement_density, 1, 100)) {
      errors.push("تراکم جوجه‌ریزی باید عددی بین ۱ تا ۱۰۰ باشد");
    }
  }
  if (payload.flock_id !== undefined && !isPositiveInt(payload.flock_id)) {
    errors.push("گلهٔ انتخاب‌شده معتبر نیست");
  }

  // ✅ ۱۴.۱۵ — بازه‌های «پورتال» (کارشناس همین حالا فقط > ۰ را می‌سنجد):
  //  وزن اولیه ۰..۱۰۰ گرم · تعداد کل جوجه ۱..۱۰۰٬۰۰۰
  if (payload.avg_initial_weight !== undefined) {
    const weight = Number(payload.avg_initial_weight);
    if (!Number.isFinite(weight) || weight < 0 || weight > 100) {
      errors.push("میانگین وزن اولیه باید عددی بین ۰ تا ۱۰۰ گرم باشد");
    }
  }
  if (
    payload.total_chicks_count !== undefined &&
    !isIntInRange(payload.total_chicks_count, 1, 100000)
  ) {
    errors.push("تعداد کل جوجه باید عددی بین ۱ تا ۱۰۰٬۰۰۰ باشد");
  }
  if (payload.extra_halls !== undefined) {
    if (!Array.isArray(payload.extra_halls)) {
      errors.push("فهرست سالن‌های گله معتبر نیست");
    } else {
      if (payload.extra_halls.length > 20) {
        errors.push("حداکثر ۲۰ سالن برای یک گله مجاز است");
      }
      const seen = new Set();
      payload.extra_halls.forEach((row) => {
        if (!isPositiveInt(row && row.hall_id)) {
          errors.push("شناسهٔ سالن اضافی معتبر نیست");
          return;
        }
        if (Number(row.hall_id) === Number(payload.hall_id)) {
          errors.push("سالن اصلی را دوباره در فهرست سالن‌های اضافی نیاورید");
        }
        if (seen.has(Number(row.hall_id))) {
          errors.push("سالن تکراری در فهرست سالن‌های گله وجود دارد");
        }
        seen.add(Number(row.hall_id));
        if (!isPositiveInt(row.total_chicks_count)) {
          errors.push("تعداد جوجهٔ هر سالن باید عدد مثبت باشد");
        }
      });
    }
  }

  return { isValid: errors.length === 0, errors };
};

// --------------------------------------------
// ۷.۴) ویرایش/حذف واحد  (✅ ۱۳.۱۳)
// ------------------------------------------------------------
//  برای «ویرایش» همان `validateUnitData` کارشناس اجرا می‌شود، ولی
//  فیلدهای اجباریِ نیامده با مقدار خنثی پر می‌شوند؛ پس فقط فیلدهایی
//  که مشتری واقعاً فرستاده بررسی می‌شوند (قاعدهٔ «ثبت» دست‌نخورده).
// --------------------------------------------
const UNIT_UPDATE_PLACEHOLDERS = {
  unit_name: "واحد",
  address: "بدون آدرس",
  hall_count: 1,
  capacity: 0,
  manager_name: "مدیر",
  manager_phone: "00000000000",
};

// کلیدهایی که «تغییر» حساب نمی‌شوند (شناسهٔ ردیف و توضیح درخواست)
const NON_CHANGE_KEYS = [
  "unit_id",
  "hall_id",
  "placement_id",
  "chick_placement_id",
  "weekly_id",
  // ✅ ۱۴.۶ — شناسهٔ گله «تغییر» حساب نمی‌شود
  "flock_id",
  "note",
];

const changeKeysOf = (payload) =>
  Object.keys(payload || {}).filter((key) => !NON_CHANGE_KEYS.includes(key));

const validateUnitUpdatePayload = (payload) => {
  const errors = [];

  if (!isPositiveInt(payload.unit_id)) {
    errors.push("شناسهٔ واحد الزامی است");
  }
  if (changeKeysOf(payload).length === 0) {
    errors.push(REQUEST_MESSAGES.nothing_to_change);
  }

  const filled = { ...payload };
  for (const [key, fallback] of Object.entries(UNIT_UPDATE_PLACEHOLDERS)) {
    if (filled[key] === undefined || filled[key] === null || filled[key] === "") {
      filled[key] = fallback;
    }
  }

  errors.push(...validateUnitPayload(filled).errors);
  return { isValid: errors.length === 0, errors };
};

// ✅ ۱۴.۴ — حذف واحد فقط به «شناسهٔ واحد» نیاز دارد.
//  بازتایپ نام (`confirm_name`) حذف شد؛ تور ایمنی، «تأیید دوم UI»
//  (بنر قرمز + دکمهٔ بله) است و مالکیت/قفل ردیف در لایهٔ اعمال سنجیده
//  می‌شود. ردیف‌های `pending` قدیمی که `confirm_name` دارند هم بدون
//  مشکل تأیید می‌شوند (کلید اضافه در sanitize حذف می‌شود).
const validateUnitDeletePayload = (payload) => {
  const errors = [];

  if (!isPositiveInt(payload.unit_id)) {
    errors.push("شناسهٔ واحد الزامی است");
  }

  return { isValid: errors.length === 0, errors };
};

// --------------------------------------------
// ۷.۵) ویرایش/حذف سالن  (✅ ۱۳.۱۳)
// ------------------------------------------------------------
//  ⚠️ `unit_id` در فهرست سفید نیست ⇒ انتقال سالن بین واحدها از پورتال
//  ممکن نیست (عملیات کارشناس می‌ماند). شماره/نام/ظرفیت قابل ویرایش‌اند.
// --------------------------------------------
const validateHallUpdatePayload = (payload) => {
  const errors = [];

  if (!isPositiveInt(payload.hall_id)) {
    errors.push("شناسهٔ سالن الزامی است");
  }
  if (changeKeysOf(payload).length === 0) {
    errors.push(REQUEST_MESSAGES.nothing_to_change);
  }

  errors.push(
    ...validateHallFields(payload, { requireUnit: false, requireName: false })
      .errors,
  );

  return { isValid: errors.length === 0, errors };
};

const validateHallDeletePayload = (payload) => {
  const errors = [];
  if (!isPositiveInt(payload.hall_id)) {
    errors.push("شناسهٔ سالن الزامی است");
  }
  return { isValid: errors.length === 0, errors };
};

// --------------------------------------------
// ۷.۶) مدیریت دوره/جوجه‌ریزی  (✅ ۱۳.۱۴)
// ------------------------------------------------------------
//  ویرایش: همان `validateChickPlacement` کارشناس، با پرکردن فیلدهای
//  اجباریِ نیامده (فقط فیلدهای ارسالی سنجیده می‌شوند).
// --------------------------------------------
const PLACEMENT_UPDATE_PLACEHOLDERS = {
  customer_id: 1,
  hall_id: 1,
  placement_date: "2026-01-01",
  chick_source_id: 1,
  breed_id: 1,
  avg_initial_weight: 0.04,
  total_chicks_count: 1,
};

const validatePlacementUpdatePayload = (payload) => {
  const errors = [];

  if (!isPositiveInt(payload.placement_id)) {
    errors.push("شناسهٔ جوجه‌ریزی الزامی است");
  }
  if (changeKeysOf(payload).length === 0) {
    errors.push(REQUEST_MESSAGES.nothing_to_change);
  }

  const filled = { ...payload };
  for (const [key, fallback] of Object.entries(PLACEMENT_UPDATE_PLACEHOLDERS)) {
    if (filled[key] === undefined || filled[key] === null || filled[key] === "") {
      filled[key] = fallback;
    }
  }

  errors.push(...validateChickPlacement(filled).errors);

  if (
    payload.placement_density !== undefined &&
    !isIntInRange(payload.placement_density, 1, 100)
  ) {
    errors.push("تراکم جوجه‌ریزی باید عددی بین ۱ تا ۱۰۰ باشد");
  }

  return { isValid: errors.length === 0, errors };
};

// حذف/فعال‌سازی/پایان دوره: فقط شناسه لازم است
const validatePlacementIdPayload = (payload) => {
  const errors = [];
  if (!isPositiveInt(payload.placement_id)) {
    errors.push("شناسهٔ جوجه‌ریزی الزامی است");
  }
  return { isValid: errors.length === 0, errors };
};

// --------------------------------------------
// ✅ ۱۴.۶ — گله: ویرایش و حذف
// ------------------------------------------------------------
//  ویرایش: شناسهٔ گله + حداقل یک تغییر واقعی (شماره/تاریخ/توضیح).
//  🔒 `flock_number` فقط عدد مثبت؛ تاریخ با همان قاعدهٔ ISO.
//  حذف: فقط شناسهٔ گله.
// --------------------------------------------
const validateFlockUpdatePayload = (payload) => {
  const errors = [];

  if (!isPositiveInt(payload.flock_id)) {
    errors.push("شناسهٔ گله الزامی است");
  }
  if (changeKeysOf(payload).length === 0) {
    errors.push(REQUEST_MESSAGES.nothing_to_change);
  }
  if (payload.flock_number !== undefined) {
    if (!isPositiveInt(payload.flock_number)) {
      errors.push("شمارهٔ گله باید عددی مثبت باشد");
    }
  }
  if (
    payload.placement_date !== undefined &&
    payload.placement_date !== null &&
    payload.placement_date !== "" &&
    !/^\d{4}-\d{2}-\d{2}$/.test(String(payload.placement_date).slice(0, 10))
  ) {
    errors.push("تاریخ جوجه‌ریزی معتبر نیست");
  }

  return { isValid: errors.length === 0, errors };
};

const validateFlockDeletePayload = (payload) => {
  const errors = [];
  if (!isPositiveInt(payload.flock_id)) {
    errors.push("شناسهٔ گله الزامی است");
  }
  return { isValid: errors.length === 0, errors };
};

// --------------------------------------------
// ۷.۷) اطلاعات هفتگی  (✅ ۱۳.۱۴)
// ------------------------------------------------------------
//  ثبت: `validateWeeklyData` با شناسهٔ مشتری/سالن خنثی (از ردیف دوره
//  در لایهٔ اعمال پر می‌شوند). ویرایش: همان قاعده با placeholder، پس
//  فقط فیلدهای ارسالی بررسی می‌شوند.
// --------------------------------------------
const WEEKLY_CREATE_PLACEHOLDERS = {
  customer_id: 1,
  hall_id: 1,
};

const WEEKLY_UPDATE_PLACEHOLDERS = {
  customer_id: 1,
  hall_id: 1,
  chick_placement_id: 1,
  week_start_date: "2026-01-01",
  week_end_date: "2026-01-02",
  week_number: 1,
  flock_age_days: 1,
  weekly_mortality: 0,
  weekly_weight: 1,
};

const fillPlaceholders = (payload, placeholders) => {
  const filled = { ...payload };
  for (const [key, fallback] of Object.entries(placeholders)) {
    if (filled[key] === undefined || filled[key] === null || filled[key] === "") {
      filled[key] = fallback;
    }
  }
  return filled;
};

// آرایه‌های شناسه: اگر آمده باشند باید آرایهٔ شناسهٔ مثبت باشند
const idListErrors = (payload) => {
  const errors = [];
  for (const key of WEEKLY_ID_FIELDS) {
    if (payload[key] === undefined) continue;
    if (!Array.isArray(payload[key])) {
      errors.push("فهرست آیتم‌های هفتگی باید آرایه باشد");
      continue;
    }
    if (payload[key].length > MAX_ID_LIST_ITEMS) {
      errors.push(`حداکثر ${MAX_ID_LIST_ITEMS} شناسه در هر گروه مجاز است`);
    }
    if (payload[key].some((id) => !isPositiveInt(id))) {
      errors.push("شناسهٔ آیتم هفتگی معتبر نیست");
    }
  }
  return errors;
};

const validateWeeklyCreatePayload = (payload) => {
  const errors = [];

  if (!isPositiveInt(payload.chick_placement_id)) {
    errors.push("شناسهٔ دوره (جوجه‌ریزی) الزامی است");
  }

  errors.push(...validateWeeklyData(fillPlaceholders(payload, WEEKLY_CREATE_PLACEHOLDERS)).errors);
  errors.push(...idListErrors(payload));

  return { isValid: errors.length === 0, errors };
};

const validateWeeklyUpdatePayload = (payload) => {
  const errors = [];

  if (!isPositiveInt(payload.weekly_id)) {
    errors.push("شناسهٔ اطلاعات هفتگی الزامی است");
  }
  if (changeKeysOf(payload).length === 0) {
    errors.push(REQUEST_MESSAGES.nothing_to_change);
  }

  errors.push(...validateWeeklyData(fillPlaceholders(payload, WEEKLY_UPDATE_PLACEHOLDERS)).errors);
  errors.push(...idListErrors(payload));

  return { isValid: errors.length === 0, errors };
};

const validateWeeklyDeletePayload = (payload) => {
  const errors = [];
  if (!isPositiveInt(payload.weekly_id)) {
    errors.push("شناسهٔ اطلاعات هفتگی الزامی است");
  }
  return { isValid: errors.length === 0, errors };
};

// ✅ پایان دوره — اعتبارسنجی حداقلی و هم‌راستا با کنترلر کارشناس
const COMPLETION_TYPES = ["completed", "culled", "emergency"];
const SLAUGHTER_METHODS = ["range", "direct", "weighted"];

const validateCompletionPayload = (payload) => {
  const errors = [];
  if (!isPositiveInt(payload.flock_id)) {
    errors.push("شناسهٔ گله الزامی است");
  }
  if (
    payload.completion_type !== undefined &&
    !COMPLETION_TYPES.includes(String(payload.completion_type))
  ) {
    errors.push("نوع پایان دوره معتبر نیست");
  }
  const method = String(payload.slaughter_age_method || "").trim();
  if (method && !SLAUGHTER_METHODS.includes(method)) {
    errors.push("روش سن کشتار معتبر نیست");
  }
  if (method === "range") {
    if (!payload.slaughter_date) {
      errors.push("تاریخ شروع کشتار الزامی است");
    }
    if (
      payload.slaughter_date &&
      payload.slaughter_end_date &&
      String(payload.slaughter_end_date) < String(payload.slaughter_date)
    ) {
      errors.push("تاریخ پایان کشتار نمی‌تواند قبل از تاریخ شروع باشد");
    }
  }
  if (method === "direct" && !isPositiveInt(payload.slaughter_age_days)) {
    errors.push("سن کشتار باید عدد مثبت باشد");
  }
  if (method === "weighted") {
    const rows = Array.isArray(payload.slaughter_shipments)
      ? payload.slaughter_shipments
      : [];
    if (!rows.length) {
      errors.push("در روش چندمرحله‌ای حداقل یک ارسال معتبر لازم است");
    }
  }
  if (
    payload.hall_data !== undefined &&
    (payload.hall_data === null || typeof payload.hall_data !== "object" || Array.isArray(payload.hall_data))
  ) {
    errors.push("ریز اطلاعات سالن‌ها معتبر نیست");
  }
  return { isValid: errors.length === 0, errors };
};

const PAYLOAD_VALIDATORS = {
  unit_create: validateUnitPayload,
  hall_create: validateHallPayload,
  placement_create: validatePlacementPayload,
  unit_update: validateUnitUpdatePayload,
  unit_delete: validateUnitDeletePayload,
  hall_update: validateHallUpdatePayload,
  hall_delete: validateHallDeletePayload,
  // ✅ ۱۳.۱۴
  placement_update: validatePlacementUpdatePayload,
  placement_delete: validatePlacementIdPayload,
  placement_activate: validatePlacementIdPayload,
  placement_deactivate: validatePlacementIdPayload,
  // ✅ ۱۴.۶ — گله
  flock_update: validateFlockUpdatePayload,
  flock_delete: validateFlockDeletePayload,
  weekly_create: validateWeeklyCreatePayload,
  weekly_update: validateWeeklyUpdatePayload,
  weekly_delete: validateWeeklyDeletePayload,
  completion_submit: validateCompletionPayload,
};

// ✅ ۱۳.۱۳: چهار حوزهٔ جزئیات سالن دقیقاً همان اعتبارسنج کارشناس را
// اجرا می‌کنند (یک منبع) — نه نسخهٔ دوم.
for (const type of Object.keys(HALL_DETAIL_VALIDATORS)) {
  PAYLOAD_VALIDATORS[type] = (payload) =>
    HALL_DETAIL_VALIDATORS[type](payload);
}

// آیا این نوع اعتبارسنج payload دارد؟ (تست «هر نوع یک اعتبارسنج»)
const hasPayloadValidator = (type) =>
  typeof PAYLOAD_VALIDATORS[type] === "function";

const validatePayload = (type, payload) => {
  const validator = PAYLOAD_VALIDATORS[type];
  if (!validator) {
    return { isValid: false, errors: [REQUEST_MESSAGES.invalid_type] };
  }
  if (!payload || typeof payload !== "object") {
    return { isValid: false, errors: [REQUEST_MESSAGES.payload_empty] };
  }
  return validator(payload);
};
// ============================================
// ۸) گذارهای وضعیت (یک منبع — هیچ‌جا status دستی ست نمی‌شود)
// ============================================
const canReview = (status) => status === PENDING_STATUS;
const canCancel = (status) => status === PENDING_STATUS;

// دلیل رد: trim + بریدن طول؛ اگر کوتاه بود نامعتبر
const normalizeReason = (value) => {
  const text = normalizeText(value, MAX_REASON_LENGTH);
  return text && text.length >= MIN_REASON_LENGTH ? text : null;
};

const validateReason = (value) => {
  const text = normalizeReason(value);
  return text
    ? { isValid: true, value: text, errors: [] }
    : { isValid: false, value: null, errors: [REQUEST_MESSAGES.reason_required] };
};

const approvalPatch = ({
  reviewerId = null,
  now = new Date(),
  entityId = null,
  summary = null,
  autoApplied = false,
} = {}) => ({
  status: "approved",
  reviewed_by: reviewerId,
  reviewed_at: now,
  applied_at: now,
  result_entity_id: entityId,
  result_summary: summary ? String(summary).slice(0, 300) : null,
  reject_reason: null,
  // ✅ ۱۴.۲ — ثبت بی‌درنگ مشتری (reviewed_by = NULL) را از تأیید دستی جدا می‌کند
  auto_applied: Boolean(autoApplied),
});

const rejectionPatch = ({ reviewerId = null, now = new Date(), reason } = {}) => ({
  status: "rejected",
  reviewed_by: reviewerId,
  reviewed_at: now,
  applied_at: null,
  result_entity_id: null,
  result_summary: null,
  reject_reason: normalizeReason(reason),
});

// لغو توسط خود مشتری: کارشناس بازبینی نکرده؛ فقط «زمان بسته‌شدن» ثبت می‌شود
const cancelPatch = ({ now = new Date() } = {}) => ({
  status: "cancelled",
  reviewed_at: now,
  reject_reason: null,
});

// ============================================
// ۹) نمای خروجی
// ------------------------------------------------------------
//  🔒 مشتری: بدون submitted_ip / submitted_user_agent / reviewed_by /
//  customer_id. کارشناس: همان + شناسهٔ پرونده و بازبین (برای پیگیری).
// ============================================
const plainOf = (row) =>
  row && typeof row.get === "function" ? row.get({ plain: true }) : row || {};

const payloadOf = (row) => {
  const payload = plainOf(row).payload;
  return payload && typeof payload === "object" ? payload : {};
};

const customerRequestView = (row) => {
  const plain = plainOf(row);
  const payload = payloadOf(row);
  return {
    id: Number(plain.id),
    type: plain.request_type,
    type_label: typeLabel(plain.request_type),
    status: plain.status,
    status_label: statusLabel(plain.status),
    payload,
    note: payload.note || null,
    created_at: plain.created_at || null,
    reviewed_at: plain.reviewed_at || null,
    applied_at: plain.applied_at || null,
    reject_reason: plain.reject_reason || null,
    result_entity_id:
      plain.result_entity_id == null ? null : Number(plain.result_entity_id),
    result_summary: plain.result_summary || null,
    // ✅ ۱۴.۲ — ثبت بی‌درنگ (بدون بازبینی کارشناس)
    auto_applied: Boolean(plain.auto_applied),
  };
};

const adminRequestView = (row) => {
  const plain = plainOf(row);
  return {
    ...customerRequestView(row),
    customer_id: Number(plain.customer_id),
    submitted_by: plain.submitted_by == null ? null : Number(plain.submitted_by),
    reviewed_by: plain.reviewed_by == null ? null : Number(plain.reviewed_by),
  };
};

// ============================================
// صادرات
// ============================================
module.exports = {
  REQUEST_TYPES,
  REQUEST_TYPE_KEYS,
  REQUEST_STATUSES,
  REQUEST_STATUS_KEYS,
  REQUEST_MESSAGES,
  ALLOWED_PAYLOAD_KEYS,
  NUMERIC_FIELDS,
  BOOLEAN_FIELDS,
  DATE_FIELDS,
  LIST_FIELDS,
  LIST_ITEM_ALLOWED_KEYS,
  MAX_LIST_ITEMS,
  WEEKLY_ID_FIELDS,
  MAX_ID_LIST_ITEMS,
  DESTRUCTIVE_TYPES,
  // ✅ ۱۴.۲ — همهٔ نوع‌ها بی‌درنگ اعمال می‌شوند (بدون صف تأیید)
  DIRECT_TYPES,
  APPROVAL_TYPES,
  isDirectType,
  PENDING_STATUS,
  LIMITS,
  MAX_PENDING_REQUESTS,
  MAX_PAYLOAD_BYTES,
  MIN_REASON_LENGTH,
  MAX_REASON_LENGTH,
  MAX_NOTE_LENGTH,
  isRequestType,
  isStatus,
  isDestructiveType,
  typeOf,
  typeLabel,
  targetFieldOf,
  // ✅ ۱۳.۲۳ — فیلتر نمایشی گروه (بخش‌های پورتال)
  REQUEST_TYPE_GROUPS,
  REQUEST_GROUP_KEYS,
  groupOf,
  keysOfGroup,
  normalizeGroupFilter,
  hasPayloadValidator,
  statusOf,
  statusLabel,
  normalizeStatusFilter,
  normalizeTypeFilter,
  normalizeDigits,
  normalizeText,
  normalizeReason,
  validateReason,
  sanitizePayload,
  payloadSizeBytes,
  isPayloadEmpty,
  validatePayload,
  canReview,
  canCancel,
  approvalPatch,
  rejectionPatch,
  cancelPatch,
  customerRequestView,
  adminRequestView,
};





