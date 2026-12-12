// ============================================================
// features/portal/portal.farm.js
// تب «درخواست‌های فارم» — الگوی ب: درخواست مشتری + تأیید کارشناس
// موج ۱۳.۱۱ → ۱۳.۱۵ (۱۸ نوع درخواست)
// ------------------------------------------------------------
//  چرا فایل جدا (mixin) و نه همه‌چیز در portal.extra.js؟
//   • هم‌الگو با portal.documents.js: هر تب تازه یک mixin جدا دارد
//     تا portal.service.js فقط سه خط تغییر کند.
//   • گارد `test:customer-portal` این فایل را جدا می‌سنجد
//     (نبود customer_id در بدنه، نبود <form>، سقف‌ها، تأیید حذف).
//
// 🔒 قواعد این فایل:
//   ۱) هیچ شناسهٔ مشتری فرستاده نمی‌شود؛ سرور از توکن می‌سازد.
//   ۲) شناسهٔ درخواست/ردیف برای لغو و جزئیات فقط از پاسخ سرور می‌آید
//      و در portal.api با rowId() اعتبارسنجی می‌شود.
//   ۳) اعتبارسنجی فرم سمت کلاینت فقط «تجربهٔ بهتر» است؛ سرور
//      مستقل همان فهرست سفید/سقف‌ها را دارد.
//   ۴) دکمهٔ ارسال/لغو فقط اگر مجوزش باشد ساخته می‌شود
//      (features.farm_request / features.farm_cancel از سرور).
//   ۵) هیچ <form> ساخته نمی‌شود؛ ارسال با دکمهٔ type="button".
//   ۶) ✅ ۱۳.۱۵: چهار نوع حذفی «تأیید دوم» دارند (بازگشت‌ناپذیر).
// ============================================================
import {
  portalApi,
  FARM_REQUEST_TYPES,
} from "./portal.api.js";
import {
  FARM_DEFAULT_TYPE,
  FARM_FORM_GROUPS,
  FARM_MAX_LIST_ITEMS,
  farmDefaultTypeOfPanel,
  farmFieldId,
  farmGroupsOfPanel,
  farmIsDestructive,
  farmPanelOfType,
  farmSpecOf,
  farmTypeGroupOf,
  farmTypeMeta,
} from "./portal.farm.rules.js";
// ✅ ۱۴.۸ — ویزارد سه‌مرحله‌ای (واحد ← سالن‌ها ← گله)
import {
  flowContextAfter,
  flowFieldsOf,
  flowFinishSummary,
  flowHasProgress,
  flowInitialContext,
  flowNextIndex,
  flowPrevIndex,
  flowSelectHall,
  flowStepAt,
  flowStepMessage,
} from "./portal.flow.js";
// ✅ ۱۴.۹ — چیپ‌های انتخاب چندگانه (شمارندهٔ انتخاب/جست‌وجو/همه-هیچ)
import { chipCountLabel } from "./portal.chips.js";
// ✅ ۱۴.۱۲ — تصمیم «گزینه‌ها از کش یا شبکه» با fallback (هرگز throw نمی‌کند)
import { resolveFarmOptions } from "./portal.farm.options.js";
import {
  farmItemRowHtml,
  renderFarmPanel,
} from "./portal.farm.renderer.js";
import {
  isoDateOf,
  weekPlanFor,
  weeklyDateError,
} from "./portal.farm.weeks.js";
import { initPortalDatepickers } from "./portal.datepicker.js";
import { notificationService } from "../../core/services/notification.service.js";
// برای واگذاری بارگذاری تب‌های دیگر (پروفایل/داشبورد/مدارک)
import { portalDocumentsMixin } from "./portal.documents.js";
// ✅ بازبینی UI — خواننده‌های فرم درون‌خطی (فایل جدا، همان mixin)
import { portalFarmReadersMixin } from "./portal.farm.readers.js";

// ثبت در همان رجیستری تب‌های خاص (portal.service آن را Object.assign
// می‌کند) ⇒ چرخهٔ پنهان‌سازی/فعال‌سازی و ALL_TAB_KEYS بدون تغییر دوم.
export const FARM_TABS = {
  farm: {
    permission: "customer.portal.farm",
    title: "ثبت اطلاعات",
    bodyId: "portalFarmBody",
    statusId: "portalFarmStatus",
  },
};

const payloadDataOf = (payload) => (payload && payload.data ? payload.data : {});

// ✅ ۱۳.۲۳ — میزبان «فرم درون‌خطی» (شیت ۱۳.۲۱ حذف شد)
//  🔒 یک نسخهٔ واحد در HTML؛ با باز شدن به جایگاه همان بخش منتقل
//     می‌شود (appendChild) و با بستن به پارکینگ برمی‌گردد. چرا
//     جابه‌جایی گره به‌جای ساختن چند نسخه؟ چون شناسه‌های
//     portalFarmStatus/portalFarmBody یکتا می‌مانند و منطق
//     ۱۳.۱۱/۱۳.۱۶ بدون تغییر روی همان‌ها کار می‌کند.
const FORM_ID = "portalRequestForm";
const FORM_TITLE_ID = "portalRequestFormTitle";
const PARK_ID = "portalInlinePark";
const SLOT_ATTR = "data-inline-slot";

// ✅ ۱۴.۱۴ — اگر رندر فرم به هر دلیلی throw کند، بدنهٔ فرم با همین پیام
//  پر می‌شود (نه خالی/سفید). متن ثابت است ⇒ نیازی به escape ندارد.
const FARM_RENDER_FALLBACK_HTML =
  '<p class="portal-farm__error">' +
  "نمایش فرم این بخش ناموفق بود؛ صفحه را تازه کنید (Ctrl+F5) و دوباره تلاش کنید." +
  "</p>";

// ============================================================
// تقسیم‌بندی نوع‌ها بر اساس رفتار فرم
// ============================================================
// جزئیات سالن (چهار حوزه) — از /farm/halls/:id پیش‌پر می‌شوند
const HALL_DETAIL_TYPES = [
  "hall_physical_save",
  "hall_system_save",
  "hall_water_feed_save",
  "hall_hygiene_save",
];

// نیازمند جزئیات دوره (/farm/placements/:id)
const PLACEMENT_DETAIL_TYPES = [
  "placement_update",
  "weekly_create",
  "weekly_update",
  "weekly_delete",
];

// انواعی که «هیچ تغییری» در آن‌ها خطاست (سرور: nothing_to_change)
const CHANGE_TYPES = [
  "unit_update",
  "hall_update",
  ...HALL_DETAIL_TYPES,
  "placement_update",
  // ✅ ۱۴.۶ — گله (مقایسه با مقادیر پیش‌پر)
  "flock_update",
  "weekly_update",
];

// ستون‌های هر حوزهٔ جزئیات سالن (هم‌ترتیب با hallDetailValidation)
const HALL_DETAIL_COLUMNS = {
  hall_physical_save: ["length", "width", "height", "area", "floor_type_id", "notes"],
  hall_system_save: [
    "fan_count",
    "fan_size",
    "fan_capacity",
    "heater_count",
    "heating_system_id",
    "cooling_system_id",
    "ventilation_system_id",
    "water_inlet_system_id",
    "lighting_system_id",
    "notes",
  ],
  hall_water_feed_save: [
    "waterer_type_id",
    "feeder_type_id",
    "water_lines_count",
    "feed_lines_count",
    "auto_feed_system",
    "notes",
  ],
  hall_hygiene_save: [
    "last_wash_date",
    "last_disinfect_date",
    "disinfectant_type",
    "description",
  ],
};


// ============================================================
// پیش‌پرکردن فرم از دادهٔ «فعلی» (بدون هیچ قاعدهٔ دوم)
// ============================================================
const emptyish = (value) => value === null || value === undefined;

// نگاشت نوع ⇒ کلید بخش در پاسخ /farm/halls/:id
const DETAIL_SECTION_OF = {
  hall_physical_save: "physical",
  hall_system_save: "system",
  hall_water_feed_save: "water_feed",
  hall_hygiene_save: "hygiene",
};

// ستون‌های مجاز یک بخش را با نرمال‌سازی سبک برمی‌گرداند
const pickColumns = (row, columns = []) => {
  const source = row && typeof row === "object" ? row : {};
  const out = {};
  columns.forEach((key) => {
    const value = source[key];
    if (key === "auto_feed_system") {
      // radio: مقدار «دارد/ندارد» به رشتهٔ true/false تبدیل می‌شود
      out[key] = emptyish(value) ? "" : String(Boolean(value));
      return;
    }
    if (/_date$/.test(key)) {
      out[key] = isoDateOf(value);
      return;
    }
    out[key] = emptyish(value) ? "" : value;
  });
  return out;
};

const farmValuesFromUnit = (unit = {}) => ({
  unit_id: emptyish(unit.id) ? "" : String(unit.id),
  unit_name: unit.unit_name || "",
  address: unit.address || "",
  hall_count: unit.hall_count ?? "",
  capacity: unit.capacity ?? "",
  manager_name: unit.manager_name || "",
  manager_phone: unit.manager_phone || "",
  longitude: unit.longitude ?? "",
  latitude: unit.latitude ?? "",
});

const farmValuesFromHall = (hall = {}) => ({
  hall_id: emptyish(hall.id) ? "" : String(hall.id),
  hall_name: hall.hall_name || "",
  hall_number: hall.hall_number || "",
  nominal_capacity: hall.nominal_capacity ?? "",
  altitude_above_sea: hall.altitude_above_sea ?? "",
  hall_type_id: hall.hall_type_id ?? "",
  construction_year: hall.construction_year ?? "",
  operator_name: hall.operator_name || "",
});

// ردیف‌های تجهیزات سالن (هم‌کلید با LIST_ITEM_ALLOWED_KEYS سرور)
const farmItemsOf = (system) => {
  const rows = system && Array.isArray(system.items) ? system.items : [];
  return rows.slice(0, 60).map((row) => ({
    category: row.category || "",
    type_id: row.type_id ?? "",
    quantity: row.quantity ?? "",
    spec: row.spec || "",
    size: row.size || "",
    capacity: row.capacity || "",
  }));
};

// پیش‌پرکردن چهار حوزهٔ جزئیات سالن (فقط بخش همان نوع — بدون تداخل notes)
const farmValuesFromHallDetails = (data = {}, type = "") => {
  const hall = data.hall || {};
  const details = data.details || {};
  const section = details[DETAIL_SECTION_OF[type]] || {};
  const values = {
    ...farmValuesFromHall(hall),
    ...pickColumns(section, HALL_DETAIL_COLUMNS[type] || []),
  };
  if (type === "hall_system_save") values.items = farmItemsOf(section);
  return values;
};

const farmValuesFromPlacement = (placement = {}) => ({
  chick_placement_id: emptyish(placement.id) ? "" : String(placement.id),
  placement_id: emptyish(placement.id) ? "" : String(placement.id),
  placement_date: isoDateOf(placement.placement_date),
  flock_number: placement.flock_number ?? "",
  chick_source_id: placement.chick_source_id ?? "",
  breed_id: placement.breed_id ?? "",
  chick_age_on_arrival: placement.chick_age_on_arrival ?? "",
  avg_initial_weight: placement.avg_initial_weight ?? "",
  total_chicks_count: placement.total_chicks_count ?? "",
  placement_density: placement.placement_density ?? "",
});

const idsOf = (value) =>
  Array.isArray(value)
    ? value
        .map((item) => Number(item))
        .filter((item) => Number.isInteger(item) && item > 0)
    : [];

// پیش‌پرکردن یک هفته (اعداد + پنج آرایهٔ شناسه)
const farmValuesFromWeekly = (weekly = {}) => ({
  weekly_id: emptyish(weekly.id) ? "" : String(weekly.id),
  week_number: weekly.week_number ?? "",
  week_start_date: isoDateOf(weekly.week_start_date),
  week_end_date: isoDateOf(weekly.week_end_date),
  flock_age_days: weekly.flock_age_days ?? "",
  weekly_mortality: weekly.weekly_mortality ?? "",
  weekly_weight: weekly.weekly_weight ?? "",
  daily_feed_intake: weekly.daily_feed_intake ?? "",
  weekly_feed_intake: weekly.weekly_feed_intake ?? "",
  blackout_hours: weekly.blackout_hours ?? "",
  additional_notes: weekly.additional_notes || "",
  disease_ids: idsOf(weekly.disease_ids),
  vaccine_ids: idsOf(weekly.vaccine_ids),
  medicine_ids: idsOf(weekly.medicine_ids),
  feed_type_ids: idsOf(weekly.feed_type_ids),
  suggestion_ids: idsOf(weekly.suggestion_ids),
});

// مقایسهٔ «قبل/بعد» برای تشخیص nothing_to_change
const sameFarmValue = (left, right) => {
  const norm = (value) => {
    if (Array.isArray(value)) {
      return JSON.stringify(
        value.map((item) =>
          item && typeof item === "object"
            ? {
                category: item.category || "",
                type_id: item.type_id ?? "",
                quantity: item.quantity ?? "",
                spec: item.spec || "",
                size: item.size || "",
                capacity: item.capacity || "",
              }
            : Number(item) || 0,
        ),
      );
    }
    if (value === true || value === "true") return "true";
    if (value === false || value === "false") return "false";
    if (emptyish(value)) return "";
    const text = String(value).trim();
    const parsed = Number(text);
    return text !== "" && Number.isFinite(parsed) ? String(parsed) : text;
  };
  return norm(left) === norm(right);
};

// عدد از ورودی فرم (ارقام فارسی/عربی ⇒ لاتین) — null = خالی، NaN = نامعتبر
const farmNumber = (value) => {
  const text = String(value === null || value === undefined ? "" : value)
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[٫,]/g, ".")
    .trim();
  if (!text) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : NaN;
};

// خالی‌بودن مقدار یک فیلد (برای بررسی «اجباری»)
const farmEmpty = (value) =>
  emptyish(value) || String(value).trim() === "";

export const portalFarmMixin = {
  // ===== وضعیت داخلی =====
  initFarmTab() {
    if (!this.extra || typeof this.extra !== "object") this.extra = {};
    this.extra.farm = { loaded: false, loading: false };
    this.farm = {
      options: {},
      // ✅ ۱۴.۱۴ — فیلد `meta` (که همیشه null می‌ماند) حذف شد: از ۱۴.۷ هیچ‌جا
      //  پر نمی‌شد و همان null باعث «Cannot read properties of null
      //  (reading 'types')» در هر رندر فرم می‌شد. رندرر خودش کاتالوگ
      //  محلی را می‌شناسد ⇒ نیازی به این فیلد نیست.
      // ✅ ۱۴.۱۲ — وضعیت دریافت گزینه‌ها (بنر داخل فرم، نه از کار افتادن فرم)
      optionsError: "",
      optionsStale: false,
      // ✅ ۱۴.۱۵ — کلید فیلد نامعتبر آخرین اعتبارسنجی (برای نشانه‌گذاری/فوکوس)
      invalidKey: "",
      activeType: FARM_DEFAULT_TYPE,
      submitting: false,
      error: "",
      // ✅ ۱۳.۱۵ — پیش‌پرکردن/ویرایش
      values: {},
      weeks: [],
      loadingDetails: false,
      prefillNote: "",
      confirmOpen: false,
      itemsTouched: false,
      cache: new Map(),
      // ✅ ۱۴.۸ — ویزارد: index=-1 ⇒ غیرفعال (فرم تک‌مرحله‌ای)
      flow: {
        index: -1,
        context: null,
        done: false,
        doneSteps: [],
        message: "",
      },
    };
    this.farmBound = false;
    // ✅ ۱۳.۲۳ — نشان «شنوندهٔ فرم درون‌خطی وصل شده» + جایگاه فعلی فرم
    this.inlineBound = false;
    // panel: بخش میزبان | accId: ردیف هدف | origin: دکمهٔ مبدأ (بازگشت فوکوس)
    this.farm.ui = { panel: "", accId: "", origin: null };
  },

  // ===== گیت‌ها (منبع اول: پاسخ سرور، بعد مجوز کلاینت) =====
  canRequestFarm() {
    const features = this.data && this.data.features;
    if (features && typeof features.farm_request === "boolean") {
      return features.farm_request;
    }
    return this.canPermission("customer.portal.farm.request");
  },

  // ===== اتصال رویدادها (یک‌بار) =====
  bindFarm() {
    if (this.farmBound) return;
    if (typeof document === "undefined" || !document.addEventListener) return;
    this.farmBound = true;

    const body = this.el("portalFarmBody");
    if (!body) return;

    body.addEventListener("click", (event) => {
      const target = event.target;
      if (!target || !target.closest) return;

      const typeBtn = target.closest("[data-farm-type]");
      if (typeBtn) {
        return this.switchFarmType(typeBtn.getAttribute("data-farm-type"));
      }

      // ✅ ۱۴.۸ — پیمایش ویزارد (بدون درخواست به سرور)
      if (target.closest("[data-flow-back]")) return this.flowBack();
      if (target.closest("[data-flow-skip]")) return this.flowSkip();
      if (target.closest("[data-flow-close]")) {
        this.endFarmFlow();
        return this.closeRequestForm();
      }
      const flowHall = target.closest("[data-flow-hall]");
      if (flowHall) {
        return this.selectFlowHall(flowHall.getAttribute("data-flow-hall"));
      }

      // ✅ ۱۴.۹ — «همه/هیچ» چیپ‌های انتخاب چندگانه
      const chipAll = target.closest("[data-chip-all]");
      if (chipAll) return this.setAllChips(this.chipPickerOf(chipAll), true);
      const chipNone = target.closest("[data-chip-none]");
      if (chipNone) return this.setAllChips(this.chipPickerOf(chipNone), false);

      if (target.closest("[data-farm-submit]")) return this.submitFarmRequest();
      if (target.closest("[data-farm-abort]")) return this.abortFarmConfirm();

      const addItem = target.closest("[data-farm-item-add]");
      if (addItem) return this.addFarmItemRow(addItem);

      const removeItem = target.closest("[data-farm-item-remove]");
      if (removeItem) return this.removeFarmItemRow(removeItem);

      if (target.closest("[data-farm-retry]")) {
        // ✅ ۱۴.۱۲ — «تلاش دوباره» باید تازه‌سازی اجباری کند (نه کش)
        return this.loadFarmTab({ force: true });
      }

      return undefined;
    });

    // ✅ ۱۳.۱۵: تغییر «هدف» (واحد/سالن/دوره/هفته) ⇒ پیش‌پرکردن فرم
    body.addEventListener("change", (event) => {
      const target = event.target;
      if (!target) return;

      // ✅ ۱۴.۹ — شمارندهٔ چیپ‌های انتخاب چندگانه (بیماری/واکسن/دارو/خوراک)
      if (target.matches && target.matches("[data-farm-multi-value]")) {
        this.refreshChipPicker(this.chipPickerOf(target));
        return null;
      }

      // ✅ جوجه‌ریزی چندسالنه: تیک سالن ⇔ فعال‌شدن تعداد جوجه
      if (target.matches && target.matches("[data-farm-extra-hall]")) {
        const hallId = String(target.getAttribute("data-farm-extra-hall") || "");
        const count = body.querySelector(
          `[data-farm-extra-count="${hallId}"]`,
        );
        if (count) {
          count.disabled = !target.checked;
          if (target.checked && !count.value) count.focus();
        }
        return null;
      }

      if (!target.id) return;
      if (!String(target.id).startsWith("farmField_")) return;
      const key = String(target.id).replace("farmField_", "");
      return this.onFarmFieldChange(key, target);
    });

    // محاسبهٔ خودکار مساحت سالن از طول/عرض (همان کاری که کارشناس می‌کند)
    // ✅ ۱۴.۲ — جفت دان: پر کردن یکی، دیگری را می‌سازد و قفل می‌کند
    body.addEventListener("input", (event) => {
      const target = event.target;
      if (!target) return;

      // ✅ ۱۴.۹ — جست‌وجوی زنده در چیپ‌ها (فیلد بدون id است)
      if (target.matches && target.matches("[data-chip-search]")) {
        this.filterChipPicker(this.chipPickerOf(target), target.value);
        return null;
      }

      if (!target.id) return;
      const key = String(target.id).replace("farmField_", "");

      // ✅ ۱۴.۲۲ — سقف تعداد ارقام (فیلدهای عددی): ورودی اضافه برش می‌خورد
      if (target.getAttribute && target.getAttribute("data-max-digits")) {
        const maxDigits = Number(target.getAttribute("data-max-digits")) || 0;
        const digits = String(target.value || "").replace(/[^\d]/g, "");
        if (maxDigits > 0 && digits.length > maxDigits) {
          target.value = digits.slice(0, maxDigits);
        }
      }
      if (key === "length" || key === "width") this.syncFarmArea();
      if (key === "daily_feed_intake" || key === "weekly_feed_intake") {
        this.syncFarmFeedPair(key);
      }
    });
  },

  // ===== ورود تب: همهٔ تب‌های خاص از همین نقطه می‌گذرند =====
  async loadExtraTab(key) {
    // ⚠️ ۱۳.۲۱: `farm` دیگر پنل نیست (شیت است)؛ اگر کسی این کلید را
    //  صدا زد، فقط گزینه‌ها/فهرست را می‌گیریم و شیت را باز می‌کنیم.
    if (key === "farm") {
      if (!this.extra.farm.loaded) return this.loadFarmTab();
      return undefined;
    }
    // پروفایل/داشبورد/مدارک همان منطق mixinهای قبلی
    return portalDocumentsMixin.loadExtraTab.call(this, key);
  },

  // ============================================================
  // ✅ ۱۳.۲۳ — «فرم درون‌خطی» (جای شیت مودال ۱۳.۲۱)
  // ------------------------------------------------------------
  //  چرا درون‌خطی؟ کاربر نباید برای ثبت/ویرایش از بخشی که در آن
  //  است بیرون برود و پشتِ یک لایهٔ مودال بیفتد؛ فرم باید داخل همان
  //  بخش، با «نوع» و «هدف» از پیش انتخاب‌شده، باز شود.
  //  🔒 سه گره در HTML: یک میزبان واحد + یک پارکینگ + جایگاه هر بخش.
  //     جابه‌جایی گره (نه ساخت دوباره) ⇒ شنونده‌های داخل فرم
  //     (bindFarm) و وضعیت فرم پاک نمی‌شوند.
  //  🔒 شناسهٔ هدف از `data-farm-*` همان ردیف می‌آید؛ بعد از آن هم
  //     خودِ سرور مالکیت/مجوز نوع را می‌سنجد (هیچ اعتماد به کلاینت).
  // ============================================================
  bindInlineForm() {
    if (this.inlineBound) return;
    if (typeof document === "undefined" || !document.addEventListener) return;

    const form = this.el(FORM_ID);
    if (!form) return;
    this.inlineBound = true;

    // دکمهٔ بستن (data-inline-close) — بدون backdrop اجباری
    form.addEventListener("click", (event) => {
      const target = event.target;
      if (!target || !target.closest) return;
      if (target.closest("[data-inline-close]")) {
        event.preventDefault();
        this.closeRequestForm();
      }
    });

    // دکمهٔ «درخواست تازه» هر بخش (ثابت داخل جایگاه همان بخش)
    document.addEventListener("click", (event) => {
      const target = event.target;
      if (!target || !target.closest) return;
      const opener = target.closest("[data-inline-open]");
      if (!opener) return;
      event.preventDefault();
      const panel = String(opener.getAttribute("data-inline-open") || "").trim();
      return this.openRequestForm(farmDefaultTypeOfPanel(panel), "", {
        panel,
        origin: opener,
      });
    });

    // Esc ⇒ همان رفتار بستن (بدون trap فوکوس پیچیده)
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" && event.key !== "Esc") return;
      if (!this.isRequestFormOpen()) return;
      event.preventDefault();
      this.closeRequestForm();
    });
  },

  // جایگاه فرمِ یک بخش (فقط کلید حرفی — هیچ سلکتور آزادی از بیرون)
  requestFormSlot(panel) {
    const key = String(panel || "").trim();
    if (!key || !/^[a-zA-Z]+$/.test(key)) return null;
    if (typeof document === "undefined" || !document.querySelector) return null;
    return document.querySelector(`[${SLOT_ATTR}="${key}"]`);
  },

  isRequestFormOpen() {
    const form = this.el(FORM_ID);
    return Boolean(form && form.hidden === false);
  },

  // انتقال میزبان فرم به بخش مقصد (null اگر جایگاهی نبود)
  mountRequestForm(panel) {
    const form = this.el(FORM_ID);
    if (!form) return null;
    const host = this.requestFormSlot(panel) || this.el(PARK_ID);
    if (!host) return null;
    if (form.parentNode !== host) host.appendChild(form);
    form.hidden = false;
    form.setAttribute("data-inline-panel", String(panel || ""));
    return form;
  },

  // بازگرداندن میزبان فرم به پارکینگ (فرم بسته می‌شود)
  unmountRequestForm() {
    const form = this.el(FORM_ID);
    if (!form) return false;
    const park = this.el(PARK_ID);
    if (park && form.parentNode !== park) park.appendChild(form);
    form.hidden = true;
    form.removeAttribute("data-inline-panel");
    return true;
  },

  closeRequestForm({ focusBack = true } = {}) {
    if (!this.isRequestFormOpen()) return false;
    const origin = this.farm.ui ? this.farm.ui.origin : null;
    if (this.farm.ui) this.farm.ui = { panel: "", accId: "", origin: null };

    // ✅ ۱۴.۸ — بستن فرم = پایان ویزارد (زمینه دور ریخته می‌شود)
    this.endFarmFlow();
    this.resetFarmForm();
    const title = this.el(FORM_TITLE_ID);
    if (title) title.textContent = "ثبت درخواست";
    this.renderFarm();
    this.unmountRequestForm();

    if (focusBack && origin && origin.isConnected && typeof origin.focus === "function") {
      origin.focus();
    }
    return true;
  },

  // ✅ ۱۴.۱۴ — پوشش خطای «باز کردن فرم»: حتی اگر رندر/جابه‌جایی گره شکست
  //  بخورد، هیچ فراخوانی‌ای «Uncaught (in promise)» تولید نمی‌کند و کاربر
  //  پیام «دوباره تلاش کنید» را در همان بخش می‌بیند.
  async openRequestForm(rawType, rawTargetId = "", options = {}) {
    try {
      return await this.openRequestFormInner(rawType, rawTargetId, options);
    } catch (error) {
      console.error("❌ باز کردن فرم درخواست:", error);
      this.setFarmError("فرم درخواست نمایش داده نشد؛ دوباره تلاش کنید.");
      return null;
    }
  },

  // باز کردن فرم درون‌خطی با نوع + هدف از پیش انتخاب‌شده
  async openRequestFormInner(
    rawType,
    rawTargetId = "",
    { panel = "", accId = "", origin = null, weekNumber = "" } = {},
  ) {
    const type = String(rawType || "").trim();
    // 🔒 فقط نوع‌های شناخته‌شدهٔ همان مشخصات ۱۳.۱۶ (منبع سرور)
    if (!farmSpecOf(type).length) return null;

    if (!this.canRequestFarm()) {
      notificationService.notifyOnce({
        key: "portal-farm-request-disabled",
        message: "ثبت درخواست برای حساب شما فعال نیست؛ با مدیر سیستم تماس بگیرید.",
        type: "warning",
        cooldownMs: 8000,
      });
      return null;
    }

    // بخش میزبان: اول همان بخشی که کاربر در آن است، بعد «خانهٔ نوع»
    const targetPanel = String(panel || farmPanelOfType(type) || "").trim();
    const targetAcc = String(accId || "").trim();

    const form = this.mountRequestForm(targetPanel);
    if (!form) return null;

    this.farm.ui = { panel: targetPanel, accId: targetAcc, origin: origin || null };

    // ✅ ۱۴.۱۲ — اول فرم را با دادهٔ موجود (کش پنل) رندر کن؛ بعد گزینه‌ها را
    //  تازه کن. اگر شبکه شکست بخورد، فرم باز می‌ماند و بنر «تلاش دوباره»
    //  نشان داده می‌شود (پیش از این کل ناحیهٔ فرم با پیام خطا عوض می‌شد).
    this.switchFarmType(type);
    if (!this.extra.farm.loaded) await this.loadFarmTab();

    const field = farmSpecOf(type)[0] || null;
    // 🔒 هدف فقط از `data-farm-*` همان دکمه؛ accId تنها برای هایلایت است
    const targetId = String(rawTargetId || "").trim();

    if (field && targetId) {
      this.farm.values = { [field.key]: targetId };
      this.renderFarm();
      // پیش‌پرکردن مقادیر فعلی برای ویرایش/حذف (همان onFarmFieldChange)
      await this.loadFarmTargetDetails();
    }

    // ✅ انتخاب هفتهٔ مشخص از خط زمانی (ثبت هفتهٔ ازدست‌رفته)
    if (type === "weekly_create" && String(weekNumber || "").trim()) {
      this.farm.values = {
        ...(this.farm.values || {}),
        week_number: String(weekNumber).trim(),
      };
      this.farm.prefillNote = `هفتهٔ ${String(weekNumber).trim()} از خط زمانی انتخاب شد؛ تاریخ‌ها خودکار هستند.`;
      this.renderFarm();
    }

    this.setRequestFormTitle(type, targetPanel);
    this.revealInlineForm(form, origin);

    const first = form.querySelector(
      "#portalFarmBody select, #portalFarmBody input, #portalFarmBody textarea, #portalFarmBody button",
    );
    if (first && typeof first.focus === "function") first.focus();

    return type;
  },

  // عنوان فرم = برچسب همان نوع (خواناتر از «ثبت درخواست» عمومی)
  setRequestFormTitle(type = "", panel = "") {
    const title = this.el(FORM_TITLE_ID);
    if (!title) return;
    const groupMeta =
      FARM_FORM_GROUPS.find((item) => item.key === farmTypeGroupOf(type)) || null;
    const meta = farmTypeMeta(type) || {};
    title.textContent = meta.label || (groupMeta ? groupMeta.label : "ثبت درخواست");
    const form = this.el(FORM_ID);
    if (form) form.setAttribute("data-inline-panel", String(panel || ""));
  },

  // اسکرول به فرم + هایلایت ردیف هدف و باز نگه‌داشتن آکاردئونِ والد
  revealInlineForm(form, origin = null) {
    if (typeof window === "undefined") return false;
    const media =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    const behavior = media && media.matches ? "auto" : "smooth";

    this.markFarmTarget(origin);

    if (form && typeof form.scrollIntoView === "function") {
      form.scrollIntoView({ behavior, block: "start" });
    }
    return true;
  },

  // هایلایت ردیف مبدأ (فقط یک کلاس؛ ساختار آکاردئون دست‌نخورده)
  markFarmTarget(origin = null) {
    if (typeof document === "undefined" || !document.querySelectorAll) return 0;
    document.querySelectorAll(".portal-acc__row.is-target").forEach((row) => {
      row.classList.remove("is-target");
    });
    if (!origin || typeof origin.closest !== "function") return 0;

    const row =
      origin.closest(".portal-acc__row") || origin.closest("[data-acc-id]");
    if (!row || !row.classList) return 0;
    row.classList.add("is-target");

    let parent = row.parentElement;
    while (parent && parent !== document.body) {
      if (String(parent.tagName || "").toUpperCase() === "DETAILS") parent.open = true;
      parent = parent.parentElement;
    }
    return 1;
  },

  async loadFarmTab({ force = false } = {}) {
    const state = this.extra && this.extra.farm;
    if (!state || state.loading) return;
    state.loading = true;
    // ✅ ۱۴.۱۲ — فقط وقتی فرم بسته است ناحیهٔ وضعیت را «در حال دریافت» کن
    if (!this.isRequestFormOpen()) this.setExtraStatus("farm", "loading");

    try {
      await this.loadFarm({ force });
      state.loaded = true;
      state.loading = false;
      this.setExtraStatus("farm", "ready");
    } catch (error) {
      state.loading = false;
      const message = this.errorMessageOf(error);
      // ✅ ۱۴.۱۲ — شکست نباید فرم را ناپدید کند: بنر داخل فرم + تلاش دوباره
      this.farm.optionsError = message;
      this.farm.optionsStale = false;
      if (this.isRequestFormOpen()) this.renderFarm();
      else this.setExtraStatus("farm", "error", message);
    }
  },

  // خواندن گزینه‌ها + فهرست (دو درخواست موازی)
  // ------------------------------------------------------------
  //  ✅ ۱۳.۱۶: `append` برای «نمایش بیشتر» است — فقط فهرست گرفته
  //  می‌شود (گزینه‌ها/دیکشنری‌ها همان قبلی می‌مانند تا دوباره ۲۰
  //  کوئری دیکشنری اجرا نشود).
  // ============================================================
  // ============================================================
  // ✅ ۱۴.۷ — فقط «گزینه‌ها» (واحد/سالن/گله/دوره/هفته/دیکشنری‌ها)
  // ------------------------------------------------------------
  //  چرا فهرست حذف شد؟ «درخواست‌های من» از پورتال مشتری برداشته شد:
  //  ثبت‌ها بی‌درنگ اعمال می‌شوند و تاریخچه در «لاگ ثبت مشتریان»
  //  پنل مدیریت می‌ماند. نتیجه: یک درخواست شبکه کمتر در هر بار
  //  بازکردن فرم + حذف کامل منطق فیلتر/صفحه‌بندی/لغو.
  // ============================================================
  async loadFarm({ force = false } = {}) {
    // ✅ ۱۴.۱۲ — کش مشترک پنل‌ها (unitsCache) اولویت دارد؛ درخواست تکراری
    //  فقط با `force` (دکمهٔ «تلاش دوباره» یا بعد از ثبت تازه).
    const result = await resolveFarmOptions({
      cached: this.unitsCache || null,
      load: () => portalApi.getFarmOptions(),
      force,
    });

    this.farm.options = result.options;
    this.farm.optionsError = result.error || "";
    this.farm.optionsStale = result.from === "stale";
    // یک بار موفق شبکه ⇒ کش مشترک سه پنل هم تازه می‌شود
    if (result.from === "network") this.unitsCache = result.options;

    this.farm.error = "";
    this.farm.cache = new Map();
    this.renderFarm();
  },

  // ===== رندر =====
  renderFarm() {
    const body = this.el("portalFarmBody");
    if (!body) return;

    // ✅ ۱۴.۱۴ — رندر در try/catch: اگر رندرر به هر دلیلی throw کند بدنهٔ
    //  فرم با یک پیام ثابت پر می‌شود (پیش‌تر خالی می‌ماند و خطا به‌صورت
    //  «Uncaught (in promise)» در کنسول گم می‌شد).
    //  ⚠️ `meta` دیگر پاس داده نمی‌شود؛ رندرر کاتالوگ ۱۸ نوع و برچسب‌های
    //  فارسی را از `portal.farm.rules.js` می‌خواند (منبع واحد).
    let html = "";
    try {
      html = renderFarmPanel({
        options: this.farm.options,
        activeType: this.farm.activeType,
        canRequest: this.canRequestFarm(),
        error: this.farm.error,
        values: this.farm.values,
        weeks: this.farm.weeks,
        loading: this.farm.loadingDetails,
        prefillNote: this.farm.prefillNote,
        confirmOpen: this.farm.confirmOpen,
        // ✅ ۱۳.۲۳ — فقط گروه‌های همین بخش (فرم درون‌خطی، نه ۱۸ نوع)
        scope: farmGroupsOfPanel(this.farm.ui ? this.farm.ui.panel : ""),
        // ✅ ۱۴.۸ — ویزارد سه‌مرحله‌ای (null ⇒ فرم تک‌مرحله‌ای)
        flow: this.farmFlowActive()
          ? {
              index: this.farm.flow.index,
              context: this.farm.flow.context,
              done: this.farm.flow.done,
              doneSteps: this.farm.flow.doneSteps,
              message: this.farm.flow.message,
              busy: this.farm.submitting,
            }
          : null,
        // ✅ ۱۴.۱۲ — خطای گزینه‌ها به‌صورت بنر داخل فرم (نه از کار افتادن فرم)
        optionsError: this.farm.optionsError || "",
        optionsStale: Boolean(this.farm.optionsStale),
      });
    } catch (error) {
      console.error("❌ رندر فرم درخواست:", error);
      html = FARM_RENDER_FALLBACK_HTML;
    }

    body.innerHTML = html;

    // ✅ تقویم شمسی: هر بار فرم از نو ساخته شد، فیلدهای تاریخ را وصل کن
    initPortalDatepickers(body);
  },

  setFarmError(message = "") {
    this.farm.error = String(message || "");
    const body = this.el("portalFarmBody");
    const box = body ? body.querySelector(".portal-farm__error") : null;
    if (box) {
      box.textContent = this.farm.error;
      return;
    }
    this.renderFarm();
  },

  // ============================================================
  // ✅ ۱۴.۹ — چیپ‌های انتخاب چندگانه (بیماری/واکسن/دارو/خوراک)
  // ------------------------------------------------------------
  //  🔒 فقط تجربهٔ کاربری: مقدارها همان `input[data-farm-multi-value]`
  //     هستند که `readFarmMulti` می‌خواند ⇒ payload/اعتبارسنجی سرور
  //     دست‌نخورده است.
  // ============================================================
  chipPickerOf(node) {
    if (!node || typeof node.closest !== "function") return null;
    return node.closest("[data-chip-picker]");
  },

  // شمارندهٔ «۲ انتخاب» + کلاس is-selected روی چیپ‌ها
  refreshChipPicker(picker) {
    if (!picker) return 0;
    const items = [...picker.querySelectorAll("[data-chip-item]")];
    let checked = 0;
    items.forEach((item) => {
      const box = item.querySelector("input[data-farm-multi-value]");
      const on = Boolean(box && box.checked);
      if (on) checked += 1;
      item.classList.toggle("is-selected", on);
    });
    const countNode = picker.querySelector("[data-chip-count]");
    if (countNode) countNode.textContent = chipCountLabel(checked);
    return checked;
  },

  // جست‌وجوی زنده: فقط نام‌های شامل عبارت می‌مانند
  filterChipPicker(picker, term = "") {
    if (!picker) return 0;
    const query = String(term || "").trim().toLowerCase();
    let visible = 0;
    picker.querySelectorAll("[data-chip-item]").forEach((item) => {
      const name = String(item.getAttribute("data-chip-name") || "");
      const show = !query || name.includes(query);
      item.hidden = !show;
      if (show) visible += 1;
    });
    const empty = picker.querySelector("[data-chip-empty]");
    if (empty) empty.hidden = visible > 0;
    return visible;
  },

  // «همه/هیچ» فقط روی چیپ‌های قابل‌مشاهده اثر می‌گذارد (نتیجهٔ جست‌وجو)
  setAllChips(picker, checked) {
    if (!picker) return 0;
    picker.querySelectorAll("[data-chip-item]").forEach((item) => {
      if (item.hidden) return;
      const box = item.querySelector("input[data-farm-multi-value]");
      if (box) box.checked = Boolean(checked);
    });
    return this.refreshChipPicker(picker);
  },

  // ===== تغییر نوع/هدف =====
  switchFarmType(type) {
    const key = String(type || "").trim();
    if (!farmSpecOf(key).length) return;

    this.farm.activeType = key;
    this.farm.error = "";

    // ✅ ۱۴.۸ — ورود خودکار به ویزارد: «ثبت واحد» یعنی مرحلهٔ ۱.
    //  اگر کاربر از ردیف‌ها/تب‌ها نوع دیگری را باز کند، ویزارد بسته می‌شود
    //  تا فرم همان نوع به‌تنهایی نمایش داده شود (بدون زمینهٔ ناقص).
    if (key === "unit_create") {
      if (!this.farmFlowActive()) this.startFarmFlow();
    } else if (this.farmFlowActive()) {
      this.endFarmFlow();
    }

    this.resetFarmForm();
    this.renderFarm();
  },

  // پاک‌کردن مقادیر/هفته‌ها/تأیید (هنگام تغییر نوع یا هدف)
  resetFarmForm() {
    this.farm.values = {};
    this.farm.weeks = [];
    this.farm.prefillNote = "";
    this.farm.confirmOpen = false;
    this.farm.itemsTouched = false;
    this.farm.loadingDetails = false;
    // ✅ ۱۴.۱۵ — نشانه‌گذاری فیلد خطادار با تغییر نوع پاک می‌شود
    this.farm.invalidKey = "";
  },

  // ============================================================
  // ✅ ۱۴.۸ — ویزارد «واحد ← سالن‌ها ← گله»
  // ------------------------------------------------------------
  //  چرا؟ مدل داده سه‌سطحی است (واحد ← سالن ← گله) و ترتیب ثبت برای
  //  مشتری روشن نبود. ویزارد همان سه نوع موجود را با همان payload صدا
  //  می‌زند؛ هیچ اندپوینت/کلید تازه‌ای نیست.
  //  🔒 شناسهٔ واحد/سالن از `result_entity_id` پاسخ سرور می‌آید (نه از
  //     ورودی آزاد) و کلیدهای تکراری در مرحلهٔ بعد پنهان می‌شوند.
  // ============================================================
  farmFlowActive() {
    return Boolean(this.farm && this.farm.flow && this.farm.flow.index >= 0);
  },

  farmFlowStep() {
    return this.farmFlowActive() ? flowStepAt(this.farm.flow.index) : null;
  },

  // فیلدهای معتبر مرحلهٔ جاری (کلیدهای زمینه‌ای پنهان‌اند)
  activeFarmSpec() {
    const step = this.farmFlowStep();
    return step
      ? flowFieldsOf(step.key, farmSpecOf)
      : farmSpecOf(this.farm.activeType);
  },

  startFarmFlow() {
    this.farm.flow = {
      index: 0,
      context: flowInitialContext(),
      done: false,
      doneSteps: [],
      message: "",
    };
    this.farm.activeType = flowStepAt(0).type;
    this.farm.values = {};
    this.farm.weeks = [];
    this.farm.prefillNote = "";
    this.farm.confirmOpen = false;
    this.farm.error = "";
  },

  endFarmFlow() {
    this.farm.flow = {
      index: -1,
      context: null,
      done: false,
      doneSteps: [],
      message: "",
    };
  },

  // ✅ ۱۴.۱۵ — پیش‌نمایش نام/شمارهٔ خودکار سالن در ویزارد
  // ------------------------------------------------------------
  //  چرا؟ در ویزارد فیلد انتخاب واحد پنهان است و `loadFarmTargetDetails`
  //  اجرا نمی‌شود؛ پس `values.hall_name` خالی می‌ماند و چیپ مرحلهٔ گله
  //  «سالن #۵» نشان می‌داد. این‌جا از همان پاسخ options (فیلدهای
  //  next_hall_name/next_hall_number سرور) پیش‌پر می‌شود — بدون درخواست.
  prefillFlowHallPreview() {
    if (!this.farmFlowActive()) return "";
    const step = this.farmFlowStep();
    if (!step || step.key !== "halls") return "";

    const unitId = this.farm.flow.context
      ? this.farm.flow.context.unit_id
      : null;
    const unit = (this.farm.options.units || []).find(
      (row) => String(row.id) === String(unitId),
    );
    if (!unit) return "";

    this.farm.values = {
      ...(this.farm.values || {}),
      hall_name: unit.next_hall_name || "",
      hall_number:
        unit.next_hall_number == null ? "" : String(unit.next_hall_number),
    };
    return this.farm.values.hall_name;
  },

  openFarmFlow() {
    if (this.farmFlowActive()) return false;
    this.startFarmFlow();
    this.renderFarm();
    return true;
  },

  goFarmFlowStep(index) {
    const step = flowStepAt(index);
    if (!step) return false;
    this.farm.flow.index = Number(index);
    this.farm.flow.done = false;
    this.farm.activeType = step.type;
    this.farm.values = {};
    this.farm.weeks = [];
    this.farm.prefillNote = "";
    this.farm.confirmOpen = false;
    this.farm.error = "";
    // ✅ ۱۴.۱۵ — نام/شمارهٔ خودکار سالن برای فرم و چیپ‌های مرحلهٔ بعد
    this.prefillFlowHallPreview();
    this.renderFarm();
    return true;
  },

  flowBack() {
    if (!this.farmFlowActive()) return false;
    return this.goFarmFlowStep(flowPrevIndex(this.farm.flow.index));
  },

  // «بعداً» — فقط برای مرحله‌های اختیاری (سالن/گله)
  flowSkip() {
    const step = this.farmFlowStep();
    if (!step || !step.optional) return false;

    const next = flowNextIndex(this.farm.flow.index);
    if (next === this.farm.flow.index) return this.finishFarmFlow();

    this.farm.flow.message = "";
    return this.goFarmFlowStep(next);
  },

  finishFarmFlow() {
    if (!this.farmFlowActive()) return false;
    this.farm.flow.done = true;
    this.farm.flow.message = flowHasProgress(this.farm.flow.context)
      ? flowFinishSummary(this.farm.flow.context)
      : "ویزارد بسته شد؛ هر زمان خواستید از دکمهٔ «ثبت واحد» دوباره شروع کنید.";
    this.farm.values = {};
    this.renderFarm();
    return true;
  },

  // انتخاب سالن در مرحلهٔ گله (فقط از سالن‌های همین ویزارد)
  selectFlowHall(rawId) {
    if (!this.farmFlowActive()) return false;
    const context = flowSelectHall(this.farm.flow.context, rawId);
    if (context === this.farm.flow.context) return false;
    this.farm.flow.context = context;
    this.farm.values = {
      ...(this.farm.values || {}),
      hall_id: String(context.hall_id),
    };
    this.farm.error = "";
    this.renderFarm();
    return true;
  },

  // پس از ثبت موفق یک مرحله: زمینه به‌روز و مرحلهٔ بعد (یا کارت پایان)
  applyFarmFlowSuccess(step, entityId, input = {}, summary = "") {
    const flow = this.farm.flow;
    flow.context = flowContextAfter({
      context: flow.context,
      stepKey: step.key,
      entityId,
      values: input,
    });
    if (!flow.doneSteps.includes(step.key)) flow.doneSteps.push(step.key);

    const next = flowNextIndex(flow.index);
    if (next === flow.index) {
      flow.message = String(summary || "").trim() || flowFinishSummary(flow.context);
      flow.done = true;
      this.farm.values = {};
      this.renderFarm();
      return;
    }

    flow.message =
      String(summary || "").trim() ||
      flowStepMessage({ stepKey: step.key, context: flow.context });
    this.goFarmFlowStep(next);
  },

  // فیلد «هدف» = نخستین فیلد هر فرم (واحد/سالن/دوره/هفته)
  farmTargetField() {
    const spec = farmSpecOf(this.farm.activeType);
    return spec.length ? spec[0] : null;
  },

  farmTargetValue() {
    const field = this.farmTargetField();
    if (!field) return "";
    const node = this.el(farmFieldId(field.key));
    return node ? String(node.value || "") : "";
  },

  // تغییر فیلدهای فرم — فقط «هدف» و «هفته» واکنش دارند
  async onFarmFieldChange(key, node) {
    if (key === "weekly_id") {
      return this.loadFarmWeeklyDetails(node && node.value);
    }

    const target = this.farmTargetField();
    if (!target || target.key !== key) return;

    this.farm.confirmOpen = false;
    this.farm.weeks = [];
    this.farm.values = {};
    this.farm.prefillNote = "";
    this.farm.itemsTouched = false;
    return this.loadFarmTargetDetails();
  },

  // ===== پیش‌پرکردن فرم از ردیف «هدف» =====
  async loadFarmTargetDetails() {
    const type = this.farm.activeType;
    const field = this.farmTargetField();
    const raw = field ? this.farmTargetValue() : "";

    this.farm.confirmOpen = false;
    this.farm.prefillNote = "";

    if (!raw) {
      this.farm.values = {};
      this.farm.weeks = [];
      this.renderFarm();
      return;
    }

    // انتخاب فعلی را نگه می‌داریم تا رندر «در حال بارگذاری» انتخاب را نبرد
    this.farm.values = { ...this.farm.values, [field.key]: String(raw) };

    // ---- ✅ ۱۴.۶) گله: ویرایش/حذف (پیش‌پر از options.flocks) ----
    if (type === "flock_update" || type === "flock_delete") {
      return this.applyFarmFlockPrefill(type, raw);
    }

    // ---- ۰) ثبت سالن: نام/شمارهٔ خودکار از پاسخ سرور ----
    //  ✅ ۱۴.۲ — ورودی کاربر برای نام/شماره وجود ندارد؛ همین‌جا پیش‌نمایش
    //  می‌شود تا فرم بسته و شفاف باشد.
    if (type === "hall_create") {
      const unit = (this.farm.options.units || []).find(
        (row) => String(row.id) === String(raw),
      );
      if (!unit) return this.keepFarmSelection();
      return this.applyFarmValues(
        {
          unit_id: String(raw),
          hall_name: unit.next_hall_name || "",
          hall_number:
            unit.next_hall_number == null ? "" : String(unit.next_hall_number),
        },
        "نام و شمارهٔ سالن خودکار ساخته می‌شود (قابل ویرایش نیست)",
      );
    }

    // ---- ۱) واحد و سالن: از همان پاسخ گزینه‌ها (بدون درخواست دوم) ----
    if (type === "unit_update" || type === "unit_delete") {
      const unit = (this.farm.options.units || []).find(
        (row) => String(row.id) === String(raw),
      );
      if (!unit) return this.keepFarmSelection();
      if (type === "unit_delete") {
        // ✅ ۱۴.۴ — بدون بازتایپ نام؛ فقط هشدار روشن و تأیید دوم UI
        return this.applyFarmValues(
          { ...farmValuesFromUnit(unit) },
          `واحد «${unit.unit_name}» همراه همهٔ سالن‌ها، دوره‌ها و هفته‌هایش حذف می‌شود؛ این کار بازگشت‌پذیر نیست.`,
        );
      }
      return this.applyFarmValues(
        { ...farmValuesFromUnit(unit) },
        "مقادیر فعلی بارگذاری شد؛ فقط موارد تغییرکرده را اصلاح کنید",
      );
    }

    if (type === "hall_update") {
      const hall = (this.farm.options.halls || []).find(
        (row) => String(row.id) === String(raw),
      );
      if (!hall) return this.keepFarmSelection();
      return this.applyFarmValues(
        { ...farmValuesFromHall(hall) },
        "مقادیر فعلی بارگذاری شد؛ فقط موارد تغییرکرده را اصلاح کنید",
      );
    }

    if (type === "hall_delete") return this.keepFarmSelection();

    // ---- ۲) جزئیات چهار حوزهٔ سالن: از /farm/halls/:id ----
    if (HALL_DETAIL_TYPES.includes(type)) {
      const data = await this.fetchFarmDetails(`hall:${raw}`, () =>
        portalApi.getFarmHallDetails(raw),
      );
      if (!data) return this.keepFarmSelection();

      const section =
        (data.details || {})[DETAIL_SECTION_OF[type]] || null;
      const note = section
        ? "مقادیر فعلی این بخش بارگذاری شد؛ فقط موارد تغییرکرده را اصلاح کنید"
        : "این بخش قبلاً ثبت نشده است؛ مقادیر تازه برای کارشناس ارسال می‌شود";
      return this.applyFarmValues(
        farmValuesFromHallDetails(data, type),
        note,
      );
    }

    // ---- ۳) دوره و هفته: از /farm/placements/:id ----
    if (PLACEMENT_DETAIL_TYPES.includes(type)) {
      return this.applyFarmPlacementPrefill(type, raw);
    }

    // بقیهٔ نوع‌ها (حذف/فعال‌سازی/پایان دوره): مقدار پیش‌پر ندارد ولی
    // انتخاب کاربر باید بماند (وگرنه فهرست کشویی پاک می‌شد).
    return this.keepFarmSelection();
  },

  // ✅ ۱۴.۱۵ — پیش‌پر «گله» (ویرایش/حذف) از همان پاسخ options
  applyFarmFlockPrefill(type, raw) {
    const flock = (this.farm.options.flocks || []).find(
      (row) => String(row.id) === String(raw),
    );
    if (!flock) return this.keepFarmSelection();

    if (type === "flock_delete") {
      return this.applyFarmValues(
        { flock_id: String(flock.id) },
        `گلهٔ ${flock.flock_number} همراه همهٔ دوره‌ها، هفته‌ها و سوابق پایان دوره حذف می‌شود؛ این کار بازگشت‌پذیر نیست.`,
      );
    }

    return this.applyFarmValues(
      {
        flock_id: String(flock.id),
        flock_number: flock.flock_number ?? "",
        placement_date: flock.placement_date || "",
        notes: flock.notes || "",
      },
      "مقادیر فعلی گله بارگذاری شد؛ فقط موارد تغییرکرده را اصلاح کنید",
    );
  },

  // ✅ ۱۴.۱۵ — پیش‌پر «دوره/هفته» از /farm/placements/:id (بدون تغییر رفتار)
  async applyFarmPlacementPrefill(type, raw) {
    const data = await this.fetchFarmDetails(`placement:${raw}`, () =>
      portalApi.getFarmPlacementDetails(raw),
    );
    if (!data) return this.keepFarmSelection();

    const placement = data.placement || {};
    this.farm.weeks = Array.isArray(data.weeklies) ? data.weeklies : [];

    if (type === "weekly_create") {
      const plan = weekPlanFor({ placement, weeks: this.farm.weeks });
      return this.applyFarmValues(
        {
          ...farmValuesFromPlacement(placement),
          ...plan,
          chick_placement_id: String(raw),
        },
        this.farm.weeks.length
          ? `هفتهٔ ${plan.week_number} با تاریخ‌های پیشنهادی پر شد؛ در صورت نیاز اصلاح کنید`
          : "شمارهٔ هفته، تاریخ‌ها و سن گله خودکار پر شد",
      );
    }

    if (type === "placement_update") {
      return this.applyFarmValues(
        { ...farmValuesFromPlacement(placement) },
        "مقادیر فعلی بارگذاری شد؛ فقط موارد تغییرکرده را اصلاح کنید",
      );
    }

    // weekly_update / weekly_delete: فقط فهرست هفته‌ها لازم است
    return this.applyFarmValues(
      { chick_placement_id: String(raw) },
      this.farm.weeks.length
        ? "هفتهٔ موردنظر را انتخاب کنید"
        : "این دوره هنوز هفتهٔ ثبت‌شده ندارد",
    );
  },

  // انتخاب فعلی حفظ می‌شود ولی مقادیری پیش‌پر نمی‌شود (خطای شبکه/۴۰۴)
  keepFarmSelection() {
    this.farm.prefillNote = "";
    this.renderFarm();
  },

  // خواندن جزئیات با cache (هر ردیف یک‌بار)
  async fetchFarmDetails(cacheKey, loader) {
    if (this.farm.cache.has(cacheKey)) {
      return this.farm.cache.get(cacheKey);
    }

    this.farm.loadingDetails = true;
    this.renderFarm();

    try {
      const data = payloadDataOf(await loader());
      this.farm.cache.set(cacheKey, data);
      return data;
    } catch (error) {
      this.setFarmError(this.errorMessageOf(error));
      return null;
    } finally {
      this.farm.loadingDetails = false;
    }
  },

  // مقادیر پیش‌پر + یادداشت وضعیت را می‌نشاند و فرم را از نو می‌سازد
  applyFarmValues(values = {}, note = "") {
    this.farm.values = { ...(values || {}) };
    this.farm.prefillNote = String(note || "");
    this.farm.itemsTouched =
      Array.isArray(this.farm.values.items) && this.farm.values.items.length > 0;
    this.renderFarm();
  },

  // انتخاب یک هفته ⇒ پیش‌پرکردن اعداد و پنج آرایهٔ شناسه
  async loadFarmWeeklyDetails(weeklyId) {
    const raw = String(weeklyId || "").trim();
    this.farm.confirmOpen = false;

    if (!raw) {
      this.farm.prefillNote = "";
      this.renderFarm();
      return;
    }

    const data = await this.fetchFarmDetails(`weekly:${raw}`, () =>
      portalApi.getFarmWeeklyDetails(raw),
    );
    if (!data) {
      this.renderFarm();
      return;
    }

    const weekly = data.weekly || {};
    this.applyFarmValues(
      { ...this.farm.values, ...farmValuesFromWeekly(weekly) },
      `مقادیر فعلی هفتهٔ ${weekly.week_number || ""} بارگذاری شد؛ فقط موارد تغییرکرده را اصلاح کنید`,
    );
  },

  // مساحت = طول × عرض (فقط پیشنهاد؛ کاربر می‌تواند دستی عوض کند)
  syncFarmArea() {
    const lengthNode = this.el(farmFieldId("length"));
    const widthNode = this.el(farmFieldId("width"));
    const areaNode = this.el(farmFieldId("area"));
    if (!lengthNode || !widthNode || !areaNode) return;

    const length = farmNumber(lengthNode.value);
    const width = farmNumber(widthNode.value);
    if (!Number.isFinite(length) || !Number.isFinite(width)) return;
    if (length <= 0 || width <= 0) return;

    areaNode.value = String(Math.round(length * width * 100) / 100);
  },

  // ✅ ۱۴.۲ — دان: هر کدام پر شود، دیگری خودکار و قفل می‌شود
  //  • روزانه → هفتگی = روزانه × ۷
  //  • هفتگی → روزانه = هفتگی ÷ ۷
  //  🔒 سرور مستقل همین را مشتق می‌کند (services/farm/weeklyWrite)؛
  //     این فقط تجربهٔ بهتر است.
  syncFarmFeedPair(sourceKey) {
    const daily = this.el(farmFieldId("daily_feed_intake"));
    const weekly = this.el(farmFieldId("weekly_feed_intake"));
    if (!daily || !weekly) return;

    const round2 = (value) => Math.round(Number(value) * 100) / 100;
    const source = String(sourceKey || "").trim();

    if (source === "daily_feed_intake") {
      const value = farmNumber(daily.value);
      if (Number.isFinite(value) && value > 0) {
        weekly.value = String(round2(value * 7));
        weekly.readOnly = true;
      } else {
        weekly.readOnly = false;
      }
      daily.readOnly = false;
      return;
    }

    if (source === "weekly_feed_intake") {
      const value = farmNumber(weekly.value);
      if (Number.isFinite(value) && value > 0) {
        daily.value = String(round2(value / 7));
        daily.readOnly = true;
      } else {
        daily.readOnly = false;
      }
      weekly.readOnly = false;
    }
  },

  // ✅ ۱۴.۲ — پس از «ثبت بی‌درنگ»، دادهٔ همان بخش از سرور تازه می‌شود
  //  (واحد/سالن/دوره). هفته‌ها و گله‌ها از options می‌آیند و کششان
  //  در submitFarmRequest پاک شده است.
  async refreshFarmPanels(panel = "") {
    const key = String(panel || (this.farm.ui ? this.farm.ui.panel : "")).trim();
    const loaderOf = {
      units: "loadUnitsView",
      halls: "loadHallsView",
      placements: "loadPlacementsView",
    };

    try {
      if (key === "weeks" || key === "flocks") {
        const state = this.sections && this.sections.weeks;
        if (state) {
          state.loaded = false;
          state.page = 1;
          await this.loadSection("weeks");
        }
        return;
      }

      const method = loaderOf[key];
      if (method && typeof this[method] === "function") {
        await this[method]();
      }
    } catch {
      // تازه‌سازی نمایش هرگز نباید تجربهٔ «ثبت موفق» را خراب کند
    }
  },

  addFarmItemRow(button) {
    const box =
      button && button.closest ? button.closest("[data-farm-items]") : null;
    if (!box) return;

    const rows = box.querySelectorAll("[data-farm-item-row]");
    if (rows.length >= FARM_MAX_LIST_ITEMS) {
      return this.setFarmError(
        `حداکثر ${FARM_MAX_LIST_ITEMS} ردیف تجهیزات برای هر سالن مجاز است`,
      );
    }

    const foot = box.querySelector(".portal-farm__items-foot");
    const html = farmItemRowHtml({}, rows.length);
    if (foot) {
      foot.insertAdjacentHTML("beforebegin", html);
    } else {
      box.insertAdjacentHTML("beforeend", html);
    }
    this.farm.itemsTouched = true;
    return undefined;
  },

  removeFarmItemRow(button) {
    const row =
      button && button.closest ? button.closest("[data-farm-item-row]") : null;
    if (!row) return;
    row.remove();
    this.farm.itemsTouched = true;
  },

  // بستن «تأیید دوم» حذف بدون ارسال
  abortFarmConfirm() {
    this.farm.confirmOpen = false;
    this.renderFarm();
  },


  // ===== اعتبارسنجی سبک سمت کلاینت (سرور مستقل همان را دارد) =====
  // ✅ ۱۴.۱۵ — هر خطا «کلید همان فیلد» را هم ثبت می‌کند تا فرم فقط همان
  //  ورودی را نشانه‌گذاری کند (پیش‌تر کل فرم دوباره رندر و خالی می‌شد).
  farmFormError() {
    // ✅ ۱۴.۸ — در ویزارد فقط فیلدهای همان مرحله سنجیده می‌شوند
    //  (کلیدهای زمینه‌ای مثل unit_id/hall_id از context می‌آیند و
    //   اجباری‌بودنشان در فرم نباید کاربر را متوقف کند.)
    const spec = this.activeFarmSpec();
    const input = this.readFarmInputs();

    // هر خطا کلید همان فیلد را برای نشانه‌گذاری ثبت می‌کند
    const fail = (key, message) => {
      this.farm.invalidKey = String(key || "");
      return message;
    };

    // ۱) فیلدهای اجباری (آرایه/ردیف جدا سنجیده می‌شوند)
    const missing = spec.find(
      (field) =>
        field.required &&
        field.type !== "check" &&
        field.type !== "multi" &&
        field.type !== "items" &&
        farmEmpty(input[field.key]),
    );
    if (missing) {
      return fail(missing.key, `«${missing.label}» را کامل کنید`);
    }

    // ۲) عدد معتبر بودن
    const badNumber = spec.find(
      (field) =>
        field.type === "number" &&
        !farmEmpty(input[field.key]) &&
        Number.isNaN(farmNumber(input[field.key])),
    );
    if (badNumber) {
      return fail(badNumber.key, `«${badNumber.label}» باید عدد باشد`);
    }

    // ✅ ۱۴.۱۵ — عدد صحیح برای فیلدهایی که step آن‌ها ۱ است (تعداد/ظرفیت)
    const badInteger = spec.find((field) => {
      if (field.type !== "number" || field.step !== 1) return false;
      if (farmEmpty(input[field.key])) return false;
      const value = farmNumber(input[field.key]);
      return Number.isFinite(value) && !Number.isInteger(value);
    });
    if (badInteger) {
      return fail(badInteger.key, `«${badInteger.label}» باید عدد صحیح باشد`);
    }

    // ۳) بازهٔ مجاز (همان min/max که در فیلد گذاشته شده)
    const outOfRange = spec.find((field) => {
      if (field.type !== "number" || farmEmpty(input[field.key])) return false;
      const value = farmNumber(input[field.key]);
      if (!Number.isFinite(value)) return false;
      if (field.min !== undefined && value < field.min) return true;
      if (field.max !== undefined && value > field.max) return true;
      return false;
    });
    if (outOfRange) {
      const min = outOfRange.min === undefined ? "—" : outOfRange.min;
      const max = outOfRange.max === undefined ? "—" : outOfRange.max;
      return fail(
        outOfRange.key,
        `«${outOfRange.label}» باید بین ${min} و ${max} باشد`,
      );
    }

    // ✅ ۱۴.۱۵ — کف طول متن (هم‌راستا با اعتبارسنجی سرور)
    const tooShort = spec.find((field) => {
      if (field.type !== "text" || !field.minLength) return false;
      const raw = String(input[field.key] ?? "").trim();
      return raw !== "" && raw.length < Number(field.minLength);
    });
    if (tooShort) {
      return fail(
        tooShort.key,
        `«${tooShort.label}» باید حداقل ${tooShort.minLength} کاراکتر باشد`,
      );
    }

    // ✅ ۱۴.۱۵ — فیلدهای فقط-عددی (تلفن) بدون هیچ کاراکتر دیگری
    const badDigits = spec.find((field) => {
      if (!field.digits) return false;
      const raw = String(input[field.key] ?? "").replace(/[۰-۹]/g, (ch) =>
        String(ch.charCodeAt(0) - 0x06f0),
      );
      if (raw.trim() === "") return false;
      return !/^\d+$/.test(raw.trim());
    });
    if (badDigits) {
      return fail(badDigits.key, `«${badDigits.label}» فقط باید عدد باشد`);
    }

    // ۴) تلفن مدیر
    if (input.manager_phone) {
      const digits = String(input.manager_phone)
        .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
        .replace(/\D/g, "");
      if (digits.length !== 11) {
        return fail("manager_phone", "شمارهٔ تماس مدیر باید ۱۱ رقم باشد");
      }
    }

    // ۵) بازهٔ تاریخ هفته (پایان پیش از شروع)
    const dateProblem = weeklyDateError(input);
    if (dateProblem) return fail("weekly_id", dateProblem);

    // ✅ ۱۴.۴ — گام «تطابق نام واحد برای حذف» حذف شد (فیلد بازتایپ رفت)
    //  تور ایمنی: بنر قرمز + تأیید دوم (`confirmOpen`) در UI.

    // ۷) «هیچ تغییری» — همان قاعدهٔ nothing_to_change سرور
    //  ✅ ۱۴.۱۵ — اگر تا این‌جا خطایی نبود، نشانه‌گذاری قبلی پاک می‌شود.
    this.farm.invalidKey = "";
    return this.farmNoChangeError(input, spec);
  },

  // ✅ ۱۴.۱۵ — نشانه‌گذاری فیلد خطادار + فوکوس (بدون رندر دوباره)
  markFarmInvalid(key = "") {
    const body = this.el("portalFarmBody");
    const targetKey = String(key || this.farm.invalidKey || "").trim();
    if (!body || typeof body.querySelectorAll !== "function") return "";
    body.querySelectorAll(".is-invalid").forEach((node) => {
      node.classList.remove("is-invalid");
    });
    if (!targetKey) return "";
    const target = body.querySelector(`#${farmFieldId(targetKey)}`);
    if (!target) return "";
    target.classList.add("is-invalid");
    if (target.closest) {
      const box = target.closest("[data-farm-field]");
      if (box) box.classList.add("is-invalid");
    }
    if (typeof target.focus === "function") target.focus();
    return targetKey;
  },

  // مقایسهٔ مقادیر فرم با مقادیر پیش‌پر (فقط برای انواع ویرایش/ثبت جزئیات)
  farmNoChangeError(input, spec) {
    const type = this.farm.activeType;
    if (!CHANGE_TYPES.includes(type)) return "";

    const previous =
      this.farm.values && typeof this.farm.values === "object"
        ? this.farm.values
        : {};
    if (!Object.keys(previous).length) return "";

    const changed = spec
      .filter((field) => field.key !== "note" && field.payload !== false)
      .some((field) => !sameFarmValue(input[field.key], previous[field.key]));

    return changed ? "" : "هیچ تغییری نسبت به مقادیر فعلی وارد نشده است";
  },

  // ===== ارسال درخواست =====
  async submitFarmRequest() {
    if (this.farm.submitting) return;
    if (!this.canRequestFarm()) return;

    // ✅ ۱۳.۱۵: تأیید دوم برای چهار نوع حذفی (بدون confirm بومی)
    if (farmIsDestructive(this.farm.activeType) && !this.farm.confirmOpen) {
      this.setFarmError("");
      this.farm.confirmOpen = true;
      this.renderFarm();
      return;
    }

    const problem = this.farmFormError();
    if (problem) {
      // ✅ ۱۴.۱۵ — مقادیر تایپ‌شده در state می‌مانند تا رندر دوباره، فرم را
      //  خالی نکند (باگ گزارش‌شده: «بعد از اعتبارسنجی همهٔ فیلدها پاک می‌شد»).
      this.farm.values = { ...this.farm.values, ...this.readFarmInputs() };
      this.farm.confirmOpen = false;
      this.renderFarm();
      this.setFarmError(problem);
      this.markFarmInvalid();
      return problem;
    }

    // ✅ ۱۴.۲ — سقف صف لازم نیست: همهٔ ثبت‌ها بی‌درنگ اعمال می‌شوند
    // (سرور هم برای انواع بی‌درنگ، سقف pending را نمی‌سنجد.)

    // ردیف‌های تجهیزات فقط اگر کاربر آن‌ها را دیده/تغییر داده ارسال می‌شوند
    // (نبودن `items` یعنی «ردیف‌های قبلی دست‌نخورده بماند»).
    const input = this.readFarmInputs();
    if (!this.farm.itemsTouched) delete input.items;

    // ✅ ۱۴.۸ — در ویزارد، شناسهٔ واحد/سالن از «زمینه» تزریق می‌شود
    //  (کاربر آن‌ها را تایپ نمی‌کند؛ مقدارشان از پاسخ سرور آمده است).
    const flowStep = this.farmFlowStep();
    const flowContext = (flowStep && this.farm.flow.context) || {};
    if (flowStep && flowStep.key !== "unit" && flowContext.unit_id) {
      input.unit_id = String(flowContext.unit_id);
    }
    if (flowStep && flowStep.key === "flock" && flowContext.hall_id) {
      input.hall_id = String(flowContext.hall_id);
    }

    this.farm.submitting = true;
    this.setFarmError("");

    try {
      const result = await portalApi.createFarmRequest(
        flowStep ? flowStep.type : this.farm.activeType,
        input,
      );
      const data = payloadDataOf(result);
      const applied = data.applied === true;
      const summary = String(data.summary || "").trim();
      const panel = this.farm.ui ? this.farm.ui.panel : "";

      notificationService.notifyOnce({
        key: applied ? "portal-farm-saved" : "portal-farm-request-sent",
        message: applied
          ? `✅ ${summary || "اطلاعات شما ثبت شد"}`
          : "✅ درخواست شما ثبت شد؛ پس از تأیید کارشناس اعمال می‌شود",
        type: "success",
        cooldownMs: 4000,
      });

      // ✅ ۱۴.۸ — مسیر ویزارد: زمینه به‌روز، مرحلهٔ بعد یا کارت پایان
      if (flowStep) {
        const entityId =
          Number(data && data.request && data.request.result_entity_id) || null;
        // ✅ ۱۴.۱۵ — نام سالن در چیپ‌های مرحلهٔ گله: نام خودکار از فرم
        //  (filed `hall_name` فقط نمایشی است و در payload نمی‌آید).
        const contextInput =
          flowStep.key === "halls"
            ? {
                ...input,
                hall_name:
                  String(input.hall_name || "").trim() ||
                  String((this.farm.values || {}).hall_name || "").trim(),
              }
            : input;
        this.applyFarmFlowSuccess(flowStep, entityId, contextInput, summary);
      }

      this.farm.confirmOpen = false;
      this.resetFarmForm();
      // ✅ ۱۴.۷ — پس از هر ثبت، کش خط زمانی/جزئیات تازه می‌شود
      this.farm.cache = new Map();
      // ✅ ۱۴.۱۲ — کش مشترک گزینه‌ها هم باطل می‌شود (وگرنه واحد تازه در
      //  فهرست پنل دیده نمی‌شد)
      this.unitsCache = null;
      this.weekPlanOptions = null;
      await this.loadFarm();
      await this.refreshFarmPanels(panel);
      this.setExtraStatus("farm", "ready");
    } catch (error) {
      const message = this.errorMessageOf(error);
      this.farm.confirmOpen = false;
      this.setFarmError(message);
      this.renderFarm();
      notificationService.notifyOnce({
        key: "portal-farm-request-error",
        message: `⚠️ ${message}`,
        type: "error",
        cooldownMs: 15000,
      });
    } finally {
      this.farm.submitting = false;
      // ✅ ۱۴.۸ — دکمه‌های ویزارد پس از پایان ارسال دوباره فعال شوند
      // ✅ ۱۴.۱۵ — پیش‌نمایش نام سالن بعدی با گزینه‌های تازه (بعد از loadFarm)
      if (this.farmFlowActive()) {
        this.prefillFlowHallPreview();
        this.renderFarm();
      }
    }
  },

  farmTypes() {
    return FARM_REQUEST_TYPES.map((item) => ({ ...item }));
  },
}
// ✅ بازبینی UI — خواننده‌های فرم در فایل جدا هستند؛ همین‌جا روی همان
//    mixin سوار می‌شوند (⚠️ باید بعد از تعریف portalFarmMixin باشد).
Object.assign(portalFarmMixin, portalFarmReadersMixin);;

// متدهای این فایل روی PortalService.prototype سوار می‌شوند
// ⚠️ ترتیب مهم است: بعد از applyPortalDocuments اجرا شود تا
//    loadExtraTab این فایل بتواند نسخهٔ لایه‌های قبلی را صدا بزند.
export const applyPortalFarm = (ServiceClass) => {
  Object.assign(ServiceClass.prototype, portalFarmMixin);
  return ServiceClass;
};
