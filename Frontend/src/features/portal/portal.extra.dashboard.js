// ============================================================
// features/portal/portal.extra.dashboard.js
// ✅ بازبینی UI — گروه «داشبورد تحلیلی» (از portal.extra.js جدا شد)
// ------------------------------------------------------------
//  چرا جدا شد؟
//   portal.extra.js به ۱۳۲۴ خط و ۵۴KB رسیده بود و سه دغدغهٔ متفاوت
//   (پروفایل، نوار نصب اپ، داشبورد تحلیلی) را در یک mixin داشت.
//   این گروه بزرگ‌ترین و مستقل‌ترین بخش است: انتخاب گله، KPIها،
//   نمودارهای Chart.js، مقایسه با استاندارد نژاد، روند و خروجی CSV.
//
//  🔒 قواعد (همان قواعد portal.extra.js):
//   ۱) شناسهٔ گله فقط از پاسخ /dashboard/options می‌آید (نه ورودی آزاد).
//   ۲) هیچ شناسهٔ «مشتری» فرستاده نمی‌شود؛ سرور از توکن می‌سازد.
//   ۳) هر نمودار فقط با مجوز خودش درخواست می‌فرستد و Chart.js تنبل
//      بارگذاری می‌شود (ensureChartJs) — SVG دست‌ساز fallback است.
//   ۴) خروجی CSV از همان دادهٔ روی صفحه ساخته می‌شود (بدون اندپوینت تازه).
// ============================================================
import { portalApi } from "./portal.api.js";
import {
  buildDashboardCsv,
  renderDashboardCharts,
  renderDashboardOptions,
  renderDashboardSummary,
  renderDashboardTable,
  renderNotice,
  renderStandardsChart,
} from "./portal.renderer.js";
// نمودارهای تعاملی داشبورد/استاندارد نژاد (Chart.js — تنبل)
import {
  destroyChartsIn,
  ensureChartJs,
  mountDashboardLiveCharts,
  mountStandardsLiveChart,
  renderDashboardLiveCharts,
  renderStandardsControls,
  renderStandardsLiveChart,
} from "./portal.charts.js";
// نمودار روند چندگله/چندسالنه (همان اندپوینت هفته‌ها)
import {
  mountTrendLiveChart,
  renderTrendControls,
  renderTrendLiveChart,
} from "./portal.trend.js";
import { decorateTables } from "./portal.table.js";
import { payloadDataOf } from "./portal.views.parts.js";
import { notificationService } from "../../core/services/notification.service.js";

// ============================================================
// تب «داشبورد تحلیلی»
// ------------------------------------------------------------
//  مسیر داده (همه اسکوپ‌شده به پروندهٔ خودم در سرور):
//   options  → گله‌های من + کدام نمودار مجاز است (charts)
//   summary  → شمارنده‌های من (بدون آمار سایر مشتریان)
//   charts   → سری‌های وزن/تلفات/دان (flockGroupId از options)
//   analysis → وزن واقعی vs استاندارد نژاد
// ============================================================
// متدها با Object.assign روی portalExtraMixin سوار می‌شوند
export const portalDashboardMixin = {
  async loadDashboardTab() {
    const state = this.extra.dashboard;
    if (state.loading) return;
    state.loading = true;
    this.setExtraStatus("dashboard", "loading");

    try {
      const [options, summary] = await Promise.all([
        portalApi.getDashboardOptions().then(payloadDataOf),
        portalApi.getDashboardSummary().then(payloadDataOf),
      ]);

      state.options = options || {};
      state.summary = summary || {};
      state.loaded = true;
      // ✅ موج ۱۳.۱۰.۱ — پیش از اولین بارگذاری، «آخرین گله» را انتخاب کن
      this.applyDefaultDashboardSelection();
      this.renderDashboardSummaryBlock();
      this.renderDashboardOptionsBlock();
      await this.loadDashboardCharts();
      state.loading = false;
      this.setExtraStatus("dashboard", "ready");
    } catch (error) {
      state.loading = false;
      this.setExtraStatus("dashboard", "error", this.errorMessageOf(error));
    }
  },

  // ============================================================
  // ✅ موج ۱۳.۱۰.۱ — «انتخاب پیش‌فرض: آخرین گلهٔ پرونده»
  // ------------------------------------------------------------
  //  چرا؟ سرور در حالت «بدون شناسهٔ گله» فقط جوجه‌ریزی‌های
  //  `is_active` را می‌آورد؛ پس مشتریی که گله‌اش را بسته، نمودار خالی
  //  («داده‌ای برای نمایش وجود ندارد») می‌دید. فهرست flocks از
  //  /dashboard/options با `placement_date DESC` می‌آید ⇒ flocks[0]
  //  آخرین دوره است (چه فعال چه بسته)، و شاخهٔ flockGroupId در سرور
  //  برای گلهٔ پایانیافته هم از همهٔ سالن‌های همان دوره استفاده می‌کند.
  //  🔒 انتخاب دستی کاربر محترم است (dashboardUserPicked) و هیچ شناسه‌ای
  //     جز شناسهٔ همین فهرست ساخته نمی‌شود (اعتبارسنجی در portal.api).
  // ============================================================
  applyDefaultDashboardSelection() {
    if (this.dashboardUserPicked) return false;
    if (String(this.dashboardSelection.flockGroupId || "").trim()) return false;
    const flocks = (this.extra.dashboard.options || {}).flocks;
    const latest = Array.isArray(flocks) && flocks.length ? flocks[0] : null;
    const id = latest ? String(latest.id ?? "").trim() : "";
    if (!/^\d{1,9}$/.test(id)) return false;
    this.dashboardSelection = { flockGroupId: id };
    return true;
  },

  renderDashboardOptionsBlock() {
    const box = this.el("portalDashboardOptions");
    const state = this.extra.dashboard;
    if (!box) return;
    box.innerHTML = renderDashboardOptions(state.options || {}, {
      canExport: this.canExportDashboard(),
      selectedFlockGroupId: this.dashboardSelection.flockGroupId,
    });
  },

  renderDashboardSummaryBlock() {
    const box = this.el("portalDashboardSummary");
    const state = this.extra.dashboard;
    if (!box) return;
    box.innerHTML = renderDashboardSummary(state.summary || {});
  },

  // گلهٔ انتخابی: فقط از گله‌های خودم (options)؛ اعتبارسنجی در portal.api
  applyDashboardSelection() {
    this.dashboardSelection = {
      flockGroupId: String(this.dashboardSelection.flockGroupId || "").trim(),
    };
    return this.loadDashboardCharts();
  },

  async loadDashboardCharts() {
    const state = this.extra.dashboard;
    const chartsBox = this.el("portalDashboardCharts");
    const tableBox = this.el("portalDashboardCompare");
    const standardsBox = this.el("portalDashboardStandards");
    const selection = {};
    if (this.dashboardSelection.flockGroupId) {
      selection.flockGroupId = this.dashboardSelection.flockGroupId;
    }

    if (chartsBox) {
      chartsBox.innerHTML = `<span class="portal-tab__loading">
        <i class="fas fa-spinner fa-spin" aria-hidden="true"></i> در حال دریافت نمودارها…
      </span>`;
    }

    const allowed = (state.options && state.options.charts) || {};

    try {
      // ✅ بارگذاری تنبل Chart.js فقط وقتی تبی با نمودار باز می‌شود.
      // (شکست/تایم‌اوت ⇒ false؛ همان SVG دست‌ساز جایگزین است.)
      await ensureChartJs();
      const charts = payloadDataOf(await portalApi.getDashboardCharts(selection));
      state.charts = charts || {};
      if (chartsBox) {
        // ✅ ۱۳.۲۳ — Chart.js تعاملی؛ خالی‌بودن ⇒ همان SVG ۱۳.۸
        destroyChartsIn(chartsBox);
        const live = renderDashboardLiveCharts(state.charts, allowed);
        chartsBox.innerHTML = live || renderDashboardCharts(state.charts, { charts: allowed });
        if (live) mountDashboardLiveCharts(state.charts, allowed);
      }
      if (tableBox) {
        tableBox.innerHTML = renderDashboardTable(state.charts, {
          canCompare: this.canCompareDashboard(),
        });
        // ✅ ۱۳.۲۳ — جدول مقایسهٔ گله‌ها در موبایل هم کارت می‌شود
        decorateTables(tableBox);
      }
    } catch (error) {
      if (chartsBox) {
        chartsBox.innerHTML = renderNotice(
          "دریافت نمودارها ناموفق بود",
          this.errorMessageOf(error),
          "error",
        );
      }
    }

    // مقایسه با استاندارد نژاد — دو شرط لازم است:
    //   ۱) پرچم نمودار باز باشد (`charts.standards`) — تصمیم «نمایش نمودار»
    //   ۲) ✅ ۱۳.۲۰: کلید کل دادهٔ تحلیل باز باشد (`features.dashboard_analysis`)
    //      که همان "dashboard + dashboard.analysis" سرور است؛ بدون این
    //      شرط، درخواست قطعاً ۴۰۳ می‌شد و پیام خطا نمایش داده می‌شد.
    // ✅ موج ۱۳.۱۰.۱ — `scope: "all"` تا گلهٔ **بسته** هم در نمودار
    //    استاندارد نژاد بیاید (سرور فقط با scope=all دوره‌های گذشته را
    //    هم می‌آورد و customerId همچنان از توکن تحمیل می‌شود).
    if (
      standardsBox &&
      allowed.standards !== false &&
      this.canOpenDashboardAnalysis()
    ) {
      try {
        const analysis = payloadDataOf(
          await portalApi.getDashboardAnalysis({ scope: "all" }),
        );
        state.analysis = analysis || {};
        // ✅ ۱۴.۱ — انتخاب چندگله‌ای + بازهٔ اختیاری حداقل/حداکثر
        this.renderStandardsBlock();
      } catch (error) {
        standardsBox.innerHTML = renderNotice(
          "دریافت استاندارد نژاد ناموفق بود",
          this.errorMessageOf(error),
          "error",
        );
      }
    } else if (standardsBox) {
      standardsBox.innerHTML = "";
    }

    // ✅ ۱۴.۱ — نمودار روند شاخص‌ها (مستقل از انتخاب داشبورد؛ یک‌بار)
    this.loadDashboardTrend();

    // ✅ بازطراحی — خانه با نمودارها باز شود (یک‌بار، نه با هر تغییر گله)
    this.scrollHomeToChartsOnce();
  },

  scrollHomeToChartsOnce() {
    if (this._homeChartScrolled) return false;
    if (this.activeRoute !== "#/dashboard") return false;
    const target = this.el("portalDashboardCharts");
    if (!target) return false;
    this._homeChartScrolled = true;
    if (typeof window !== "undefined" && window.setTimeout) {
      window.setTimeout(() => {
        if (typeof target.scrollIntoView === "function") {
          try {
            target.scrollIntoView({ behavior: "smooth", block: "start" });
          } catch (error) {
            return void error;
          }
        }
      }, 80);
    }
    return true;
  },

  // ============================================================
  // ✅ ۱۴.۱ — «مقایسه با استاندارد نژاد» با انتخاب چندگله + بازه
  // ------------------------------------------------------------
  //  🔒 داده همان پاسخ /dashboard/analysis است؛ فقط نمایش فیلتر می‌شود.
  // ============================================================
  async renderStandardsBlock() {
    const box = this.el("portalDashboardStandards");
    if (!box) return;
    // ✅ قبل از ساخت نمودار، کتابخانه را (اگر هنوز نیامده) تنبل بیاور
    await ensureChartJs();
    const state = this.extra.dashboard;
    const allowed = (state.options && state.options.charts) || {};
    destroyChartsIn(box);
    const controls = renderStandardsControls(state.analysis || {}, {
      selectedIds: state.standardFlocks,
      showBand: state.standardBand,
    });
    const options = {
      selectedIds: state.standardFlocks,
      showBand: state.standardBand,
    };
    const live = renderStandardsLiveChart(state.analysis || {}, allowed, options);
    const fallback = live
      ? ""
      : renderStandardsChart(state.analysis || {}, { charts: allowed });
    box.innerHTML = `${controls}${live || fallback}`;
    if (live) mountStandardsLiveChart(state.analysis || {}, allowed, options);
  },

  // ============================================================
  // ✅ ۱۴.۱ — نمودار روند چندگله/چندسالنه
  // ------------------------------------------------------------
  //  فقط اگر کلید customer.portal.weeks باز باشد درخواست می‌رود؛
  //  داده از همان GET /portal/weeks?all=1 (تا ۵۰۰ ردیف) می‌آید.
  // ============================================================
  async loadDashboardTrend() {
    const trend = this.extra.dashboard && this.extra.dashboard.trend;
    if (!trend || trend.loading || trend.loaded) return null;
    const section = this.el("portalTrendSection");
    if (!section) return null;

    if (!this.canPermission("customer.portal.weeks")) {
      trend.loaded = true;
      section.innerHTML = "";
      return null;
    }

    // ✅ ۲۰۲۶ — کتابخانه فقط وقتی تبی با نمودار باز شود بارگذاری می‌شود
    await ensureChartJs();

    trend.loading = true;
    const status = this.el("portalTrendStatus");
    if (status) {
      status.innerHTML = `<span class="portal-tab__loading"><i class="fas fa-spinner fa-spin" aria-hidden="true"></i> در حال دریافت روند…</span>`;
    }

    try {
      const data = payloadDataOf(await portalApi.getWeeks({ all: 1, limit: 500 }));
      trend.weeks = Array.isArray(data.items) ? data.items : [];
      trend.loaded = true;
      this.renderDashboardTrend();
    } catch (error) {
      trend.loaded = true;
      const box = this.el("portalTrendChart");
      if (box) {
        box.innerHTML = renderNotice(
          "دریافت روند شاخص‌ها ناموفق بود",
          this.errorMessageOf(error),
          "error",
        );
      }
    } finally {
      trend.loading = false;
      if (status) status.innerHTML = "";
    }
    return trend.weeks;
  },

  renderDashboardTrend() {
    const trend = this.extra.dashboard && this.extra.dashboard.trend;
    const controlsBox = this.el("portalTrendControls");
    const chartBox = this.el("portalTrendChart");
    if (!trend || !controlsBox || !chartBox) return;
    if (!Array.isArray(trend.weeks) || trend.weeks.length === 0) {
      controlsBox.innerHTML = "";
      chartBox.innerHTML = `<p class="portal-chart__empty">هنوز هفتهٔ مدیریتی ثبت نشده است.</p>`;
      return;
    }

    controlsBox.innerHTML = renderTrendControls(trend.weeks, trend);
    destroyChartsIn(chartBox);
    const live = renderTrendLiveChart(trend.weeks, trend);
    chartBox.innerHTML = live || `<p class="portal-chart__empty">برای این انتخاب داده‌ای وجود ندارد.</p>`;
    if (live) mountTrendLiveChart(trend.weeks, trend);
  },

  // ============================================================
  // ✅ نمودار روند در «مدیریت هفتگی» — همان موتور، scope جدا
  // ============================================================
  async loadWeekTrend() {
    const trend = this.extra.dashboard && this.extra.dashboard.weekTrend;
    const section = this.el("portalWeekTrendSection");
    if (!trend || !section) return null;
    if (trend.loading) return null;
    if (trend.loaded) {
      this.renderWeekTrend();
      return trend.weeks;
    }

    if (!this.canPermission("customer.portal.weeks")) {
      trend.loaded = true;
      section.innerHTML = "";
      return null;
    }

    // ✅ ۲۰۲۶ — همان کتابخانهٔ تنبل (اگر داشبورد باز شده باشد، فوراً true)
    await ensureChartJs();

    trend.loading = true;
    const status = this.el("portalWeekTrendStatus");
    if (status) {
      status.innerHTML = `<span class="portal-tab__loading"><i class="fas fa-spinner fa-spin" aria-hidden="true"></i> در حال دریافت روند…</span>`;
    }
    try {
      const data = payloadDataOf(await portalApi.getWeeks({ all: 1, limit: 500 }));
      trend.weeks = Array.isArray(data.items) ? data.items : [];
      trend.loaded = true;
      this.renderWeekTrend();
    } catch (error) {
      trend.loaded = true;
      const box = this.el("portalWeekTrendChart");
      if (box) {
        box.innerHTML = renderNotice(
          "دریافت روند مدیریت هفتگی ناموفق بود",
          this.errorMessageOf(error),
          "error",
        );
      }
    } finally {
      trend.loading = false;
      if (status) status.innerHTML = "";
    }
    return trend.weeks;
  },

  renderWeekTrend() {
    const trend = this.extra.dashboard && this.extra.dashboard.weekTrend;
    const controlsBox = this.el("portalWeekTrendControls");
    const chartBox = this.el("portalWeekTrendChart");
    if (!trend || !controlsBox || !chartBox) return;
    if (!Array.isArray(trend.weeks) || trend.weeks.length === 0) {
      controlsBox.innerHTML = "";
      chartBox.innerHTML = `<p class="portal-chart__empty">هنوز هفتهٔ مدیریتی ثبت نشده است.</p>`;
      return;
    }

    // همان کنترل‌های portal.trend؛ فقط scope آن‌ها را جدا می‌کنیم تا
    // رویدادهای داشبورد و مدیریت هفتگی با هم تداخل نداشته باشند.
    controlsBox.innerHTML = renderTrendControls(trend.weeks, trend).replace(
      '<div class="portal-chart__filters" data-trend-controls>',
      '<div class="portal-chart__filters" data-trend-controls data-week-trend-controls>',
    );
    // اگر Chart.js قالب را بدون مقدار خالی ساخت، همین نشانه را اضافه کن
    if (!controlsBox.querySelector("[data-week-trend-controls]")) {
      const first = controlsBox.firstElementChild;
      if (first) first.setAttribute("data-week-trend-controls", "");
    }

    destroyChartsIn(chartBox);
    const live = renderTrendLiveChart(
      trend.weeks,
      trend,
      "portalWeekTrendChartCanvas",
    );
    chartBox.innerHTML =
      live || `<p class="portal-chart__empty">برای این انتخاب داده‌ای وجود ندارد.</p>`;
    if (live) {
      mountTrendLiveChart(trend.weeks, trend, "portalWeekTrendChartCanvas");
    }
  },

  // خروجی CSV از همان دادهٔ روی صفحه (بدون اندپوینت اضافه)
  // 🔒 فقط اگر کلید customer.portal.dashboard.export باز باشد.
  exportDashboardCsv() {
    if (!this.canExportDashboard()) return;
    const state = this.extra.dashboard;
    const charts = state.charts || {};
    const rows = Array.isArray(charts.flocks) ? charts.flocks : [];
    if (rows.length === 0) {
      notificationService.notifyOnce({
        key: "portal-dashboard-export-empty",
        message: "ℹ️ داده‌ای برای خروجی وجود ندارد",
        type: "info",
        cooldownMs: 8000,
      });
      return;
    }

    // BOM برای نمایش درست فارسی در Excel
    const csv = `\uFEFF${buildDashboardCsv(charts)}`;
    try {
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `portal-dashboard-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (error) {
      notificationService.notifyOnce({
        key: "portal-dashboard-export-error",
        message: `⚠️ ${this.errorMessageOf(error)}`,
        type: "error",
        cooldownMs: 15000,
      });
    }
  },
};
