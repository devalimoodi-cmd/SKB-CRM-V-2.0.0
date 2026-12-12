// ============================================================
// features/portal/portal.farm.options.js
// ✅ موج ۱۴.۱۲ — «گزینه‌های فرم فارم» با fallback کش
// ------------------------------------------------------------
//  چرا؟ گزارش مشتری: با کلیک «ثبت واحد تازه» پیام «دریافت این بخش
//  ناموفق بود» می‌آمد و کل فرم ناپدید می‌شد.
//  علت ساختاری: از ۱۴.۷، `loadFarm()` یک GET تازه می‌زد و هر شکستی
//  (۴۰۳/۵۰۰/شبکه) مستقیم به وضعیت «error» همان بخش تبدیل می‌شد —
//  در حالی که پنل بالا همین داده را از کش داشت.
//  اکنون: اگر کش موجود باشد، همان استفاده می‌شود؛ در صورت شکست شبکه،
//  کش به‌عنوان «دادهٔ کهنه» برمی‌گردد و فقط یک هشدار می‌ماند ⇒ فرم
//  همیشه باز می‌شود و دکمهٔ «تلاش دوباره» دارد.
//
//  🔒 خالص و بدون DOM/API ⇒ در Node تست می‌شود.
// ============================================================

// شکل خالی (هم‌قرارداد با پاسخ /portal/farm/options)
export const emptyFarmOptions = () => ({
  units: [],
  halls: [],
  flocks: [],
  placements: [],
  dictionaries: {},
  flockLimits: {},
});

// نرمال‌سازی پاسخ سرور (یا کش) به یک شکل واحد
// ✅ ۱۴.۱۵ — پاسخ واقعی سرور `{ success, data: { options: {...}, meta } }`
//  است و این تابع پیش‌تر فقط `source.options` را می‌شناخت ⇒ با پاسخ
//  شبکه (وقتی کش نبود) همهٔ گزینه‌ها و **همهٔ دیکشنری‌ها** خالی می‌شد
//  و «نوع سالن / مبدا جوجه / نژاد» هیچ آیتمی نداشت. حالا هر سه شکل
//  پذیرفته می‌شود: پاسخ کامل (data.options)، {options} و شیء خام options.
export const farmOptionsOf = (source = {}) => {
  const base = source && typeof source === "object" ? source : {};
  const data =
    base.data && typeof base.data === "object" ? base.data : base;
  const options =
    data.options && typeof data.options === "object" ? data.options : data;
  const dictionaries =
    (options.dictionaries && typeof options.dictionaries === "object"
      ? options.dictionaries
      : null) ||
    (data.dictionaries && typeof data.dictionaries === "object"
      ? data.dictionaries
      : {});

  return {
    units: Array.isArray(options.units) ? options.units : [],
    halls: Array.isArray(options.halls) ? options.halls : [],
    flocks: Array.isArray(options.flocks) ? options.flocks : [],
    placements: Array.isArray(options.placements) ? options.placements : [],
    dictionaries,
    flockLimits:
      (options.flock_limits && typeof options.flock_limits === "object"
        ? options.flock_limits
        : null) ||
      (options.flockLimits && typeof options.flockLimits === "object"
        ? options.flockLimits
        : {}),
  };
};

export const hasFarmOptions = (options) =>
  Boolean(
    options &&
      (options.units?.length ||
        options.halls?.length ||
        options.flocks?.length ||
        options.placements?.length ||
        Object.keys(options.dictionaries || {}).length),
  );

// ============================================================
// تصمیم «از کجا گزینه‌ها را بیاورم؟»
// ------------------------------------------------------------
//  cached: گزینه‌های از قبل بارگذاری‌شدهٔ پنل (unitsCache) — یا null
//  load  : تابع async که پاسخ خام سرور را می‌دهد (portalApi.getFarmOptions)
//  خروجی : { options, error, from }
//    from = cache | network | stale | none
//  ⚠️ این تابع **هرگز throw نمی‌کند**؛ شکست فقط به `error` تبدیل می‌شود
//     تا فرم باز بماند.
// ============================================================
export const resolveFarmOptions = async ({
  cached = null,
  load = null,
  force = false,
} = {}) => {
  const hasCache = hasFarmOptions(cached);

  // ۱) کش موجود و «تازه‌سازی اجباری» نخواسته‌اند ⇒ بدون درخواست تکراری
  if (hasCache && !force) {
    return {
      options: farmOptionsOf(cached),
      error: null,
      from: "cache",
    };
  }

  // ۲) درخواست تازه
  if (typeof load === "function") {
    try {
      const payload = await load();
      const options = farmOptionsOf(payload);
      if (hasFarmOptions(options)) {
        return { options, error: null, from: "network" };
      }
      // پاسخ خالی: از کش ناقص استفاده کن (اگر بود)
      return {
        options: hasCache ? farmOptionsOf(cached) : options,
        error: "",
        from: hasCache ? "stale" : "none",
      };
    } catch (error) {
      const message = String(
        (error && (error.message || error.error)) || "",
      ).trim();
      return {
        options: hasCache ? farmOptionsOf(cached) : emptyFarmOptions(),
        error: message || "دریافت گزینه‌های فرم ناموفق بود",
        from: hasCache ? "stale" : "none",
      };
    }
  }

  // ۳) نه کش، نه تابع بارگذاری
  return {
    options: emptyFarmOptions(),
    error: "دریافت گزینه‌های فرم ناموفق بود",
    from: "none",
  };
};
