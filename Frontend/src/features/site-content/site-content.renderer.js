// ============================================================
// features/site-content/site-content.renderer.js
// «محتوای سایت» — رندر فرم پنل ادمین (فاز ۱۴.۰)
// ------------------------------------------------------------
//  🔒 همهٔ مقادیری که از API/دیتابیس می‌آیند با `escapeHtml` درج
//     می‌شوند — حتی با وجود اعتبارسنجی سخت‌گیرانهٔ سرور (دفاع دوم).
//     مسیر پیش‌نمایش تصویر هم از `safeAsset` می‌گذرد تا هرگز
//     `javascript:` یا مسیر بیرونیِ نامعتبر داخل `src` ننشیند.
//
//  🧩 قرارداد DOM (مدیر بر همین‌ها تکیه می‌کند):
//     [data-sc-field] / [data-sc-type]      → فیلد سادهٔ سند
//     [data-sc-path]                        → آدرس کامل برای نشانه‌گذاری خطا
//     [data-sc-list] > [data-sc-item]       → یک ردیف از فهرست
//     [data-sc-item-field] / -type          → فیلد داخل ردیف
//     [data-sc-add] / [data-sc-remove-item] → افزودن/حذف ردیف
//     [data-sc-upload] / [data-sc-preview]  → آپلود و پیش‌نمایش تصویر
// ============================================================
import { escapeHtml } from "../../core/utils/string.utils.js";
import { safeAsset } from "../../core/services/site-content.service.js";
import { formatDate } from "../../core/utils/date.utils.js";
import {
  siteContentDocMeta,
  siteContentPageOrder,
  siteContentPageTitle,
} from "./site-content.schema.js";

const REQUIRED_MARK = ' <span class="sc-req" title="الزامی">*</span>';

const fieldId = (path) => `scf-${String(path).replace(/[^A-Za-z0-9_-]/g, "-")}`;

const asText = (value) =>
  value === null || value === undefined ? "" : String(value);

// ============================================================
//  حالت‌های جایگزین (بارگذاری/خطا)
// ============================================================
export const renderSiteContentLoading = (text) => `
  <div class="sc-placeholder">
    <i class="fas fa-spinner fa-spin"></i>
    <p>${escapeHtml(text)}</p>
  </div>`;

export const renderSiteContentError = (message) => `
  <div class="sc-placeholder sc-placeholder--error">
    <i class="fas fa-triangle-exclamation"></i>
    <p>${escapeHtml(message)}</p>
  </div>`;

// ============================================================
//  پوستهٔ ثابت بخش (یک‌بار در init تزریق می‌شود)
// ============================================================
export const renderManagerSkeleton = () => `
  <div class="sc-card">
    <div class="sc-head">
      <div>
        <h3 class="sc-title">
          <i class="fas fa-pen-to-square"></i>
          محتوای سایت
        </h3>
        <p class="sc-sub">
          متن، لوگو و لینک‌های هدر/فوتر و صفحه‌های عمومی. هر سند پس از ذخیره
          بی‌درنگ روی صفحه‌های عمومی اعمال می‌شود (کش سرور پاک می‌شود).
        </p>
      </div>
      <div class="sc-head-actions">
        <button type="button" class="sc-btn" data-sc-action="reload">
          <i class="fas fa-rotate-right"></i> بازخوانی
        </button>
      </div>
    </div>

    <div class="sc-layout">
      <aside class="sc-list" id="siteContentList" aria-label="سندهای محتوا">
        ${renderSiteContentLoading("در حال بارگذاری سندها…")}
      </aside>
      <section class="sc-editor" id="siteContentEditor" aria-live="polite">
        ${renderSiteContentLoading("یک سند را از فهرست کنار انتخاب کنید")}
      </section>
    </div>
  </div>`;

// ============================================================
//  فهرست سندها (گروه‌بندی‌شده بر اساس صفحه)
// ============================================================
const statusChip = (item) =>
  item && item.isActive
    ? `<span class="sc-chip sc-chip--saved" title="ردیف در جدول site_contents ذخیره شده است"><i class="fas fa-database"></i> ذخیره‌شده</span>`
    : `<span class="sc-chip sc-chip--default" title="مقدار از کد (پیش‌فرض) خوانده می‌شود"><i class="fas fa-code"></i> پیش‌فرض</span>`;

export const renderDocList = ({ items = [], pages = [], activeKey = "" } = {}) => {
  const list = Array.isArray(items) ? items.filter((item) => item && item.key) : [];
  if (!list.length) {
    return renderSiteContentError("هیچ سندی از سرور دریافت نشد.");
  }

  const orderedPages = siteContentPageOrder(pages);
  const knownPages = new Set(orderedPages);
  // 🔒 سندی که صفحه‌اش در پاسخ سرور نبود هم باید دیده شود (نه گم شود)
  list.forEach((item) => {
    if (item.page && !knownPages.has(item.page)) {
      knownPages.add(item.page);
      orderedPages.push(item.page);
    }
  });

  const groups = orderedPages
    .map((page) => {
      const docs = list.filter((item) => item.page === page);
      if (!docs.length) return "";

      const rows = docs
        .map((item) => {
          const meta = siteContentDocMeta(item.key);
          const active = item.key === activeKey;
          const icon = meta ? meta.icon : "fas fa-file-lines";
          const title = meta ? meta.title : item.key;
          return `
            <button type="button" class="sc-doc${active ? " is-active" : ""}"
              data-sc-open="${escapeHtml(item.key)}" aria-pressed="${active}">
              <span class="sc-doc-name">
                <i class="${escapeHtml(icon)}"></i> ${escapeHtml(title)}
              </span>
              ${statusChip(item)}
            </button>`;
        })
        .join("");

      return `
        <div class="sc-group">
          <div class="sc-group-title">${escapeHtml(siteContentPageTitle(page))}</div>
          ${rows}
        </div>`;
    })
    .join("");

  return groups || renderSiteContentError("سندی برای نمایش وجود ندارد.");
};

// ============================================================
//  ویرایشگر یک سند
// ============================================================
const updatedLine = (item) => {
  if (!item || !item.updatedAt) return "";
  const formatted = formatDate(item.updatedAt);
  if (!formatted || formatted === "-") return "";
  return `<span class="sc-updated"><i class="fas fa-clock"></i> آخرین ویرایش: ${escapeHtml(formatted)}</span>`;
};

export const renderDocEditor = (item, options = {}) => {
  if (!item || !item.key) {
    return renderSiteContentError("سندی برای ویرایش انتخاب نشده است.");
  }

  const meta = siteContentDocMeta(item.key);
  if (!meta) {
    return renderSiteContentError(
      `فرادادهٔ فرم برای «${item.key}» تعریف نشده است؛ نمایش این سند ممکن نیست.`,
    );
  }

  const canEdit = options.canEdit !== false;
  const disabled = canEdit ? "" : "disabled";
  const value =
    item.value && typeof item.value === "object" && !Array.isArray(item.value)
      ? item.value
      : {};

  const fields = Object.keys(meta.fields)
    .map((name) => renderField(name, meta.fields[name], value[name], disabled))
    .join("");

  const readonlyNotice = canEdit
    ? ""
    : `<div class="sc-alert sc-alert--info" role="status">
         <i class="fas fa-lock"></i>
         دسترسی «ویرایش محتوای سایت» (site.content.edit) را ندارید؛ فرم فقط‌خواندنی است.
       </div>`;

  return `
    <form class="sc-form" id="siteContentForm" data-sc-key="${escapeHtml(item.key)}" novalidate>
      <div class="sc-form-head">
        <div class="sc-form-titles">
          <h4 class="sc-doc-title">
            <i class="${escapeHtml(meta.icon)}"></i> ${escapeHtml(meta.title)}
          </h4>
          <p class="sc-doc-desc">${escapeHtml(meta.description)}</p>
        </div>
        <div class="sc-form-badges">
          ${statusChip(item)}
          ${updatedLine(item)}
        </div>
      </div>

      ${readonlyNotice}

      <div class="sc-alert sc-alert--error" id="siteContentFormError" role="alert" hidden></div>

      <div class="sc-fields">${fields}</div>

      <div class="sc-form-foot">
        <button type="submit" class="sc-btn sc-btn--primary" ${disabled}>
          <i class="fas fa-floppy-disk"></i> ذخیرهٔ این سند
        </button>
        <button type="button" class="sc-btn sc-btn--danger-ghost" data-sc-action="reset" ${disabled}>
          <i class="fas fa-rotate-left"></i> بازگشت به پیش‌فرض
        </button>
        <span class="sc-foot-hint">
          <i class="fas fa-circle-info"></i>
          فیلدهای ستاره‌دار الزامی‌اند؛ سقف طول/تعداد با اعتبارسنجی سرور یکی است.
        </span>
      </div>
    </form>`;
};

// ============================================================
//  کنترل‌های پایه
// ============================================================
const escapeAttr = (value) => escapeHtml(asText(value));

const controlAttrs = ({ mode, name, path, type, disabled }) => {
  const base =
    `data-sc-path="${escapeAttr(path)}"` + (disabled ? " disabled" : "");
  if (mode === "item") {
    return `data-sc-item-field="${escapeAttr(name)}" data-sc-item-type="${escapeAttr(type)}" ${base}`;
  }
  return `data-sc-field="${escapeAttr(name)}" data-sc-type="${escapeAttr(type)}" ${base}`;
};

const renderHint = (spec) =>
  spec.hint ? `<p class="sc-hint">${escapeHtml(spec.hint)}</p>` : "";

const wrapField = (path, body) =>
  `<div class="sc-field" data-sc-wrap="${escapeAttr(path)}">${body}</div>`;

const labelFor = (spec, id) =>
  `<label class="sc-label" for="${escapeAttr(id)}">${escapeHtml(spec.label)}${spec.required ? REQUIRED_MARK : ""}</label>`;

const maxAttr = (spec) => (spec.max ? ` maxlength="${Number(spec.max)}"` : "");

const renderTextControl = (spec, cfg, value) => {
  const id = fieldId(cfg.path);
  return wrapField(
    cfg.path,
    `${labelFor(spec, id)}
    <input id="${escapeAttr(id)}" class="sc-input" type="text" dir="auto" autocomplete="off"
      placeholder="${escapeAttr(spec.placeholder || "")}"${maxAttr(spec)}
      ${controlAttrs({ ...cfg, type: "text" })} value="${escapeAttr(value)}">
    ${renderHint(spec)}`,
  );
};

const renderAreaControl = (spec, cfg, value) => {
  const id = fieldId(cfg.path);
  const rows = Math.min(Math.max(Number(spec.rows) || 3, 2), 12);
  return wrapField(
    cfg.path,
    `${labelFor(spec, id)}
    <textarea id="${escapeAttr(id)}" class="sc-input sc-textarea" rows="${rows}" dir="auto"${maxAttr(spec)}
      ${controlAttrs({ ...cfg, type: "textarea" })}>${escapeHtml(asText(value))}</textarea>
    ${renderHint(spec)}`,
  );
};

const renderLinkControl = (spec, cfg, value) => {
  const id = fieldId(cfg.path);
  return wrapField(
    cfg.path,
    `${labelFor(spec, id)}
    <input id="${escapeAttr(id)}" class="sc-input sc-input--ltr" type="text" dir="ltr"
      inputmode="url" autocomplete="off" spellcheck="false" placeholder="/about"
      ${maxAttr(spec)} ${controlAttrs({ ...cfg, type: "link" })} value="${escapeAttr(value)}">
    ${renderHint(spec)}`,
  );
};

const renderIconControl = (spec, cfg, value) => {
  const id = fieldId(cfg.path);
  return wrapField(
    cfg.path,
    `${labelFor(spec, id)}
    <input id="${escapeAttr(id)}" class="sc-input sc-input--ltr" type="text" dir="ltr"
      autocomplete="off" spellcheck="false" placeholder="fas fa-home" maxlength="40"
      ${controlAttrs({ ...cfg, type: "icon" })} value="${escapeAttr(value)}">
    <p class="sc-hint">${escapeHtml(spec.hint || "کلاس FontAwesome؛ نمونه: fas fa-home")}</p>`,
  );
};

const renderEnumControl = (spec, cfg, value) => {
  const id = fieldId(cfg.path);
  const current = asText(value);
  const options = (spec.values || [])
    .map((entry) => {
      const selected = entry === current ? " selected" : "";
      const text = (spec.valueLabels && spec.valueLabels[entry]) || entry;
      return `<option value="${escapeAttr(entry)}"${selected}>${escapeHtml(text)}</option>`;
    })
    .join("");

  return wrapField(
    cfg.path,
    `${labelFor(spec, id)}
    <select id="${escapeAttr(id)}" class="sc-input sc-select"
      ${controlAttrs({ ...cfg, type: "enum" })}>${options}</select>
    ${renderHint(spec)}`,
  );
};

const renderBoolControl = (spec, cfg, value) => `
  <div class="sc-field sc-field--switch" data-sc-wrap="${escapeAttr(cfg.path)}">
    <label class="sc-switch">
      <input type="checkbox" ${controlAttrs({ ...cfg, type: "bool" })}${value ? " checked" : ""}>
      <span class="sc-switch-box" aria-hidden="true"></span>
      <span class="sc-switch-text">${escapeHtml(spec.label)}</span>
    </label>
    ${renderHint(spec)}
  </div>`;

const renderAssetControl = (spec, cfg, value) => {
  const id = fieldId(cfg.path);
  const src = safeAsset(value);
  const preview = src
    ? `<img class="sc-asset-preview" data-sc-preview="${escapeAttr(cfg.name)}" src="${escapeAttr(src)}" alt="">`
    : `<img class="sc-asset-preview" data-sc-preview="${escapeAttr(cfg.name)}" alt="" hidden>`;

  return wrapField(
    cfg.path,
    `${labelFor(spec, id)}
    <div class="sc-asset">
      <div class="sc-asset-row">
        <input id="${escapeAttr(id)}" class="sc-input sc-input--ltr" type="text" dir="ltr"
          autocomplete="off" spellcheck="false" placeholder="/assets/images/skb-logo.png"
          ${maxAttr(spec)} ${controlAttrs({ ...cfg, type: "asset" })} value="${escapeAttr(value)}">
        <label class="sc-btn sc-btn--ghost sc-upload">
          <i class="fas fa-upload"></i> آپلود
          <input type="file" accept="image/png,image/jpeg,image/webp"
            data-sc-upload="${escapeAttr(cfg.name)}" data-sc-path="${escapeAttr(cfg.path)}"
            ${cfg.disabled}>
        </label>
        ${preview}
      </div>
      <p class="sc-hint sc-upload-status" data-sc-upload-status="${escapeAttr(cfg.name)}" hidden></p>
    </div>
    ${renderHint(spec)}`,
  );
};

// ===== فهرست رشته‌ها (هر خط یک مورد) =====
const renderTextsControl = (spec, cfg, value) => {
  const id = fieldId(cfg.path);
  const list = Array.isArray(value) ? value.map((entry) => asText(entry)) : [];
  const rows = Math.min(Math.max(list.length + 1, 4), 10);

  return wrapField(
    cfg.path,
    `${labelFor(spec, id)}
    <textarea id="${escapeAttr(id)}" class="sc-input sc-textarea" rows="${rows}" dir="auto"
      ${controlAttrs({ ...cfg, type: "texts" })}>${escapeHtml(list.join("\n"))}</textarea>
    <p class="sc-hint sc-counter" data-sc-counter="${escapeAttr(cfg.name)}">${list.length} مورد</p>
    ${renderHint(spec)}`,
  );
};

// ===== یک ردیف از فهرست آبجکت‌ها =====
const renderListItem = (spec, cfg, entry, index) => {
  const values =
    entry && typeof entry === "object" && !Array.isArray(entry) ? entry : {};

  const fields = Object.keys(spec.itemFields || {})
    .map((name) => {
      const fieldSpec = spec.itemFields[name];
      const path = `${cfg.path}[${index}].${name}`;
      // 🔒 «visible» غایب = روشن (هم‌رفتار با سرور و مارک‌آپ فعلی)
      const value =
        fieldSpec.type === "bool" ? values[name] !== false : values[name];
      return renderControl(
        fieldSpec,
        { mode: "item", name, path, disabled: cfg.disabled },
        value,
      );
    })
    .join("");

  return `
    <div class="sc-list-item" data-sc-item>
      <div class="sc-list-item-head">
        <span class="sc-list-index">#${index + 1}</span>
        <button type="button" class="sc-btn sc-btn--danger-ghost sc-btn--icon"
          data-sc-remove-item title="حذف این مورد" ${cfg.disabled}>
          <i class="fas fa-trash-can"></i>
        </button>
      </div>
      <div class="sc-list-item-fields">${fields}</div>
    </div>`;
};

const renderListControl = (spec, cfg, value) => {
  const list = Array.isArray(value) ? value : [];
  const rows = list
    .map((entry, index) => renderListItem(spec, cfg, entry, index))
    .join("");
  const empty =
    list.length === 0
      ? `<p class="sc-list-empty">موردی ثبت نشده است؛ با «افزودن مورد» شروع کنید.</p>`
      : "";
  const capHint = spec.max ? `حداکثر ${Number(spec.max)} مورد.` : "";

  return `
    <div class="sc-field sc-list" data-sc-list="${escapeAttr(cfg.name)}">
      <div class="sc-list-head">
        <span class="sc-label">${escapeHtml(spec.label)}${spec.required ? REQUIRED_MARK : ""}</span>
        <button type="button" class="sc-btn sc-btn--ghost"
          data-sc-add="${escapeAttr(cfg.name)}" ${cfg.disabled}>
          <i class="fas fa-plus"></i> افزودن مورد
        </button>
      </div>
      <div class="sc-list-items">${rows}${empty}</div>
      ${renderHint(spec)}
      ${capHint ? `<p class="sc-hint sc-list-cap">${escapeHtml(capHint)}</p>` : ""}
    </div>`;
};

// ===== انتخاب کنترل بر اساس نوع spec =====
const renderControl = (spec, cfg, value) => {
  switch (spec.type) {
    case "textarea":
      return renderAreaControl(spec, cfg, value);
    case "link":
      return renderLinkControl(spec, cfg, value);
    case "asset":
      return renderAssetControl(spec, cfg, value);
    case "icon":
      return renderIconControl(spec, cfg, value);
    case "enum":
      return renderEnumControl(spec, cfg, value);
    case "bool":
      return renderBoolControl(spec, cfg, value);
    case "texts":
      return renderTextsControl(spec, cfg, value);
    case "list":
      return renderListControl(spec, cfg, value);
    default:
      return renderTextControl(spec, cfg, value);
  }
};

// فیلد سطح سند (مسیر = نام فیلد)
const renderField = (name, spec, value, disabled = "") =>
  renderControl(spec, { mode: "field", name, path: name, disabled }, value);
