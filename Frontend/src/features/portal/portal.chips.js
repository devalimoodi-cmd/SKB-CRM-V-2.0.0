// ============================================================
// features/portal/portal.chips.js
// ✅ موج ۱۴.۹ — «چیپ‌های انتخاب چندگانه» فرم هفتگی
// ------------------------------------------------------------
//  چرا؟ پنج گروه شناسهٔ هفتگی (بیماری/واکسن/دارو/خوراک/پیشنهاد) با
//  چک‌باکس‌های ساده و بدون جست‌وجو رندر می‌شدند؛ در موبایل یک ستون
//  بلند و گم‌کننده بود.
//  حالا: جست‌وجوی زنده + چیپ‌های لمس‌پذیر + شمارندهٔ انتخاب + «همه/هیچ».
//
//  🔒 قواعد:
//   ۱) قرارداد خواندن فرم **تغییر نکرده**: ریشهٔ چیپ‌ها
//      `data-farm-multi="<key>"` و هر گزینه `input[data-farm-multi-value]`
//      است؛ همان چیزی که `portal.farm.readers.js` می‌خواند.
//   ۲) هر متن از `escapeHtml` می‌گذرد (نام بیماری/دارو از DB می‌آید).
//   ۳) خالص و بدون DOM ⇒ در Node تست می‌شود (portal-weekly-form-test).
// ============================================================
import { escapeHtml } from "../../core/utils/string.utils.js";
import { faNumber } from "./portal.renderer.js";

// شمارندهٔ «۲ انتخاب» (خالی ⇒ «بدون انتخاب»)
export const chipCountLabel = (count = 0) => {
  const value = Number(count) || 0;
  if (value <= 0) return "بدون انتخاب";
  return `${faNumber(value)} انتخاب`;
};

// ============================================================
// رندر یک انتخاب‌گر چیپی
// ------------------------------------------------------------
//  items : [{ id, name }]   (از dictionaries سرور)
//  chosen: ["3", "7"]        (مقادیر پیش‌پر/ویرایش)
// ============================================================
export const renderChipPicker = ({
  key = "",
  label = "",
  items = [],
  chosen = [],
  hint = "",
} = {}) => {
  const fieldKey = String(key || "").trim();
  const rows = Array.isArray(items) ? items.filter(Boolean) : [];
  const picked = new Set(
    (Array.isArray(chosen) ? chosen : []).map((value) => String(value)),
  );

  if (!rows.length) {
    return `<p class="portal-farm__help">
      <i class="fas fa-circle-info" aria-hidden="true"></i>
      گزینه‌ای برای «${escapeHtml(label || fieldKey)}» تعریف نشده است.
    </p>`;
  }

  const chips = rows
    .map((item) => {
      const value = String(item.id);
      const name = String(item.name ?? value);
      const checked = picked.has(value);
      return `<label class="portal-chip${checked ? " is-selected" : ""}"
          data-chip-item data-chip-name="${escapeHtml(name.toLowerCase())}">
        <input type="checkbox" data-farm-multi-value="${escapeHtml(value)}"${
          checked ? " checked" : ""
        } />
        <span class="portal-chip__label">${escapeHtml(name)}</span>
        <i class="fas fa-check portal-chip__tick" aria-hidden="true"></i>
      </label>`;
    })
    .join("");

  return `<div class="portal-chips" data-farm-multi="${escapeHtml(fieldKey)}"
      data-chip-picker="${escapeHtml(fieldKey)}">
    <div class="portal-chips__head">
      <span class="portal-chips__count" data-chip-count>${escapeHtml(
        chipCountLabel(picked.size),
      )}</span>
      <div class="portal-chips__tools">
        <button type="button" class="portal-chips__tool" data-chip-all>
          <i class="fas fa-check-double" aria-hidden="true"></i> همه
        </button>
        <button type="button" class="portal-chips__tool" data-chip-none>
          <i class="fas fa-eraser" aria-hidden="true"></i> هیچ
        </button>
      </div>
    </div>

    <div class="portal-chips__search">
      <i class="fas fa-magnifying-glass" aria-hidden="true"></i>
      <input type="search" data-chip-search autocomplete="off"
        placeholder="جست‌وجوی ${escapeHtml(label || "گزینه")}…"
        aria-label="جست‌وجو در ${escapeHtml(label || fieldKey)}" />
    </div>

    <div class="portal-chips__grid">${chips}</div>

    <p class="portal-chips__empty" data-chip-empty hidden>
      <i class="fas fa-circle-question" aria-hidden="true"></i>
      موردی با این نام پیدا نشد.
    </p>

    ${
      hint
        ? `<small class="portal-farm__help">${escapeHtml(hint)}</small>`
        : ""
    }
  </div>`;
};
