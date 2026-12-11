// ============================================================
// features/portal/portal.farm.readers.js
// ✅ بازبینی UI — «خواندن مقادیر فرم درون‌خطی» (از portal.farm.js جدا شد)
// ------------------------------------------------------------
//  چرا جدا شد؟
//   portal.farm.js به ۱۴۱۷ خط رسیده بود و چهار خوانندهٔ فرم (فیلدهای
//   ساده، پنج گروه شناسهٔ هفتگی، سالن‌های اضافی، ردیف‌های تجهیزات)
//   هیچ وابستگی‌ای به بقیهٔ چرخهٔ فرم ندارند: فقط DOM پنل را می‌خوانند.
//
//  🔒 قواعد (همان قواعد portal.farm.js):
//   ۱) مقدارها فقط از فیلدهای همان پنل خوانده می‌شوند (بدون <form>).
//   ۲) سقف تعداد آیتم‌ها همان FARM_MAX_* قواعد مشترک است (یک منبع).
//   ۳) تاریخ‌ها با همان datepicker مشترک خوانده می‌شوند (readPortalDate).
// ============================================================
import {
  FARM_MAX_ID_LIST_ITEMS,
  FARM_MAX_LIST_ITEMS,
  farmFieldId,
} from "./portal.farm.rules.js";
import { readPortalDate } from "./portal.datepicker.js";

// متدها با Object.assign روی portalFarmMixin سوار می‌شوند
export const portalFarmReadersMixin = {
  // ===== خواندن مقدار فرم (بدون <form>) =====
  readFarmInputs() {
    const input = {};

    // ✅ ۱۴.۸ — در ویزارد فقط فیلدهای مرحلهٔ جاری خوانده می‌شوند
    this.activeFarmSpec().forEach((field) => {
      if (field.type === "multi") {
        input[field.key] = this.readFarmMulti(field.key);
        return;
      }
      if (field.type === "hall_multi") {
        input[field.key] = this.readFarmExtraHalls();
        return;
      }
      if (field.type === "items") {
        input[field.key] = this.readFarmItems();
        return;
      }
      if (field.type === "radio") {
        const body = this.el("portalFarmBody");
        const checked = body
          ? body.querySelector(`[data-farm-radio="${field.key}"] input:checked`)
          : null;
        input[field.key] = checked ? checked.value : "";
        return;
      }

      const node = this.el(farmFieldId(field.key));
      if (!node) return;
      if (field.type === "check") {
        input[field.key] = Boolean(node.checked);
        return;
      }
      if (field.type === "date") {
        input[field.key] = readPortalDate(node);
        return;
      }
      input[field.key] = node.value;
    });

    return input;
  },

  // پنج گروه شناسهٔ هفتگی
  readFarmMulti(key) {
    const body = this.el("portalFarmBody");
    if (!body) return [];
    return [...body.querySelectorAll(`[data-farm-multi="${key}"] input:checked`)]
      .map((node) => node.getAttribute("data-farm-multi-value"))
      .slice(0, FARM_MAX_ID_LIST_ITEMS);
  },

  // سالن‌های اضافی جوجه‌ریزی (هر سالن + تعداد جوجه)
  readFarmExtraHalls() {
    const body = this.el("portalFarmBody");
    if (!body) return [];
    return [...body.querySelectorAll("[data-farm-extra-hall]")]
      .filter((node) => node.checked)
      .map((node) => {
        const hallId = node.getAttribute("data-farm-extra-hall");
        const count = body.querySelector(
          `[data-farm-extra-count="${hallId}"]`,
        );
        return {
          hall_id: hallId,
          total_chicks_count: count ? count.value : "",
        };
      })
      .slice(0, FARM_MAX_LIST_ITEMS);
  },

  // ردیف‌های تجهیزات (هم‌ترتیب کلیدها با farmItemsOf برای مقایسه)
  readFarmItems() {
    const body = this.el("portalFarmBody");
    if (!body) return [];

    return [...body.querySelectorAll("[data-farm-items] [data-farm-item-row]")].map(
      (row) => {
        const read = (key) => {
          const node = row.querySelector(`[data-farm-item-field="${key}"]`);
          return node ? String(node.value || "").trim() : "";
        };
        return {
          category: read("category"),
          type_id: read("type_id"),
          quantity: read("quantity"),
          spec: read("spec"),
          size: read("size"),
          capacity: read("capacity"),
        };
      },
    );
  },
};
