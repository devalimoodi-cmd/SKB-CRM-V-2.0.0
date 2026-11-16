// ============================================================
// features/site-content/site-content.manager.js
// «محتوای سایت» — مدیر پنل ادمین (فاز ۱۴.۰)
// ------------------------------------------------------------
//  🎯 چرا ماژول مستقل با بارگذاری دینامیک؟
//     `admin-panel.service.js` بیش از ۲۵۰۰ خط است؛ این بخش هم‌الگوی
//     `portal-requests` / `activity-log` است و فقط با `await import()`
//     از همان سرویس لود می‌شود.
//
//  🔒 قواعد:
//   ۱) ویرایش/ریست/آپلود فقط با `site.content.edit` در UI فعال است؛
//      سرور مستقل همان کلید را می‌سنجد (fail-open این‌جا = سرور مانع).
//   ۲) خواندن با `site.content.view`؛ اگر سرور ۴۰۳ بدهد، خطایش در
//      همان قاب دیده می‌شود (توست سراسری هم `apiService` می‌دهد).
//   ۳) پس از هر ذخیره/ریست، `siteContentService.reset()` کش عمومی
//      همین تب را پاک می‌کند تا صفحه‌های عمومی سند تازه را بگیرند.
//   ۴) فقط سندهای شناخته‌شده (فرادادهٔ UI) باز می‌شوند؛ کلید ناشناخته
//      از پاسخ سرور نادیده گرفته می‌شود (نه رندر، نه ذخیره).
// ============================================================
import { siteContentApi } from "./site-content.api.js";
import {
  renderDocEditor,
  renderDocList,
  renderManagerSkeleton,
  renderSiteContentError,
  renderSiteContentLoading,
} from "./site-content.renderer.js";
import {
  siteContentDocMeta,
  siteContentDocTitle,
} from "./site-content.schema.js";
import { siteContentValidate } from "./site-content.validation.js";
import { notificationService } from "../../core/services/notification.service.js";
import { permissionService } from "../../core/services/permission.service.js";
import { siteContentService, safeAsset } from "../../core/services/site-content.service.js";

const LIST_ID = "siteContentList";
const EDITOR_ID = "siteContentEditor";
const ERROR_ID = "siteContentFormError";

const el = (id) => (typeof document === "undefined" ? null : document.getElementById(id));

const payloadDataOf = (payload) => (payload && payload.data ? payload.data : {});

const errorMessageOf = (error) =>
  (error && error.message) || "خطای نامشخص";

const splitLines = (text) =>
  String(text === null || text === undefined ? "" : text)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

// آیا کاربر مجوز ویرایش دارد؟ (سرور هم مستقل می‌سنجد)
const canEditContent = () => {
  try {
    if (permissionService.hasData && !permissionService.hasData()) return true;
    return Boolean(permissionService.can("site.content.edit"));
  } catch {
    return true; // fail-open: سرور مانع می‌شود
  }
};

export const siteContentManager = {
  root: null,

  state: {
    items: [],
    pages: [],
    activeKey: "",
    draft: null,
    loading: false,
    saving: false,
    bound: false,
  },

  // ===== راه‌اندازی (یک‌بار از admin-panel.service) =====
  init(containerSelector = "#site-content") {
    if (typeof document === "undefined") return;
    const root = document.querySelector(containerSelector);
    if (!root) return;

    this.root = root;
    root.innerHTML = renderManagerSkeleton();
    this.bind();
    return this.load();
  },

  listNode() {
    return el(LIST_ID);
  },

  editorNode() {
    return el(EDITOR_ID);
  },

  activeItem() {
    return (
      this.state.items.find((item) => item.key === this.state.activeKey) || null
    );
  },

  // فقط کلیدهای شناخته‌شدهٔ UI قابل انتخاب‌اند
  pickKey(key) {
    if (key && siteContentDocMeta(key)) {
      const found = this.state.items.some((item) => item.key === key);
      if (found) return key;
    }
    const first = this.state.items.find((item) => siteContentDocMeta(item.key));
    return first ? first.key : "";
  },

  // ============================================================
  //  بارگذاری فهرست از سرور
  // ============================================================
  async load({ keepKey = "" } = {}) {
    const listNode = this.listNode();
    if (listNode) {
      listNode.innerHTML = renderSiteContentLoading("در حال بارگذاری سندها…");
    }

    this.state.loading = true;
    this.state.draft = null;

    try {
      const data = payloadDataOf(await siteContentApi.list());
      this.state.items = Array.isArray(data.items) ? data.items : [];
      this.state.pages = Array.isArray(data.pages) ? data.pages : [];
      this.state.activeKey = this.pickKey(keepKey || this.state.activeKey);
      this.renderList();
      this.renderEditor();
    } catch (error) {
      this.state.items = [];
      this.state.pages = [];
      this.state.activeKey = "";

      if (listNode) {
        listNode.innerHTML = renderSiteContentError(errorMessageOf(error));
      }
      const editor = this.editorNode();
      if (editor) {
        editor.innerHTML = renderSiteContentError(
          "فهرست محتوا بارگذاری نشد؛ دسترسی یا ارتباط با سرور را بررسی کنید.",
        );
      }
    } finally {
      this.state.loading = false;
    }
  },

  renderList() {
    const node = this.listNode();
    if (!node) return;
    node.innerHTML = renderDocList({
      items: this.state.items,
      pages: this.state.pages,
      activeKey: this.state.activeKey,
    });
  },

  // اگر «پیش‌نویس» (افزودن/حذف ردیف) داریم، فرم از همان رندر می‌شود
  renderEditor() {
    const node = this.editorNode();
    if (!node) return;

    const item = this.activeItem();
    if (!item) {
      node.innerHTML = renderSiteContentError(
        "سندی برای ویرایش انتخاب نشده است.",
      );
      return;
    }

    const draft = this.state.draft;
    const model =
      draft && draft.key === item.key ? { ...item, value: draft.value } : item;

    node.innerHTML = renderDocEditor(model, { canEdit: canEditContent() });
  },

  openKey(key) {
    if (!siteContentDocMeta(key)) return;
    this.state.activeKey = key;
    this.state.draft = null;
    this.renderList();
    this.renderEditor();

    const editor = this.editorNode();
    if (editor && typeof editor.scrollIntoView === "function") {
      editor.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  },

  // ============================================================
  //  رویدادها (یک شنونده روی ریشه؛ با innerHTML جایگزین نمی‌شوند)
  // ============================================================
  bind() {
    if (this.state.bound || !this.root) return;
    this.state.bound = true;

    this.root.addEventListener("click", (event) => this.onClick(event));
    this.root.addEventListener("submit", (event) => this.onSubmit(event));
    this.root.addEventListener("change", (event) => this.onChange(event));
    this.root.addEventListener("input", (event) => this.onInput(event));
  },

  onClick(event) {
    const target = event.target;
    if (!target || typeof target.closest !== "function") return;

    const opener = target.closest("[data-sc-open]");
    if (opener) {
      event.preventDefault();
      this.openKey(opener.getAttribute("data-sc-open"));
      return;
    }

    const addBtn = target.closest("[data-sc-add]");
    if (addBtn) {
      event.preventDefault();
      this.addRow(addBtn.getAttribute("data-sc-add"));
      return;
    }

    const removeBtn = target.closest("[data-sc-remove-item]");
    if (removeBtn) {
      event.preventDefault();
      const row = removeBtn.closest("[data-sc-item]");
      if (row) this.removeRow(row);
      return;
    }

    const actionBtn = target.closest("[data-sc-action]");
    if (!actionBtn) return;

    const action = actionBtn.getAttribute("data-sc-action");
    if (action === "reload") {
      event.preventDefault();
      this.load({ keepKey: this.state.activeKey });
      return;
    }
    if (action === "reset") {
      event.preventDefault();
      this.resetActive();
    }
  },

  onSubmit(event) {
    if (!event.target || event.target.id !== "siteContentForm") return;
    event.preventDefault();
    this.save();
  },

  onChange(event) {
    const target = event.target;
    if (!target || typeof target.closest !== "function") return;
    if (!target.matches || !target.matches("[data-sc-upload]")) return;
    this.uploadAsset(target);
  },

  onInput(event) {
    const target = event.target;
    if (!target || !target.matches || !target.matches('[data-sc-type="texts"]')) {
      return;
    }
    const name = target.getAttribute("data-sc-field");
    const counter = this.root.querySelector(`[data-sc-counter="${name}"]`);
    if (counter) counter.textContent = `${splitLines(target.value).length} مورد`;
  },

  // ============================================================
  //  خواندن مقادیر فرم (فقط فیلدهای همین سند)
  // ============================================================
  collect() {
    const value = {};
    if (!this.root) return value;

    this.root.querySelectorAll("[data-sc-field]").forEach((node) => {
      const name = node.getAttribute("data-sc-field");
      const type = node.getAttribute("data-sc-type");
      if (!name || type === "list") return;

      if (type === "bool") {
        value[name] = Boolean(node.checked);
        return;
      }
      if (type === "texts") {
        value[name] = splitLines(node.value);
        return;
      }
      value[name] = String(node.value === undefined || node.value === null ? "" : node.value).trim();
    });

    this.root.querySelectorAll("[data-sc-list]").forEach((listNode) => {
      const name = listNode.getAttribute("data-sc-list");
      if (!name) return;

      const rows = [];
      listNode.querySelectorAll("[data-sc-item]").forEach((row) => {
        const entry = {};
        row.querySelectorAll("[data-sc-item-field]").forEach((input) => {
          const field = input.getAttribute("data-sc-item-field");
          if (!field) return;
          const type = input.getAttribute("data-sc-item-type");
          if (type === "bool") {
            entry[field] = Boolean(input.checked);
            return;
          }
          entry[field] = String(
            input.value === undefined || input.value === null ? "" : input.value,
          ).trim();
        });
        rows.push(entry);
      });

      value[name] = rows;
    });

    return value;
  },

  // ردیف تازهٔ خالی بر اساس spec (bool ⇒ روشن؛ بقیه ⇒ خالی)
  emptyItemOf(spec) {
    const entry = {};
    const itemFields = (spec && spec.itemFields) || {};
    Object.keys(itemFields).forEach((name) => {
      entry[name] = itemFields[name].type === "bool" ? true : "";
    });
    return entry;
  },

  addRow(name) {
    if (!canEditContent()) return;

    const meta = siteContentDocMeta(this.state.activeKey);
    const spec = meta && meta.fields ? meta.fields[name] : null;
    const item = this.activeItem();
    if (!spec || spec.type !== "list" || !item) return;

    const value = this.collect();
    const list = Array.isArray(value[name]) ? value[name].slice() : [];

    if (spec.max && list.length >= spec.max) {
      this.showFormError(`برای این فهرست حداکثر ${spec.max} مورد مجاز است.`);
      return;
    }

    list.push(this.emptyItemOf(spec));
    value[name] = list;
    this.state.draft = { key: item.key, value };
    this.renderEditor();
  },

  removeRow(row) {
    if (!canEditContent()) return;

    const listNode = row.closest("[data-sc-list]");
    const item = this.activeItem();
    if (!listNode || !item) return;

    const name = listNode.getAttribute("data-sc-list");
    const rows = Array.from(listNode.querySelectorAll("[data-sc-item]"));
    const index = rows.indexOf(row);
    if (!name || index < 0) return;

    const value = this.collect();
    const list = Array.isArray(value[name]) ? value[name].slice() : [];
    list.splice(index, 1);
    value[name] = list;
    this.state.draft = { key: item.key, value };
    this.renderEditor();
  },

  // ============================================================
  //  ذخیره / بازگشت به پیش‌فرض
  // ============================================================
  async save() {
    if (this.state.saving) return;

    const item = this.activeItem();
    if (!item) return;
    if (!canEditContent()) {
      this.showFormError("دسترسی «ویرایش محتوای سایت» را ندارید.");
      return;
    }

    const meta = siteContentDocMeta(item.key);
    if (!meta) {
      this.showFormError("فرادادهٔ فرم برای این سند تعریف نشده است.");
      return;
    }

    this.clearFormError();
    const value = this.collect();
    const result = siteContentValidate(meta, value);

    if (!result.ok) {
      this.showFormError(this.describeErrors(result.errors));
      this.markInvalid(result.errors);
      return;
    }

    this.setSaving(true);
    try {
      await siteContentApi.update(item.key, value);
      // 🔄 کش عمومی همین تب (هدر/فوتر/صفحه‌ها) بی‌اعتبار می‌شود
      siteContentService.reset();

      notificationService.notifyOnce({
        key: `sc-saved-${item.key}`,
        message: `✅ «${siteContentDocTitle(item.key)}» ذخیره شد`,
        type: "success",
        cooldownMs: 6000,
      });

      await this.load({ keepKey: item.key });
    } catch (error) {
      const message = errorMessageOf(error);
      this.showFormError(message);
      notificationService.notifyOnce({
        key: `sc-save-error-${item.key}`,
        message: `⚠️ ذخیره نشد: ${message}`,
        type: "error",
        cooldownMs: 15000,
      });
    } finally {
      this.setSaving(false);
    }
  },

  async resetActive() {
    const item = this.activeItem();
    if (!item) return;
    if (!canEditContent()) {
      this.showFormError("دسترسی «ویرایش محتوای سایت» را ندارید.");
      return;
    }

    const confirmed = await notificationService.confirm({
      title: "بازگشت به پیش‌فرض",
      text: `مقادیر ذخیره‌شدهٔ «${siteContentDocTitle(item.key)}» حذف می‌شود و متن‌های داخل کد جایگزین می‌شوند. ادامه می‌دهید؟`,
      confirmText: "بله، برگردان",
      cancelText: "انصراف",
      icon: "warning",
      danger: true,
    });
    if (!confirmed) return;

    this.setSaving(true);
    try {
      await siteContentApi.reset(item.key);
      siteContentService.reset();

      notificationService.notifyOnce({
        key: `sc-reset-${item.key}`,
        message: `♻️ «${siteContentDocTitle(item.key)}» به پیش‌فرض کد برگشت`,
        type: "success",
        cooldownMs: 6000,
      });

      await this.load({ keepKey: item.key });
    } catch (error) {
      const message = errorMessageOf(error);
      this.showFormError(message);
      notificationService.notifyOnce({
        key: `sc-reset-error-${item.key}`,
        message: `⚠️ بازگشت به پیش‌فرض انجام نشد: ${message}`,
        type: "error",
        cooldownMs: 15000,
      });
    } finally {
      this.setSaving(false);
    }
  },

  // ============================================================
  //  آپلود تصویر (نشانی در فیلد می‌نشیند؛ ذخیره هنوز دستی است)
  // ============================================================
  async uploadAsset(input) {
    const file = input && input.files && input.files[0];
    if (!file) return;
    if (!canEditContent()) return;

    const name = input.getAttribute("data-sc-upload");
    if (!name) return;

    this.setUploadStatus(name, "در حال آپلود…");

    try {
      const data = payloadDataOf(await siteContentApi.upload(file));
      const url = String(data.url || "").trim();
      if (!url) throw new Error("سرور نشانی تصویر را برنگرداند");

      const field = this.root.querySelector(`[data-sc-field="${name}"]`);
      if (field) field.value = url;

      const safe = safeAsset(url);
      const preview = this.root.querySelector(`[data-sc-preview="${name}"]`);
      if (preview) {
        if (safe) {
          preview.src = safe;
          preview.hidden = false;
        } else {
          preview.removeAttribute("src");
          preview.hidden = true;
        }
      }

      this.setUploadStatus(
        name,
        "✅ آپلود شد؛ برای اعمال، «ذخیرهٔ این سند» را بزنید.",
      );
    } catch (error) {
      this.setUploadStatus(name, `⚠️ ${errorMessageOf(error)}`);
    } finally {
      input.value = "";
    }
  },

  setUploadStatus(name, text) {
    if (!this.root) return;
    const node = this.root.querySelector(`[data-sc-upload-status="${name}"]`);
    if (!node) return;
    node.textContent = text;
    node.hidden = !text;
  },

  // ============================================================
  //  خطاها و وضعیت ذخیره
  // ============================================================
  showFormError(message) {
    const node = el(ERROR_ID);
    if (!node) {
      notificationService.notifyOnce({
        key: "sc-form-error",
        message: `⚠️ ${message}`,
        type: "error",
        cooldownMs: 15000,
      });
      return;
    }

    node.textContent = message;
    node.hidden = false;
    if (typeof node.scrollIntoView === "function") {
      node.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  },

  clearFormError() {
    const node = el(ERROR_ID);
    if (node) {
      node.textContent = "";
      node.hidden = true;
    }
    if (this.root) {
      this.root.querySelectorAll(".is-invalid").forEach((element) => {
        element.classList.remove("is-invalid");
      });
    }
  },

  // برچسب خوانا برای مسیر فیلد (title، links[0].label، …)
  fieldLabelOf(path) {
    const meta = siteContentDocMeta(this.state.activeKey);
    const head = String(path || "").split(/[.[]/)[0];
    const spec = meta && meta.fields ? meta.fields[head] : null;
    const label = spec ? spec.label : head;
    const rest = String(path || "").slice(head.length);
    return rest ? `${label} ${rest}` : label;
  },

  describeErrors(errors) {
    if (!Array.isArray(errors) || !errors.length) {
      return "مقدار واردشده نامعتبر است";
    }
    const first = errors[0];
    const more = errors.length > 1 ? ` (+${errors.length - 1} خطای دیگر)` : "";
    return `${first.message} — «${this.fieldLabelOf(first.field)}»${more}`;
  },

  markInvalid(errors) {
    if (!this.root || !Array.isArray(errors)) return;
    let focused = false;

    errors.forEach(({ field }) => {
      const node = this.root.querySelector(`[data-sc-path="${field}"]`);
      if (!node) return;

      const wrap = node.closest("[data-sc-wrap]") || node;
      wrap.classList.add("is-invalid");

      if (!focused && typeof node.focus === "function" && !node.disabled) {
        focused = true;
        node.focus();
      }
    });
  },

  setSaving(busy) {
    this.state.saving = Boolean(busy);
    const editor = this.editorNode();
    if (!editor) return;

    editor.classList.toggle("is-busy", this.state.saving);
    const editable = canEditContent();

    editor
      .querySelectorAll('[type="submit"], [data-sc-action="reset"], [data-sc-add]')
      .forEach((node) => {
        node.disabled = this.state.saving || !editable;
      });
  },
};

if (typeof window !== "undefined") {
  window.siteContentManager = siteContentManager;
}

export default siteContentManager;
