// ============================================================
// features/portal/portal.flow.renderer.js
// ✅ موج ۱۴.۸ — قطعات رندر ویزارد (خالص، بدون DOM/بدون API)
// ------------------------------------------------------------
//  سه قطعه:
//   ۱) استپر مراحل (آیکون + شماره + وضعیت انجام‌شده)
//   ۲) چیپ‌های انتخاب سالن (مرحلهٔ گله)
//   ۳) نوار دکمه‌ها + کارت پایان
//  🔒 همهٔ متن‌ها از `escapeHtml` می‌گذرند و هیچ کلاس تازه‌ای بدون
//     استایل در portal.inline.css نمی‌ماند.
// ============================================================
import { escapeHtml } from "../../core/utils/string.utils.js";
import { faNumber } from "./portal.renderer.js";
import {
  FLOW_STEPS,
  flowHallOptions,
  flowProgress,
  flowStepAt,
} from "./portal.flow.js";

// ============================================================
// ۱) استپر مراحل
// ============================================================
export const renderFlowStepper = (index = 0, { done = [] } = {}) => {
  const progress = flowProgress(index);
  const doneSet = new Set(Array.isArray(done) ? done : []);

  const items = FLOW_STEPS.map((step, i) => {
    const state =
      i === progress.index
        ? "is-active"
        : doneSet.has(step.key)
          ? "is-done"
          : "";
    return `<li class="portal-flow__step${state ? " " + state : ""}"${
      i === progress.index ? ' aria-current="step"' : ""
    }>
      <span class="portal-flow__dot" aria-hidden="true">
        ${
          doneSet.has(step.key) && i !== progress.index
            ? '<i class="fas fa-check"></i>'
            : `<i class="fas ${escapeHtml(step.icon)}"></i>`
        }
      </span>
      <span class="portal-flow__label">${escapeHtml(step.short || step.title)}</span>
    </li>`;
  }).join("");

  const percent = Math.round(progress.step * 100);

  return `<div class="portal-flow__head">
    <div class="portal-flow__meta">
      <strong><i class="fas fa-diagram-project" aria-hidden="true"></i> ثبت مرحله‌ای</strong>
      <span>مرحلهٔ ${escapeHtml(faNumber(progress.index + 1))} از ${escapeHtml(
        faNumber(progress.total),
      )}</span>
    </div>
    <ol class="portal-flow__steps" aria-label="مراحل ثبت">${items}</ol>
    <div class="portal-flow__bar" role="progressbar" aria-valuemin="0"
         aria-valuemax="100" aria-valuenow="${percent}">
      <span style="width:${percent}%"></span>
    </div>
  </div>`;
};

// ============================================================
// ۲) چیپ‌های سالن (مرحلهٔ گله)
// ============================================================
export const renderFlowHallChips = (context = {}, { selected = null } = {}) => {
  const halls = flowHallOptions(context);
  if (!halls.length) return "";

  const activeId = Number(selected || (context && context.hall_id) || 0);

  return `<div class="portal-flow__halls" role="group" aria-label="انتخاب سالن">
    <span class="portal-flow__halls-label">
      <i class="fas fa-door-open" aria-hidden="true"></i> سالن را انتخاب کنید
    </span>
    <div class="portal-flow__halls-row">
      ${halls
        .map(
          (hall) => `<button type="button"
            class="portal-flow__hall${hall.id === activeId ? " is-active" : ""}"
            data-flow-hall="${escapeHtml(hall.id)}"
            aria-pressed="${hall.id === activeId ? "true" : "false"}">
            ${escapeHtml(hall.name)}
          </button>`,
        )
        .join("")}
    </div>
  </div>`;
};

// ============================================================
// ۳) نوار دکمه‌ها
// ------------------------------------------------------------
//  «ثبت و ادامه/پایان» همان `data-farm-submit` است تا منطق ارسال موجود
//  استفاده شود؛ دکمه‌های بازگشت/بعداً فقط پیمایش‌اند و درخواستی نمی‌فرستند.
// ============================================================
export const renderFlowFooter = ({
  index = 0,
  busy = false,
  canAdvance = true,
  missing = [],
} = {}) => {
  const progress = flowProgress(index);
  const step = flowStepAt(progress.index);
  const isLast = progress.index === progress.total - 1;

  const backBtn =
    progress.index > 0
      ? `<button type="button" class="portal-btn portal-btn--sm portal-action portal-action--view" data-flow-back>
           <i class="fas fa-arrow-right" aria-hidden="true"></i>
           <span class="portal-action__label">مرحلهٔ قبل</span>
         </button>`
      : "";
  const skipBtn =
    step && step.optional
      ? `<button type="button" class="portal-btn portal-btn--sm portal-action portal-action--view" data-flow-skip>
           <i class="fas fa-forward" aria-hidden="true"></i>
           <span class="portal-action__label">${
             isLast ? "بعداً (پایان)" : "بعداً"
           }</span>
         </button>`
      : "";
  const nextLabel = isLast ? "پایان" : "ثبت و ادامه";

  return `<div class="portal-flow__actions">
    <button type="button" class="btn btn-primary${busy ? " is-busy" : ""}"
            data-farm-submit${busy ? " disabled" : ""}>
      <i class="fas ${isLast ? "fa-flag-checkered" : "fa-arrow-left"}" aria-hidden="true"></i>
      ${escapeHtml(nextLabel)}
    </button>
    ${backBtn}
    ${skipBtn}
  </div>
  ${
    canAdvance
      ? ""
      : `<p class="portal-flow__missing">
           <i class="fas fa-circle-info" aria-hidden="true"></i>
           برای ادامه این موارد لازم است: ${escapeHtml(missing.join("، "))}
         </p>`
  }`;
};

// ============================================================
// ۴) کارت پایان ویزارد
// ============================================================
export const renderFlowSummary = ({
  message = "",
  context = {},
  busy = false,
} = {}) => {
  const halls = flowHallOptions(context);
  return `<div class="portal-flow__done" role="status">
    <div class="portal-flow__done-head">
      <i class="fas fa-circle-check" aria-hidden="true"></i>
      <strong>${escapeHtml(message)}</strong>
    </div>
    ${
      halls.length
        ? `<div class="portal-flow__done-halls">
             ${halls
               .map(
                 (hall) =>
                   `<span class="portal-flow__done-hall">${escapeHtml(hall.name)}</span>`,
               )
               .join("")}
           </div>`
        : ""
    }
    <button type="button" class="btn btn-primary" data-flow-close${
      busy ? " disabled" : ""
    }>
      <i class="fas fa-check" aria-hidden="true"></i>
      پایان و بازگشت به فهرست
    </button>
  </div>`;
};

