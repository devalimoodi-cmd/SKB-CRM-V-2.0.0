// ============================================================
// features/site-content/site-content.schema.js
// «محتوای سایت» — فرادادهٔ فرم پنل ادمین (فاز ۱۴.۰)
// ------------------------------------------------------------
//  🎯 چرا این فایل جدا از بک‌اند است؟
//   • API فهرست (`GET /api/site-content`) فقط **نام** فیلدها را
//     برمی‌گرداند (whitelist سرور)؛ برچسب فارسی، نوع کنترل
//     (textarea / switch / select)، راهنما و قواعد سادهٔ UI باید
//     همین‌جا تعریف شوند.
//   • سقف طول/تعداد عیناً آینهٔ `Backend/config/siteContentDefaults.js`
//     است؛ اگر سرور سخت‌گیرتر باشد، پاسخ ۴۰۰ آن «حرف آخر» را می‌زند.
//
//  ⚠️ هر فیلد تازه در بک‌اند باید این‌جا هم برچسب بگیرد، وگرنه در فرم
//     دیده نمی‌شود. ذخیرهٔ آن فیلد از بین نمی‌رود: سرور فیلدهای غایب
//     بدنه را از سند فعلی/پیش‌فرض پر می‌کند (PUT همیشه کامل است).
//
//  🔒 هیچ متن/مقداری از API در این فایل درج نمی‌شود؛ فقط برچسب‌های
//     ثابتِ کد. درج مقادیر کار `site-content.renderer.js` است.
// ============================================================

// ===== سازندهٔ spec (هم‌شکل با بک‌اند، به‌علاوهٔ label) =====
const text = (label, extra = {}) => ({ type: "text", label, ...extra });
const area = (label, extra = {}) => ({ type: "textarea", label, ...extra });
const link = (label, extra = {}) => ({ type: "link", label, ...extra });
const asset = (label, extra = {}) => ({ type: "asset", label, ...extra });
const icon = (label, extra = {}) => ({ type: "icon", label, ...extra });
const bool = (label, hint = "") => ({ type: "bool", label, hint });
const choose = (label, values, extra = {}) => ({
  type: "enum",
  label,
  values,
  ...extra,
});
const lines = (label, hint, extra = {}) => ({ type: "texts", label, hint, ...extra });
const items = (label, itemFields, extra = {}) => ({
  type: "list",
  label,
  itemFields,
  ...extra,
});

// ===== سقف‌ها ⇔ Backend/config/siteContentDefaults.js → LIMITS =====
const MAX_TEXT = 3000;
const MAX_SHORT = 120;
const MAX_URL = 300;

// ===== آیتم‌های مشترک لیست‌ها =====
const FOOTER_LINK_ITEM = {
  label: text("برچسب", { required: true, max: MAX_SHORT }),
  href: link("نشانی (href)", { required: true, max: MAX_URL }),
  icon: icon("آیکون FontAwesome"),
  visible: bool("نمایش در فوتر"),
};

const SOCIAL_ITEM = {
  label: text("نام شبکه", { required: true, max: MAX_SHORT }),
  href: link("نشانی (href)", { max: MAX_URL, hint: "«#» برای لینک غیرفعال" }),
  icon: icon("آیکون FontAwesome"),
  visible: bool("نمایش در فوتر"),
};

const QUICK_LINK_ITEM = {
  label: text("برچسب", { required: true, max: MAX_SHORT }),
  href: link("نشانی (href)", { required: true, max: MAX_URL }),
  visible: bool("نمایش در صفحهٔ ورود"),
};

// ============================================================
//  برچسب صفحه‌ها (هم‌ترتیب با `SITE_CONTENT_PAGES` بک‌اند)
// ============================================================
export const SITE_CONTENT_PAGE_TITLES = {
  global: "سراسری (لوگو، هدر، فوتر)",
  login: "صفحهٔ ورود",
  register: "صفحهٔ ثبت‌نام",
  about: "درباره ما",
  contact: "تماس با ما",
  help: "راهنما",
};

export const SITE_CONTENT_PAGE_ORDER = Object.keys(SITE_CONTENT_PAGE_TITLES);

// ============================================================
//  فرادادهٔ هر سند — ترتیب کلیدها = ترتیب فیلدها در فرم
// ============================================================
export const SITE_CONTENT_DOC_META = {
  "global.branding": {
    title: "برندینگ",
    icon: "fas fa-palette",
    description:
      "نام شرکت، شعار، لوگو و راه‌های پشتیبانی. این مقادیر مرجع هویت برند هستند و در هدر/فوتر و صفحه‌ها استفاده می‌شوند.",
    fields: {
      logoUrl: asset("نشانی لوگو", {
        hint: "فقط /assets/…، /uploads/… یا آدرس http(s) — آپلود: JPG/PNG/WEBP تا ۲MB",
      }),
      logoAlt: text("متن جایگزین لوگو (alt)", { required: true, max: MAX_SHORT }),
      companyName: text("نام کامل شرکت", { required: true, max: MAX_SHORT }),
      companyShortName: text("نام کوتاه شرکت", { required: true, max: MAX_SHORT }),
      slogan: area("شعار شرکت", { max: 300, rows: 2 }),
      website: link("نشانی وب‌سایت", { max: MAX_URL }),
      websiteLabel: text("برچسب نمایش وب‌سایت", { max: MAX_SHORT }),
      supportPhone: text("تلفن پشتیبانی", { max: MAX_SHORT }),
      supportEmail: text("ایمیل پشتیبانی", { max: MAX_SHORT }),
      address: area("نشانی پستی", { max: 300, rows: 2 }),
    },
  },

  "global.header": {
    title: "هدر",
    icon: "fas fa-window-maximize",
    description:
      "لوگو و مقصد «خانه»، دکمه‌های تم/تغییرات و نوار اطلاعیهٔ بالای همهٔ صفحه‌ها.",
    fields: {
      logoUrl: asset("نشانی لوگو", { hint: "خالی = لوگوی سند «برندینگ»" }),
      logoAlt: text("متن جایگزین لوگو (alt)", { max: MAX_SHORT }),
      homeHref: link("مقصد آیتم «داشبورد»", { max: MAX_URL, hint: "مثال: /dashboard" }),
      announcementActive: bool("نمایش نوار اطلاعیه"),
      announcementText: area("متن نوار اطلاعیه", { max: 300, rows: 2 }),
      announcementTone: choose("رنگ نوار اطلاعیه", ["info", "success", "warning"], {
        valueLabels: { info: "اطلاع‌رسانی", success: "موفقیت", warning: "هشدار" },
      }),
      announcementHref: link("لینک نوار اطلاعیه", { max: MAX_URL }),
      showThemeToggle: bool("نمایش دکمهٔ تغییر تم"),
      showWhatsNew: bool("نمایش دکمهٔ «تغییرات جدید»"),
    },
  },

  "global.footer": {
    title: "فوتر",
    icon: "fas fa-grip-lines",
    description:
      "متن زیر آیکون ©، لینک‌های میان‌بر، شبکه‌های اجتماعی و نمایش بلوک نسخه/سال.",
    fields: {
      description: area("متن معرفی فوتر", { max: 500, rows: 3 }),
      copyright: area("خط کپی‌رایت", {
        max: 300,
        rows: 2,
        hint: "در خط حقوقی پایین فوتر نمایش داده می‌شود (خالی = فقط سال جاری).",
      }),
      links: items("لینک‌های میان‌بر", FOOTER_LINK_ITEM, { max: 8 }),
      socials: items("شبکه‌های اجتماعی", SOCIAL_ITEM, { max: 8 }),
      showYear: bool("نمایش سال در فوتر", "سال جاری در خط حقوقی پایین فوتر."),
      showVersion: bool("نمایش بلوک نسخه"),
    },
  },

  "page.login": {
    title: "صفحهٔ ورود",
    icon: "fas fa-right-to-bracket",
    description: "سربرگ، زیرعنوان، لینک ثبت‌نام و پاورقی صفحهٔ ورود.",
    fields: {
      logoUrl: asset("نشانی لوگو"),
      logoAlt: text("متن جایگزین لوگو (alt)", { max: MAX_SHORT }),
      title: text("عنوان", { required: true, max: MAX_SHORT }),
      subtitle: area("زیرعنوان", { max: 300, rows: 2 }),
      showRegisterLink: bool("نمایش لینک «ثبت‌نام مشتری»"),
      registerLabel: text("برچسب لینک ثبت‌نام", { max: MAX_SHORT }),
      copyright: area("خط کپی‌رایت پاورقی", { max: 300, rows: 2 }),
      quickLinks: items("لینک‌های میان‌بر پاورقی", QUICK_LINK_ITEM, { max: 6 }),
    },
  },

  "page.register": {
    title: "صفحهٔ ثبت‌نام",
    icon: "fas fa-user-plus",
    description:
      "سربرگ، توضیحات، پیام حالت بسته، یادداشت تأیید خودکار و متن موفقیت.",
    fields: {
      logoUrl: asset("نشانی لوگو"),
      title: text("عنوان", { required: true, max: MAX_SHORT }),
      subtitle: area("زیرعنوان", { max: 300, rows: 2 }),
      note: area("توضیح بالای فرم", { max: 500, rows: 2 }),
      closedMessage: area("پیام «ثبت‌نام بسته است»", { max: 500, rows: 2 }),
      autoApproveNote: area("یادداشت «تأیید خودکار»", { max: 500, rows: 2 }),
      successText: area("متن موفقیت (و پیام انتظار تأیید)", { max: 500, rows: 2 }),
      copyright: area("خط کپی‌رایت پاورقی", { max: 300, rows: 2 }),
    },
  },

  "page.about": {
    title: "درباره ما",
    icon: "fas fa-circle-info",
    description:
      "عنوان، شعار و بخش‌های معرفی شرکت. دو بخش اول در کارت‌های «معرفی شرکت» و «گروه صنعتی» نمایش داده می‌شوند.",
    fields: {
      title: text("عنوان صفحه", { required: true, max: MAX_SHORT }),
      subtitle: area("شعار صفحه", {
        max: 300,
        rows: 2,
        hint: "صفحه آن را در خط «{شعار} — SKB CRM نسخهٔ X» می‌گذارد؛ شمارهٔ نسخه از کد می‌آید.",
      }),
      sections: items(
        "بخش‌های معرفی",
        {
          heading: text("عنوان بخش", { required: true, max: MAX_SHORT }),
          body: area("متن بخش", { max: MAX_TEXT, rows: 4 }),
        },
        {
          max: 8,
          hint: "بخش سوم به بعد در کارت‌های پایین صفحه رندر می‌شود؛ عنوان دو بخش اول فقط برای مرجع است.",
        },
      ),
      capabilities: lines("مزیت‌ها و توانمندی‌ها", "هر خط یک مورد — حداکثر ۳۰ مورد، هر مورد تا ۳۰۰ کاراکتر.", {
        max: 30,
        itemMax: 300,
      }),
      certificates: lines("گواهی‌نامه‌ها", "هر خط یک مورد — حداکثر ۲۰ مورد.", {
        max: 20,
        itemMax: 300,
      }),
      awards: lines("افتخارات", "هر خط یک مورد — حداکثر ۲۰ مورد.", {
        max: 20,
        itemMax: 300,
      }),
    },
  },

  "page.contact": {
    title: "تماس با ما",
    icon: "fas fa-address-book",
    description:
      "نشانی، تلفن‌ها، ایمیل‌ها، ساعات کاری، لینک نقشه و یادداشت پایانی صفحهٔ تماس.",
    fields: {
      title: text("عنوان صفحه", { required: true, max: MAX_SHORT }),
      subtitle: area("زیرعنوان", { max: 300, rows: 2 }),
      address: area("نشانی", { max: 300, rows: 2 }),
      phones: lines("شماره‌های تماس", "هر خط یک شماره؛ ارقام فارسی/عربی به لینک tel تبدیل می‌شوند.", {
        max: 6,
        itemMax: 60,
      }),
      emails: lines("ایمیل‌ها", "هر خط یک ایمیل معتبر — مقدار نامعتبر نادیده گرفته می‌شود.", {
        max: 6,
        itemMax: 120,
      }),
      workingHours: area("ساعات کاری", { max: 300, rows: 2 }),
      mapEmbedUrl: link("لینک نقشه (باز شدن در تب تازه)", {
        max: MAX_URL,
        hint: "فقط لینک؛ نقشه به‌صورت iframe جاسازی نمی‌شود.",
      }),
      note: area("یادداشت پایانی", { max: 500, rows: 2 }),
    },
  },

  "page.help": {
    title: "راهنما",
    icon: "fas fa-circle-question",
    description:
      "عنوان، مقدمه، پرسش‌های رایج و بند راهنمای تماس. فهرست خالی = همان پرسش‌های ثابت امروزِ صفحه.",
    fields: {
      title: text("عنوان صفحه", { required: true, max: MAX_SHORT }),
      subtitle: area("زیرعنوان", { max: 300, rows: 2 }),
      intro: area("بند مقدمه (اختیاری)", {
        max: 1000,
        rows: 3,
        hint: "خالی = بند مخفی می‌ماند.",
      }),
      faqs: items(
        "پرسش‌های رایج",
        {
          question: text("پرسش", { required: true, max: MAX_SHORT }),
          answer: area("پاسخ", { max: MAX_TEXT, rows: 3 }),
          visible: bool("نمایش"),
        },
        { max: 30 },
      ),
      contactHint: area("بند بالای دکمهٔ «رفتن به تماس با ما»", {
        max: 300,
        rows: 2,
        hint: "خالی = بند مخفی می‌ماند.",
      }),
    },
  },
};

// ===== دسترسی‌های امن به فراداده =====
export const siteContentDocMeta = (key) =>
  Object.prototype.hasOwnProperty.call(SITE_CONTENT_DOC_META, key)
    ? SITE_CONTENT_DOC_META[key]
    : null;

export const siteContentDocTitle = (key) => {
  const meta = siteContentDocMeta(key);
  return meta ? meta.title : key;
};

export const siteContentPageTitle = (page) =>
  SITE_CONTENT_PAGE_TITLES[page] || page;

// ترتیب صفحه‌ها از پاسخ سرور می‌آید؛ این فقط fallback است.
export const siteContentPageOrder = (pages) => {
  const fromApi = Array.isArray(pages)
    ? pages.map((entry) => (entry && entry.key) || "").filter(Boolean)
    : [];
  const known = new Set(fromApi);
  return [...fromApi, ...SITE_CONTENT_PAGE_ORDER.filter((page) => !known.has(page))];
};
