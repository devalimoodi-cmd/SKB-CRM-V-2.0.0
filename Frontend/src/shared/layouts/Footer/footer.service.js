// ============================================================
// shared/layouts/Footer/footer.service.js
// فوتر مشترک — ساخت از «محتوای سایت» (فاز ۱۴.۰)
// ------------------------------------------------------------
//  🎯 قرارداد فاز ۲:
//     ۱) ابتدا **بی‌درنگ** با مقادیر پیش‌فرض — عیناً همان متن/لینک/
//        آیکون‌های امروزِ سایت — رندر می‌شود؛ پس اولین رنگ‌آمیزی و
//        چیدمان صفحه هیچ تغییری نمی‌کند و منتظر شبکه نمی‌ماند.
//     ۲) سپس اگر API سند `global.footer` را داد، همان DOM با
//        مقادیر مدیریت‌شده بازسازی می‌شود.
//     اگر API نبود/خطا داد ⇒ مرحلهٔ ۲ اجرا نمی‌شود و همان پیش‌فرض
//     می‌ماند (fallback بی‌صدا).
//
//  🔒 همهٔ مقادیر API با `escapeHtml` درج می‌شوند — حتی با وجود
//     اعتبارسنجی سخت‌گیرانهٔ سرور (لایهٔ دفاعی دوم).
//
//  ✅ فاز ۵ — خط حقوقی پایین فوتر:
//     `copyright` + `showYear` تا فاز ۲ اعمال نمی‌شدند چون مارک‌آپ
//     جداگانه‌ای برایشان نبود. حالا `.footer-legal` ساخته می‌شود:
//     سال جاری (اگر `showYear`) و متن کپیرایت (اگر مدیر وارد کند).
//     پیش‌فرض `copyright` خالی است تا جملهٔ کپیرایتِ `description`
//     دوبار در یک فوتر دیده نشود.
// ============================================================
import {
  siteContentService,
  safeHref,
} from "../../../core/services/site-content.service.js";
import { escapeHtml } from "../../../core/utils/string.utils.js";

// پیش‌فرض‌ها ⇔ Backend/config/siteContentDefaults.js → global.footer
const DEFAULT_FOOTER = {
  description:
    "کلیه حقوق متعلق به واحد تحقیق و توسعه کارخانه ستاره کیان بیرجند است. این سامانه، نرم‌افزار مدیریت ارتباط با مشتریان کارخانه تولید خوراک طیور ستاره کیان بیرجند می‌باشد.",
  links: [
    { label: "درباره ما", href: "/about", icon: "fas fa-info-circle", visible: true },
    { label: "راهنما", href: "/help", icon: "fas fa-question-circle", visible: true },
    { label: "تماس با ما", href: "/contact", icon: "fas fa-envelope", visible: true },
  ],
  socials: [
    { label: "لینکدین", href: "#", icon: "fab fa-linkedin-in", visible: true },
    { label: "تلگرام", href: "#", icon: "fab fa-telegram-plane", visible: true },
    { label: "اینستاگرام", href: "#", icon: "fab fa-instagram", visible: true },
    { label: "واتساپ", href: "#", icon: "fab fa-whatsapp", visible: true },
  ],
  // ✅ فاز ۵ — پیش‌فرض خالی: امروز خط حقوقی جدا در فوتر نداریم؛
  //    `description` خودش جملهٔ کپیرایت را دارد.
  copyright: "",
  showVersion: true,
  showYear: true,
};

const DEFAULT_LINK_ICON = "fas fa-link";
const DEFAULT_SOCIAL_ICON = "fas fa-globe";

class FooterService {
  constructor() {
    this.initialized = false;
    this.elements = {};
    this.version = "2.0.0";
    // آخرین مدل رندرشده (برای refresh بدون از دست دادن محتوای API)
    this.model = DEFAULT_FOOTER;
  }

  init() {
    if (this.initialized) return;

    this.elements = {
      container: document.getElementById("main-footer"),
      year: document.querySelector(".footer .footer-year-text"),
      version: document.querySelector(".footer .footer-version"),
    };

    this.renderFooter();
    this.setupYear();

    this.initialized = true;
    console.log("✅ FooterService initialized");

    // ✅ فاز ۱۴.۰ — به‌روزرسانی بی‌صدا از API (بدون تأخیر در رندر اولیه)
    this.hydrate();
  }

  // ============================================================
  //  رندر فوتر
  //  • بدون force: اگر قبلاً رندرشده باشد کاری نمی‌کند (رفتار قبلی)
  //  • با force: بازسازی از مدل جدید (محتوای API / refresh)
  // ============================================================
  renderFooter(model = DEFAULT_FOOTER, options = {}) {
    const { force = false } = options;
    const container =
      this.elements.container || document.getElementById("main-footer");
    if (!container) return;

    // اگر فوتر قبلاً رندر شده، برمی‌گردیم
    if (!force && container.innerHTML) return;

    this.model = this.normalizeModel(model);
    container.innerHTML = this.template(this.model);

    // رویدادهای هاور برای آیتم‌های فوتر
    this.setupHoverEffects();
  }

  // مدل امن: هر فیلد غایب ⇒ پیش‌فرض؛ آرایهٔ خالی معتبر است (مدیر حذف کرده)
  normalizeModel(model) {
    const source = model && typeof model === "object" ? model : {};

    return {
      description:
        typeof source.description === "string"
          ? source.description
          : DEFAULT_FOOTER.description,
      links: Array.isArray(source.links) ? source.links : DEFAULT_FOOTER.links,
      socials: Array.isArray(source.socials)
        ? source.socials
        : DEFAULT_FOOTER.socials,
      copyright:
        typeof source.copyright === "string"
          ? source.copyright
          : DEFAULT_FOOTER.copyright,
      showVersion: source.showVersion !== false,
      showYear: source.showYear !== false,
    };
  }

  // آیتم‌های معتبر (visible !== false و برچسب + لینک امنِ غیرخالی)
  visibleItems(list) {
    if (!Array.isArray(list)) return [];
    return list.filter(
      (item) =>
        item &&
        item.visible !== false &&
        String(item.label || "").trim() &&
        safeHref(item.href),
    );
  }

  // مارک‌آپ فوتر — ساختار دقیقاً همان ساختار پیش از فاز ۱۴.۰ است
  template(model) {
    const description = escapeHtml(model.description);

    const links = this.visibleItems(model.links)
      .map(
        (link) => `
                    <a href="${escapeHtml(safeHref(link.href))}" class="footer-link">
                        <i class="${escapeHtml(link.icon || DEFAULT_LINK_ICON)}"></i>
                        <span>${escapeHtml(link.label)}</span>
                    </a>`,
      )
      .join("");

    const socials = this.visibleItems(model.socials)
      .map(
        (social) => `
                    <a href="${escapeHtml(safeHref(social.href))}" class="footer-social-icon" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(social.label)}">
                        <i class="${escapeHtml(social.icon || DEFAULT_SOCIAL_ICON)}"></i>
                    </a>`,
      )
      .join("");

    const versionBlock =
      model.showVersion === false
        ? ""
        : `
                <div class="footer-version">
                    <i class="fas fa-code"></i>
                    <span>نسخه <span class="footer-version-text">${escapeHtml(this.version)}</span></span>
                </div>`;

    // ✅ فاز ۵ — خط حقوقی: سال جاری + متن کپیرایت مدیریت‌شده
    //  (هر دو اختیاری‌اند؛ اگر هیچ‌کدام نباشد، هیچ بلوکی ساخته نمی‌شود)
    const yearBlock =
      model.showYear === false
        ? ""
        : `<span class="footer-year">© <span class="footer-year-text">${new Date().getFullYear()}</span></span>`;
    const copyrightText = escapeHtml(String(model.copyright || "").trim());
    const legalBlock =
      !yearBlock && !copyrightText
        ? ""
        : `
                <div class="footer-legal">${yearBlock}${
                  copyrightText
                    ? `<span class="footer-copyright">${copyrightText}</span>`
                    : ""
                }</div>`;

    return `
            <div class="footer-content">
                <div class="footer-description">
                    <i class="fas fa-copyright"></i>
                    <span>${description}</span>
                </div>

                <div class="footer-links">${links}
                </div>

                <div class="footer-social">${socials}
                </div>${versionBlock}${legalBlock}
            </div>
        `;
  }

  // ============================================================
  //  ✅ فاز ۱۴.۰ — اعمال سند `global.footer` روی فوتر
  //  در نبود داده، فوتر فعلی دست‌نخورده می‌ماند (fallback بی‌صدا)
  // ============================================================
  async hydrate() {
    let snapshot = null;
    try {
      snapshot = await siteContentService.load();
    } catch {
      snapshot = null;
    }

    const content = snapshot && snapshot.content;
    const footer = content && content["global.footer"];
    if (!footer || typeof footer !== "object") return;

    this.renderFooter(footer, { force: true });
    this.setupYear();
  }

  setupYear() {
    // ⚠️ فاز ۵ — بعد از هر re-render (hydrate) گرهٔ قبلی از DOM جدا شده
    //    است؛ پس هر بار دوباره پرس‌وجو می‌کنیم (نه از this.elements).
    const yearEl = document.querySelector(".footer .footer-year-text");
    if (yearEl) {
      yearEl.textContent = String(new Date().getFullYear());
    }
  }

  setupHoverEffects() {
    const links = document.querySelectorAll(".footer-link");
    links.forEach((link) => {
      link.addEventListener("mouseenter", () => {
        link.style.transform = "translateY(-1px)";
      });
      link.addEventListener("mouseleave", () => {
        link.style.transform = "translateY(0)";
      });
    });

    const socialIcons = document.querySelectorAll(".footer-social-icon");
    socialIcons.forEach((icon) => {
      icon.addEventListener("mouseenter", () => {
        icon.style.transform = "translateY(-2px) scale(1.05)";
      });
      icon.addEventListener("mouseleave", () => {
        icon.style.transform = "translateY(0) scale(1)";
      });
    });
  }

  // ===== بروزرسانی نسخه =====

  setVersion(version) {
    this.version = version;
    const versionEl = document.querySelector(".footer-version-text");
    if (versionEl) {
      versionEl.textContent = version;
    }
  }

  // ===== رفرش =====

  refresh() {
    // ✅ فاز ۱۴.۰ — بازسازی از آخرین مدل (پیش‌فرض یا محتوای API)
    this.renderFooter(this.model || DEFAULT_FOOTER, { force: true });
    this.setupYear();
  }
}

// ===== Export =====
export const footerService = new FooterService();

// ===== Global =====
if (typeof window !== "undefined") {
  window.FooterService = footerService;
  window.footerService = footerService;
}
