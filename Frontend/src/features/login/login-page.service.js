// ============================================================
// features/login/login-page.service.js
// محتوای مدیریت‌شدهٔ «صفحهٔ ورود» — فاز ۱۴.۰ (فاز ۳)
// ------------------------------------------------------------
//  🔁 قرارداد «رندر اول، محتوا بعد»:
//     صفحه با همان مارک‌آپ و متن امروز بالا می‌آید؛ سپس اگر API سند
//     `page.login` را بدهد، همان DOM با مقادیر مدیریت‌شده به‌روزرسانی
//     می‌شود. هر فیلد غایب/خالی ⇒ همان مقدار فعلی دست‌نخورده می‌ماند
//     و اگر API در دسترس نباشد هیچ چیز عوض نمی‌شود (بدون توست/خطا).
//  🔒 همهٔ مقادیر با escapeHtml و safeHref/safeAsset بازبینی می‌شوند
//     (لایهٔ دفاعی دوم؛ قاعدهٔ اصلی در بک‌اند است).
// ============================================================
import { escapeHtml } from "../../core/utils/string.utils.js";
import {
  applyImage,
  applyText,
  normalizeText,
} from "../../core/utils/content.utils.js";
import {
  safeAsset,
  safeHref,
  siteContentService,
} from "../../core/services/site-content.service.js";

const el = (id) => document.getElementById(id);

// ===== لوگو + عنوان + زیرعنوان =====
const applyBranding = (content) => {
  applyImage(el("loginLogo"), safeAsset(content.logoUrl), content.logoAlt);
  applyText(el("loginTitle"), content.title);
  applyText(el("loginSubtitle"), content.subtitle);
};

// ===== لینک «ثبت‌نام مشتری» (برچسب + نمایش/پنهان) =====
//  پنهان‌کردن روی «نگه‌دارندهٔ لینک» انجام می‌شود تا جداکنندهٔ «•»
//  هم با آن برود و پاورقی ناقص/آویزان نشود.
const applyRegisterLink = (content) => {
  applyText(el("loginRegisterLabel"), content.registerLabel);
  const item = el("loginRegisterItem");
  if (item) item.hidden = content.showRegisterLink === false;
};

// ===== لینک‌های سریع (درباره ما · راهنما · تماس با ما) =====
//  فقط وقتی بازسازی می‌شود که فهرست سرور با آنچه در DOM هست تفاوت
//  داشته باشد؛ در حالت پیش‌فرض (DB خالی) هیچ گره‌ای بازنویسی نمی‌شود.
const applyQuickLinks = (items) => {
  const container = el("loginQuickLinks");
  if (!container) return;

  const links = (Array.isArray(items) ? items : [])
    .filter((item) => item && item.visible !== false)
    .map((item) => ({
      label: normalizeText(item.label),
      href: safeHref(item.href),
    }))
    .filter((link) => link.label && link.href);

  container.hidden = links.length === 0;
  if (!links.length) return;

  const current = Array.from(container.querySelectorAll("a")).map((anchor) => ({
    label: normalizeText(anchor.textContent),
    href: anchor.getAttribute("href") || "",
  }));

  const unchanged =
    current.length === links.length &&
    links.every(
      (link, index) =>
        link.label === current[index].label && link.href === current[index].href,
    );
  if (unchanged) return;

  container.innerHTML = links
    .map((link) => `<a href="${escapeHtml(link.href)}">${escapeHtml(link.label)}</a>`)
    .join(" • ");
};

export const loginPageService = {
  //  یک بار در هر بارگذاری صفحه؛ هرگز خطا به کاربر نشان نمی‌دهد
  async applySiteContent() {
    let snapshot = null;
    try {
      snapshot = await siteContentService.load();
    } catch {
      snapshot = null;
    }

    const content =
      snapshot && snapshot.content ? snapshot.content["page.login"] : null;
    if (!content || typeof content !== "object") return;

    applyBranding(content);
    applyRegisterLink(content);
    applyText(el("loginCopyright"), content.copyright);
    applyQuickLinks(content.quickLinks);
  },
};

// اجرای خودکار پس از آماده شدن DOM (صفحه فقط این ماژول را import می‌کند)
if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () =>
      loginPageService.applySiteContent(),
    );
  } else {
    loginPageService.applySiteContent();
  }
}
