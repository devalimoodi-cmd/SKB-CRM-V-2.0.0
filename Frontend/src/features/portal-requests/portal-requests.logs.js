// ============================================================
// features/portal-requests/portal-requests.logs.js
// «لاگ ثبت مشتریان» در پنل کارکنان — موج ۱۴.۲
// ------------------------------------------------------------
//  چرا این فایل؟
//   از ۱۴.۲ نوشتن‌های پورتال **بی‌درنگ** اعمال می‌شوند و صف تأیید
//   خالی می‌ماند. کارشناس/مدیر باید ببیند «چه کسی، کِی، برای کدام
//   مشتری/گله/سالن/هفته چه ثبت کرده است» — همان ردیف‌های
//   portal_requests با auto_applied.
//
//  🔒 قواعد:
//   ۱) فقط خواندن؛ هیچ دکمهٔ تأیید/رد این‌جا نیست (صف قدیمی جدا مانده).
//   ۲) هر متن از سرور با escapeHtml پاک می‌شود (نام واحد/سالن ورودی آزاد
//      مشتری است ⇒ ریسک XSS).
//   ۳) کلید مجوز `portal.requests.logs` است؛ سرور هم مستقل می‌سنجد.
//   ۴) هیچ شناسهٔ مشتری دستی ساخته نمی‌شود؛ جست‌وجو متن است و صفحه‌بندی
//      از پاسخ سرور می‌آید.
// ============================================================
import { escapeHtml } from "../../core/utils/string.utils.js";
import { jalaliDate } from "../portal/portal.renderer.js";
import { portalRequestsApi } from "./portal-requests.api.js";
import { REQUEST_TYPE_LABELS } from "./portal-requests.renderer.js";

const LOGS_BODY_ID = "portalLogsBody";
const LOGS_COUNT_ID = "portalLogsCount";
const FILTER_IDS = {
  search: "plogSearchInput",
  type: "plogTypeFilter",
  auto: "plogAutoFilter",
  from: "plogFromInput",
  to: "plogToInput",
  refresh: "plogRefreshBtn",
};

const el = (id) =>
  typeof document === "undefined" ? null : document.getElementById(id);

// 🔒 هر مقدار پیش از escape به رشتهٔ امن تبدیل می‌شود (null ⇒ "")
//  ⚠️ escapeHtml در این پروژه برای undefined خطا می‌دهد؛ فیلدهای
//  اختیاری (زمان/نام/خلاصه) می‌توانند null باشند.
const safe = (value) =>
  value === null || value === undefined ? "" : String(value);

const payloadDataOf = (payload) => (payload && payload.data ? payload.data : {});

const errorMessageOf = (error) =>
  (error && (error.message || (error.data && error.data.message))) ||
  "خطای نامشخص";

// برچسب نوع ثبت: خودکار (بی‌درنگ) یا مسیر قدیمی صف
const modeLabel = (item = {}) =>
  item.auto_applied ? "ثبت خودکار" : "تأیید کارشناس";

// زمینهٔ ردیف: گله/سالن/واحد/هفته (نام‌ها را سرور داده است)
const contextText = (context = {}) => {
  const groups = [
    ["گله", context.flocks],
    ["واحد", context.units],
    ["سالن", context.halls],
    ["دوره", context.placements],
    ["هفته", context.weeklies],
  ];
  return groups
    .filter(([, list]) => Array.isArray(list) && list.length)
    .map(([label, list]) => `${label}: ${list.join("، ")}`)
    .join(" · ");
};

const customerText = (customer = null) => {
  if (!customer) return "—";
  const name = customer.full_name || customer.farm_name || "بدون نام";
  const code = customer.customer_code ? ` (${customer.customer_code})` : "";
  return `${name}${code}`;
};

const rowHtml = (item = {}, index = 0) => {
  const type = REQUEST_TYPE_LABELS[item.type] || item.type || "—";
  const ctx = contextText(item.context || {});
  const summary = item.result_summary || item.note || "";
  return `<tr>
    <td>${escapeHtml(safe(index + 1))}</td>
    <td>${escapeHtml(safe(customerText(item.customer)))}</td>
    <td>${ctx ? escapeHtml(ctx) : "—"}</td>
    <td>${escapeHtml(safe(type))}</td>
    <td>${summary ? escapeHtml(safe(summary)) : "—"}</td>
    <td>${escapeHtml(safe(jalaliDate(item.created_at)))}</td>
    <td>${escapeHtml(safe(modeLabel(item)))}</td>
  </tr>`;
};

export const renderLogs = ({ items = [], pagination = {} } = {}) => {
  const rows = Array.isArray(items) ? items : [];
  const page = Number(pagination.page) || 1;
  const pages = Math.max(1, Number(pagination.pages) || 1);
  const total = Number(pagination.total) || rows.length;

  if (!rows.length) {
    return `<div class="prq-empty">
      <i class="fas fa-inbox"></i>
      <p>هنوز ثبتی از مشتریان در این بازه وجود ندارد.</p>
    </div>`;
  }

  return `
    <div class="prq-table-wrap">
      <table class="prq-table">
        <thead>
          <tr>
            <th>#</th>
            <th>مشتری</th>
            <th>گله/سالن/هفته</th>
            <th>نوع ثبت</th>
            <th>خلاصهٔ نتیجه</th>
            <th>زمان ثبت</th>
            <th>مسیر</th>
          </tr>
        </thead>
        <tbody>${rows.map((item, index) => rowHtml(item, index)).join("")}</tbody>
      </table>
    </div>
    <div class="prq-pager">
      <span>${escapeHtml(safe(total))} ثبت · صفحهٔ ${escapeHtml(safe(page))} از ${escapeHtml(safe(pages))}</span>
      <div>
        <button type="button" class="prq-btn" data-plog-page="${Math.max(1, page - 1)}" ${
          page <= 1 ? "disabled" : ""
        }>قبلی</button>
        <button type="button" class="prq-btn" data-plog-page="${Math.min(pages, page + 1)}" ${
          page >= pages ? "disabled" : ""
        }>بعدی</button>
      </div>
    </div>`;
};


// ============================================
// مدیر لاگ: بارگذاری/فیلتر/صفحه‌بندی (بدون هیچ نوشتنی)
// ============================================
export const portalLogsManager = {
  state: {
    items: [],
    pagination: {},
    page: 1,
    search: "",
    type: "",
    auto: "",
    from: "",
    to: "",
    loading: false,
    bound: false,
    denied: false,
  },

  // آیا کاربر مجوز دیدن لاگ را دارد؟ (سرور هم مستقل ۴۰۳ می‌دهد)
  canView() {
    try {
      const { permissionService } = this.services || {};
      if (!permissionService) return true;
      if (permissionService.hasData && !permissionService.hasData()) return true;
      return Boolean(permissionService.can("portal.requests.logs"));
    } catch {
      return true; // fail-open: سرور مانع می‌شود
    }
  },

  async init(services = {}) {
    this.services = services || {};
    const body = el(LOGS_BODY_ID);
    if (!body) return undefined;

    // ✅ گیت نمایش: بدون کلید، فقط یک پیام روشن نشان داده می‌شود
    if (!this.canView()) {
      this.state.denied = true;
      body.innerHTML = `<div class="prq-empty">
        <i class="fas fa-lock"></i>
        <p>دیدن لاگ ثبت مشتریان برای حساب شما فعال نیست. برای دریافت دسترسی با مدیر سیستم تماس بگیرید.</p>
      </div>`;
      return undefined;
    }

    this.bind();
    return this.load();
  },

  bind() {
    if (this.state.bound) return;
    const root = el("portalLogsCard");
    if (!root) return;
    this.state.bound = true;

    const apply = () => {
      this.state.page = 1;
      this.load();
    };

    const search = el(FILTER_IDS.search);
    if (search) {
      this.state.search = search.value;
      search.addEventListener("change", () => {
        this.state.search = search.value;
        apply();
      });
    }

    const type = el(FILTER_IDS.type);
    if (type) {
      type.addEventListener("change", () => {
        this.state.type = type.value;
        apply();
      });
    }

    const auto = el(FILTER_IDS.auto);
    if (auto) {
      auto.addEventListener("change", () => {
        this.state.auto = auto.value;
        apply();
      });
    }

    const from = el(FILTER_IDS.from);
    if (from) {
      from.addEventListener("change", () => {
        this.state.from = from.value;
        apply();
      });
    }

    const to = el(FILTER_IDS.to);
    if (to) {
      to.addEventListener("change", () => {
        this.state.to = to.value;
        apply();
      });
    }

    const refresh = el(FILTER_IDS.refresh);
    if (refresh) refresh.addEventListener("click", () => this.load());

    root.addEventListener("click", (event) => {
      const target = event.target;
      if (!target || !target.closest) return undefined;
      const pageBtn = target.closest("[data-plog-page]");
      if (pageBtn) {
        this.state.page = Number(pageBtn.getAttribute("data-plog-page")) || 1;
        return this.load();
      }
      return undefined;
    });
  },

  async load() {
    if (this.state.loading) return undefined;
    const body = el(LOGS_BODY_ID);
    if (!body || this.state.denied) return undefined;

    this.state.loading = true;
    body.innerHTML = `<div class="prq-empty">
      <i class="fas fa-spinner fa-spin"></i>
      <p>در حال بارگذاری لاگ…</p>
    </div>`;

    try {
      const data = payloadDataOf(
        await portalRequestsApi.logs({
          page: this.state.page,
          limit: 20,
          search: this.state.search,
          type: this.state.type,
          autoApplied: this.state.auto,
          from: this.state.from,
          to: this.state.to,
        }),
      );

      this.state.items = Array.isArray(data.items) ? data.items : [];
      this.state.pagination = data.pagination || {};
      body.innerHTML = renderLogs({
        items: this.state.items,
        pagination: this.state.pagination,
      });

      const counter = el(LOGS_COUNT_ID);
      if (counter) {
        const total =
          Number(this.state.pagination.total) || this.state.items.length;
        counter.textContent = `${total} ثبت`;
      }
      return undefined;
    } catch (error) {
      body.innerHTML = `<div class="prq-empty prq-empty--error">
        <i class="fas fa-triangle-exclamation"></i>
        <p>${escapeHtml(errorMessageOf(error))}</p>
        <button type="button" class="prq-btn" data-plog-page="${this.state.page}">تلاش دوباره</button>
      </div>`;
      return undefined;
    } finally {
      this.state.loading = false;
    }
  },
};

if (typeof window !== "undefined") {
  window.portalLogsManager = portalLogsManager;
}

export default portalLogsManager;
