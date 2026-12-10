// ============================================================
// features/portal/portal.extra.js
// «پروفایل من» + «داشبورد تحلیلی» — موج ۱۳.۸
// ------------------------------------------------------------
//  چرا فایل جدا (mixin) و نه همه‌چیز در portal.service.js؟
//   • سرویس ۱۳.۳/۱۳.۴ (~۶۴۰ خط) فقط «فهرست‌های خواندنی» است و گارد
//     `test:customer-portal` آن را خط‌به‌خط می‌سنجد؛ ریختن ۴۰۰ خط تازه
//     در همان فایل هم بازبینی را سخت می‌کند هم گارد را شکننده.
//   • الگوی mixin در همین پروژه هست: Object.assign(X.prototype, obj).
//     (ابزار audit:service-surface هم همین را می‌شناسد.)
//
// 🔒 قواعد امنیتی این فایل (هم‌راستا با سرور):
//   ۱) شناسهٔ گله فقط از پاسخ /dashboard/options می‌آید، نه از ورودی آزاد.
//   ۲) هیچ شناسهٔ «مشتری» فرستاده نمی‌شود (سرور از توکن می‌سازد).
//   ۳) شمارهٔ موبایل فقط با کد پیامکی عوض می‌شود (مسیر جدا).
//   ۴) شمارهٔ موبایل هرگز در بدنهٔ PATCH پروفایل نمی‌رود.
//   ۵) اگر مدیر مجوزی را ببندد، تب/دکمه/نمودار همان‌جا حذف می‌شود و
//      هیچ درخواستی هم فرستاده نمی‌شود (سرور مستقل هم ۴۰۳ می‌دهد).
// ============================================================
import { portalApi } from "./portal.api.js";
import {
  renderProfileCard,
  renderProfileEditor,
  renderMobileChangePanel,
  renderNotice,
} from "./portal.renderer.js";
// ⚠️ نمودارها/جدول‌های داشبورد همراه گروه «داشبورد تحلیلی» به
//    portal.extra.dashboard.js منتقل شدند؛ این فایل دیگر به آن‌ها نیاز ندارد.
import { notificationService } from "../../core/services/notification.service.js";
// ✅ فاز ۱۴.۰ (فاز ۵) — برندینگ مدیریت‌شده روی پوستهٔ پورتال
//  ⚠️ همان سرویس/کش مشترک هدر و فوتر؛ درخواست اضافه ساخته نمی‌شود.
import {
  safeAsset,
  siteContentService,
} from "../../core/services/site-content.service.js";
import { initPortalDatepickers, readPortalDate } from "./portal.datepicker.js";
// ✅ بازبینی UI — گروه «داشبورد تحلیلی» (فایل جدا، همان mixin)
import { portalDashboardMixin } from "./portal.extra.dashboard.js";
// یک منبع برای استخراج data پاسخ (همان پیاده‌سازی نمای‌ها)
import { payloadDataOf } from "./portal.views.parts.js";

// ============================================================
// پیکربندی دو تب تازه — کلید = مقدار data-portal-tab در HTML
// ============================================================
export const EXTRA_TABS = {
  profile: {
    permission: "customer.portal.profile",
    title: "پروفایل من",
    bodyId: "portalProfileBody",
    statusId: "portalProfileStatus",
  },
  dashboard: {
    permission: "customer.portal.dashboard",
    title: "داشبورد تحلیلی",
    bodyId: "portalDashboardBody",
    statusId: "portalDashboardStatus",
  },
};

// ============================================================
// ✅ موج ۱۳.۹ — نوار «نصب اپلیکیشن» (PWA / Add to Home Screen)
// ------------------------------------------------------------
// 🔒 چرا شناسه‌ها اینجا (و نه در HTML به‌صورت رشته‌های پراکنده)؟
//    تا گارد تست بتواند یک‌جا سنجید که بلوک HTML، دکمه‌ها و منطق
//    JS همه به یک شناسه اشاره می‌کنند.
// 🔒 هیچ فرم HTML ساخته نمی‌شود؛ فقط دو دکمهٔ type="button".
// ============================================================
const PORTAL_INSTALL_ID = "portalInstall";
const PORTAL_INSTALL_ACTION_ID = "portalInstallAction";
const PORTAL_INSTALL_HINT_ID = "portalInstallHint";
const INSTALL_DISMISS_KEY = "skb_portal_install_dismissed";
// ✅ موج ۱۳.۲۵.۱ — «بستن» دیگر برای همیشه نیست؛ یک هفته بعد دوباره پیشنهاد می‌شود.
//    (باگ واقعی: یک بار بستن ⇒ هیچ نصب‌افزاری برای همیشه روی آن گوشی)
const INSTALL_DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// ✅ موج ۱۳.۲۵.۲ — روی گوشی، پرمپت نصب دیده می‌شد ولی با زدن دکمه هیچ
//    اتفاقی نمی‌افتاد و هیچ پیامی هم نبود. دو علت:
//      ۱) اگر مرورگر پرمپت را نشان ندهد، `userChoice` هرگز resolve
//         نمی‌شود ⇒ `await` بی‌پایان ⇒ دکمه «بی‌اثر». ⇒ سقف ۴ ثانیه.
//      ۲) آدرس `localhost` روی گوشی: SW و رویداد نصب کار می‌کنند ولی
//         نصب اندروید (WebAPK) از سرویس Google Play ساخته می‌شود و
//         به localhost گوشی دسترسی ندارد ⇒ نصب شکست می‌خورد.
//         پس به‌جای سکوت، راهنمای دستی/HTTPS نشان می‌دهیم.
const INSTALL_PROMPT_TIMEOUT_MS = 4000;
const INSTALL_LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1", "[::1]"];
const INSTALL_HINT_DEFAULT = "در Safari: دکمهٔ اشتراک‌گذاری ← «افزودن به صفحهٔ اصلی»";

// قالب موبایل ایران (هم‌قاعده با سرور: ۱۱ رقم و شروع ۰۹)
const MOBILE_PATTERN = /^09\d{9}$/;

// ارقام فارسی/عربی → لاتین
const toLatinDigits = (value) =>
  String(value ?? "")
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));


// ============================================================
// mixin — متدها روی PortalService.prototype سوار می‌شوند
// ============================================================
export const portalExtraMixin = {
  // وضعیت داخلی دو تب تازه
  initExtra() {
    this.extra = {
      profile: { loaded: false, loading: false, profile: null, canEdit: false },
      dashboard: {
        loaded: false,
        loading: false,
        charts: null,
        analysis: null,
        // ✅ انتخاب چندگله‌ای نمودار استاندارد نژاد
        standardFlocks: [],
        standardBand: false,
        // ✅ نمودار روند چندگله/چندسالنه
        trend: {
          loaded: false,
          loading: false,
          weeks: [],
          indicator: "weight",
          flockKeys: [],
          fromWeek: "",
          toWeek: "",
        },
        // ✅ نمودار روند داخل «مدیریت هفتگی» (مستقل از داشبورد)
        weekTrend: {
          loaded: false,
          loading: false,
          weeks: [],
          indicator: "weight",
          flockKeys: [],
          fromWeek: "",
          toWeek: "",
        },
      },
      // ✅ پنل «ضدعفونی دوره» (فقط وضعیت فعلی هر سالن)
      hygiene: { loaded: false, loading: false, options: null },
    };
    this.profileEditing = false;
    this.mobileStage = null; // null | "request" | "confirm"
    this.mobileChallenge = null; // { challenge_id, mobile_masked }
    this.dashboardSelection = { flockGroupId: "" };
    // ✅ موج ۱۳.۱۰.۱ — آیا کاربر خودش گله را انتخاب کرده است؟
    //    اگر بله، «انتخاب پیش‌فرض = آخرین گله» هرگز رویش نمی‌نویسد.
    this.dashboardUserPicked = false;
    this.extraBound = false;
    // ✅ موج ۱۳.۹ — وضعیت نصب‌پذیری (PWA)
    this.installEvent = null;
    this.installBound = false;
    // ✅ فاز ۱۴.۰ (فاز ۵) — سند برندینگ (در نبود شبکه: null ⇒ ظاهر امروز)
    this.siteBranding = null;
    this.initInstallPrompt();
  },

  // ============================================================
  //  ✅ فاز ۱۴.۰ (فاز ۵) — برندینگ مدیریت‌شده در پوستهٔ پورتال
  // ------------------------------------------------------------
  //  🔁 «رندر اول، محتوا بعد»: هیرو با لوگو/چیپ امروز ساخته می‌شود و
  //     اگر سند `global.branding` رسید، فقط همان دو عنصر بازنویسی
  //     می‌شوند (بدون re-render فهرست‌ها/کارت‌ها).
  //  🔒 تصویر فقط با `safeAsset` (آینهٔ قاعدهٔ سرور) و alt با متن
  //     امن؛ هیچ درپوش خام `innerHTML` ساخته نمی‌شود.
  // ============================================================
  async hydrateBranding() {
    let snapshot = null;
    try {
      snapshot = await siteContentService.load();
    } catch {
      snapshot = null;
    }

    const content = snapshot && snapshot.content;
    const branding = content ? content["global.branding"] : null;
    this.siteBranding =
      branding && typeof branding === "object" ? branding : null;
    this.paintHeroBranding();
  },

  paintHeroBranding() {
    const hero = this.el("portalHero");
    if (!hero || typeof hero.querySelector !== "function") return;

    const branding = this.siteBranding || {};

    const logo = hero.querySelector(".portal-hero__logo");
    if (logo) {
      const src = safeAsset(branding.logoUrl);
      if (src) logo.src = src;
      logo.alt = String(branding.logoAlt || "").trim();
    }

    const eyebrow = hero.querySelector(".portal-hero__eyebrow-text");
    const shortName = String(branding.companyShortName || "").trim();
    if (eyebrow && shortName) {
      eyebrow.textContent = `پورتال مشتری · ${shortName}`;
    }

    return null;
  },

  // گیت UI برای «ویرایش پروفایل» — منبع اول: پاسخ سرور (features)
  canEditProfile() {
    const features = this.data && this.data.features;
    if (features && typeof features.can_edit_profile === "boolean") {
      return features.can_edit_profile;
    }
    const service = typeof window !== "undefined" ? window.permissionService : null;
    if (!service || typeof service.can !== "function") return false;
    if (typeof service.hasData === "function" && !service.hasData()) return false;
    return Boolean(service.can("customer.portal.profile.edit"));
  },

  canExportDashboard() {
    const features = this.data && this.data.features;
    if (features && typeof features.dashboard_export === "boolean") {
      return features.dashboard_export;
    }
    return this.canPermission("customer.portal.dashboard.export");
  },

  canCompareDashboard() {
    const features = this.data && this.data.features;
    if (features && typeof features.dashboard_compare === "boolean") {
      return features.dashboard_compare;
    }
    return this.canPermission("customer.portal.dashboard.compare");
  },

  // گیت UI برای «تحلیل داشبورد» (استاندارد نژاد) — منبع اول: پاسخ سرور
  // ✅ موج ۱۳.۲۰ — چرا لازم شد؟ دادهٔ استاندارد نژاد از
  //    GET /portal/dashboard/analysis می‌آید که در اسکیمای مشترک *دو* کلید
  //    می‌خواهد (dashboard + dashboard.analysis)، ولی گیت قبلی فقط
  //    charts.standards بود؛ اگر مدیر فقط dashboard.analysis را می‌بست،
  //    کلاینت درخواستی می‌فرستاد که قطعاً ۴۰۳ بود و UI خطا نشان می‌داد.
  canOpenDashboardAnalysis() {
    const features = this.data && this.data.features;
    if (features && typeof features.dashboard_analysis === "boolean") {
      return features.dashboard_analysis;
    }
    return this.canPermission("customer.portal.dashboard.analysis");
  },

  // کمکی: مجوز کلاینت با fail-open (هم‌قاعده با canSee)
  canPermission(key) {
    const service = typeof window !== "undefined" ? window.permissionService : null;
    if (!service || typeof service.can !== "function") return true;
    if (typeof service.hasData === "function" && !service.hasData()) return true;
    return Boolean(service.can(key));
  },

  // ===== اتصال رویدادها (یک‌بار) =====
  bindExtra() {
    if (this.extraBound) return;
    if (typeof document === "undefined" || !document.addEventListener) return;
    this.extraBound = true;

    const profileBody = this.el(EXTRA_TABS.profile.bodyId);
    if (profileBody) {
      profileBody.addEventListener("click", (event) => {
        const target = event.target;
        if (target.closest("[data-profile-edit]")) return this.showProfileEditor();
        if (target.closest("[data-profile-cancel]")) return this.hideProfileEditor();
        if (target.closest("[data-profile-save]")) return this.saveProfile();
        if (target.closest("[data-profile-mobile-open]")) return this.startMobileChange();
        if (target.closest("[data-mobile-request]")) return this.submitMobileRequest();
        if (target.closest("[data-mobile-resend]")) return this.submitMobileRequest(true);
        if (target.closest("[data-mobile-confirm]")) return this.submitMobileConfirm();
        if (target.closest("[data-mobile-cancel]")) return this.cancelMobileChange();
        return null;
      });
    }

    const dashboardBody = this.el(EXTRA_TABS.dashboard.bodyId);
    if (dashboardBody) {
      dashboardBody.addEventListener("click", (event) => {
        const target = event.target;
        if (target.closest("[data-dashboard-apply]")) return this.applyDashboardSelection();
        if (target.closest("[data-dashboard-export]")) return this.exportDashboardCsv();
        return null;
      });
      dashboardBody.addEventListener("change", (event) => {
        const select = event.target.closest("[data-dashboard-flock]");
        if (select) {
          // ✅ انتخاب دستی => پیش‌فرض خودکار دیگر اعمال نمی‌شود
          this.dashboardUserPicked = true;
          this.dashboardSelection = { flockGroupId: select.value || "" };
          return this.applyDashboardSelection();
        }

        const state = this.extra.dashboard;

        // ✅ انتخاب چندگله‌ای «استاندارد نژاد»
        const standardFlock = event.target.closest("[data-standards-flock]");
        if (standardFlock) {
          const id = Number(standardFlock.getAttribute("data-standards-flock"));
          const current = new Set(
            state.standardFlocks.length
              ? state.standardFlocks
              : (state.analysis && state.analysis.flocks && state.analysis.flocks.length
                  ? [state.analysis.flocks[0].flock && state.analysis.flocks[0].flock.id]
                  : []
                ).filter(Boolean),
          );
          if (standardFlock.checked) {
            if (current.size >= 5) {
              standardFlock.checked = false;
              return null;
            }
            current.add(id);
          } else {
            current.delete(id);
          }
          state.standardFlocks = [...current].slice(0, 5);
          return this.renderStandardsBlock();
        }

        const standardBand = event.target.closest("[data-standards-band]");
        if (standardBand) {
          state.standardBand = Boolean(standardBand.checked);
          return this.renderStandardsBlock();
        }

        // ✅ ۱۴.۳ — کنترل‌های همان کارت «روند وزن هفتگی» (یک نمودار)
        //  scope جدا از داشبورد تا رویدادها با هم تداخل نکنند.
        const weekTrendScope = event.target.closest("[data-week-trend-controls]");
        if (weekTrendScope) {
          const weekTrend = state.weekTrend;
          const repaint = () =>
            this.renderChart((this.sections.weeks || {}).items || []);
          const indicator = event.target.closest("[data-trend-indicator]");
          if (indicator) {
            weekTrend.indicator = indicator.value || "weight";
            return repaint();
          }
          const flock = event.target.closest("[data-trend-flock]");
          if (flock) {
            const key = String(flock.getAttribute("data-trend-flock") || "");
            const current = new Set(weekTrend.flockKeys);
            if (flock.checked) {
              if (current.size >= 5) {
                flock.checked = false;
                return null;
              }
              current.add(key);
            } else {
              current.delete(key);
            }
            weekTrend.flockKeys = [...current].slice(0, 5);
            return repaint();
          }
          const from = event.target.closest("[data-trend-from]");
          if (from) {
            weekTrend.fromWeek = from.value || "";
            return repaint();
          }
          const to = event.target.closest("[data-trend-to]");
          if (to) {
            weekTrend.toWeek = to.value || "";
            return repaint();
          }
        }

        // ✅ نمودار روند: شاخص / گله‌ها / بازهٔ هفته
        const trend = state.trend;
        const trendIndicator = event.target.closest("[data-trend-indicator]");
        if (trendIndicator) {
          trend.indicator = trendIndicator.value || "weight";
          return this.renderDashboardTrend();
        }
        const trendFlock = event.target.closest("[data-trend-flock]");
        if (trendFlock) {
          const key = String(trendFlock.getAttribute("data-trend-flock") || "");
          const current = new Set(trend.flockKeys);
          if (trendFlock.checked) {
            if (current.size >= 5) {
              trendFlock.checked = false;
              return null;
            }
            current.add(key);
          } else {
            current.delete(key);
          }
          trend.flockKeys = [...current].slice(0, 5);
          return this.renderDashboardTrend();
        }
        const trendFrom = event.target.closest("[data-trend-from]");
        if (trendFrom) {
          trend.fromWeek = trendFrom.value || "";
          return this.renderDashboardTrend();
        }
        const trendTo = event.target.closest("[data-trend-to]");
        if (trendTo) {
          trend.toWeek = trendTo.value || "";
          return this.renderDashboardTrend();
        }
        return null;
      });
    }
  },

  // ============================================================
  // ✅ موج ۱۳.۹ — «نصب اپلیکیشن» (Add to Home Screen)
  // ------------------------------------------------------------
  // 🔒 چرا دستی و نه خودکار؟ مرورگر با رویداد beforeinstallprompt
  //    اجازهٔ نمایش می‌دهد؛ ما preventDefault می‌کنیم تا فقط با
  //    تصمیم کاربر (کلیک روی دکمهٔ خودمان) پرسش نصب باز شود.
  // 🔒 سه حالت «هرگز نمایش نده»:
  //    ۱) از قبل نصب شده (display-mode: standalone / navigator.standalone)
  //    ۲) کاربر قبلاً «بستن» را زده (localStorage)
  //    ۳) مرورگر پشتیبانی نمی‌کند و iOS هم نیست (دکمه بی‌فایده است)
  // ============================================================
  initInstallPrompt() {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    if (this.isInstalledApp()) return;
    if (this.installDismissed()) return;
    this.bindInstallPrompt();
  },

  // نصب‌شده است؟ (اپ مستقل روی صفحهٔ اصلی)
  isInstalledApp() {
    if (typeof window === "undefined") return false;
    if (window.navigator && window.navigator.standalone === true) return true;
    if (typeof window.matchMedia !== "function") return false;
    return Boolean(window.matchMedia("(display-mode: standalone)").matches);
  },

  // کاربر اخیراً نوار را بسته است؟
  // ✅ ۱۳.۲۵.۱ — مقدار «"1"» قدیمی (قبل از این موج) منقضی تلقی می‌شود تا
  //    گوشی‌هایی که یک‌بار بستن را زده‌اند از بن‌بست «هرگز نصب نکن» خارج شوند.
  installDismissed() {
    try {
      const stamp = Number(window.localStorage.getItem(INSTALL_DISMISS_KEY) || 0);
      if (!Number.isFinite(stamp) || stamp <= 0) return false;
      return Date.now() - stamp < INSTALL_DISMISS_TTL_MS;
    } catch (error) {
      return void error;
    }
  },

  bindInstallPrompt() {
    if (this.installBound) return;
    if (typeof window.addEventListener !== "function") return;
    this.installBound = true;

    const box = this.el(PORTAL_INSTALL_ID);
    if (box) {
      box.addEventListener("click", (event) => {
        const target = event.target;
        if (target.closest("[data-portal-install]")) return this.promptInstall();
        if (target.closest("[data-portal-install-dismiss]")) return this.dismissInstall();
        return null;
      });
    }

    // مرورگر می‌گوید «نصب ممکن است» ⇒ نوار را باز کن
    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      this.installEvent = event;
      this.showInstallBox();
    });

    // نصب انجام شد ⇒ نوار برای همیشه برود
    window.addEventListener("appinstalled", () => {
      this.installEvent = null;
      this.hideInstallBox();
    });

    // iOS/Safari رویداد نصب نمی‌فرستد ⇒ فقط راهنمای متنی
    if (this.isIosSafari()) this.showInstallBox({ hintOnly: true });
  },

  // iOS است و Safari؟ (Chrome/Firefox روی iOS نمی‌توانند نصب کنند)
  isIosSafari() {
    if (typeof window === "undefined") return false;
    const userAgent = window.navigator && window.navigator.userAgent;
    if (!userAgent) return false;
    if (!/iphone|ipad|ipod/i.test(userAgent)) return false;
    return /safari/i.test(userAgent) && !/crios|fxios|edgios|chrome/i.test(userAgent);
  },

  showInstallBox(options = {}) {
    const box = this.el(PORTAL_INSTALL_ID);
    if (!box) return;
    const hintOnly = options.hintOnly === true;
    const hint = this.el(PORTAL_INSTALL_HINT_ID);
    const action = this.el(PORTAL_INSTALL_ACTION_ID);
    // ✅ ۱۳.۲۵.۲ — متن پیش‌فرض راهنما بازگردانده می‌شود (شاید قبلاً
    //    با گام‌های «راهنمای دستی» جایگزین شده باشد).
    if (hint) {
      hint.textContent = INSTALL_HINT_DEFAULT;
      hint.hidden = !hintOnly;
    }
    // در iOS دکمهٔ نصب کار نمی‌کند ⇒ فقط راهنما
    if (action) action.hidden = hintOnly;
    box.hidden = false;
  },

  hideInstallBox() {
    const box = this.el(PORTAL_INSTALL_ID);
    if (box) box.hidden = true;
  },

  // کلیک روی «نصب اپلیکیشن»
  // ✅ ۱۳.۲۵.۲ — نتیجهٔ userChoice خوانده می‌شود:
  //    accepted ⇒ نوار می‌رود؛ dismissed/timeout/error ⇒ نوار می‌ماند و
  //    راهنمای دستی (گام‌های اندروید/iOS و هشدار localhost) نشان داده می‌شود.
  // 🔒 رویداد ذخیره‌شده یک‌بارمصرف است (محدودیت مرورگر) ⇒ پاک می‌شود.
  async promptInstall() {
    const installEvent = this.installEvent;
    if (!installEvent || typeof installEvent.prompt !== "function") {
      // رویداد در دسترس نیست (مثلاً پس از یک‌بار مصرف) ⇒ راهنمای دستی
      this.showInstallHint("unavailable");
      return;
    }

    let outcome = "error";
    try {
      installEvent.prompt();
      outcome = await this.readInstallOutcome(installEvent);
    } catch (error) {
      notificationService.notifyOnce({
        key: "portal-install-error",
        message: `⚠️ ${this.errorMessageOf(error)}`,
        type: "error",
        cooldownMs: 15000,
      });
      outcome = "error";
    }

    this.installEvent = null;
    console.info(`[PWA] portal install outcome: ${outcome}`);

    if (outcome === "accepted") {
      this.hideInstallBox();
      return;
    }
    this.showInstallHint(outcome);
  },

  // نتیجهٔ userChoice با سقف زمانی.
  // 🔒 اگر مرورگر پرمپت را نشان ندهد، Promise هرگز resolve نمی‌شود و
  //    دکمه برای همیشه «هیچ کاری نمی‌کند»؛ سقف زمانی این سکوت را می‌شکند.
  readInstallOutcome(installEvent, timeoutMs = INSTALL_PROMPT_TIMEOUT_MS) {
    const choice = installEvent && installEvent.userChoice;
    if (!choice || typeof choice.then !== "function") return Promise.resolve("dismissed");
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      const timer = setTimeout(() => finish("timeout"), timeoutMs);
      choice.then(
        (result) => {
          clearTimeout(timer);
          finish((result && result.outcome) || "dismissed");
        },
        () => {
          clearTimeout(timer);
          finish("error");
        },
      );
    });
  },

  // راهنمای دستی نصب (به‌جای «هیچ اتفاقی نیفتاد»)
  showInstallHint(outcome) {
    const box = this.el(PORTAL_INSTALL_ID);
    const hint = this.el(PORTAL_INSTALL_HINT_ID);
    const action = this.el(PORTAL_INSTALL_ACTION_ID);
    if (!box || !hint) return;

    const host = String(window.location && window.location.hostname).toLowerCase();
    const isLocal = INSTALL_LOCAL_HOSTS.includes(host);
    const isMobile = /android|iphone|ipad|ipod|mobile/i.test(window.navigator.userAgent || "");

    const steps = [];
    if (isLocal && isMobile) {
      steps.push(
        "آدرس localhost روی گوشی نصب‌شدنی نیست؛ همین سایت را با یک آدرس HTTPS (مثل تونل cloudflared) باز کنید.",
      );
    }
    if (outcome === "timeout" || outcome === "error") {
      steps.push("مرورگر پرمپت نصب را نشان نداد؛ یک‌بار صفحه را تازه کنید.");
    }
    steps.push("اندروید (Chrome): منوی ⋮ ← «نصب برنامه» یا «افزودن به صفحهٔ اصلی».");
    steps.push("آیفون (Safari): دکمهٔ اشتراک‌گذاری ← «Add to Home Screen».");

    hint.textContent = "";
    steps.forEach((text) => {
      const line = document.createElement("span");
      line.className = "portal-install__step";
      line.textContent = text;
      hint.appendChild(line);
    });

    hint.hidden = false;
    if (action) action.hidden = true;
    box.hidden = false;
    console.info(`[PWA] portal install hint shown (${outcome})`);
  },

  // «بستن» ⇒ یک هفته نمایش خودکار را خاموش کن (نه برای همیشه — ۱۳.۲۵.۱)
  dismissInstall() {
    this.installEvent = null;
    this.hideInstallBox();
    try {
      window.localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now()));
    } catch (error) {
      return void error;
    }
  },

  // ===== ورود تب تازه =====
  async loadExtraTab(key) {
    const conf = EXTRA_TABS[key];
    if (!conf) return;
    if (key === "profile") return this.loadProfileTab();
    if (key === "dashboard") return this.loadDashboardTab();
    return undefined;
  },

  setExtraStatus(key, status, message = "") {
    const conf = EXTRA_TABS[key];
    const box = conf ? this.el(conf.statusId) : null;
    if (!box) return;
    if (status === "loading") {
      box.innerHTML = `<span class="portal-tab__loading"><i class="fas fa-spinner fa-spin" aria-hidden="true"></i> در حال دریافت…</span>`;
      return;
    }
    if (status === "error") {
      box.innerHTML = renderNotice(
        "دریافت این بخش ناموفق بود",
        message || "ارتباط با سرور برقرار نشد. سایر بخش‌های پورتال در دسترس هستند.",
        "error",
      );
      return;
    }
    box.innerHTML = "";
  },

  // ============================================================
  // تب «پروفایل من»
  // ============================================================
  async loadProfileTab() {
    const state = this.extra.profile;
    if (state.loading) return;
    state.loading = true;
    this.setExtraStatus("profile", "loading");

    try {
      const data = payloadDataOf(await portalApi.getProfile());
      state.profile = data.profile || null;
      state.canEdit =
        typeof data.can_edit === "boolean" ? data.can_edit : this.canEditProfile();
      state.loaded = true;
      state.loading = false;
      this.renderProfile();
      this.setExtraStatus("profile", "ready");
    } catch (error) {
      state.loading = false;
      this.setExtraStatus("profile", "error", this.errorMessageOf(error));
    }
  },

  renderProfile() {
    const body = this.el(EXTRA_TABS.profile.bodyId);
    const state = this.extra.profile;
    if (!body) return;

    if (!state.profile) {
      body.innerHTML = renderNotice(
        "پروفایل در دسترس نیست",
        "اطلاعات پروندهٔ شما دریافت نشد. لطفاً دوباره تلاش کنید.",
        "info",
      );
      return;
    }

    const editorOpen = this.profileEditing && state.canEdit;
    body.innerHTML = editorOpen
      ? renderProfileEditor(state.profile, {})
      : renderProfileCard(state.profile, { canEdit: state.canEdit });

    if (this.mobileStage) {
      body.insertAdjacentHTML(
        "beforeend",
        renderMobileChangePanel(state.profile, { stage: this.mobileStage }),
      );
    }

    // ✅ تقویم شمسی برای «تاریخ تولد» و هر تاریخ دیگری در پروفایل
    initPortalDatepickers(body);
  },

  showProfileEditor() {
    if (!this.extra.profile.canEdit) return;
    this.profileEditing = true;
    this.mobileStage = null;
    this.renderProfile();
  },

  hideProfileEditor() {
    this.profileEditing = false;
    this.renderProfile();
  },

  // جمع‌آوری مقادیر فرم — فقط فیلدهای data-profile-field
  readProfileForm() {
    const body = this.el(EXTRA_TABS.profile.bodyId);
    const patch = {};
    if (!body) return patch;
    Array.from(body.querySelectorAll("[data-profile-field]")).forEach((input) => {
      const field = input.getAttribute("data-profile-field");
      if (!field) return;
      patch[field] =
        field === "date_of_birth"
          ? readPortalDate(input)
          : String(input.value ?? "").trim();
    });
    return patch;
  },

  showProfileErrors(errors = {}) {
    const box =
      this.el("portalProfileErrors") || this.el("portalMobileErrors");
    if (!box) return;
    const messages = Object.values(errors || {}).filter(Boolean);
    box.innerHTML = messages.length
      ? messages.map((message) => `<span>${String(message)}</span>`).join("")
      : "";
  },

  async saveProfile() {
    const state = this.extra.profile;
    if (!state.canEdit) return;

    const patch = this.readProfileForm();
    this.showProfileErrors({});

    try {
      const data = payloadDataOf(await portalApi.updateProfile(patch));
      state.profile = data.profile || state.profile;
      this.profileEditing = false;
      this.renderProfile();
      this.setExtraStatus("profile", "ready");

      const changed = Array.isArray(data.changed) ? data.changed.length : 0;
      notificationService.notifyOnce({
        key: "portal-profile-saved",
        message: changed
          ? `✅ پروفایل به‌روزرسانی شد (${changed} مورد)`
          : "ℹ️ تغییری برای ذخیره وجود نداشت",
        type: "success",
        cooldownMs: 8000,
      });

      // سرور ممکن است شمارنده‌های خلاصه را هم تحت تأثیر قرار دهد
      // (نام/نام مرغداری در هیرو) ⇒ بدون رفرش صفحه، خلاصه دوباره خوانده می‌شود.
      this.refreshSummarySilently();
    } catch (error) {
      const errors = (error && error.errors) || {};
      this.showProfileErrors(
        Object.keys(errors).length
          ? errors
          : { general: this.errorMessageOf(error) },
      );
      notificationService.notifyOnce({
        key: "portal-profile-save-error",
        message: `⚠️ ${this.errorMessageOf(error)}`,
        type: "error",
        cooldownMs: 15000,
      });
    }
  },

  // خلاصه را بی‌صدا (بدون تغییر وضعیت صفحه) تازه می‌کند
  async refreshSummarySilently() {
    try {
      const data = payloadDataOf(await portalApi.getSummary());
      if (!data || !data.customer) return;
      this.data = data;
      this.render(data);
    } catch {
      // نادیده: خلاصهٔ قدیمی هم قابل استفاده است
    }
  },

  // ============================================================
  // تغییر شمارهٔ موبایل — فقط با کد پیامکی (سه گام سمت کلاینت)
  //   ۱) باز کردن پنل  → ۲) درخواست کد → ۳) تأیید کد
  //   🔒 شمارهٔ فعلی هرگز با PATCH عوض نمی‌شود (سرور هم اجازه نمی‌دهد).
  // ============================================================
  startMobileChange() {
    if (!this.extra.profile.canEdit) return;
    this.profileEditing = false;
    this.mobileStage = "request";
    this.mobileChallenge = null;
    this.renderProfile();
  },

  cancelMobileChange() {
    this.mobileStage = null;
    this.mobileChallenge = null;
    this.renderProfile();
  },

  async submitMobileRequest(isResend = false) {
    const body = this.el(EXTRA_TABS.profile.bodyId);
    const input = body ? body.querySelector("[data-mobile-input]") : null;
    const raw = input ? input.value : "";
    const mobile = toLatinDigits(raw).replace(/\D/g, "");

    if (!MOBILE_PATTERN.test(mobile)) {
      this.showProfileErrors({
        mobile_number: "شمارهٔ موبایل باید ۱۱ رقم و با ۰۹ شروع شود",
      });
      return;
    }
    this.showProfileErrors({});

    try {
      const data = payloadDataOf(await portalApi.requestMobileChange(mobile));
      this.mobileStage = "confirm";
      this.mobileChallenge = {
        challenge_id: data.challenge_id || "",
        mobile_masked: data.mobile_masked || "",
        mobile_number: mobile,
      };
      this.renderProfile();
      notificationService.notifyOnce({
        key: "portal-mobile-otp-sent",
        message: isResend
          ? "🔄 کد تأیید دوباره ارسال شد"
          : "📩 کد تأیید به شمارهٔ جدید ارسال شد",
        type: "info",
        cooldownMs: 6000,
      });
    } catch (error) {
      this.showProfileErrors({ mobile_number: this.errorMessageOf(error) });
    }
  },

  async submitMobileConfirm() {
    const body = this.el(EXTRA_TABS.profile.bodyId);
    const input = body ? body.querySelector("[data-mobile-code]") : null;
    const code = toLatinDigits(input ? input.value : "").replace(/\D/g, "");

    if (code.length !== 6) {
      this.showProfileErrors({ code: "کد تأیید باید ۶ رقم باشد" });
      return;
    }
    if (!this.mobileChallenge || !this.mobileChallenge.challenge_id) {
      this.showProfileErrors({ code: "چالش تأیید منقضی شده است؛ کد را دوباره بگیرید" });
      return;
    }
    this.showProfileErrors({});

    try {
      const data = payloadDataOf(
        await portalApi.confirmMobileChange({
          challengeId: this.mobileChallenge.challenge_id,
          code,
        }),
      );
      this.mobileStage = null;
      this.mobileChallenge = null;
      if (data.profile) this.extra.profile.profile = data.profile;
      this.renderProfile();
      notificationService.notifyOnce({
        key: "portal-mobile-changed",
        message: "✅ شمارهٔ موبایل تغییر کرد",
        type: "success",
        cooldownMs: 10000,
      });
      this.refreshSummarySilently();
    } catch (error) {
      this.showProfileErrors({ code: this.errorMessageOf(error) });
    }
  },

  // پیام خطای قابل‌فهم (بدون متن خالی یا «HTTP error»)
  errorMessageOf(error) {
    const message = String((error && error.message) || "").trim();
    if (!message || /^HTTP error/i.test(message)) {
      return "ارتباط با سرور برقرار نشد. لطفاً دوباره تلاش کنید.";
    }
    return message;
  },
};

// ✅ بازبینی UI — گروه «داشبورد تحلیلی» در فایل جدا است؛ همین‌جا روی
//    همان mixin سوار می‌شود (یک نمونه، همان prototype، همان ترتیب).
//    ⚠️ باید بعد از تعریف portalExtraMixin باشد (TDZ).
Object.assign(portalExtraMixin, portalDashboardMixin);

// متدهای این فایل روی نمونهٔ PortalService سوار می‌شوند
// (هم‌الگو با mixinهای همین پروژه: Object.assign(X.prototype, obj))
export const applyPortalExtra = (ServiceClass) => {
  Object.assign(ServiceClass.prototype, portalExtraMixin);
  return ServiceClass;
};
