// ============================================================
// features/portal/portal.views.report.parts.js
// ✅ بازبینی UI — سازنده‌های خالص نمای «پایان دوره» و «گزارش نهایی»
// ------------------------------------------------------------
//  چرا جدا شد؟
//   این بخش از portal.views.js بزرگ‌ترین بلوک «فقط-رندر» بود:
//   کارت شاخص‌ها، کارت پایان دوره، ریز سالن‌ها، مقایسهٔ سیستمی/ثبتی،
//   انتخابگر دوره و خط سری SVG. هیچ‌کدام به `this`/DOM/API نیاز
//   ندارند ⇒ مستقل قابل تست و تغییرند.
//
//  🔒 قواعد:
//   ۱) هیچ برچسب یا یکای شاخصی اینجا سخت‌کد نمی‌شود؛ همه از
//      `meta.metrics` / `meta.hall_metrics` پاسخ سرور می‌آید.
//   ۲) برچسب فیلدهای «پایان دوره» که در portal.payload.js نیستند،
//      تنها منبعشان REPORT_FIELD_LABELS همین فایل است (بدون فهرست دوم).
//   ۳) هر متن/شناسه از `escapeHtml` می‌گذرد (داده از DB می‌آید).
//   ۴) هیچ `<form>`/`<input type="submit">` ساخته نمی‌شود؛ دکمه‌ها
//      `type="button"` و وصل به همان رویدادهای موجودند.
// ============================================================
import { escapeHtml } from "../../core/utils/string.utils.js";
import { formatFcrFa } from "./portal.renderer.js";
import { dateOf, labelFor, num } from "./portal.views.parts.js";

// متن یک شاخص با توجه به meta سرور (int / fcr / digits)
const metricText = (metric, value) => {
  if (value === null || value === undefined || value === "") return "—";
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return escapeHtml(value);
  if (metric && metric.kind === "int") return num(Math.round(parsed));
  if (metric && /(^|_)fcr$/.test(String(metric.key || ""))) {
    return formatFcrFa(parsed);
  }
  const digits =
    metric && Number.isInteger(metric.digits) ? metric.digits : 2;
  return num(Number(parsed.toFixed(digits)));
};

// کارت‌های شاخص (KPI) — مشترک بین «پایان دوره» و «گزارش نهایی»
export const kpiGrid = (metrics = [], source = {}, tag = "completion") =>
  `<div class="portal-views__kpi-grid" data-view-kpi-grid="${escapeHtml(tag)}">${(
    Array.isArray(metrics) ? metrics : []
  )
    .filter((metric) => metric && metric.key)
    .map(
      (metric) => `<div class="portal-kpi" data-view-kpi="${escapeHtml(metric.key)}">
        <span class="portal-kpi__label">${escapeHtml(metric.label)}</span>
        <span class="portal-kpi__value">${metricText(
          metric,
          source ? source[metric.key] : null,
        )}</span>
        ${
          metric.unit
            ? `<span class="portal-kpi__unit">${escapeHtml(metric.unit)}</span>`
            : ""
        }
      </div>`,
    )
    .join("")}</div>`;

export const completionCard = (item, metrics, canReport) => {
  const date = dateOf(item.completion_date) || "بدون تاریخ";
  const typeLabel = String(item.completion_type_label || "").trim();
  const confirmed = item.confirmed_by_customer
    ? "تأییدشده توسط شما"
    : "تأیید شما ثبت نشده";
  return `<div class="portal-views__card" data-view-completion="${escapeHtml(item.id)}">
    <div class="portal-views__card-head">
      <i class="fas fa-flag-checkered" aria-hidden="true"></i>
      <span>دورهٔ ${escapeHtml(date)}</span>
    </div>
    <div class="portal-views__meta">
      ${typeLabel ? `<span class="portal-chip">${escapeHtml(typeLabel)}</span>` : ""}
      <span class="portal-chip">${escapeHtml(confirmed)}</span>
      <span>شمارهٔ گله: <strong>${escapeHtml(item.flock_id ?? "—")}</strong></span>
    </div>
    ${kpiGrid(metrics, item, "completion")}
    ${
      canReport
        ? `<div class="portal-views__note">
             <button type="button" class="portal-btn" data-view-completion-report="${escapeHtml(
               item.id,
             )}">
               <i class="fas fa-file-lines" aria-hidden="true"></i>
               گزارش نهایی این دوره
             </button>
           </div>`
        : `<p class="portal-views__note">
             <i class="fas fa-lock" aria-hidden="true"></i>
             گزارش تفصیلی این دوره برای حساب شما بسته است.
           </p>`
    }
  </div>`;
};

// برچسب فیلدهای پایان دوره که در مشخصات فرم‌های ۱۳.۱۶ نیستند
//  ⚠️ تنها منبع همین فایل است (هیچ فهرست دومی در views ساخته نمی‌شود).
const REPORT_FIELD_LABELS = {
  completion_date: "تاریخ ثبت پایان دوره",
  completion_type: "نوع پایان دوره",
  slaughter_date: "تاریخ کشتار",
  slaughter_end_date: "پایان کشتار",
  slaughter_age_days: "سن کشتار (روز)",
  slaughter_age_end_days: "سن پایان کشتار (روز)",
  slaughter_age_method: "مبنای سن کشتار",
  slaughterhouse_name: "کشتارگاه",
  transport_mortality: "تلفات حمل",
  total_sent: "کل ارسال به کشتار",
  total_live_weight: "وزن زندهٔ کل (کیلوگرم)",
  avg_live_weight: "میانگین وزن زنده (کیلوگرم)",
  final_week_number: "آخرین هفتهٔ ثبت‌شده",
  feed_basis: "مبنای خوراک",
  flock_id: "شمارهٔ گله",
};

const reportLabel = (key) => REPORT_FIELD_LABELS[key] || labelFor(key);

const FEED_BASIS_LABELS = {
  system: "داده‌های سیستمی (هفته‌های ثبت‌شده)",
  declared: "اطلاعات اعلامی مرغدار",
};

// ردیف‌های «اطلاعات کشتار/دوره» — فقط مقدارهای موجود
export const reportMetaRows = (completion) => {
  const keys = [
    "completion_date",
    "completion_type",
    "slaughter_date",
    "slaughter_age_days",
    "slaughter_age_end_days",
    "slaughter_age_method",
    "slaughterhouse_name",
    "transport_mortality",
    "total_sent",
    "total_live_weight",
    "avg_live_weight",
    "final_week_number",
    "feed_basis",
  ];
  return keys
    .map((key) => {
      let raw = completion ? completion[key] : null;
      if (key === "completion_type") raw = completion && completion.completion_type_label;
      if (key === "feed_basis") raw = FEED_BASIS_LABELS[raw] || raw;
      return [key, raw];
    })
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .map(
      ([key, value]) => `<tr>
        <th scope="row">${escapeHtml(reportLabel(key))}</th>
        <td>${escapeHtml(typeof value === "number" ? num(value) : value)}</td>
      </tr>`,
    )
    .join("");
};

// محدودهٔ عددی یک سری (برای مقیاس نمودار)
export const seriesRange = (values) => {
  const numbers = (Array.isArray(values) ? values : [])
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value));
  if (!numbers.length) return null;
  return { min: Math.min(...numbers), max: Math.max(...numbers) };
};

// خط سری روی SVG (بدون کتابخانه؛ اعداد فقط از پاسخ سرور)
export const seriesPoints = (values, { width, height, pad, min, max }) => {
  const rows = Array.isArray(values) ? values : [];
  const span = max - min > 0 ? max - min : 1;
  const usable = height - pad * 2;
  const points = [];
  rows.forEach((value, index) => {
    if (value === null || value === undefined) return;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return;
    const x =
      rows.length > 1
        ? pad + (index / (rows.length - 1)) * (width - pad * 2)
        : width / 2;
    const y = height - pad - ((parsed - min) / span) * usable;
    points.push(`${Math.round(x)},${Math.round(y)}`);
  });
  return points.join(" ");
};

// ریز سالن‌ها — هر ستون برچسبش از سرور (meta.hall_metrics) می‌آید
export const hallsTable = (halls, hallMetrics) => {
  const rows = Array.isArray(halls) ? halls : [];
  if (!rows.length) {
    return `<div class="portal-views__empty">
      <i class="fas fa-circle-info" aria-hidden="true"></i>
      ریز سالن‌ها برای این دوره ثبت نشده است.
    </div>`;
  }
  const metrics = (Array.isArray(hallMetrics) ? hallMetrics : []).filter(
    (metric) => metric && metric.key,
  );
  return `<div class="portal-views__table-wrap">
    <table class="portal-table" data-view-report-halls>
      <thead><tr>
        <th>سالن</th>
        ${metrics
          .map(
            (metric) =>
              `<th>${escapeHtml(metric.label)}${
                metric.unit ? ` (${escapeHtml(metric.unit)})` : ""
              }</th>`,
          )
          .join("")}
      </tr></thead>
      <tbody>${rows
        .map(
          (hall) => `<tr>
            <td>${escapeHtml(hall.hall_name || `سالن ${hall.hall_id ?? ""}`)}</td>
            ${metrics
              .map((metric) => `<td>${metricText(metric, hall[metric.key])}</td>`)
              .join("")}
          </tr>`,
        )
        .join("")}</tbody>
    </table>
  </div>`;
};

// جمع دارو/واکسن — فقط نام و تعداد (شناسه‌ای نمایش داده نمی‌شود)
export const usageChips = (rows, emptyText) => {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) {
    return `<span class="portal-views__note">${escapeHtml(emptyText)}</span>`;
  }
  return `<div class="portal-views__meta">${list
    .map(
      (item) =>
        `<span class="portal-chip">${escapeHtml(item.name)} × ${escapeHtml(item.count)}</span>`,
    )
    .join("")}</div>`;
};

// ردیف مقایسهٔ «محاسبهٔ سیستمی» با «عدد ثبت‌شده»
export const compareRow = (label, computed, stored, digits = 2) => {
  const text = (value) =>
    value === null || value === undefined || value === ""
      ? "—"
      : label.includes("ضریب تبدیل")
        ? formatFcrFa(value)
        : num(Number(Number(value).toFixed(digits)));
  return `<tr>
    <th scope="row">${escapeHtml(label)}</th>
    <td>${text(computed)}</td>
    <td>${text(stored)}</td>
  </tr>`;
};

export const reportSelect = (items, selectedId) => {
  const rows = Array.isArray(items) ? items : [];
  if (!rows.length) return "";
  const options = rows
    .map((item) => {
      const label = `${dateOf(item.completion_date) || "بدون تاریخ"}${
        item.completion_type_label ? ` — ${item.completion_type_label}` : ""
      }`;
      const selected = String(item.id) === String(selectedId) ? " selected" : "";
      return `<option value="${escapeHtml(item.id)}"${selected}>${escapeHtml(label)}</option>`;
    })
    .join("");
  return `<div class="portal-views__toolbar">
    <div class="portal-views__field">
      <label for="portalFinalSelect">دوره</label>
      <select id="portalFinalSelect" data-view-report-select>${options}</select>
    </div>
  </div>`;
};

// پیام خطای قابل‌نمایش برای نمای‌ها (بدون متن خام HTTP)
export const viewErrorMessage = (error) => {
  const message = String((error && error.message) || "").trim();
  if (!message || /^HTTP error/i.test(message)) {
    return "ارتباط با سرور برقرار نشد. لطفاً دوباره تلاش کنید.";
  }
  return message;
};
