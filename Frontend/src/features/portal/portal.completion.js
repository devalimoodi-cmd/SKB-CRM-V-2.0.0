// ============================================================
// features/portal/portal.completion.js
// «ثبت پایان دوره» در پورتال — درخواست مشتری + تأیید کارشناس
// ------------------------------------------------------------
//  تمام فیلدهای صفحهٔ کارشناس (شامل اقتصادی) در فرم هست، اما
//  هیچ رکوردی مستقیم نوشته نمی‌شود؛ درخواست در صف کارشناس می‌نشیند.
// ============================================================
import { portalApi } from "./portal.api.js";
import {
  faNumber,
  formatFcrFa,
  jalaliDate,
  renderNotice,
} from "./portal.renderer.js";
import {
  initPortalDatepickers,
  readPortalDate,
} from "./portal.datepicker.js";
import { convertPersianToGregorian } from "../../core/utils/date.utils.js";
import { notificationService } from "../../core/services/notification.service.js";

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });

const payloadDataOf = (payload) => (payload && payload.data ? payload.data : {});

const field = (id, label, input, hint = "") => `<label class="portal-completion__field" for="${id}">
  <span>${esc(label)}</span>
  ${input}
  ${hint ? `<small class="portal-completion__hint">${esc(hint)}</small>` : ""}
</label>`;

const numberInput = (id, value = "", extra = "") =>
  `<input type="number" id="${id}" data-completion-field="${id}" value="${esc(
    value ?? "",
  )}" step="any" ${extra} />`;

const textInput = (id, value = "", extra = "") =>
  `<input type="text" id="${id}" data-completion-field="${id}" value="${esc(
    value ?? "",
  )}" ${extra} />`;

const dateInput = (id, iso = "") =>
  `<input type="text" id="${id}" data-completion-field="${id}" data-portal-date
    data-date-iso="${esc(iso || "")}" value="${esc(iso ? jalaliDate(iso) : "")}"
    placeholder="۱۴۰۴/۰۱/۰۱" inputmode="numeric" autocomplete="off" />`;

const summaryLine = (preview) => {
  const summary = (preview && preview.summary) || {};
  return `<div class="portal-completion__system">
    <span>جوجه‌ریزی اولیه: <strong>${faNumber(summary.initial_chicks_count)}</strong></span>
    <span>خوراک سیستم: <strong>${faNumber(summary.system_total_feed, { digits: 2 })} کیلوگرم</strong></span>
    <span>آخرین وزن: <strong>${faNumber(summary.system_last_weight, { digits: 3 })} کیلوگرم</strong></span>
    <span>FCR سیستمی: <strong>${formatFcrFa(summary.system_fcr)}</strong></span>
  </div>`;
};

const renderForm = ({
  flocks = [],
  selectedFlock = "",
  preview = null,
  method = "range",
} = {}) => {
  if (!flocks.length) {
    return renderNotice(
      "گلهٔ فعالی برای پایان دوره نیست",
      "پایان دوره فقط برای گلهٔ فعال قابل ثبت است.",
      "info",
    );
  }
  const flockOptions = flocks
    .map(
      (row) =>
        `<option value="${esc(row.id)}"${
          String(row.id) === String(selectedFlock) ? " selected" : ""
        }>گلهٔ ${esc(row.flock_number ?? "—")}${
          row.placement_date ? ` — ${esc(jalaliDate(row.placement_date))}` : ""
        }</option>`,
    )
    .join("");
  const summary = (preview && preview.summary) || {};
  const halls = Array.isArray(preview && preview.halls) ? preview.halls : [];
  const hallRows = halls
    .map((hall) => {
      const pid = hall.chick_placement_id || hall.id;
      return `<tr>
        <td>${esc(hall.hall_name || `سالن ${hall.hall_id}`)}</td>
        <td>${faNumber(hall.initial_chicks_count)}</td>
        <td>${numberInput(`hallSent_${pid}`, "", 'min="0" step="1"')}</td>
        <td>${numberInput(`hallLive_${pid}`, "", 'min="0"')}</td>
        <td>${numberInput(`hallFeed_${pid}`, "", 'min="0"')}</td>
      </tr>`;
    })
    .join("");

  return `<section class="portal-completion__card" data-completion-form>
    <div class="portal-completion__head">
      <i class="fas fa-flag-checkered" aria-hidden="true"></i>
      <h3>ثبت درخواست پایان دوره</h3>
      <span class="portal-chip">پس از تأیید کارشناس اعمال می‌شود</span>
    </div>
    <div class="portal-completion__grid">
      ${field("completionFlock", "گلهٔ فعال", `<select id="completionFlock" data-completion-field="flock_id" data-completion-flock>${flockOptions}</select>`)}
      ${field("completionDate", "تاریخ ثبت پایان دوره", dateInput("completionDate", new Date().toISOString().slice(0, 10)))}
      ${field("completionType", "نوع پایان دوره", `<select id="completionType" data-completion-field="completion_type"><option value="completed">تکمیل</option><option value="culled">حذف</option><option value="emergency">اضطراری</option></select>`)}
      ${field("completionMethod", "روش سن کشتار", `<select id="completionMethod" data-completion-field="slaughter_age_method" data-completion-method><option value="range"${method === "range" ? " selected" : ""}>بازهٔ تاریخی</option><option value="direct"${method === "direct" ? " selected" : ""}>ورود مستقیم سن</option><option value="weighted"${method === "weighted" ? " selected" : ""}>ارسال چندمرحله‌ای</option></select>`)}
    </div>
    ${summaryLine(preview)}
    <div class="portal-completion__method" data-completion-method-panel="range"${method === "range" ? "" : " hidden"}>
      <div class="portal-completion__grid">
        ${field("completionSlaughterDate", "تاریخ شروع کشتار", dateInput("completionSlaughterDate", new Date().toISOString().slice(0, 10)))}
        ${field("completionSlaughterEndDate", "تاریخ پایان کشتار", dateInput("completionSlaughterEndDate"))}
      </div>
    </div>
    <div class="portal-completion__method" data-completion-method-panel="direct"${method === "direct" ? "" : " hidden"}>
      ${field("completionSlaughterAge", "سن کشتار (روز)", numberInput("completionSlaughterAge", "", 'min="1" step="1"'))}
    </div>
    <div class="portal-completion__method" data-completion-method-panel="weighted"${method === "weighted" ? "" : " hidden"}>
      <p class="portal-completion__hint">در این روش ریز ارسال‌ها را وارد کنید؛ حداقل یک ردیف معتبر لازم است.</p>
      ${field("completionShipments", "ارسال‌ها (سن، تعداد، تاریخ)", `<textarea id="completionShipments" data-completion-field="slaughter_shipments" rows="3" placeholder="مثلاً ۴۲، ۳۰۰۰، ۱۴۰۴/۰۱/۰۱"></textarea>`)}
    </div>
    <div class="portal-completion__grid">
      ${field("completionSent", "تعداد ارسالی به کشتارگاه", numberInput("completionSent", "", 'min="0" step="1"'))}
      ${field("completionTransport", "تلفات حمل", numberInput("completionTransport", "", 'min="0" step="1"'))}
      ${field("completionLive", "وزن کل زنده (کیلوگرم)", numberInput("completionLive", "", 'min="0"'))}
      ${field("completionCarcass", "وزن لاشه (کیلوگرم)", numberInput("completionCarcass", "", 'min="0"'))}
      ${field("completionFarmerFeed", "خوراک اعلامی مرغدار (کیلوگرم)", numberInput("completionFarmerFeed", "", 'min="0"'))}
      ${field("completionFeedBasis", "مبنای FCR", `<select id="completionFeedBasis" data-completion-field="feed_basis"><option value="system">سیستم</option><option value="declared">اعلامی مرغدار</option></select>`)}
      ${field("completionSlaughterhouse", "نام کشتارگاه", textInput("completionSlaughterhouse"))}
    </div>
    <h4>ریز اطلاعات سالن‌ها (اختیاری)</h4>
    ${
      hallRows
        ? `<div class="portal-completion__table-wrap"><table class="portal-table"><thead><tr><th>سالن</th><th>جوجه اولیه</th><th>ارسال به کشتار</th><th>وزن زنده</th><th>خوراک اعلامی</th></tr></thead><tbody>${hallRows}</tbody></table></div>`
        : `<p class="portal-completion__hint">ریز سالنی برای این گله ثبت نشده است.</p>`
    }
    <h4>اطلاعات اقتصادی</h4>
    <div class="portal-completion__grid">
      ${field("completionPrice", "قیمت هر کیلو (تومان)", numberInput("completionPrice", "", 'min="0"'))}
      ${field("completionIncome", "درآمد کل", numberInput("completionIncome", "", 'min="0"'))}
      ${field("completionChickCost", "هزینه جوجه", numberInput("completionChickCost", "", 'min="0"'))}
      ${field("completionFeedCost", "هزینه خوراک", numberInput("completionFeedCost", "", 'min="0"'))}
      ${field("completionMedCost", "هزینه دارو/واکسن", numberInput("completionMedCost", "", 'min="0"'))}
      ${field("completionFuelCost", "هزینه سوخت", numberInput("completionFuelCost", "", 'min="0"'))}
      ${field("completionLaborCost", "هزینه نیروی انسانی", numberInput("completionLaborCost", "", 'min="0"'))}
      ${field("completionOtherCost", "سایر هزینه‌ها", numberInput("completionOtherCost", "", 'min="0"'))}
      ${field("completionTotalCost", "جمع کل هزینه‌ها", numberInput("completionTotalCost", "", 'min="0"'))}
      ${field("completionProfit", "سود خالص", numberInput("completionProfit"))}
      ${field("completionProfitPercent", "درصد سود", numberInput("completionProfitPercent"))}
    </div>
    <div class="portal-completion__grid">
      ${field("completionNotes", "توضیحات", `<textarea id="completionNotes" data-completion-field="notes" rows="2"></textarea>`)}
      <label class="portal-completion__check"><input type="checkbox" id="completionConfirmed" data-completion-field="confirmed_by_customer" /> اطلاعات پایان دوره را تأیید می‌کنم.</label>
    </div>
    <div class="portal-completion__actions">
      <button type="button" class="portal-btn portal-btn--primary" data-completion-submit>
        <i class="fas fa-paper-plane" aria-hidden="true"></i> ثبت درخواست پایان دوره
      </button>
      <span class="portal-completion__hint">FCR سیستمی: ${formatFcrFa(summary.system_fcr)} · تلفات: ${faNumber(summary.total_mortality)}</span>
    </div>
    <div class="portal-completion__error" data-completion-error></div>
  </section>`;
};

export const portalCompletionMixin = {
  initCompletionRequest() {
    this.completionRequest = {
      flocks: [],
      selectedFlock: "",
      preview: null,
      method: "range",
      loading: false,
      bound: false,
      submitting: false,
    };
  },

  async loadCompletionRequestForm() {
    const state = this.completionRequest;
    const box = this.el("portalCompletionRequest");
    if (!state || !box || state.loading) return null;
    if (!this.canViewContent || !this.canViewContent({ requires: "customer.portal.completion" })) {
      box.innerHTML = "";
      return null;
    }
    state.loading = true;
    try {
      const options = await this.farmOptionsCached();
      const flocks = (options.flocks || []).filter(
        (row) => String(row.status || "active") === "active",
      );
      state.flocks = flocks;
      if (!flocks.length) {
        state.preview = null;
        state.selectedFlock = "";
      } else if (!flocks.some((row) => String(row.id) === String(state.selectedFlock))) {
        state.selectedFlock = String(flocks[0].id);
      }
      if (state.selectedFlock) {
        try {
          state.preview = payloadDataOf(
            await portalApi.getCompletionPreview(state.selectedFlock),
          );
        } catch {
          state.preview = null;
        }
      }
      this.renderCompletionRequestForm();
    } catch (error) {
      box.innerHTML = renderNotice(
        "دریافت گله‌های فعال ناموفق بود",
        this.errorMessageOf ? this.errorMessageOf(error) : "دوباره تلاش کنید.",
        "error",
      );
    } finally {
      state.loading = false;
    }
    return state;
  },

  async selectCompletionFlock(flockId) {
    const state = this.completionRequest;
    if (!state) return null;
    state.selectedFlock = String(flockId || "");
    if (!state.selectedFlock) {
      state.preview = null;
      return this.renderCompletionRequestForm();
    }
    try {
      state.preview = payloadDataOf(
        await portalApi.getCompletionPreview(state.selectedFlock),
      );
    } catch (error) {
      state.preview = null;
      notificationService.notifyOnce({
        key: "portal-completion-preview-error",
        message: `⚠️ ${this.errorMessageOf ? this.errorMessageOf(error) : "پیش‌نمایش پایان دوره دریافت نشد"}`,
        type: "error",
        cooldownMs: 10000,
      });
    }
    return this.renderCompletionRequestForm();
  },

  renderCompletionRequestForm() {
    const state = this.completionRequest;
    const box = this.el("portalCompletionRequest");
    if (!state || !box) return;
    box.innerHTML = renderForm({
      flocks: state.flocks,
      selectedFlock: state.selectedFlock,
      preview: state.preview,
      method: state.method,
    });
    initPortalDatepickers(box);
    box.querySelectorAll("[data-completion-method-panel]").forEach((panel) => {
      panel.hidden =
        panel.getAttribute("data-completion-method-panel") !== state.method;
    });
  },

  readCompletionForm() {
    const get = (id) => {
      const node = this.el(id);
      if (!node) return "";
      return node.hasAttribute("data-portal-date")
        ? readPortalDate(node)
        : node.value;
    };
    const num = (id) => {
      const raw = get(id);
      if (raw === "" || raw === null || raw === undefined) return null;
      const parsed = Number(String(raw).replace(/[٫,]/g, "."));
      return Number.isFinite(parsed) ? parsed : null;
    };
    const method = String(get("completionMethod") || "range");
    const preview = this.completionRequest ? this.completionRequest.preview : null;
    const halls = Array.isArray(preview && preview.halls) ? preview.halls : [];
    const hallData = {};
    halls.forEach((hall) => {
      const pid = hall.chick_placement_id || hall.id;
      if (!pid) return;
      const row = {
        sent_count: num(`hallSent_${pid}`),
        live_weight_kg: num(`hallLive_${pid}`),
        declared_feed: num(`hallFeed_${pid}`),
      };
      if (Object.values(row).some((value) => value !== null)) {
        hallData[String(pid)] = row;
      }
    });

    const shipments = String(get("completionShipments") || "")
      .split(/\n+/)
      .map((line) => line.split(/[،,]/).map((part) => part.trim()))
      .filter((parts) => parts.length >= 2)
      .map((parts) => {
        const age = Number(parts[0].replace(/[^\d]/g, ""));
        const quantity = Number(parts[1].replace(/[^\d]/g, ""));
        const date = parts[2]
          ? convertPersianToGregorian(parts[2]) || parts[2]
          : null;
        return Number.isInteger(age) && age > 0 && Number.isInteger(quantity) && quantity > 0
          ? { age_days: age, quantity, date }
          : null;
      })
      .filter(Boolean);

    return {
      flock_id: get("completionFlock"),
      completion_date: get("completionDate") || null,
      completion_type: get("completionType") || "completed",
      slaughter_age_method: method,
      slaughter_date: method === "range" ? get("completionSlaughterDate") || null : null,
      slaughter_end_date:
        method === "range" ? get("completionSlaughterEndDate") || null : null,
      slaughter_age_days: method === "direct" ? num("completionSlaughterAge") : null,
      slaughter_shipments: method === "weighted" ? shipments : [],
      slaughterhouse_name: get("completionSlaughterhouse") || null,
      total_sent: num("completionSent"),
      transport_mortality: num("completionTransport"),
      total_live_weight: num("completionLive"),
      carcass_weight_kg: num("completionCarcass"),
      farmer_total_feed: num("completionFarmerFeed"),
      feed_basis: get("completionFeedBasis") || "system",
      price_per_kg: num("completionPrice"),
      income_total: num("completionIncome"),
      chick_cost: num("completionChickCost"),
      feed_cost: num("completionFeedCost"),
      medication_cost: num("completionMedCost"),
      fuel_cost: num("completionFuelCost"),
      labor_cost: num("completionLaborCost"),
      other_cost: num("completionOtherCost"),
      total_cost: num("completionTotalCost"),
      net_profit: num("completionProfit"),
      profit_percent: num("completionProfitPercent"),
      notes: get("completionNotes") || null,
      confirmed_by_customer: Boolean(this.el("completionConfirmed")?.checked),
      hall_data: hallData,
    };
  },

  async submitCompletionRequest() {
    const state = this.completionRequest;
    if (!state || state.submitting) return null;
    const submit = this.el("portalCompletionRequest")?.querySelector(
      "[data-completion-submit]",
    );
    const errorBox = this.el("portalCompletionRequest")?.querySelector(
      "[data-completion-error]",
    );
    const setError = (message) => {
      if (errorBox) errorBox.textContent = message;
      return null;
    };
    const payload = this.readCompletionForm();
    if (!payload.flock_id) return setError("گله را انتخاب کنید");
    if (payload.slaughter_age_method === "range" && !payload.slaughter_date) {
      return setError("تاریخ شروع کشتار را وارد کنید");
    }
    if (
      payload.slaughter_age_method === "direct" &&
      (!payload.slaughter_age_days || payload.slaughter_age_days <= 0)
    ) {
      return setError("سن کشتار را وارد کنید");
    }
    if (
      payload.slaughter_age_method === "weighted" &&
      !payload.slaughter_shipments.length
    ) {
      return setError("حداقل یک ردیف ارسال معتبر وارد کنید");
    }

    state.submitting = true;
    if (submit) submit.disabled = true;
    try {
      await portalApi.createFarmRequest("completion_submit", payload);
      notificationService.notifyOnce({
        key: "portal-completion-request-sent",
        message: "✅ درخواست پایان دوره ثبت شد؛ پس از تأیید کارشناس اعمال می‌شود",
        type: "success",
        cooldownMs: 10000,
      });
      if (typeof this.loadCompletionView === "function") {
        this.sections.completion.loaded = false;
        this.loadCompletionView();
      }
      return true;
    } catch (error) {
      const message = this.errorMessageOf ? this.errorMessageOf(error) : "ثبت درخواست ناموفق بود";
      setError(message);
      return null;
    } finally {
      state.submitting = false;
      if (submit) submit.disabled = false;
    }
  },

  bindCompletionRequest() {
    const state = this.completionRequest;
    const box = this.el("portalCompletionRequest");
    if (!state || !box || state.bound) return;
    state.bound = true;
    box.addEventListener("change", (event) => {
      const target = event.target;
      if (!target) return undefined;
      if (target.matches("[data-completion-flock]")) {
        return this.selectCompletionFlock(target.value);
      }
      if (target.matches("[data-completion-method]")) {
        state.method = target.value || "range";
        return this.renderCompletionRequestForm();
      }
      return undefined;
    });
    box.addEventListener("click", (event) => {
      if (event.target.closest("[data-completion-submit]")) {
        return this.submitCompletionRequest();
      }
      return undefined;
    });
  },
};

export const applyPortalCompletion = (ServiceClass) => {
  Object.assign(ServiceClass.prototype, portalCompletionMixin);
  return ServiceClass;
};
