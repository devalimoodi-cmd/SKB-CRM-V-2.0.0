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
  FARM_TYPE_KEYS,
  farmFieldId,
  farmIsDestructive,
  farmSectionsOf,
  farmSpecOf,
  farmTypeMeta,
} from "./portal.farm.rules.js";
// ✅ ۱۴.۹ — چیپ‌های انتخاب چندگانه (بیماری/واکسن/دارو/خوراک)
import { renderChipPicker } from "./portal.chips.js";
import { weekOptionText } from "./portal.farm.weeks.js";
// ✅ ۱۴.۸ — ویزارد سه‌مرحله‌ای (منطق خالص + قطعات رندر)
import { flowFieldsOf, flowStepAt } from "./portal.flow.js";
import {
  renderFlowFooter,
  renderFlowHallChips,
  renderFlowStepper,
  renderFlowSummary,
} from "./portal.flow.renderer.js";

// بازصادرات برای portal.farm.js و گاردها (یک منبع، دو نام)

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
  // ✅ ۱۴.۲۲ — سقف تعداد ارقام ورودی (برش در bindFarm :: input)
  if (field.max !== undefined && Number.isFinite(Number(field.max))) {
    parts.push(` data-max-digits="${String(Number(field.max)).length}"`);
  }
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

// پنج گروه شناسهٔ هفتگی — ✅ ۱۴.۹: «چیپ + جست‌وجو» به‌جای چک‌باکس ساده
//  🔒 قرارداد خواندن (`data-farm-multi` / `data-farm-multi-value`) عوض نشده؛
//     فقط ظاهر و ابزارها (جست‌وجو/شمارنده/همه-هیچ) اضافه شده‌اند.
const multiBox = (field, options, values) => {
  const chosen = Array.isArray(values[field.key])
    ? values[field.key].map((item) => String(item))
    : [];

  return renderChipPicker({
    key: field.key,
    label: field.label,
    items: dictOf(options, field.dict),
    chosen,
    hint: field.hint,
  });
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
  // ✅ ۱۴.۱۵ — کف طول، ورودی عددی موبایل و راهنمای درون‌فیلد
  const minLength = field.minLength ? ` minlength="${field.minLength}"` : "";
  const modeAttr = field.inputMode
    ? ` inputmode="${escapeHtml(field.inputMode)}"`
    : field.digits
      ? ' inputmode="numeric"'
      : "";
  const patternAttr = field.digits ? ' pattern="[0-9]*"' : "";
  const placeholder = field.placeholder
    ? ` placeholder="${escapeHtml(field.placeholder)}"`
    : "";
  // ✅ ۱۴.۲ — جفت «دان روزانه/هفتگی»: یک‌طرفه پر می‌شود و دیگری قفل
  const pairAttr = field.feedPair
    ? ` data-farm-feed-pair="${escapeHtml(field.feedPair)}"`
    : "";

  return fieldBox(
    field,
    `<input type="${inputType}" id="${id}"${extra}${maxLength}${minLength}${modeAttr}${patternAttr}${placeholder}${required}${pairAttr}${
      field.readOnly ? ' readonly class="is-readonly"' : ""
    }
      value="${escapeHtml(valueOf(values, field.key))}" />`,
    { wide },
  );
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

export const renderFarmPanel = ({
  options = {},
  // ✅ ۱۴.۱۴ — `meta` می‌تواند null باشد؛ پیش‌فرضِ destructuring فقط برای
  //  `undefined` کار می‌کند، پس نرمال‌سازی در بدنه انجام می‌شود.
  meta = null,
  activeType = "unit_create",
  canRequest = false,
  error = "",
  values = {},
  weeks = [],
  loading = false,
  prefillNote = "",
  confirmOpen = false,
  // ✅ ۱۳.۲۳ — گروه‌های مجاز همین بخش (خالی ⇒ همهٔ ۵ گروه)
  scope = [],
  // ✅ ۱۴.۸ — ویزارد سه‌مرحله‌ای (null ⇒ فرم تک‌مرحله‌ای قبلی)
  flow = null,
  // ✅ ۱۴.۱۲ — خطای دریافت گزینه‌ها: فرم باز می‌ماند و بنر «تلاش دوباره» می‌گیرد
  optionsError = "",
  optionsStale = false,
} = {}) => {
  // ⚠️ فقط نوع‌هایی تب می‌گیرند که فرم کلاینت دارند (۱۸ نوع از ۱۳.۱۵).
  //    اگر روزی سرور نوع تازه‌ای اضافه کرد، تب بی‌فرم ساخته نمی‌شود.
  // ✅ ۱۴.۱۴ — ورودی ضدِ null: `farm.meta` در سرویس از موج ۱۴.۷ خالی بود و
  //  `meta.types` هر رندر فرم را با TypeError می‌شکست (فرم خالی می‌ماند).
  const metaSafe = meta && typeof meta === "object" ? meta : {};
  const serverKeys = new Set(
    (Array.isArray(metaSafe.types) ? metaSafe.types : [])
      .filter((item) => item && item.key && FARM_FORM_SPEC[item.key])
      .map((item) => item.key),
  );
  // ✅ ۱۴.۱۴ — پایهٔ تب‌ها کاتالوگ محلی است (برچسب/آیکون فارسی) نه کلید خام؛
  //  فهرست سرور فقط «کوچک‌کردن» را تعیین می‌کند (وقتی آمد).
  const types = FARM_TYPE_KEYS.filter((key) => FARM_FORM_SPEC[key])
    .filter((key) => !serverKeys.size || serverKeys.has(key))
    .map((key) => ({ ...(farmTypeMeta(key) || {}), key }));
  const typeMap = new Map(types.map((type) => [type.key, type]));

  // ✅ ۱۴.۸ — در حالت ویزارد: فیلدهای همان مرحله (کلیدهای زمینه‌ای پنهان)
  const flowStep = flow ? flowStepAt(flow.index) : null;
  const flowActive = Boolean(flowStep);
  const flowDone = Boolean(flowActive && flow && flow.done);
  const spec = flowActive
    ? flowFieldsOf(flowStep.key, farmSpecOf)
    : farmSpecOf(activeType);
  const activeMeta = flowActive
    ? { label: flowStep.title, icon: flowStep.icon }
    : typeMap.get(activeType) || farmTypeMeta(activeType) || {};
  const destructive = flowActive ? false : farmIsDestructive(activeType);
  // ✅ ۱۴.۹ — گروه‌بندی گرافیکی فیلدها: هر «بخش» یک کارت با آیکون.
  //  🔒 فقط نمایش: ترتیب/کلید/اعتبارسنجی همان spec است و فیلدهای بدون
  //     section مثل قبل بی‌قاب رندر می‌شوند (همهٔ فرم‌های غیرهفتگی).
  const renderFarmField = (field) =>
    fieldInput(field, { options, values, weeks, activeType });
  const formFields = farmSectionsOf(spec)
    .map((section) => {
      const body = section.fields.map(renderFarmField).join("");
      if (section.key === "default") return body;
      return `<fieldset class="portal-form__section portal-form__section--${escapeHtml(
        section.tone || "muted",
      )}">
        <legend class="portal-form__legend">
          <i class="fas ${escapeHtml(section.icon || "fa-circle")}" aria-hidden="true"></i>
          <span>${escapeHtml(section.title || "")}</span>
        </legend>
        <div class="portal-form__grid">${body}</div>
      </fieldset>`;
    })
    .join("");

  const flowStepBody = flowActive
    ? `${
        flowDone || !(flow && flow.message)
          ? ""
          : `<p class="portal-farm__hint portal-flow__ok">
               <i class="fas fa-check" aria-hidden="true"></i>
               ${escapeHtml(flow.message)}
             </p>`
      }${
        flowDone
          ? ""
          : `<p class="portal-farm__hint portal-flow__hint">
               <i class="fas fa-circle-info" aria-hidden="true"></i>
               ${escapeHtml(flowStep.hint || "")}
             </p>`
      }${
        flowDone
          ? ""
          : flowStep.key === "flock"
            ? renderFlowHallChips(flow.context, {
                selected: values && values.hall_id,
              })
            : ""
      }`
    : "";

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

  // ✅ ۱۴.۱۲ — شکست دریافت گزینه‌ها فرم را ناپدید نمی‌کند؛ یک بنر با
  //  دکمهٔ «تلاش دوباره» نشان می‌دهد (هندلر `data-farm-retry` موجود است).
  const optionsBanner = optionsError
    ? `<div class="portal-farm__banner${
        optionsStale ? " portal-farm__banner--warn" : " portal-farm__banner--error"
      }" role="alert" data-farm-options-error>
        <i class="fas ${
          optionsStale ? "fa-circle-exclamation" : "fa-triangle-exclamation"
        }" aria-hidden="true"></i>
        <span>${escapeHtml(optionsError)}</span>
        <button type="button" class="portal-btn portal-btn--sm portal-action portal-action--view"
                data-farm-retry>
          <i class="fas fa-rotate-right" aria-hidden="true"></i>
          <span class="portal-action__label">تلاش دوباره</span>
        </button>
      </div>`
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

  const submitBox = flowActive
    ? flowDone
      ? renderFlowSummary({
          message: (flow && flow.message) || "",
          context: (flow && flow.context) || {},
          busy: Boolean(flow && flow.busy),
        })
      : renderFlowFooter({
          index: flow.index,
          busy: Boolean(flow && flow.busy),
        })
    : canRequest
      ? destructive && confirmOpen
        ? confirmPanel
        : actions
      : "";

  return `
    <section class="portal-farm">
      ${
        flowActive
          ? renderFlowStepper(flow.index, { done: (flow && flow.doneSteps) || [] })
          : `<div class="portal-farm__head">
               <h3>ثبت تازه</h3>
               <span class="portal-farm__counter">ثبت بی‌درنگ فعال است</span>
             </div>`
      }

      ${
        flowActive
          ? ""
          : `<div class="portal-farm__groups">${groupedTabsHtml(typeMap, activeType, scope)}</div>`
      }

      ${
        canRequest
          ? `<div class="portal-farm__form${flowActive ? " portal-flow" : ""}" role="group" aria-label="فرم درخواست"
                 data-farm-active-type="${escapeHtml(activeType)}">
               <p class="portal-farm__title">
                 <i class="fas ${escapeHtml(activeMeta.icon || "fa-file-lines")}" aria-hidden="true"></i>
                 <span>${escapeHtml(activeMeta.label || activeType)}</span>
               </p>
               ${optionsBanner}
               ${flowStepBody}
               ${flowDone ? "" : dangerBanner}
               ${flowDone ? "" : prefillLine}
               ${flowDone ? "" : formFields}
               ${submitBox}
             </div>`
          : `<p class="portal-farm__warn">ثبت درخواست برای حساب شما بسته است. برای فعال‌سازی با مدیر سیستم تماس بگیرید.</p>`
      }

      <div class="portal-farm__error" role="alert">${error ? escapeHtml(error) : ""}</div>

    </section>`;
};

