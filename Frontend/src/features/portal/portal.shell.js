// ============================================================
// features/portal/portal.shell.js
// پوستهٔ ناوبری پورتال مشتری — موج ۱۳.۱۷
// ------------------------------------------------------------
//  چه می‌کند؟
//   • ناوبری «منو + زیرمنو» را با حقوق هر آیتم هم‌راستا می‌کند
//     (لایهٔ منو + لایهٔ محتوا + پاسخ sections سرور).
//   • hash routing: #/<menu>/<item> → پنل مربوطه (بدون reload).
//   • drawer موبایل: همبرگری / backdrop / Esc / بستن پس از هر مسیر.
//   • Back/Forward مرورگر کار می‌کند (hashchange).
//
//  🔒 قواعد:
//   ۱) مسیر فقط از فهرست سفید portal.menu.js؛ هیچ شناسه‌ای از URL
//      خوانده نمی‌شود (ضد IDOR). عمق > ۲ بخش ⇒ fallback.
//   ۲) «کش قدیمی مجوزها» (کاربری که صفحه‌اش قبل از دیپلوی باز بوده)
//      باعث «منوی خالی» نمی‌شود: اگر هیچ کلید customer.portal.menu.*
//      شناخته نشود، با کلید محتوا قضاوت می‌کنیم (menuFallbackMode).
//   ۳) هیچ نوشتن/درخواستی در این فایل نیست؛ فقط ناوبری.
// ============================================================
import {
  DEFAULT_PORTAL_ROUTE,
  PORTAL_MENUS,
  PORTAL_ROUTES,
  PORTAL_ROUTE_LIST,
  normalizeHash,
  parseHash,
  resolveRoute,
  routeTitle,
} from "./portal.menu.js";

// همهٔ ردیف‌های مسیر (یک‌بار)
const ROUTE_ENTRIES = PORTAL_ROUTE_LIST.map((route) => PORTAL_ROUTES[route]);

// ============================================================
// mixin — روی PortalService.prototype سوار می‌شود
// ============================================================
export const portalShellMixin = {
  // ===== وضعیت ناوبری =====
  initShell() {
    this.navOpen = false;
    this.activeRoute = "";
    this.routeEntry = null;
    this._shellBound = false;
    this._appBound = false;
  },

  // ===== پوستهٔ اپ: نام کاربر/مزرعه در App Bar و Drawer =====
  paintAppShell(customer = {}) {
    const fullName =
      customer.full_name ||
      customer.fullName ||
      customer.name ||
      [customer.first_name, customer.last_name].filter(Boolean).join(" ") ||
      "پورتال مشتری";
    const farmName =
      customer.farm_name || customer.farmName || customer.farm || "پروندهٔ مشتری";

    const safeText = (id, value) => {
      const node = this.el(id);
      if (node) node.textContent = String(value || "");
    };
    safeText("portalAppName", fullName);
    safeText("portalDrawerName", fullName);
    safeText("portalDrawerFarm", farmName);
  },

  allRoutes() {
    return ROUTE_ENTRIES;
  },

  // ===== آیا کاربر مجوز کلاینت را دارد؟ (fail-open مثل canSee) =====
  canPermissionToken(key) {
    if (!key) return true;
    return Boolean(this.canPermission(key));
  },

  // «کش قدیمی»: هیچ کلید منویی در مجوزهای فعلی نیست
  //  ⇒ کاربر صفحه را قبل از دیپلوی ۱۳.۱۷ باز کرده و کلیدها را نمی‌داند.
  menuFallbackMode() {
    const service = typeof window !== "undefined" ? window.permissionService : null;
    if (!service || typeof service.can !== "function") return true;
    if (typeof service.hasData === "function" && !service.hasData()) return true;
    return !ROUTE_ENTRIES.some((entry) => entry.key && service.can(entry.key));
  },

  // ===== تصمیم دیده‌شدن یک آیتم (دو لایه + پاسخ سرور) =====
  menuAllowed(entry) {
    if (!entry) return false;

    // ۱) لایهٔ محتوا: همان کلیدی که سرور ۴۰۳ می‌دهد
    if (entry.contentKey && !this.canPermissionToken(entry.contentKey)) {
      return false;
    }

    // ۲) پنل مقصد باید برای این کاربر باز باشد (sections سرور / canSee)
    if (!this.canSee(entry.panel)) return false;

    // ۳) لایهٔ منو
    if (!entry.key) return true;

    const service = typeof window !== "undefined" ? window.permissionService : null;
    if (!service || typeof service.can !== "function") return true;
    if (typeof service.hasData === "function" && !service.hasData()) return true;
    if (service.can(entry.key)) return true;

    // کلید منو ناشناخته ⇒ کش قدیمی ⇒ با کلید محتوا قضاوت شد (بالا)
    return this.menuFallbackMode();
  },

  // ===== اعمال مجوز روی DOM ناوبری =====
  applyMenuVisibility() {
    const nav = this.el("portalNav");
    const list = this.el("portalTabs");
    const fallback = this.menuFallbackMode();

    // کش قدیمی: اثر data-permission (که کلید تازه را نمی‌شناسد) پاک شود
    if (fallback) {
      this.all("[data-portal-route]").forEach((node) => {
        if (node.style) node.style.display = "";
      });
    }

    let visibleLinks = 0;
    this.all("[data-portal-route]").forEach((node) => {
      const route = node.getAttribute("data-portal-route");
      const entry = PORTAL_ROUTES[route];
      const show = Boolean(entry) && this.menuAllowed(entry);
      node.hidden = !show;
      if (show) visibleLinks += 1;
      else {
        node.classList.remove("is-active");
        node.removeAttribute("aria-current");
      }
    });

    // منویی که همهٔ آیتم‌هایش بسته است، خودش هم پنهان می‌شود
    PORTAL_MENUS.forEach((menu) => {
      const item = list
        ? Array.from(list.querySelectorAll("[data-portal-menu]")).find(
            (node) => node.getAttribute("data-portal-menu") === menu.id,
          )
        : null;
      if (!item) return;
      const anyVisible = Array.from(
        item.querySelectorAll("[data-portal-route]"),
      ).some((node) => !node.hidden);
      item.hidden = !anyVisible;
    });

    // ✅ Bottom Nav: فقط تب‌های مجاز دیده شوند؛ اگر هیچ‌کدام نبود، خود نوار پنهان شود
    const bottomNav = this.el("portalBottomNav");
    if (bottomNav) {
      const visibleBottom = Array.from(
        bottomNav.querySelectorAll("[data-portal-route]"),
      ).some((node) => !node.hidden);
      bottomNav.hidden = visibleBottom === false;
    }

    if (nav) nav.hidden = visibleLinks === 0;

    const notice = this.el("portalTabsNotice");
    if (notice && visibleLinks === 0) {
      notice.innerHTML = `<div class="portal-notice portal-notice--info" role="status">
        <i class="fas fa-lock" aria-hidden="true"></i>
        <div>
          <div class="portal-notice__title">هیچ بخشی برای شما باز نیست</div>
          <div class="portal-notice__text">
            همهٔ بخش‌های پورتال توسط مدیر سیستم بسته شده است. برای فعال‌سازی با مدیر تماس بگیرید.
          </div>
        </div>
      </div>`;
    }

    return visibleLinks > 0;
  },

  // ===== هم‌راستاسازی ظاهر منو با مسیر فعال =====
  syncNav(route) {
    const entry = PORTAL_ROUTES[route] || null;
    this.activeRoute = route;
    this.routeEntry = entry;

    this.all("[data-portal-route]").forEach((node) => {
      const nodeRoute = node.getAttribute("data-portal-route");
      const nodeEntry = PORTAL_ROUTES[nodeRoute];
      // لینک‌های Bottom Nav به ریشهٔ همان منو اشاره می‌کنند؛ اگر کاربر در
      // زیرمسیر (مثلاً #/weekly/trend) باشد، همان تب باید فعال بماند.
      const sameMenu =
        Boolean(entry && nodeEntry) &&
        entry.menuId === nodeEntry.menuId &&
        node.closest &&
        Boolean(node.closest("#portalBottomNav"));
      const isActive = nodeRoute === route || sameMenu;
      node.classList.toggle("is-active", isActive);
      if (isActive) node.setAttribute("aria-current", "page");
      else node.removeAttribute("aria-current");
    });

    // آکاردئون: منوی فعال باز می‌ماند
    const list = this.el("portalTabs");
    if (list) {
      Array.from(list.querySelectorAll("[data-portal-menu]")).forEach((node) => {
        const id = node.getAttribute("data-portal-menu");
        node.classList.toggle("is-open", Boolean(entry && entry.menuId === id));
      });
    }

    const current = this.el("portalNavCurrent");
    if (current) current.textContent = entry ? entry.label : "";

    if (typeof document !== "undefined") {
      document.title = `${routeTitle(route)} | پورتال SKB`;
    }
  },

  // ===== پیمایش به یک مسیر (hash) =====
  goToRoute(route) {
    const target = parseHash(route) || DEFAULT_PORTAL_ROUTE;
    if (typeof window === "undefined") return this.activateRoute(target);

    const currentHash = normalizeHash(window.location.hash);
    if (currentHash === target) {
      // همان مسیر: بدون ورودی تاریخچه، فقط دوباره فعال کن
      return this.activateRoute(target);
    }

    window.location.hash = target;
    return target;
  },

  // ===== فعال‌سازی مسیر (قلب پوسته) =====
  activateRoute(rawRoute) {
    if (this.state === "unlinked") return "";

    const resolved = resolveRoute(rawRoute, (entry) => this.menuAllowed(entry));
    if (!resolved) return "";

    const entry = PORTAL_ROUTES[resolved];
    if (!entry) return "";

    // هم‌راستاسازی URL: مسیر ناشناخته/ریشهٔ alias با replaceState اصلاح می‌شود
    if (typeof window !== "undefined" && window.history && window.history.replaceState) {
      if (normalizeHash(window.location.hash) !== resolved) {
        window.history.replaceState(null, "", resolved);
      }
    }

    this.routeEntry = entry;
    this.activeRoute = resolved;

    // پنل مقصد (بارگذاری تنبل همان‌جا انجام می‌شود)
    this.activateTab(entry.panel);

    // بازنمایی مسیر داخل پنل‌های چندبخشی (جزئیات سالن / به‌زودی / دوره‌ها)
    if (typeof this.applyRouteView === "function") this.applyRouteView(entry);

    this.syncNav(resolved);
    this.closeNav();
    this.scrollToRoute(entry);
    return resolved;
  },

  // اسکرول به لنگر/فوکوس همان مسیر (اگر نبود، بالای محتوا)
  scrollToRoute(entry) {
    if (typeof document === "undefined") return;
    const id = (entry && (entry.anchor || entry.focus)) || "";
    const scroll = () => {
      const target = id ? this.el(id) : null;
      const scroller = this.el("portalContent");
      if (!target) {
        if (scroller && typeof scroller.scrollTo === "function") {
          try {
            scroller.scrollTo({ top: 0, behavior: "smooth" });
          } catch (error) {
            scroller.scrollTop = 0;
          }
        }
        return;
      }
      if (typeof target.scrollIntoView !== "function") return;
      try {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
      } catch (error) {
        return void error;
      }
    };
    if (typeof window !== "undefined" && window.setTimeout) {
      window.setTimeout(scroll, 40);
      return;
    }
    scroll();
  },

  // ===== drawer موبایل =====
  setNavOpen(open) {
    const wasOpen = this.navOpen;
    this.navOpen = Boolean(open);
    const panel = this.el("portalNavPanel");
    const backdrop = this.el("portalNavBackdrop");
    const toggle = this.el("portalNavToggle");

    if (panel) panel.classList.toggle("is-open", this.navOpen);
    if (backdrop) backdrop.hidden = !this.navOpen;
    if (toggle) toggle.setAttribute("aria-expanded", this.navOpen ? "true" : "false");

    if (typeof document !== "undefined" && document.body) {
      document.body.classList.toggle("portal-nav-open", this.navOpen);
    }

    // ✅ موج ۱۳.۲۵ — مدیریت فوکوس drawer
    //  باز شدن: فوکوس روی اولین لینک منو (وگرنه خود پنل)
    //  بستن: فوکوس به دکمهٔ همبرگری برمی‌گردد (کاربر کیبورد گم نمی‌شود)
    if (this.navOpen && !wasOpen) this.focusNavPanel();
    else if (!this.navOpen && wasOpen) this.restoreNavFocus();

    return this.navOpen;
  },

  // عناصر قابل‌فوکوس داخل drawer (فقط لینک/دکمهٔ فعال)
  navFocusables() {
    const panel = this.el("portalNavPanel");
    if (!panel || typeof panel.querySelectorAll !== "function") return [];
    return Array.from(panel.querySelectorAll("a[href], button:not([disabled])"));
  },

  focusNavPanel() {
    const items = this.navFocusables();
    const target = items[0] || this.el("portalNavPanel");
    if (target && typeof target.focus === "function") {
      try {
        target.focus();
      } catch (error) {
        return void error;
      }
    }
    return null;
  },

  restoreNavFocus() {
    const toggle = this.el("portalNavToggle");
    if (toggle && typeof toggle.focus === "function") {
      try {
        toggle.focus();
      } catch (error) {
        return void error;
      }
    }
    return null;
  },

  openNav() {
    return this.setNavOpen(true);
  },

  closeNav() {
    return this.setNavOpen(false);
  },

  toggleNav() {
    return this.setNavOpen(!this.navOpen);
  },

  // ===== App Bar: تم، پروفایل و خروج =====
  bindAppShell() {
    if (this._appBound) return;
    if (typeof document === "undefined" || !document.addEventListener) return;
    this._appBound = true;

    // ✅ تم از themeService (همان تک‌منبع حقیقت سراسری)
    const themeService =
      typeof window !== "undefined" ? window.themeService : null;
    try {
      if (themeService?.init) themeService.init();
    } catch (error) {
      console.info("ℹ️ portal theme init skipped", error?.message || error);
    }

    const paintThemeIcon = () => {
      const isDark =
        typeof document !== "undefined" &&
        document.documentElement.getAttribute("data-theme") === "dark";
      this.all("#portalThemeToggle i, #portalThemeToggleDrawer i").forEach((icon) => {
        icon.className = isDark ? "fas fa-sun" : "fas fa-moon";
      });
      const drawerIcon = this.el("portalThemeToggleDrawer")?.querySelector("i");
      if (drawerIcon) drawerIcon.className = "fas fa-circle-half-stroke";
    };

    const toggleTheme = () => {
      const isDark =
        typeof document !== "undefined" &&
        document.documentElement.getAttribute("data-theme") === "dark";
      if (themeService?.setTheme) themeService.setTheme(isDark ? "light" : "dark");
      paintThemeIcon();
      return null;
    };

    const themeBtn = this.el("portalThemeToggle");
    if (themeBtn) themeBtn.addEventListener("click", toggleTheme);
    const drawerThemeBtn = this.el("portalThemeToggleDrawer");
    if (drawerThemeBtn) drawerThemeBtn.addEventListener("click", toggleTheme);
    paintThemeIcon();

    // پروفایل: مستقیم به تب «پروندهٔ من» می‌رود و Drawer را می‌بندد.
    const profileBtn = this.el("portalDrawerProfile");
    if (profileBtn) {
      profileBtn.addEventListener("click", () => {
        this.closeNav();
        this.goToRoute("#/profile/me");
      });
    }

    const logoutBtn = this.el("portalLogout");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", () => {
        const auth = typeof window !== "undefined" ? window.authService : null;
        if (auth?.logout) auth.logout("/login");
      });
    }
  },

  // ===== App Bar خودپنهان‌شو (موج ۱۴.۷) =====
  // ------------------------------------------------------------
  //  چرا؟ در موبایل هر پیکسل عمودی مهم است؛ با ۵۲px هدر + ۶۲px نوبار
  //  ~۱۱۴px از صفحه همیشه اشغال بود. حالا هنگام اسکرول به پایین
  //  هدر جمع می‌شود و با اولین اسکرول به بالا (یا رسیدن به ابتدا)
  //  برمی‌گردد. 🔒 بدون position:fixed، بدون تغییر ساختار گرید؛
  //  فقط یک کلاس CSS روی همان هدر.
  // ============================================================
  bindAppbarAutoHide() {
    if (this._appbarBound) return;
    if (typeof document === "undefined" || !document.addEventListener) return;

    const scroller = this.el("portalContent");
    const bar = this.el("portalAppbar");
    if (!scroller || !bar) return;
    this._appbarBound = true;

    const THRESHOLD = 56; // px
    let last = scroller.scrollTop || 0;
    let frame = 0;

    const apply = () => {
      frame = 0;
      const top = scroller.scrollTop || 0;
      const delta = top - last;

      if (top <= 8) {
        bar.classList.remove("is-hidden");
      } else if (delta > 6 && top > THRESHOLD) {
        bar.classList.add("is-hidden");
      } else if (delta < -6) {
        bar.classList.remove("is-hidden");
      }

      last = top;
    };

    scroller.addEventListener(
      "scroll",
      () => {
        if (frame) return;
        // یک‌بار در هر فریم (بدون layout thrash)
        frame =
          typeof window !== "undefined" && window.requestAnimationFrame
            ? window.requestAnimationFrame(apply)
            : setTimeout(apply, 16);
      },
      { passive: true },
    );

    // با هر تغییر مسیر (hash routing)، هدر باید برگردد
    if (typeof window !== "undefined" && window.addEventListener) {
      window.addEventListener("hashchange", () => {
        bar.classList.remove("is-hidden");
        last = scroller.scrollTop || 0;
      });
    }
  },

  // ===== اتصال رویدادها (یک‌بار) =====
  bindShell() {
    if (this._shellBound) return;
    if (typeof document === "undefined" || !document.addEventListener) return;
    this._shellBound = true;

    this.bindAppShell();
    this.bindAppbarAutoHide();

    const toggle = this.el("portalNavToggle");
    if (toggle) toggle.addEventListener("click", () => this.toggleNav());

    const closeBtn = this.el("portalNavClose");
    if (closeBtn) closeBtn.addEventListener("click", () => this.closeNav());

    const backdrop = this.el("portalNavBackdrop");
    if (backdrop) backdrop.addEventListener("click", () => this.closeNav());

    const bottomNav = this.el("portalBottomNav");
    if (bottomNav) {
      bottomNav.addEventListener("click", (event) => {
        const link = event.target.closest("[data-portal-route]");
        if (!link || link.getAttribute("aria-disabled") === "true") return null;
        event.preventDefault();
        return this.goToRoute(link.getAttribute("data-portal-route"));
      });
    }

    // لینک‌های اقدام سریع/کارت‌های داشبورد هم همان router را صدا بزنند
    const main = this.el("portalMain");
    if (main) {
      main.addEventListener("click", (event) => {
        const link = event.target.closest("[data-portal-route]");
        if (!link || link.getAttribute("aria-disabled") === "true") return null;
        event.preventDefault();
        return this.goToRoute(link.getAttribute("data-portal-route"));
      });
    }

    const list = this.el("portalTabs");
    if (list) {
      // هر لینک: data-portal-route (native hash هم کار می‌کند؛ ولی
      // preventDefault می‌کنیم تا کلیک روی مسیر فعلی «بستن drawer» را
      // هم انجام دهد و ورودی تاریخچهٔ تکراری نسازد)
      list.addEventListener("click", (event) => {
        const link = event.target.closest("[data-portal-route]");
        if (!link || link.getAttribute("aria-disabled") === "true") return null;
        event.preventDefault();
        return this.goToRoute(link.getAttribute("data-portal-route"));
      });
    }

    document.addEventListener("keydown", (event) => {
      // ✅ موج ۱۳.۲۵ — تلهٔ فوکوس drawer
      //  بدون این، Tab از آخرین لینک منو به لینک‌های پشتِ backdrop
      //  می‌رفت (کاربر کیبورد/صفحه‌خوان در صفحه گم می‌شد).
      if (event.key === "Tab" && this.navOpen) {
        const items = this.navFocusables();
        if (!items.length) return null;

        const first = items[0];
        const last = items[items.length - 1];
        const active = typeof document !== "undefined" ? document.activeElement : null;
        const toggle = this.el("portalNavToggle");

        if (!event.shiftKey && active === last && typeof first.focus === "function") {
          event.preventDefault();
          first.focus();
          return null;
        }
        if (
          event.shiftKey &&
          (active === first || active === toggle) &&
          typeof last.focus === "function"
        ) {
          event.preventDefault();
          last.focus();
          return null;
        }
        return null;
      }

      if (event.key !== "Escape" && event.key !== "Esc") return null;
      if (!this.navOpen) return null;
      event.preventDefault();
      return this.closeNav();
    });

    if (typeof window !== "undefined" && window.addEventListener) {
      window.addEventListener("hashchange", () => {
        if (!this.initialized) return;
        if (this.state === "unlinked" || this.state === "loading") return;
        this.activateRoute(window.location.hash || "");
      });
    }
  },
};

// متدهای این فایل روی PortalService.prototype سوار می‌شوند
// ⚠️ ترتیب: آخرین mixin (بعد از views/farm/documents/extra) — چون
//    load/activateTab را فقط «تکمیل» می‌کند و loadExtraTab را دست نمی‌زند.
export const applyPortalShell = (ServiceClass) => {
  Object.assign(ServiceClass.prototype, portalShellMixin);
};
