// ============================================================
// features/portal/portal.datepicker.js
// تقویم شمسی سراسری پورتال مشتری
// ------------------------------------------------------------
//  • نمایش به کاربر: «YYYY/MM/DD» شمسی
//  • ارسال به سرور: ISO میلادی (همان قرارداد همهٔ APIها)
//  • fail-soft: اگر jQuery یا persian-datepicker لود نشده باشد،
//    input متنی باقی می‌ماند و تبدیل در زمان خواندن انجام می‌شود.
// ============================================================
import {
  convertGregorianToPersian,
  convertPersianToGregorian,
} from "../../core/utils/date.utils.js";

const ISO_PATTERN = /^(\d{4})-(\d{2})-(\d{2})/;

export const isIsoDate = (value) => ISO_PATTERN.test(String(value || "").trim());

// ISO ⇒ نمایش شمسی؛ ورودی شمسی/خالی دست‌نخورده می‌ماند
export const portalDateDisplay = (value) => {
  const raw = String(value === null || value === undefined ? "" : value).trim();
  if (!raw) return "";
  if (!isIsoDate(raw)) return raw;
  return convertGregorianToPersian(raw) || raw.slice(0, 10);
};

// مقدار قابل ارسال: اولویت با data-date-iso، بعد تبدیل متن شمسی
export const readPortalDate = (input) => {
  if (!input) return "";
  const stored = String(input.getAttribute("data-date-iso") || "").trim();
  if (isIsoDate(stored)) return stored.slice(0, 10);
  const typed = String(input.value || "").trim();
  if (!typed) return "";
  if (isIsoDate(typed)) return typed.slice(0, 10);
  return convertPersianToGregorian(typed) || typed;
};

const syncIso = (input) => {
  const typed = String(input.value || "").trim();
  const iso = isIsoDate(typed)
    ? typed.slice(0, 10)
    : convertPersianToGregorian(typed);
  if (iso) input.setAttribute("data-date-iso", iso);
  return iso;
};

const hasPicker = () =>
  typeof window !== "undefined" &&
  window.$ &&
  window.$.fn &&
  typeof window.$.fn.persianDatepicker !== "undefined";

const initOne = (input) => {
  if (!input || input.dataset.portalDateReady === "1") return false;

  // مقدار اولیه: اگر ISO بود، نمایش شمسی و نگه‌داشتن ISO
  const raw = String(input.value || "").trim();
  const stored = String(input.getAttribute("data-date-iso") || "").trim();
  if (isIsoDate(raw) || isIsoDate(stored)) {
    const iso = isIsoDate(stored) ? stored.slice(0, 10) : raw.slice(0, 10);
    input.setAttribute("data-date-iso", iso);
    input.value = portalDateDisplay(iso);
  } else if (raw) {
    syncIso(input);
  }

  input.setAttribute("placeholder", input.getAttribute("placeholder") || "۱۴۰۴/۰۱/۰۱");
  input.setAttribute("inputmode", "numeric");
  input.setAttribute("autocomplete", "off");

  const onChanged = () => syncIso(input);
  input.addEventListener("change", onChanged);
  input.addEventListener("blur", onChanged);

  if (hasPicker()) {
    try {
      window.$(input).persianDatepicker({
        format: "YYYY/MM/DD",
        autoClose: true,
        initialValue: false,
        observer: true,
        onSelect: () => syncIso(input),
      });
    } catch {
      /* fail-soft: input متنی می‌ماند */
    }
  }

  input.dataset.portalDateReady = "1";
  return true;
};

// ریشه می‌تواند document یا یک گرهٔ تازه‌رندرشده باشد
export const initPortalDatepickers = (root = null) => {
  if (typeof document === "undefined") return 0;

  // ✅ ۱۴.۲۲ — دکمهٔ «بستن» داخل تقویم (بدون تغییر کتابخانه)
  if (!document.__portalDateCloseBound) {
    document.__portalDateCloseBound = true;

    document.addEventListener("focusin", (event) => {
      const input =
        event.target && event.target.closest
          ? event.target.closest("input[data-portal-date]")
          : null;
      if (!input) return;
      input.setAttribute("data-portal-date-open", "1");
      if (typeof window !== "undefined" && window.setTimeout) {
        window.setTimeout(() => {
          document.querySelectorAll(".datepicker-plot-area").forEach((area) => {
            if (!area || area.querySelector("[data-portal-date-close]")) return;
            if (area.offsetParent === null && area.style.display === "none") return;
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "portal-date-close";
            btn.setAttribute("data-portal-date-close", "");
            btn.setAttribute("aria-label", "بستن تقویم");
            btn.textContent = "× بستن تقویم";
            area.appendChild(btn);
          });
        }, 0);
      }
    });

    document.addEventListener("click", (event) => {
      if (!event.target.closest || !event.target.closest("[data-portal-date-close]")) {
        return;
      }
      const area = event.target.closest(".datepicker-plot-area");
      const input = document.querySelector('input[data-portal-date][data-portal-date-open="1"]');
      if (input && typeof window !== "undefined" && window.$) {
        try {
          window.$(input).persianDatepicker("hide");
        } catch {
          /* fail-soft */
        }
        input.blur();
        input.removeAttribute("data-portal-date-open");
      }
      if (area) area.style.display = "none";
    });
  }

  const scope = root && typeof root.querySelectorAll === "function" ? root : document;
  const nodes = Array.from(scope.querySelectorAll("input[data-portal-date]"));
  if (scope.matches && scope.matches("input[data-portal-date]")) nodes.unshift(scope);
  return nodes.reduce((count, input) => count + (initOne(input) ? 1 : 0), 0);
};
