// ============================================================
// features/info-pages/info-pages.service.js
// راه‌انداز مشترک صفحه‌های «درباره ما»، «تماس با ما» و «راهنما»
//  • هدر و فوتر را می‌سازد
//  • محتوای هر صفحه را از منبع واحد (app-info.const.js) پر می‌کند
//  • سپس (فاز ۱۴.۰ — فاز ۴) همان DOM را با محتوای مدیریت‌شدهٔ
//    `page.about` / `page.contact` / `page.help` به‌روزرسانی می‌کند
// ============================================================
import {
  COMPANY,
  SOFTWARE,
  DEVELOPER,
} from "../../core/constants/app-info.const.js";
import { escapeHtml } from "../../core/utils/string.utils.js";
import {
  applyText,
  normalizeText,
} from "../../core/utils/content.utils.js";
import {
  safeHref,
  siteContentService,
} from "../../core/services/site-content.service.js";
import { headerService } from "../../shared/layouts/Header/header.service.js";
import { footerService } from "../../shared/layouts/Footer/footer.service.js";

// نشانی/نام جاری کارخانه — دکمهٔ «کپی آدرس» همین‌ها را کپی می‌کند
// (اگر مدیر نشانی/نام را عوض کند، متن کپی هم به‌روز می‌شود)
let contactAddress = COMPANY.address;
let contactCompanyName = COMPANY.name;

const setText = (id, value) => {
  const el = document.getElementById(id);
  if (el) el.textContent = value ?? "";
};

const fillList = (id, items) => {
  const el = document.getElementById(id);
  if (!el) return;
  el.innerHTML = (items || [])
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join("");
};

// ===== صفحهٔ «درباره ما» =====
const fillAbout = () => {
  if (!document.getElementById("companyName")) return; // این صفحه، درباره ما نیست

  setText("aboutSlogan", `${COMPANY.slogan} — ${SOFTWARE.name} نسخهٔ ${SOFTWARE.versionLabel}`);
  setText("companyName", COMPANY.name);
  setText("companyAbout", COMPANY.about);
  setText("companyGroup", COMPANY.group);
  fillList("companyCapabilities", COMPANY.capabilities);
  fillList("companyCertificates", COMPANY.certificates);
  fillList("companyAwards", COMPANY.awards);

  setText("softwareName", `${SOFTWARE.name} — ${SOFTWARE.fullName}`);
  setText("softwareSummary", SOFTWARE.summary);
  setText("softwareVersion", SOFTWARE.versionLabel);
  setText("softwareStartYear", SOFTWARE.startYear);
  setText("softwareLicense", SOFTWARE.license);
  fillList("softwareFeatures", SOFTWARE.features);

  setText("devName", DEVELOPER.name);
  setText("devRole", DEVELOPER.role);
  setText("devNote", DEVELOPER.note);

  const email = document.getElementById("devEmail");
  if (email) {
    email.textContent = DEVELOPER.email;
    email.href = `mailto:${DEVELOPER.email}`;
  }
  const github = document.getElementById("devGithub");
  if (github) {
    github.textContent = DEVELOPER.githubLabel;
    github.href = DEVELOPER.github;
  }
};

// ===== صفحهٔ «تماس با ما» =====
const fillContact = () => {
  const phoneWrap = document.getElementById("contactPhones");
  if (!phoneWrap) return; // این صفحه، تماس با ما نیست

  phoneWrap.innerHTML = COMPANY.phones
    .map(
      (phone, index) => `
      <div class="contact-item">
        <i class="fas fa-phone"></i>
        <div>
          <strong>تلفن ${index + 1}</strong>
          <a href="tel:${escapeHtml(COMPANY.phonesRaw[index] || "")}" dir="ltr">${escapeHtml(phone)}</a>
        </div>
      </div>`,
    )
    .join("");

  setText("contactAddress", COMPANY.address);
  setText("contactCompanyName", COMPANY.name);

  const website = document.getElementById("contactWebsite");
  if (website) {
    website.textContent = COMPANY.websiteLabel;
    website.href = COMPANY.website;
  }

  const supportEmail = document.getElementById("contactSupportEmail");
  if (supportEmail) {
    supportEmail.textContent = DEVELOPER.email;
    supportEmail.href = `mailto:${DEVELOPER.email}`;
  }

  const github = document.getElementById("contactGithub");
  if (github) {
    github.textContent = DEVELOPER.githubLabel;
    github.href = DEVELOPER.github;
  }

  // دکمهٔ کپی آدرس
  const copyBtn = document.getElementById("contactCopyAddress");
  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      const text = `${contactCompanyName} — ${contactAddress}`;
      try {
        await navigator.clipboard.writeText(text);
        copyBtn.innerHTML = '<i class="fas fa-check"></i> کپی شد';
        setTimeout(() => {
          copyBtn.innerHTML = '<i class="fas fa-copy"></i> کپی آدرس';
        }, 2000);
      } catch {
        copyBtn.innerHTML = '<i class="fas fa-times"></i> کپی نشد';
      }
    });
  }
};

// ============================================================
//  محتوای مدیریت‌شدهٔ سه صفحهٔ اطلاعاتی — فاز ۱۴.۰ (فاز ۴)
//  ------------------------------------------------------------
//  🔁 همان قرارداد فازهای ۲ و ۳ («رندر اول، محتوا بعد»):
//     صفحه با همان مارک‌آپ/متن امروز بالا می‌آید (fillAbout/fillContact)،
//     بعد اگر API سند `page.about|contact|help` را بدهد فقط همان DOM
//     بازنویسی می‌شود. فیلد خالی ⇒ مقدار فعلی دست‌نخورده؛ نبود شبکه ⇒
//     صفر تغییر و صفر توست.
//  🔒 متن‌ها با textContent/escapeHtml، آدرس‌ها با safeHref (لایهٔ دوم).
//  🧩 «راهنما» امروز متن ثابت دارد؛ برای فیلدهای مدیریت‌شده‌اش
//     (`intro`/`faqs`/`contactHint`) عناصر `hidden` در HTML آماده شده‌اند
//     تا در حالت پیش‌فرض هیچ چیز اضافه‌ای دیده نشود.
// ============================================================
const el = (id) => document.getElementById(id);

// فهرست <li> را فقط وقتی بازسازی می‌کند که با متن فعلی تفاوت داشته باشد
const applyItems = (id, items) => {
  const list = el(id);
  if (!list) return;

  const values = (Array.isArray(items) ? items : [])
    .map((item) => normalizeText(item))
    .filter(Boolean);
  if (!values.length) return; // مقدار خالی ⇒ همان مقدار فعلی

  const current = Array.from(list.children).map((child) =>
    normalizeText(child.textContent),
  );
  const unchanged =
    current.length === values.length &&
    values.every((value, index) => value === current[index]);
  if (unchanged) return;

  list.innerHTML = values
    .map((value) => `<li>${escapeHtml(value)}</li>`)
    .join("");
};

// بند اختیاری (پیش‌فرض `hidden`): فقط با متن معتبر دیده می‌شود
const applyOptionalParagraph = (id, value) => {
  const node = el(id);
  if (!node) return;

  const text = normalizeText(value);
  node.hidden = !text;
  if (!text) {
    if (node.textContent) node.textContent = "";
    return;
  }
  applyText(node, text);
};

// ردیف اختیاری کارت تماس (hours): نگه‌دارنده + متن
const applyOptionalRow = (itemId, textId, value) => {
  const item = el(itemId);
  if (!item) return;

  const text = normalizeText(value);
  item.hidden = !text;
  if (!text) {
    const node = el(textId);
    if (node && node.textContent) node.textContent = "";
    return;
  }
  applyText(el(textId), text);
};

// ارقام فارسی/عربی ⇒ ASCII (برای ساخت href تلفن از متن نمایشی)
const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const toAsciiDigits = (value) =>
  String(value ?? "").replace(/[\u06F0-\u06F9\u0660-\u0669]/g, (char) => {
    const fa = FA_DIGITS.indexOf(char);
    return String(fa >= 0 ? fa : AR_DIGITS.indexOf(char));
  });

const telDigits = (value) => {
  const digits = toAsciiDigits(value).replace(/[^\d+]/g, "");
  return digits.length >= 3 ? digits : "";
};

// تلفن‌ها: بازسازی فقط اگر فهرست سرور با آنچه در DOM هست تفاوت کند
const applyPhones = (phones) => {
  const wrap = el("contactPhones");
  if (!wrap) return;

  const rows = (Array.isArray(phones) ? phones : [])
    .map((phone) => ({ label: normalizeText(phone), tel: telDigits(phone) }))
    .filter((row) => row.label && row.tel);
  if (!rows.length) return;

  const current = Array.from(wrap.querySelectorAll(".contact-item")).map((item) => {
    const link = item.querySelector("a");
    return {
      label: link ? normalizeText(link.textContent) : "",
      href: link ? link.getAttribute("href") || "" : "",
    };
  });
  const unchanged =
    current.length === rows.length &&
    rows.every(
      (row, index) =>
        row.label === current[index].label && `tel:${row.tel}` === current[index].href,
    );
  if (unchanged) return;

  wrap.innerHTML = rows
    .map(
      (row, index) => `
      <div class="contact-item">
        <i class="fas fa-phone"></i>
        <div>
          <strong>تلفن ${index + 1}</strong>
          <a href="tel:${escapeHtml(row.tel)}" dir="ltr">${escapeHtml(row.label)}</a>
        </div>
      </div>`,
    )
    .join("");
};

// ایمیل شرکت: فهرست جدا از «ایمیل پشتیبانی نرم‌افزار» (پیش‌فرض خالی ⇒ پنهان)
const EMAIL_RE = /^[^\s@<>"'`,;]+@[^\s@<>"'`,;]+\.[^\s@<>"'`,;]+$/;

const applyEmails = (emails) => {
  const item = el("contactEmailsItem");
  const holder = el("contactEmails");
  if (!item || !holder) return;

  const values = (Array.isArray(emails) ? emails : [])
    .map((email) => normalizeText(email))
    .filter((email) => EMAIL_RE.test(email));

  if (!values.length) {
    item.hidden = true;
    if (holder.textContent) holder.textContent = "";
    return;
  }

  holder.innerHTML = values
    .map((email) => `<a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a>`)
    .join(" · ");
  item.hidden = false;
};

// نقشه: همان آدرس با safeHref، فقط به‌صورت لینک (نه iframe)
const applyMap = (value) => {
  const item = el("contactMapItem");
  const link = el("contactMap");
  if (!item || !link) return;

  const href = safeHref(value);
  if (!href || href === "#") {
    item.hidden = true;
    if (link.getAttribute("href") !== "#") link.setAttribute("href", "#");
    return;
  }

  link.setAttribute("href", href);
  item.hidden = false;
};

// ===== صفحهٔ «درباره ما» =====
// بلوک‌های سوم به بعدِ `sections` در `#aboutSections` (پیش‌فرض hidden)
const applyAboutSections = (sections) => {
  const wrap = el("aboutSections");
  if (!wrap) return;

  const rows = (Array.isArray(sections) ? sections : [])
    .map((section) => ({
      heading: normalizeText(section && section.heading),
      body: normalizeText(section && section.body),
    }))
    .filter((row) => row.body);

  if (!rows.length) {
    wrap.hidden = true;
    return;
  }

  wrap.innerHTML = rows
    .map(
      (row) =>
        `${row.heading ? `<h3>${escapeHtml(row.heading)}</h3>` : ""}` +
        `<p>${escapeHtml(row.body)}</p>`,
    )
    .join("");
  wrap.hidden = false;
};

const applyAboutContent = (content) => {
  applyText(el("aboutTitle"), content.title);

  // زیرعنوان همان خط امروز است: «شعار — نام نرم‌افزار نسخهٔ X»
  //  ⇒ مدیر بخش شعار را عوض می‌کند و شمارهٔ نسخه همیشه از کد می‌آید
  //    (بدون خطر کهنه‌شدن نسخه در دیتابیس).
  const slogan = normalizeText(content.subtitle);
  if (slogan) {
    applyText(
      el("aboutSlogan"),
      `${slogan} — ${SOFTWARE.name} نسخهٔ ${SOFTWARE.versionLabel}`,
    );
  }

  // دو بخش اول = دو بند معرفی شرکت در کارت اول
  const sections = Array.isArray(content.sections) ? content.sections : [];
  applyText(el("companyAbout"), sections[0] ? sections[0].body : "");
  applyText(el("companyGroup"), sections[1] ? sections[1].body : "");
  applyAboutSections(sections.slice(2));

  applyItems("companyCapabilities", content.capabilities);
  applyItems("companyCertificates", content.certificates);
  applyItems("companyAwards", content.awards);
};

// ===== صفحهٔ «تماس با ما» =====
const applyContactContent = (content) => {
  applyText(el("contactTitle"), content.title);
  applyText(el("contactSubtitle"), content.subtitle);

  // نشانی: هم در DOM و هم در حافظهٔ دکمهٔ «کپی آدرس»
  const address = normalizeText(content.address);
  if (address) {
    applyText(el("contactAddress"), address);
    contactAddress = address;
  }

  applyPhones(content.phones);
  applyEmails(content.emails);
  applyOptionalRow("contactHoursItem", "contactHours", content.workingHours);
  applyMap(content.mapEmbedUrl);
  applyOptionalParagraph("contactNote", content.note);
};

// ===== صفحهٔ «راهنما» =====
// اگر فهرست سرور خالی باشد، شش پرسش ثابتِ صفحه دست‌نخورده می‌ماند
const applyFaqs = (faqs) => {
  const list = el("helpFaqs");
  if (!list) return;

  const rows = (Array.isArray(faqs) ? faqs : [])
    .filter((faq) => faq && faq.visible !== false)
    .map((faq) => ({
      question: normalizeText(faq.question),
      answer: normalizeText(faq.answer),
    }))
    .filter((row) => row.question && row.answer);
  if (!rows.length) return;

  const signature = rows.map((row) => `${row.question}|${row.answer}`).join("\n");
  if (list.dataset.faqSignature === signature) return; // DOM را بی‌دلیل دست نزن

  list.innerHTML = rows
    .map(
      (row) =>
        `<li><strong>${escapeHtml(row.question)}</strong><br>${escapeHtml(row.answer)}</li>`,
    )
    .join("");
  list.dataset.faqSignature = signature;
};

const applyHelpContent = (content) => {
  applyText(el("helpTitle"), content.title);
  applyText(el("helpSubtitle"), content.subtitle);
  applyOptionalParagraph("helpIntro", content.intro);
  applyFaqs(content.faqs);
  applyOptionalParagraph("helpContactHint", content.contactHint);
};

// ===== برندینگ سراسری — فاز ۵ =====
//  🔁 ترتیب اولویت: مقدار امروزِ صفحه < `global.branding` < سند صفحه
//     (مثلاً `page.contact.address` روی `branding.address` می‌نشیند).
//  ⚠️ `supportPhone` عمداً اعمال نمی‌شود: صفحهٔ تماس فهرست اختصاصی
//     `page.contact.phones` دارد و پیش‌فرض برندینگ فقط یک شماره است؛
//     جایگزینی فهرست دو شماره‌ای با یک شماره = تغییر دیدنی بی‌دلیل.
const applyBranding = (branding) => {
  if (!branding || typeof branding !== "object") return;

  const companyName = normalizeText(branding.companyName);
  if (companyName) {
    setText("contactCompanyName", companyName);
    contactCompanyName = companyName;
  }

  const website = safeHref(branding.website);
  const websiteEl = el("contactWebsite");
  if (website && websiteEl) {
    websiteEl.href = website;
    websiteEl.textContent = normalizeText(branding.websiteLabel) || website;
  }

  const supportEmail = normalizeText(branding.supportEmail);
  const supportEmailEl = el("contactSupportEmail");
  if (supportEmail && supportEmailEl && EMAIL_RE.test(supportEmail)) {
    supportEmailEl.textContent = supportEmail;
    supportEmailEl.href = `mailto:${supportEmail}`;
  }

  // نشانی: پیش‌فرض برندینگ (پیش‌فرض کد = همان نشانی امروزِ صفحه)
  const address = normalizeText(branding.address);
  if (address) {
    setText("contactAddress", address);
    contactAddress = address;
  }

  // شعار: همان جای «زیرعنوان» درباره ما؛ سند `page.about` بعداً
  // اگر subtitle بدهد، بازنویسی می‌کند.
  const slogan = normalizeText(branding.slogan);
  if (slogan) {
    setText(
      "aboutSlogan",
      `${slogan} — ${SOFTWARE.name} نسخهٔ ${SOFTWARE.versionLabel}`,
    );
  }
};

// ===== سرویس صفحه =====
const pageContentOf = (snapshot, key) => {
  const content = snapshot && snapshot.content ? snapshot.content[key] : null;
  return content && typeof content === "object" ? content : null;
};

export const infoPagesService = {
  //  یک بار در هر بارگذاری صفحه؛ هرگز خطا/توست نشان نمی‌دهد.
  //  هر سه سند از همان کش مشترک هدر/فوتر می‌آید (درخواست اضافه ندارد).
  async applySiteContent() {
    let snapshot = null;
    try {
      snapshot = await siteContentService.load();
    } catch {
      snapshot = null;
    }
    if (!snapshot) return;

    // ✅ فاز ۵ — برندینگ سراسری پیش از اسناد صفحه اجرا می‌شود تا
    //    مقدار صفحه‌ای (اگر وجود داشته باشد) روی آن بنشیند.
    applyBranding(pageContentOf(snapshot, "global.branding"));

    if (el("aboutTitle")) {
      const about = pageContentOf(snapshot, "page.about");
      if (about) applyAboutContent(about);
    }
    if (el("contactTitle")) {
      const contact = pageContentOf(snapshot, "page.contact");
      if (contact) applyContactContent(contact);
    }
    if (el("helpTitle")) {
      const help = pageContentOf(snapshot, "page.help");
      if (help) applyHelpContent(help);
    }
  },
};

// ===== راه‌اندازی =====
const boot = async () => {
  try {
    await headerService.init();
  } catch (error) {
    console.error("❌ header init:", error);
  }
  try {
    footerService.init();
  } catch (error) {
    console.error("❌ footer init:", error);
  }

  fillAbout();
  fillContact();

  // محتوای مدیریت‌شده — عمداً await نمی‌شود تا شبکه بوت صفحه را معطل نکند
  // (اول رندر کامل با مقادیر امروز، بعد بازنویسی همان DOM).
  infoPagesService.applySiteContent();
};

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
