// ============================================================
// features/portal/portal.farm.renderer.js
// رندر «درخواست‌های فارم» در پورتال مشتری — موج ۱۳.۱۱ → ۱۳.۱۵
// ------------------------------------------------------------
//  چرا فایل رندر جدا؟
//   • portal.renderer.js رندرهای عمومی پورتال را دارد؛ فرم ۱۸ نوعیِ
//     درخواست + فهرست وضعیت‌ها نگرانی جداست و با mixin (portal.farm.js)
//     یک‌جا می‌آید.
//
// 🔒 قواعد:
//  ۱) هر مقدار متنی از سرور با escapeHtml() پاک می‌شود (XSS).
//  ۲) هیچ تگ فرمی ساخته نمی‌شود (ثبت با دکمهٔ type="button" و JS).
//  ۳) شناسهٔ واحد/سالن/دوره/دیکشنری فقط از پاسخ سرور می‌آید.
//  ۴) دکمهٔ «لغو» فقط برای درخواست pending و فقط اگر مجوزش باشد.
//  ۵) ✅ ۱۳.۱۵: مشخصات فرم‌ها از `portal.farm.rules.js` می‌آید
//     (یک منبع با payload) — این فایل فقط «چطور رندر شود» را می‌داند.
//  ۶) ✅ ۱۳.۱۵: چهار نوع حذفی بنر قرمز + تأیید دوم دارند
//     (هم‌راستا با DESTRUCTIVE_TYPES سرور).
// ============================================================
import { escapeHtml } from "../../core/utils/string.utils.js";
import { faNumber, jalaliDate } from "./portal.renderer.js";
import { portalDateDisplay } from "./portal.datepicker.js";
import {
  FARM_FORM_GROUPS,
  FARM_FORM_SPEC,
  FARM_MAX_LIST_ITEMS,
  farmFieldId,
  farmIsDestructive,
  farmSpecOf,
  farmTypeMeta,
} from "./portal.farm.rules.js";
// ✅ ۱۳.۱۶: نمایش نامدار payload (نام دیکشنری به‌جای شناسه،
// نام بیماری‌ها به‌جای «۵ مورد») از یک منبع مشترک با صف کارشناس.
import {
  equipmentRowsOf,
  payloadIdRowsOf,
  payloadRowsOf,
} from "./portal.payload.js";
import { weekOptionText } from "./portal.farm.weeks.js";

// بازصادرات برای portal.farm.js و گاردها (یک منبع، دو نام)
export { FARM_FORM_SPEC, farmFieldId };

// پاک‌سازی متن برای درج در HTML

const STATUS_TONE = {
  pending: "warning",
  approved: "success",
  rejected: "danger",
  cancelled: "muted",
};

const STATUS_LABEL = {
  pending: "در انتظار تأیید کارشناس",
  approved: "تأییدشده",
  rejected: "ردشده",
  cancelled: "لغوشده",
};

// دسته‌های ردیف تجهیزات — آینهٔ SYSTEM_ITEM_CATEGORIES سرور
const ITEM_CATEGORIES = [
  { key: "heating", label: "گرمایش" },
  { key: "cooling", label: "سرمایش" },
  { key: "ventilation", label: "تهویه" },
  { key: "fan", label: "فن" },
  { key: "sanitary", label: "بهداشتی" },
  { key: "lighting", label: "روشنایی" },
];

// فیلدهایی که تمام عرض فرم را می‌گیرند
const WIDE_TYPES = ["textarea", "items", "multi", "radio"];


// ============================================================
// قطعات رندر عمومی
// ============================================================
const valueOf = (values, key) => {
  const source = values && typeof values === "object" ? values : {};
  const raw = Object.prototype.hasOwnProperty.call(source, key) ? source[key] : "";
  return raw === null || raw === undefined ? "" : raw;
};

const optionList = (
  items = [],
  { valueKey = "id", labelKey = "name", selected = "", emptyLabel = "" } = {},
) => {
  const rows = Array.isArray(items) ? items : [];
  const body = rows
    .map((item) => {
      const value = String(item[valueKey] ?? "");
      const isSelected = String(selected ?? "") === value;
      return `<option value="${escapeHtml(value)}"${isSelected ? " selected" : ""}>${escapeHtml(
        item[labelKey] ?? value,
      )}</option>`;
    })
    .join("");
  const empty = emptyLabel
    ? `<option value="">${escapeHtml(emptyLabel)}</option>`
    : "";
  return `${empty}${body}`;
};

const unitsOf = (options) => (options && options.units) || [];
const hallsOf = (options) => (options && options.halls) || [];
const dictOf = (options, key) =>
  (options && options.dictionaries && options.dictionaries[key]) || [];

// برچسب خوانای سالن (برای فهرست‌های کشویی و خلاصه‌ها)
const hallLabel = (row = {}) => row.hall_name || `سالن ${row.id}`;

// گروه‌بندی سالن‌ها/گله‌ها بر اساس واحد
//  ✅ ۱۴.۲ — `selected`: مقدار انتخاب‌شده باید در `<option>` بیاید؛
//  پیش از این هر بار رندر دوباره، انتخاب کاربر پاک می‌شد (باگ «سالن
//  انتخاب نمی‌شود»).
const groupedOptions = (
  items = [],
  units = [],
  { labelOf, flagKey = "", selected = "" } = {},
) => {
  const unitName = new Map(
    (units || []).map((unit) => [
      String(unit.id),
      unit.unit_name || `واحد ${unit.id}`,
    ]),
  );
  const groups = new Map();
  (items || []).forEach((item) => {
    const key = String(item.unit_id ?? "");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  });

  const chosen = String(selected ?? "");

  return [...groups.entries()]
    .map(([unitId, rows]) => {
      const title = unitName.get(unitId) || "بدون واحد";
      const options = rows
        .map((row) => {
          const done = flagKey && row[flagKey] ? " ✓" : "";
          const label = labelOf ? labelOf(row) : row.name || row.id;
          const isSelected = chosen !== "" && String(row.id) === chosen;
          return `<option value="${escapeHtml(row.id)}"${
            isSelected ? " selected" : ""
          }>${escapeHtml(`${label}${done}`)}</option>`;
        })
        .join("");
      return `<optgroup label="${escapeHtml(title)}">${options}</optgroup>`;
    })
    .join("");
};

// برچسب دوره: «سالن — تاریخ — تعداد (فعال)»
const placementLabel = (options, row = {}) => {
  const hall = hallsOf(options).find(
    (item) => String(item.id) === String(row.hall_id),
  );
  const parts = [hall ? hallLabel(hall) : `سالن ${row.hall_id ?? "?"}`];
  if (row.placement_date) parts.push(jalaliDate(row.placement_date));
  if (row.total_chicks_count) {
    parts.push(`${faNumber(row.total_chicks_count)} قطعه`);
  }
  return `${parts.join(" — ")}${row.is_active ? " (فعال)" : ""}`;
};

// گزینه‌های دوره با فیلتر فعال/غیرفعال (فرم هفته فقط دورهٔ فعال را می‌پذیرد)
const placementOptions = (options, { filter = "all", selected = "" } = {}) => {
  const rows = ((options && options.placements) || []).filter((row) => {
    if (filter === "active") return Boolean(row.is_active);
    if (filter === "inactive") return !row.is_active;
    return true;
  });
  if (!rows.length) {
    return `<option value="">دوره‌ای با این فیلتر ندارید</option>`;
  }
  return rows
    .map((row) => {
      const value = String(row.id);
      return `<option value="${escapeHtml(value)}"${
        String(selected ?? "") === value ? " selected" : ""
      }>${escapeHtml(placementLabel(options, row))}</option>`;
    })
    .join("");
};

// گزینه‌های هفته (از جزئیات دورهٔ انتخاب‌شده)
const weekOptions = (weeks = [], selected = "") => {
  const rows = Array.isArray(weeks) ? weeks : [];
  if (!rows.length) {
    return `<option value="">هفته‌ای ثبت نشده است</option>`;
  }
  return rows
    .map((row) => {
      const value = String(row.id);
      return `<option value="${escapeHtml(value)}"${
        String(selected ?? "") === value ? " selected" : ""
      }>${escapeHtml(weekOptionText(row))}</option>`;
    })
    .join("");
};

// قالب مشترک هر فیلد (برچسب + ورودی + راهنما)
const fieldBox = (field, inner, { wide = false, asLabel = true } = {}) => {
  const id = farmFieldId(field.key);
  const star = field.required
    ? '<span class="portal-farm__req" aria-hidden="true">*</span>'
    : "";
  const hint = field.hint
    ? `<small class="portal-farm__help">${escapeHtml(field.hint)}</small>`
    : "";
  const classes = `portal-farm__field${wide ? " portal-farm__field--wide" : ""}`;

  if (!asLabel) {
    return `
      <div class="${classes}" data-farm-field="${escapeHtml(field.key)}">
        <span>${escapeHtml(field.label)}${star}</span>
        ${inner}
        ${hint}
      </div>`;
  }

  return `
      <label class="${classes}" for="${id}">
        <span>${escapeHtml(field.label)}${star}</span>
        ${inner}
        ${hint}
      </label>`;
};

// ویژگی‌های عددی ورودی (حدها از spec می‌آید؛ longitude/latitude حد ندارند)
const numberAttrs = (field) => {
  const step = field.step === undefined ? "any" : field.step;
  const parts = [` step="${step}"`];
  if (field.min !== undefined) parts.push(` min="${field.min}"`);
  if (field.max !== undefined) parts.push(` max="${field.max}"`);
  return parts.join("");
};

// ============================================================
// رندر فیلدها (هر نوع یک شاخه — بدون قالب تکراری)
// ============================================================
// پرچم «این بخش جزئیات قبلاً ثبت شده» برای هر حوزهٔ سالن
const flagKeyOf = (type) =>
  ({
    hall_physical_save: "has_physical",
    hall_system_save: "has_system",
    hall_water_feed_save: "has_water_feed",
    hall_hygiene_save: "has_hygiene",
  })[type] || "";

// ردیف‌های تجهیزات (اگر مقداری نبود، یک ردیف خالی نشان می‌دهیم)
const itemRowsOf = (values) => {
  const rows =
    values && Array.isArray(values.items) ? values.items.filter(Boolean) : [];
  return rows.length ? rows : [{}];
};

export const farmItemRowHtml = (row = {}, index = 0) => `
  <div class="portal-farm__item-row" data-farm-item-row>
    <select data-farm-item-field="category" aria-label="دستهٔ تجهیز">
      <option value="">— دسته —</option>
      ${ITEM_CATEGORIES.map(
        (item) =>
          `<option value="${escapeHtml(item.key)}"${
            row.category === item.key ? " selected" : ""
          }>${escapeHtml(item.label)}</option>`,
      ).join("")}
    </select>
    <input type="text" data-farm-item-field="spec" placeholder="مشخصه"
      maxlength="100" value="${escapeHtml(row.spec ?? "")}" />
    <input type="number" data-farm-item-field="quantity" placeholder="تعداد"
      min="0" step="1" value="${escapeHtml(row.quantity ?? "")}" />
    <input type="text" data-farm-item-field="size" placeholder="اندازه"
      maxlength="50" value="${escapeHtml(row.size ?? "")}" />
    <input type="text" data-farm-item-field="capacity" placeholder="ظرفیت"
      maxlength="50" value="${escapeHtml(row.capacity ?? "")}" />
    <input type="hidden" data-farm-item-field="type_id" value="${escapeHtml(row.type_id ?? "")}" />
    <button type="button" class="btn btn-sm btn-outline" data-farm-item-remove="${index}"
      aria-label="حذف ردیف">×</button>
  </div>`;

const itemsRepeater = (field, values) => `
  <div class="portal-farm__items" data-farm-items>
    ${itemRowsOf(values).map((row, index) => farmItemRowHtml(row, index)).join("")}
    <div class="portal-farm__items-foot">
      <button type="button" class="btn btn-sm btn-outline" data-farm-item-add>+ افزودن ردیف</button>
      <small class="portal-farm__help">حداکثر ${faNumber(FARM_MAX_LIST_ITEMS)} ردیف · ردیف بدون دسته ذخیره نمی‌شود · برای نگه‌داشتن ردیف‌های قبلی، این بخش را خالی رها کنید.</small>
    </div>
  </div>`;

// پنج گروه شناسهٔ هفتگی (چک‌باکس — روی موبایل قابل استفاده‌تر از multi-select)
const multiBox = (field, options, values) => {
  const items = dictOf(options, field.dict);
  if (!items.length) {
    return `<p class="portal-farm__help">گزینه‌ای برای این بخش تعریف نشده است.</p>`;
  }
  const chosen = Array.isArray(values[field.key])
    ? values[field.key].map((item) => String(item))
    : [];
  const boxes = items
    .map((item) => {
      const value = String(item.id);
      return `<label class="portal-farm__multi-item">
          <input type="checkbox" data-farm-multi-value="${escapeHtml(value)}"${
            chosen.includes(value) ? " checked" : ""
          } />
          <span>${escapeHtml(item.name ?? value)}</span>
        </label>`;
    })
    .join("");
  return `<div class="portal-farm__multi" data-farm-multi="${escapeHtml(field.key)}">${boxes}</div>`;
};

const radioBox = (field, values) => {
  const current = String(valueOf(values, field.key));
  const options = field.options || [];
  const boxes = options
    .map(
      (item) => `<label class="portal-farm__radio-item">
        <input type="radio" name="${farmFieldId(field.key)}"
          value="${escapeHtml(item.value)}"${current === item.value ? " checked" : ""} />
        <span>${escapeHtml(item.label)}</span>
      </label>`,
    )
    .join("");
  return `<div class="portal-farm__radio" data-farm-radio="${escapeHtml(field.key)}">${boxes}</div>`;
};

export const fieldInput = (field, ctx = {}) => {
  const options = ctx.options || {};
  const values = ctx.values || {};
  const weeks = ctx.weeks || [];
  const activeType = ctx.activeType || "";
  const id = farmFieldId(field.key);
  const required = field.required ? " required" : "";
  const selected = String(valueOf(values, field.key));
  const wide = WIDE_TYPES.includes(field.type);

  if (field.type === "textarea") {
    const maxLength = field.maxLength || 300;
    return fieldBox(
      field,
      `<textarea id="${id}" rows="${field.rows || 2}" maxlength="${maxLength}">${escapeHtml(
        valueOf(values, field.key),
      )}</textarea>`,
      { wide: true },
    );
  }

  if (field.type === "unit") {
    return fieldBox(
      field,
      `<select id="${id}"${required}>
        <option value="">— انتخاب کنید —</option>
        ${optionList(unitsOf(options), {
          valueKey: "id",
          labelKey: "unit_name",
          selected,
        })}
      </select>`,
    );
  }

  if (field.type === "hall") {
    // ✅ ۱۴.۲ — هر سالن در فهرست می‌گوید کدام بخش‌ها ثبت شده‌اند و
    //  آیا در حال پرورش است؛ انتخاب کاربر هم با `selected` حفظ می‌شود.
    const busyHalls = new Set(
      (Array.isArray(options.placements) ? options.placements : [])
        .filter((row) => row && row.is_active)
        .map((row) => String(row.hall_id)),
    );
    const mark = (value) => (value ? "✓" : "✗");
    const hallFullLabel = (hall) =>
      `${hallLabel(hall)} · فیزیکی${mark(hall.has_physical)} سیستم${mark(
        hall.has_system,
      )} آب/دان${mark(hall.has_water_feed)} بهداشت${mark(hall.has_hygiene)}${
        busyHalls.has(String(hall.id)) ? " · در حال پرورش" : ""
      }`;
    return fieldBox(
      field,
      `<select id="${id}"${required}>
        <option value="">— انتخاب کنید —</option>
        ${groupedOptions(hallsOf(options), unitsOf(options), {
          labelOf: hallFullLabel,
          flagKey: flagKeyOf(activeType),
          selected,
        })}
      </select>`,
    );
  }

  if (field.type === "hall_multi") {
    const primary = String(valueOf(values, "hall_id") || "");
    const primaryHall = hallsOf(options).find(
      (hall) => String(hall.id) === primary,
    );
    const unitId = primaryHall ? String(primaryHall.unit_id || "") : "";
    const busy = new Set(
      (Array.isArray(options.placements) ? options.placements : [])
        .filter((row) => row && row.is_active)
        .map((row) => String(row.hall_id)),
    );
    const selected = new Map(
      (Array.isArray(values.extra_halls) ? values.extra_halls : []).map((row) => [
        String(row.hall_id),
        row.total_chicks_count,
      ]),
    );
    const halls = hallsOf(options).filter(
      (hall) =>
        String(hall.id) !== primary &&
        (!unitId || String(hall.unit_id || "") === unitId) &&
        hall.is_active !== false &&
        !busy.has(String(hall.id)),
    );
    if (!primary) {
      return fieldBox(
        field,
        `<p class="portal-farm__help">اول سالن اصلی را انتخاب کنید؛ سپس سالن‌های دیگر همان واحد نمایش داده می‌شوند.</p>`,
        { wide: true, asLabel: false },
      );
    }
    if (!halls.length) {
      return fieldBox(
        field,
        `<p class="portal-farm__help">سالن آزاد دیگری در این واحد وجود ندارد.</p>`,
        { wide: true, asLabel: false },
      );
    }
    return fieldBox(
      field,
      `<div class="portal-farm__hall-multi" data-farm-hall-multi>
        ${halls
          .map((hall) => {
            const hallId = String(hall.id);
            const checked = selected.has(hallId);
            const count = checked ? selected.get(hallId) : "";
            return `<label class="portal-farm__hall-item">
              <input type="checkbox" data-farm-extra-hall="${escapeHtml(hallId)}"${
                checked ? " checked" : ""
              } />
              <span class="portal-farm__hall-name">${escapeHtml(hall.hall_name || hallId)}</span>
              <input type="number" min="1" step="1" class="portal-farm__hall-count"
                data-farm-extra-count="${escapeHtml(hallId)}" value="${escapeHtml(count)}"
                placeholder="تعداد جوجه"${checked ? "" : " disabled"} />
            </label>`;
          })
          .join("")}
        <p class="portal-farm__help">هر سالن تیک‌خورده با همین تاریخ، زیر همان گله ثبت می‌شود.</p>
      </div>`,
      { wide: true, asLabel: false },
    );
  }

  if (field.type === "placement") {
    return fieldBox(
      field,
      `<select id="${id}"${required}>
        ${placementOptions(options, {
          filter: field.filter || "all",
          selected,
        })}
      </select>`,
    );
  }

  if (field.type === "week") {
    return fieldBox(
      field,
      `<select id="${id}"${required}>
        <option value="">— انتخاب هفته —</option>
        ${weekOptions(weeks, selected)}
      </select>`,
    );
  }

  if (field.type === "flock") {
    // ✅ ۱۴.۶ — `filter: "all"` ⇒ همهٔ گله‌ها (ویرایش/حذف گلهٔ پایان‌یافته هم)
    const all = String(field.filter || "") === "all";
    const flocks = ((options && options.flocks) || []).filter((row) =>
      all ? true : !row.status || String(row.status) === "active",
    );
    if (!flocks.length) {
      return fieldBox(
        field,
        `<select id="${id}" disabled>
          <option value="">گله‌ای ندارید — ابتدا گله تعریف کنید</option>
        </select>`,
      );
    }
    const emptyLabel = all
      ? "— انتخاب کنید —"
      : "— خودکار (جدیدترین گلهٔ فعال) —";
    return fieldBox(
      field,
      `<select id="${id}"${required}>
        <option value="">${emptyLabel}</option>
        ${groupedOptions(flocks, unitsOf(options), {
          labelOf: (row) =>
            `گله ${row.flock_number}${
              row.placement_date ? ` — ${jalaliDate(row.placement_date)}` : ""
            }${row.status && String(row.status) !== "active" ? " (پایان‌یافته)" : ""}`,
          // ✅ ۱۴.۲ — انتخاب گله هم باید بعد از رندر دوباره حفظ شود
          selected,
        })}
      </select>`,
    );
  }

  if (field.type === "dict") {
    return fieldBox(
      field,
      `<select id="${id}"${required}>
        <option value="">— انتخاب کنید —</option>
        ${optionList(dictOf(options, field.dict), { selected })}
      </select>`,
    );
  }

  if (field.type === "check") {
    return `
      <label class="portal-farm__check" for="${id}">
        <input type="checkbox" id="${id}"${
          valueOf(values, field.key) === true ? " checked" : ""
        } />
        <span>${escapeHtml(field.label)}</span>
      </label>`;
  }

  if (field.type === "radio") {
    return fieldBox(field, radioBox(field, values), {
      wide: true,
      asLabel: false,
    });
  }

  if (field.type === "multi") {
    return fieldBox(field, multiBox(field, options, values), {
      wide: true,
      asLabel: false,
    });
  }

  if (field.type === "items") {
    return fieldBox(field, itemsRepeater(field, values), {
      wide: true,
      asLabel: false,
    });
  }

  if (field.type === "static") {
    return fieldBox(
      field,
      `<input type="text" id="${id}" readonly value="${escapeHtml(
        valueOf(values, field.key),
      )}" />`,
    );
  }

  if (field.type === "date") {
    const raw = String(valueOf(values, field.key) || "").trim();
    const iso = /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : "";
    return fieldBox(
      field,
      `<input type="text" id="${id}" data-portal-date data-date-iso="${escapeHtml(iso)}"
        value="${escapeHtml(portalDateDisplay(raw))}" placeholder="۱۴۰۴/۰۱/۰۱"
        inputmode="numeric" autocomplete="off"${field.readOnly ? " readonly" : ""}${required} />`,
    );
  }

  const inputType =
    field.type === "number"
      ? "number"
      : field.type === "tel"
        ? "tel"
        : "text";
  const extra = field.type === "number" ? numberAttrs(field) : "";
  const maxLength = field.maxLength ? ` maxlength="${field.maxLength}"` : "";
  // ✅ ۱۴.۲ — جفت «دان روزانه/هفتگی»: یک‌طرفه پر می‌شود و دیگری قفل
  const pairAttr = field.feedPair
    ? ` data-farm-feed-pair="${escapeHtml(field.feedPair)}"`
    : "";

  return fieldBox(
    field,
    `<input type="${inputType}" id="${id}"${extra}${maxLength}${required}${pairAttr}${
      field.readOnly ? ' readonly class="is-readonly"' : ""
    }
      value="${escapeHtml(valueOf(values, field.key))}" />`,
    { wide },
  );
};

// ============================================================
// خلاصهٔ خوانای payload برای فهرست درخواست‌های من
// ------------------------------------------------------------
//  ✅ ۱۳.۱۶: پیش از این، مقدار آرایه‌ای «۴ مورد» و شناسهٔ دیکشنری
//  عدد خام بود (`breed_id: 3`). حالا نام واقعی نمایش داده می‌شود؛
//  تبدیل مقدار⇒متن در `portal.payload.js` است (یک منبع با صف کارشناس).
// ============================================================
const SUMMARY_ROW_LIMIT = 6;

const summaryListHtml = (rows = []) =>
  rows
    .map(
      (row) =>
        `<li><span>${escapeHtml(row.label)}</span><strong>${escapeHtml(row.text)}</strong></li>`,
    )
    .join("");

const payloadSummary = (item = {}, dictionaries = {}, limit = SUMMARY_ROW_LIMIT) => {
  const rows = payloadRowsOf(item.payload, dictionaries).slice(0, limit);
  if (!rows.length) return "";
  return `<ul class="portal-farm__summary">${summaryListHtml(rows)}</ul>`;
};

// جزئیات کامل (بازشو): همهٔ ردیف‌ها + پنج فهرست شناسه + تجهیزات
//  چرا <details>؟ فهرست درخواست‌ها می‌تواند بلند باشد؛ خلاصه کوتاه
//  می‌ماند و جزئیات فقط با درخواست مشتری باز می‌شود (بدون JS اضافه).
const payloadDetails = (item = {}, dictionaries = {}) => {
  const rows = payloadRowsOf(item.payload, dictionaries);
  const idRows = payloadIdRowsOf(item.payload, dictionaries);
  const items = equipmentRowsOf(item.payload);
  const total = rows.length + idRows.length + (items.length ? 1 : 0);
  if (!total) return "";

  const itemsTable = items.length
    ? `<table class="portal-farm__items">
         <caption>ردیف‌های تجهیزات</caption>
         <thead>
           <tr><th>#</th><th>دسته</th><th>مشخصات</th><th>اندازه</th><th>ظرفیت</th><th>تعداد</th></tr>
         </thead>
         <tbody>
           ${items
             .map(
               (row) => `<tr>
                 <td>${escapeHtml(faNumber(row.index))}</td>
                 <td>${escapeHtml(row.category)}</td>
                 <td>${escapeHtml(row.spec || "—")}</td>
                 <td>${escapeHtml(row.size || "—")}</td>
                 <td>${escapeHtml(row.capacity || "—")}</td>
                 <td>${escapeHtml(row.quantity ? faNumber(row.quantity) : "—")}</td>
               </tr>`,
             )
             .join("")}
         </tbody>
       </table>`
    : "";

  const idsHtml = idRows.length
    ? `<div class="portal-farm__ids">
         ${idRows
           .map(
             (group) => `<div class="portal-farm__ids-group">
               <span class="portal-farm__ids-label">${escapeHtml(group.label)}</span>
               <span class="portal-farm__tags">
                 ${group.items
                   .map((idRow) => `<span class="portal-farm__tag">${escapeHtml(idRow.name)}</span>`)
                   .join("")}
               </span>
             </div>`,
           )
           .join("")}
       </div>`
    : "";

  return `
    <details class="portal-farm__details">
      <summary>جزئیات کامل درخواست (${escapeHtml(faNumber(total))} مورد)</summary>
      <ul class="portal-farm__kv">${summaryListHtml(rows)}</ul>
      ${idsHtml}
      ${itemsTable}
    </details>`;
};

const statusBadge = (status, autoApplied = false) => {
  // ✅ ۱۴.۲ — ردیفی که بی‌درنگ اعمال شده «تأییدشده» خوانده نمی‌شود؛
  //  وگرنه مشتری فکر می‌کند منتظر کارشناس است.
  const label =
    autoApplied && status === "approved"
      ? "ثبت‌شده (خودکار)"
      : STATUS_LABEL[status] || status;
  const tone = STATUS_TONE[status] || "muted";
  return `<span class="portal-farm__badge portal-farm__badge--${escapeHtml(tone)}">${escapeHtml(
    label,
  )}</span>`;
};

const requestCard = (
  item = {},
  { canCancel = false, pendingCancelId = "", dictionaries = {} } = {},
) => {
  const isCancelling = String(pendingCancelId) === String(item.id);
  const meta = farmTypeMeta(item.type) || {};
  const note = item.note
    ? `<p class="portal-farm__note">📝 ${escapeHtml(item.note)}</p>`
    : "";
  const reject = item.reject_reason
    ? `<p class="portal-farm__reject">دلیل رد: ${escapeHtml(item.reject_reason)}</p>`
    : "";
  const result = item.result_summary
    ? `<p class="portal-farm__result">✅ ${escapeHtml(item.result_summary)}</p>`
    : "";
  // ✅ ۱۳.۱۶: زمان اعمال (پس از تأیید) — مشتری می‌فهمد درخواستش
  // واقعاً اجرا شده است، نه فقط «تأییدشده».
  const applied = item.applied_at
    ? ` · اعمال: ${escapeHtml(jalaliDate(item.applied_at))}`
    : "";

  const actions =
    canCancel && item.status === "pending"
      ? isCancelling
        ? `<div class="portal-farm__confirm">
             <span>این درخواست لغو شود؟</span>
             <button type="button" class="btn btn-sm btn-outline" data-farm-cancel-cancel>بستن</button>
             <button type="button" class="btn btn-sm btn-danger" data-farm-cancel-confirm="${escapeHtml(
               item.id,
             )}">بله، لغو کن</button>
           </div>`
        : `<button type="button" class="btn btn-sm btn-outline" data-farm-cancel="${escapeHtml(
            item.id,
          )}">لغو درخواست</button>`
      : "";

  return `
    <article class="portal-farm__card${
      farmIsDestructive(item.type) ? " portal-farm__card--danger" : ""
    }">
      <header class="portal-farm__card-head">
        <div>
          <h4><i class="fas ${escapeHtml(meta.icon || "fa-file-lines")}" aria-hidden="true"></i>
            ${escapeHtml(item.type_label || meta.label || item.type)}</h4>
          <small>ثبت: ${escapeHtml(jalaliDate(item.created_at))}${
            item.reviewed_at
              ? ` · بررسی: ${escapeHtml(jalaliDate(item.reviewed_at))}`
              : ""
          }${applied}</small>
        </div>
        ${statusBadge(item.status, item.auto_applied)}
      </header>
      ${payloadSummary(item, dictionaries)}
      ${payloadDetails(item, dictionaries)}
      ${note}
      ${result}
      ${reject}
      ${actions}
    </article>`;
};

// ============================================================
// رندر اصلی
// ============================================================
// پیام هشدار هر نوع حذفی (متن کوتاه و روشن — بدون واژهٔ فنی)
//  ✅ ۱۴.۲ — حذف‌ها هم بی‌واسطه‌اند؛ پس تأیید دوم UI تنها تور ایمنی است.
const DANGER_HINT = {
  unit_delete:
    "این واحد همراه همهٔ سالن‌ها، دوره‌ها، هفته‌ها و بازدیدهای آن حذف می‌شود و بازگشت‌پذیر نیست.",
  hall_delete:
    "سالن از واحد حذف می‌شود؛ سوابق هفته‌ها و بازدیدها دست‌نخورده می‌ماند.",
  placement_delete:
    "این دوره به‌همراه همهٔ هفته‌های ثبت‌شدهٔ آن حذف می‌شود و بازگشت‌پذیر نیست.",
  weekly_delete:
    "این هفته و آیتم‌های وابستهٔ آن (بیماری/واکسن/دارو/خوراک/پیشنهاد) حذف می‌شود.",
  // ✅ ۱۴.۶ — حذف گله
  flock_delete:
    "این گله با همهٔ دوره‌ها، هفته‌ها و سوابق پایان دوره‌اش حذف می‌شود و بازگشت‌پذیر نیست.",
};

const typeTabHtml = (type, activeType) => `
  <button type="button"
    class="portal-farm__type${type.key === activeType ? " is-active" : ""}"
    role="tab"
    aria-selected="${type.key === activeType ? "true" : "false"}"
    data-farm-type="${escapeHtml(type.key)}">
    <i class="fas ${escapeHtml(type.icon || "fa-plus")}" aria-hidden="true"></i>
    <span>${escapeHtml(type.label || type.key)}</span>
    ${
      type.destructive
        ? '<i class="fas fa-triangle-exclamation portal-farm__type-warn" aria-hidden="true"></i>'
        : ""
    }
  </button>`;

// تب‌های گروه‌بندی‌شده (۵ گروه · ۱۸ نوع)
// ✅ ۱۳.۲۳ — `scope` = گروه‌های مجاز همین بخش؛ خالی ⇒ همهٔ گروه‌ها.
const groupedTabsHtml = (typeMap, activeType, scope = []) => {
  const allowed = Array.isArray(scope) ? scope.filter(Boolean) : [];
  const groups = allowed.length
    ? FARM_FORM_GROUPS.filter((group) => allowed.includes(group.key))
    : FARM_FORM_GROUPS;

  return groups
    .map((group) => {
      const types = group.types
        .filter((key) => typeMap.has(key))
        .map((key) => typeMap.get(key));
      if (!types.length) return "";
      return `
      <div class="portal-farm__group">
        <h4 class="portal-farm__group-title">
          <i class="fas ${escapeHtml(group.icon)}" aria-hidden="true"></i>
          <span>${escapeHtml(group.label)}</span>
        </h4>
        <div class="portal-farm__types" role="tablist" aria-label="${escapeHtml(group.label)}">
          ${types.map((type) => typeTabHtml(type, activeType)).join("")}
        </div>
      </div>`;
    })
    .join("");
};

// ============================================================
// ✅ ۱۳.۱۶ — فیلتر وضعیت + صفحه‌بندی «درخواست‌های من»
// ------------------------------------------------------------
//  پیش از این همیشه ۵۰ ردیف اول گرفته می‌شد و هیچ راهی برای دیدن
//  «درخواست ردشدهٔ هفتهٔ پیش» یا «در انتظار»ها نبود؛ سرور از ۱۳.۱۱
//  فیلتر `status` و `pagination` + شمارنده‌ها را می‌داد ولی UI
//  استفاده نمی‌کرد.
// ============================================================
const STATUS_CHIP_LABEL = {
  pending: "در انتظار",
  approved: "تأییدشده",
  rejected: "ردشده",
  cancelled: "لغوشده",
};

const statusFilterHtml = (listStatus, counts = {}) => {
  const chips = [
    { key: "", label: "همه", count: counts.total },
    ...Object.keys(STATUS_CHIP_LABEL).map((key) => ({
      key,
      label: STATUS_CHIP_LABEL[key],
      count: counts[key],
    })),
  ];

  return `
    <div class="portal-farm__filters" role="group" aria-label="فیلتر وضعیت درخواست‌ها">
      ${chips
        .map(
          (chip) => `<button type="button"
            class="portal-farm__chip${
              String(listStatus) === chip.key ? " is-active" : ""
            }"
            data-farm-status="${escapeHtml(chip.key)}"
            aria-pressed="${String(listStatus) === chip.key ? "true" : "false"}">
            <span>${escapeHtml(chip.label)}</span>
            ${
              Number(chip.count) > 0
                ? `<span class="portal-farm__chip-count">${escapeHtml(faNumber(chip.count))}</span>`
                : ""
            }
          </button>`,
        )
        .join("")}
    </div>`;
};

const listPagerHtml = ({ page = 1, pages = 1, total = 0 } = {}) => `
  <div class="portal-farm__pager">
    <span>${escapeHtml(faNumber(total))} درخواست · صفحهٔ ${escapeHtml(faNumber(page))} از ${escapeHtml(
      faNumber(pages),
    )}</span>
    ${
      Number(page) < Number(pages)
        ? `<button type="button" class="btn btn-sm btn-outline" data-farm-more>
             نمایش بیشتر
           </button>`
        : ""
    }
  </div>`;

export const renderFarmPanel = ({
  options = {},
  meta = {},
  items = [],
  activeType = "unit_create",
  canRequest = false,
  canCancel = false,
  pendingCancelId = "",
  error = "",
  values = {},
  weeks = [],
  loading = false,
  prefillNote = "",
  confirmOpen = false,
  list = {},
  // ✅ ۱۳.۲۳ — گروه‌های مجاز همین بخش (خالی ⇒ همهٔ ۵ گروه)
  scope = [],
} = {}) => {
  // ✅ ۱۳.۱۶: دیکشنری‌ها از همان پاسخ گزینه‌ها (بدون درخواست تازه)
  const dictionaries = (options && options.dictionaries) || {};
  const listStatus = String(list.status || "");
  const listCounts = list.counts || meta.counts || {};
  const listTotal = Number(list.total) || items.length;
  const listPage = Number(list.page) || 1;
  const listPages = Number(list.pages) || 1;
  const counts = meta.counts || {};
  const pending = Number(counts.pending) || 0;

  // ⚠️ فقط نوع‌هایی تب می‌گیرند که فرم کلاینت دارند (۱۸ نوع از ۱۳.۱۵).
  //    اگر روزی سرور نوع تازه‌ای اضافه کرد، تب بی‌فرم ساخته نمی‌شود.
  const serverTypes = Array.isArray(meta.types)
    ? meta.types.filter((item) => item && FARM_FORM_SPEC[item.key])
    : [];
  const types = serverTypes.length
    ? serverTypes
    : Object.keys(FARM_FORM_SPEC).map((key) => ({ key, label: key }));
  const typeMap = new Map(types.map((type) => [type.key, type]));

  const activeMeta = typeMap.get(activeType) || farmTypeMeta(activeType) || {};
  const spec = farmSpecOf(activeType);
  const destructive = farmIsDestructive(activeType);
  const formFields = spec
    .map((field) => fieldInput(field, { options, values, weeks, activeType }))
    .join("");

  const dangerBanner = destructive
    ? `<p class="portal-farm__danger">
         <i class="fas fa-triangle-exclamation" aria-hidden="true"></i>
         <span>${escapeHtml(DANGER_HINT[activeType] || "این درخواست بازگشت‌ناپذیر است.")}</span>
       </p>`
    : "";

  const prefillLine = loading
    ? `<p class="portal-farm__loading">در حال بارگذاری مقادیر فعلی…</p>`
    : prefillNote
      ? `<p class="portal-farm__hint">${escapeHtml(prefillNote)}</p>`
      : "";


  const confirmPanel = `
    <div class="portal-farm__confirm portal-farm__confirm--danger">
      <span>«${escapeHtml(activeMeta.label || activeType)}» انجام شود؟ این کار بی‌درنگ اعمال می‌شود و بازگشت‌ناپذیر است.</span>
      <button type="button" class="btn btn-sm btn-outline" data-farm-abort>بستن</button>
      <button type="button" class="btn btn-sm btn-danger" data-farm-submit>بله، ثبت کن</button>
    </div>`;

  // ✅ ۱۴.۲ — ثبت بی‌درنگ: برچسب دکمه صادقانه می‌گوید «ثبت می‌شود»
  const actions = destructive
    ? `<div class="portal-farm__actions">
         <button type="button" class="btn btn-danger" data-farm-submit>حذف کن (بی‌درنگ ثبت می‌شود)</button>
         <span class="portal-farm__hint">حذف بی‌درنگ اعمال و برای کارشناس لاگ می‌شود.</span>
       </div>`
    : `<div class="portal-farm__actions">
         <button type="button" class="btn btn-primary" data-farm-submit>ثبت اطلاعات</button>
         <span class="portal-farm__hint">اطلاعات بی‌درنگ ذخیره می‌شود؛ کارشناس آن را در «لاگ ثبت مشتریان» می‌بیند.</span>
       </div>`;

  const submitBox = canRequest
    ? destructive && confirmOpen
      ? confirmPanel
      : actions
    : "";

  const listHtml = items.length
    ? items
        .map((item) =>
          requestCard(item, { canCancel, pendingCancelId, dictionaries }),
        )
        .join("")
    : `<p class="portal-farm__empty">${
        listStatus
          ? "درخواستی با این وضعیت ثبت نشده است."
          : "هنوز درخواستی ثبت نکرده‌اید."
      }</p>`;

  return `
    <section class="portal-farm">
      <div class="portal-farm__head">
        <h3>ثبت تازه</h3>
        <span class="portal-farm__counter">${
          pending > 0
            ? `${faNumber(pending)} مورد از قبل در انتظار`
            : "ثبت بی‌درنگ فعال است"
        }</span>
      </div>

      <div class="portal-farm__groups">${groupedTabsHtml(typeMap, activeType, scope)}</div>

      ${
        canRequest
          ? `<div class="portal-farm__form" role="group" aria-label="فرم درخواست"
                 data-farm-active-type="${escapeHtml(activeType)}">
               <p class="portal-farm__title">
                 <i class="fas ${escapeHtml(activeMeta.icon || "fa-file-lines")}" aria-hidden="true"></i>
                 <span>${escapeHtml(activeMeta.label || activeType)}</span>
               </p>
               ${dangerBanner}
               ${prefillLine}
               ${formFields}
               ${submitBox}
             </div>`
          : `<p class="portal-farm__warn">ثبت درخواست برای حساب شما بسته است. برای فعال‌سازی با مدیر سیستم تماس بگیرید.</p>`
      }

      <div class="portal-farm__error" role="alert">${error ? escapeHtml(error) : ""}</div>

      <div class="portal-farm__head">
        <h3>درخواست‌های من</h3>
        <span class="portal-farm__counter">${escapeHtml(faNumber(listTotal))} درخواست</span>
      </div>
      ${statusFilterHtml(listStatus, listCounts)}
      <div class="portal-farm__list">${listHtml}</div>
      ${items.length ? listPagerHtml({ page: listPage, pages: listPages, total: listTotal }) : ""}
    </section>`;
};

