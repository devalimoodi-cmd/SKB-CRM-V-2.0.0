// ============================================================
// features/portal/portal.flow.js
// ✅ موج ۱۴.۸ — «ویزارد سه‌مرحله‌ای» پورتال: واحد ← سالن‌ها ← گله
// ------------------------------------------------------------
//  چرا این فایل و چرا خالص؟
//   • مدل داده‌ای مشتری سه‌سطحی است: هر مشتری چند **واحد** دارد، هر
//     واحد چند **سالن** و هر سالن یک **گله** با ۱..۱۰ هفته. پیش از این
//     فرم‌ها همه در یک ردیف تب («ثبت واحد»، «ثبت سالن»، «ثبت جوجه‌ریزی»)
//     بودند و مشتری نمی‌دانست ترتیب درست چیست.
//   • حالا یک مسیر راهنما: مرحلهٔ ۱ واحد، مرحلهٔ ۲ سالن‌های همان واحد،
//     مرحلهٔ ۳ گلهٔ یکی از همان سالن‌ها (اختیاری/«بعداً»).
//   • هیچ import/DOM ندارد ⇒ در Node مستقیم تست می‌شود (portal-flow-test).
//
//  🔒 قواعد:
//   ۱) هیچ نوع درخواست/اندپوینت تازه‌ای ساخته نشد؛ همان سه نوع موجود
//      (`unit_create` / `hall_create` / `placement_create`) با همان
//      payload و همان فهرست سفید سرور.
//   ۲) `unit_id`/`hall_id` از **پاسخ سرور** (result_entity_id) می‌آید،
//      نه از ورودی کاربر؛ کلیدهای تکراری در مرحله‌های بعد پنهان می‌شوند.
//   ۳) هیچ مرحله‌ای اجباری نیست به‌جز «حداقل‌های» همان فرم؛ مرحلهٔ سالن و
//      گله «بعداً» دارند تا کاربر کلافه نشود.
// ============================================================

// ============================================================
// ۱) تعریف مرحله‌ها
// ------------------------------------------------------------
//  hidden: کلیدهایی که در این مرحله از فرم پنهان‌اند (از context پر می‌شوند)
//  repeat: مرحله‌ای که می‌توان بی‌نهایت بار در همان واحد تکرار کرد
//  optional: مرحله‌ای که «بعداً» دارد
// ============================================================
export const FLOW_STEPS = [
  {
    key: "unit",
    title: "واحد مرغداری",
    short: "واحد",
    icon: "fa-warehouse",
    tone: "create",
    type: "unit_create",
    hidden: [],
    repeat: false,
    optional: false,
    hint: "نام واحد، آدرس، تعداد سالن و ظرفیت کل را وارد کنید.",
    successPrefix: "واحد",
  },
  {
    key: "halls",
    title: "سالن‌های این واحد",
    short: "سالن‌ها",
    icon: "fa-door-open",
    tone: "edit",
    type: "hall_create",
    // شماره/نام سالن را سرور می‌سازد و واحد از مرحلهٔ قبل آمده است
    hidden: ["unit_id", "hall_name", "hall_number"],
    repeat: true,
    optional: true,
    hint: "هر سالن را جدا ثبت کنید؛ نام و شماره خودکار ساخته می‌شود.",
    successPrefix: "سالن",
  },
  {
    key: "flock",
    title: "گله (جوجه‌ریزی)",
    short: "گله",
    icon: "fa-egg",
    tone: "warn",
    type: "placement_create",
    // سالن از چیپ‌های همین مرحله انتخاب می‌شود؛ گلهٔ موجود هم در ویزارد
    // معنا ندارد (هر سالن این‌جا تازه است ⇒ گلهٔ نو)
    hidden: ["unit_id", "hall_id", "flock_id", "start_new_flock"],
    repeat: false,
    optional: true,
    hint: "سالن را انتخاب و اطلاعات جوجه‌ریزی را وارد کنید.",
    successPrefix: "گله",
  },
];

export const FLOW_TYPES = FLOW_STEPS.map((step) => step.type);
export const FLOW_LAST_INDEX = FLOW_STEPS.length - 1;

export const isFlowType = (type) =>
  FLOW_TYPES.includes(String(type || "").trim());

// ایندکس مرحله از نوع درخواست (−۱ = بیرون ویزارد)
export const flowIndex = (type) =>
  FLOW_TYPES.indexOf(String(type || "").trim());

export const flowStepAt = (index) => {
  const i = Number(index);
  return Number.isInteger(i) && i >= 0 && i <= FLOW_LAST_INDEX
    ? FLOW_STEPS[i]
    : null;
};

export const flowNextIndex = (index) => {
  const i = Number(index);
  if (!Number.isInteger(i) || i < 0) return 0;
  return Math.min(i + 1, FLOW_LAST_INDEX);
};

export const flowPrevIndex = (index) => {
  const i = Number(index);
  if (!Number.isInteger(i) || i <= 0) return 0;
  return Math.max(i - 1, 0);
};

export const flowProgress = (index) => {
  const i = Math.min(
    Math.max(Number(index) || 0, 0),
    FLOW_LAST_INDEX,
  );
  return {
    index: i,
    total: FLOW_STEPS.length,
    step: FLOW_STEPS.length ? (i + 1) / FLOW_STEPS.length : 0,
    label: `${i + 1} از ${FLOW_STEPS.length}`,
  };
};

// ============================================================
// ۲) زمینهٔ ویزارد (context)
// ------------------------------------------------------------
//  unit_id/unit_name  → پس از مرحلهٔ ۱ (از result_entity_id سرور)
//  halls[{id,name}]   → پس از هر سالن ثبت‌شده
//  hall_id            → انتخاب کاربر در مرحلهٔ ۳
//  created            → شمارندهٔ «چه چیزی ساخته شد» برای کارت پایان
// ============================================================
export const flowInitialContext = () => ({
  unit_id: null,
  unit_name: "",
  halls: [],
  hall_id: null,
  hall_name: "",
  created: { units: 0, halls: 0, flocks: 0 },
});

const positiveId = (value) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

const textOf = (value) => String(value ?? "").trim();

// به‌روزرسانی زمینه پس از موفقیت یک مرحله.
// 🔒 `entityId` همان `result_entity_id` پاسخ سرور است (نه ورودی کاربر).
export const flowContextAfter = ({
  context = flowInitialContext(),
  stepKey = "",
  entityId = null,
  values = {},
} = {}) => {
  const empty = flowInitialContext();
  const base = {
    ...empty,
    ...(context && typeof context === "object" ? context : {}),
    created: {
      ...empty.created,
      ...((context && context.created) || {}),
    },
    halls: Array.isArray(context && context.halls) ? [...context.halls] : [],
  };
  const id = positiveId(entityId);

  if (stepKey === "unit") {
    base.unit_id = id;
    base.unit_name = textOf(values.unit_name);
    base.created.units += 1;
    return base;
  }

  if (stepKey === "halls") {
    if (id && !base.halls.some((hall) => hall.id === id)) {
      base.halls.push({ id, name: textOf(values.hall_name) });
    }
    base.hall_id = id || base.hall_id;
    base.created.halls += 1;
    return base;
  }

  if (stepKey === "flock") {
    base.created.flocks += 1;
    return base;
  }

  return base;
};

// انتخاب سالن در مرحلهٔ ۳ (فقط از سالن‌های ساخته‌شدهٔ همین ویزارد)
export const flowSelectHall = (context = flowInitialContext(), rawId = null) => {
  const id = positiveId(rawId);
  const halls = Array.isArray(context && context.halls) ? context.halls : [];
  if (!id || !halls.some((hall) => hall.id === id)) return context;
  return { ...context, hall_id: id };
};

export const flowHallOptions = (context = flowInitialContext()) =>
  (Array.isArray(context && context.halls) ? context.halls : []).map((hall) => ({
    id: Number(hall.id),
    name: textOf(hall.name) || `سالن #${hall.id}`,
  }));

// آیا مرحلهٔ جاری «گله» است و سالنی برای انتخاب دارد؟
export const flowNeedsHallChoice = (stepKey, context = flowInitialContext()) =>
  stepKey === "flock" && flowHallOptions(context).length > 0;


// ============================================================
// ۳) فیلدهای هر مرحله و اعتبارسنجی «حداقل‌ها»
// ------------------------------------------------------------
//  فیلدهای مرحله = spec همان نوع منهای کلیدهای پنهان و کلیدهای
//  `payload:false` (مثل نام/شمارهٔ خودکار سالن).
// ============================================================
export const flowFieldsOf = (stepKey, specFn) => {
  const step = FLOW_STEPS.find((row) => row.key === stepKey) || null;
  if (!step || typeof specFn !== "function") return [];
  const rows = specFn(step.type);
  return (Array.isArray(rows) ? rows : []).filter(
    (field) =>
      field &&
      field.key &&
      !step.hidden.includes(field.key) &&
      field.payload !== false,
  );
};

// آیا می‌توان به مرحلهٔ بعد رفت؟ (فقط «اجباری»های همان فرم)
export const flowCanAdvance = ({
  values = {},
  fields = [],
} = {}) => {
  const rows = Array.isArray(fields) ? fields : [];
  const missing = rows
    .filter((field) => field.required)
    .filter((field) => {
      const raw = values && values[field.key];
      if (raw === null || raw === undefined) return true;
      if (Array.isArray(raw)) return raw.length === 0;
      return String(raw).trim() === "";
    })
    .map((field) => field.label || field.key);

  return { ok: missing.length === 0, missing };
};

// ============================================================
// ۴) payload هر مرحله (بدون تغییر قرارداد سرور)
// ------------------------------------------------------------
//  `buildPayload(type, values)` همان `farmPayload` موجود است؛ این‌جا
//  فقط کلیدهای زمینه‌ای تزریق می‌شوند (unit_id / hall_id).
// ============================================================
export const flowStepPayload = ({
  stepKey = "",
  values = {},
  context = flowInitialContext(),
  buildPayload = null,
} = {}) => {
  const step = FLOW_STEPS.find((row) => row.key === stepKey) || null;
  if (!step) return {};

  const payload =
    typeof buildPayload === "function"
      ? buildPayload(step.type, values) || {}
      : { ...(values || {}) };

  const unitId = positiveId(context && context.unit_id);
  if (stepKey === "halls" && unitId) payload.unit_id = unitId;

  if (stepKey === "flock") {
    if (unitId) payload.unit_id = unitId;
    const hallId = positiveId(context && context.hall_id);
    if (hallId) payload.hall_id = hallId;
  }

  return payload;
};

// ============================================================
// ۵) متن‌های رابط (بدون رشته‌های پراکنده در سرویس)
// ============================================================
export const flowStepMessage = ({
  stepKey = "",
  context = flowInitialContext(),
} = {}) => {
  const unit = textOf(context && context.unit_name) || "واحد شما";
  if (stepKey === "unit") return "واحد ثبت شد؛ حالا سالن‌هایش را اضافه کنید.";
  if (stepKey === "halls") {
    const count = flowHallOptions(context).length;
    return `${count} سالن برای «${unit}» ثبت شد؛ سالن بعدی را اضافه کنید یا به مرحلهٔ گله بروید.`;
  }
  return `گله برای «${unit}» ثبت شد.`;
};

export const flowFinishSummary = (context = flowInitialContext()) => {
  const created = (context && context.created) || {};
  const unit = textOf(context && context.unit_name) || "واحد";
  const halls = Number(created.halls) || flowHallOptions(context).length || 0;
  const flocks = Number(created.flocks) || 0;
  return `«${unit}» با ${halls} سالن${flocks ? ` و ${flocks} گله` : ""} ثبت شد.`;
};

// آیا ویزارد کاری انجام داده است؟ (برای پیام پایان/انصراف)
export const flowHasProgress = (context = flowInitialContext()) => {
  const created = (context && context.created) || {};
  return (
    (Number(created.units) || 0) > 0 ||
    (Number(created.halls) || 0) > 0 ||
    (Number(created.flocks) || 0) > 0
  );
};

