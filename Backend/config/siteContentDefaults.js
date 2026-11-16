// ============================================================
// config/siteContentDefaults.js
// «محتوای پورتال» — مقدار پیش‌فرض هر کلید + طرح اعتبارسنجی (فاز ۱۴.۰)
// ------------------------------------------------------------
//  🔑 چرا پیش‌فرض‌ها در کد ماندند (نه فقط در دیتابیس)؟
//   • اگر ردیفی در `site_contents` نبود، یا `is_active=false` شد،
//     سایت باید **دقیقاً مثل امروز** رندر شود. پیش‌فرضِ کد همان
//     «حالت امن» است و دیتابیس فقط روی آن سوار می‌شود.
//   • این فایل **بدون دیتابیس/express** قابل require است؛ پس تست‌های
//     گارد می‌توانند اعتبارسنجی را بدون اتصال به PostgreSQL بسنجند
//     (هم‌قاعدهٔ services/activityRules.js).
//
//  🧩 ساختار هر سند:  key → { page, fields: { name: spec } }
//     spec.type = text | link | asset | icon | bool | enum | list | texts
//
//  🔒 قواعد امنیتی که در validateSiteContent اعمال می‌شوند:
//   ۱) کلید ناشناخته ⇒ خطا (whitelist بسته؛ هیچ کلید دلخواهی ذخیره نمی‌شود)
//   ۲) فیلد ناشناخته ⇒ خطا (تایپوی مدیر آشکار می‌شود)
//   ۳) متن: بدون تگ HTML/کاراکتر کنترلی + سقف طول
//   ۴) لینک: فقط «#»، مسیر داخلی «/…» یا http(s)؛ هرگز
//      javascript:/data:/vbscript: و «//host» (پروتکل‌نسبی)
//   ۵) تصویر: فقط /uploads/… یا /assets/… یا http(s) — بدون «..»
//   ۶) آیکون: فقط کلاس FontAwesome
//   ۷) سقف تعداد آیتم آرایه‌ها + سقف اندازهٔ کل سند (ضد payload حجیم)
// ============================================================
"use strict";

// ===== صفحه‌ها (برای `GET /api/public/site-content/:page`) =====
const SITE_CONTENT_PAGES = [
  { key: "global", label: "سراسری (لوگو، هدر، فوتر)" },
  { key: "login", label: "صفحهٔ ورود" },
  { key: "register", label: "صفحهٔ ثبت‌نام" },
  { key: "about", label: "درباره ما" },
  { key: "contact", label: "تماس با ما" },
  { key: "help", label: "راهنما" },
];

const PAGE_KEYS = SITE_CONTENT_PAGES.map((entry) => entry.key);

const LIMITS = {
  // سقف اندازهٔ JSON هر سند (کاراکتر) — جلوی سند چند صد کیلوبایتی را می‌گیرد
  MAX_DOC_CHARS: 20000,
  MAX_TEXT: 3000,
  MAX_SHORT_TEXT: 120,
  MAX_URL: 300,
  MAX_LINKS: 8,
  MAX_SOCIALS: 8,
  MAX_FAQS: 30,
  MAX_TEXTS: 30,
};

// ===== ابزار ساخت spec =====
const text = (max = LIMITS.MAX_TEXT, extra = {}) => ({ type: "text", max, ...extra });
const short = (extra = {}) => text(LIMITS.MAX_SHORT_TEXT, extra);
const link = (extra = {}) => ({ type: "link", max: LIMITS.MAX_URL, ...extra });
const asset = (extra = {}) => ({ type: "asset", max: LIMITS.MAX_URL, ...extra });
const icon = (extra = {}) => ({ type: "icon", max: 60, ...extra });
const bool = (extra = {}) => ({ type: "bool", ...extra });
const oneOf = (values, extra = {}) => ({ type: "enum", values, ...extra });
const list = (max, itemFields, extra = {}) => ({ type: "list", max, itemFields, ...extra });
const texts = (max, itemMax = LIMITS.MAX_SHORT_TEXT, extra = {}) => ({
  type: "texts",
  max,
  itemMax,
  ...extra,
});

// ============================================================
//  فیلدهای هر سند — تنها منبع حقیقت نام فیلدها
// ============================================================
const FIELDS = {
  // ---------- سراسری ----------
  "global.branding": {
    logoUrl: asset(),
    logoAlt: short({ required: true }),
    companyName: short({ required: true }),
    companyShortName: short({ required: true }),
    slogan: text(300),
    website: link(),
    websiteLabel: short(),
    supportPhone: short(),
    supportEmail: short(),
    address: text(300),
  },
  "global.header": {
    logoUrl: asset(),
    logoAlt: short(),
    homeHref: link(),
    announcementActive: bool(),
    announcementText: text(300),
    announcementTone: oneOf(["info", "success", "warning"]),
    announcementHref: link(),
    showThemeToggle: bool(),
    showWhatsNew: bool(),
  },
  "global.footer": {
    description: text(500),
    copyright: text(300),
    links: list(LIMITS.MAX_LINKS, {
      label: short({ required: true }),
      href: link({ required: true }),
      icon: icon(),
      visible: bool(),
    }),
    socials: list(LIMITS.MAX_SOCIALS, {
      label: short({ required: true }),
      href: link(),
      icon: icon(),
      visible: bool(),
    }),
    showYear: bool(),
    showVersion: bool(),
  },

  // ---------- صفحه‌های پورتال ----------
  "page.login": {
    logoUrl: asset(),
    logoAlt: short(),
    title: short({ required: true }),
    subtitle: text(300),
    showRegisterLink: bool(),
    registerLabel: short(),
    copyright: text(300),
    quickLinks: list(6, {
      label: short({ required: true }),
      href: link({ required: true }),
      visible: bool(),
    }),
  },
  "page.register": {
    logoUrl: asset(),
    title: short({ required: true }),
    subtitle: text(300),
    note: text(500),
    closedMessage: text(500),
    autoApproveNote: text(500),
    successText: text(500),
    copyright: text(300),
  },
  "page.about": {
    title: short({ required: true }),
    subtitle: text(300),
    sections: list(8, {
      heading: short({ required: true }),
      body: text(LIMITS.MAX_TEXT),
    }),
    capabilities: texts(LIMITS.MAX_TEXTS, 300),
    certificates: texts(20, 300),
    awards: texts(20, 300),
  },
  "page.contact": {
    title: short({ required: true }),
    subtitle: text(300),
    address: text(300),
    phones: texts(6, 60),
    emails: texts(6, 120),
    workingHours: text(300),
    mapEmbedUrl: link(),
    note: text(500),
  },
  "page.help": {
    title: short({ required: true }),
    subtitle: text(300),
    intro: text(1000),
    faqs: list(LIMITS.MAX_FAQS, {
      question: short({ required: true }),
      answer: text(LIMITS.MAX_TEXT),
      visible: bool(),
    }),
    contactHint: text(300),
  },
};

// ===== فهرست کلیدها (ترتیب همان ترتیب تعریف بالاست) =====
const SITE_CONTENT_KEYS = Object.keys(FIELDS);

// صفحهٔ هر کلید از پیشوند کلید می‌آید:
//   global.branding ⇒ global   ·   page.login ⇒ login
// ⚠️ صرفِ «اولین بخش» کافی نیست: کلیدهای صفحه‌ای با «page.» شروع
//    می‌شوند و صفحهٔ واقعی بخش دوم است (ناسازگاری با PAGE_KEYS).
const pageOfKey = (key) => {
  const parts = String(key || "").split(".");
  if (parts[0] === "global") return "global";
  if (parts[0] === "page") return parts[1] || "";
  return "";
};

const SITE_CONTENT_SCHEMA = {};
SITE_CONTENT_KEYS.forEach((key) => {
  SITE_CONTENT_SCHEMA[key] = { page: pageOfKey(key), fields: FIELDS[key] };
});

// کلیدهای یک صفحه (برای اندپوینت عمومی صفحه‌ای)
const keysForPage = (page) =>
  SITE_CONTENT_KEYS.filter((key) => pageOfKey(key) === String(page || ""));

// ============================================================
//  اعتبارسنجی — توابع خالص (بدون express/دیتابیس)
// ============================================================

const isPlainObject = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

// کاراکترهای کنترلی و تگ HTML در متن مجاز نیستند
const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const HTML_TAG = /[<>]/;

// مسیر داخلی: «/about» بله، «//evil.com» نه
const SAFE_INTERNAL_PATH = /^\/(?!\/)[A-Za-z0-9\-._~%/]*$/;
// لینک بیرونی: فقط http/https (javascript:/data:/vbscript: رد می‌شوند)
const SAFE_EXTERNAL_URL = /^https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+$/i;
// فایل محلی: فقط uploads/ و assets/
const SAFE_LOCAL_ASSET = /^\/(?:uploads|assets)\/[A-Za-z0-9\-._~/]+$/;
// آیکون: کلاس FontAwesome
const SAFE_ICON = /^fa[srltdb] fa-[a-z0-9-]+$/;

const normalizeText = (raw) =>
  String(raw).replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();

const normalizeLink = (raw, { required = false } = {}) => {
  const value = normalizeText(raw);
  if (!value) {
    return required
      ? { errors: [{ code: "required" }] }
      : { value: "", errors: [] };
  }
  // «#» برای لینک‌های غیرفعال (مثل شبکه‌های اجتماعی پیش‌فرض) مجاز است
  if (value === "#" || SAFE_INTERNAL_PATH.test(value) || SAFE_EXTERNAL_URL.test(value)) {
    return { value, errors: [] };
  }
  return { errors: [{ code: "unsafe_link" }] };
};

const normalizeAsset = (raw) => {
  const value = normalizeText(raw);
  if (!value) return { value: "", errors: [] };
  if (value.includes("..") || /[\s"'<>]/.test(value)) {
    return { errors: [{ code: "unsafe_asset" }] };
  }
  if (SAFE_LOCAL_ASSET.test(value) || SAFE_EXTERNAL_URL.test(value)) {
    return { value, errors: [] };
  }
  return { errors: [{ code: "unsafe_asset" }] };
};

// اعتبارسنجی یک فیلد سادهٔ متنی و برگرداندن مقدار نرمال‌شده
const validateStringField = (spec, raw, path) => {
  if (typeof raw !== "string") {
    return { errors: [{ field: path, code: "not_string" }] };
  }

  if (spec.type === "link" || spec.type === "asset") {
    const result =
      spec.type === "link"
        ? normalizeLink(raw, { required: Boolean(spec.required) })
        : normalizeAsset(raw);
    if (result.errors.length) {
      return { errors: result.errors.map((entry) => ({ field: path, ...entry })) };
    }
    if (result.value.length > spec.max) {
      return { errors: [{ field: path, code: "too_long" }] };
    }
    return { value: result.value, errors: [] };
  }

  const value = normalizeText(raw);
  if (spec.required && !value) return { errors: [{ field: path, code: "required" }] };
  if (value.length > spec.max) return { errors: [{ field: path, code: "too_long" }] };
  if (CONTROL_CHARS.test(value) || HTML_TAG.test(value)) {
    return { errors: [{ field: path, code: "unsafe_text" }] };
  }

  if (spec.type === "icon") {
    if (!value) return { value: "", errors: [] };
    if (!SAFE_ICON.test(value)) return { errors: [{ field: path, code: "bad_icon" }] };
    return { value, errors: [] };
  }

  if (spec.type === "enum") {
    if (!spec.values.includes(value)) {
      return { errors: [{ field: path, code: "not_allowed" }] };
    }
    return { value, errors: [] };
  }

  return { value, errors: [] };
};

// اعتبارسنجی هر نوع فیلد (شامل آرایه‌ها) — بازگشتی برای آیتم‌های list
const validateField = (spec, raw, path) => {
  if (spec.type === "bool") {
    if (typeof raw !== "boolean") {
      return { errors: [{ field: path, code: "not_boolean" }] };
    }
    return { value: raw, errors: [] };
  }

  if (spec.type === "texts") {
    if (!Array.isArray(raw)) return { errors: [{ field: path, code: "not_list" }] };
    if (raw.length > spec.max) return { errors: [{ field: path, code: "too_many" }] };
    const out = [];
    const errors = [];
    raw.forEach((entry, index) => {
      const itemPath = `${path}[${index}]`;
      if (typeof entry !== "string") {
        errors.push({ field: itemPath, code: "not_string" });
        return;
      }
      const value = normalizeText(entry);
      if (!value) return; // آیتم خالی حذف می‌شود (نه خطا)
      if (value.length > spec.itemMax) {
        errors.push({ field: itemPath, code: "too_long" });
        return;
      }
      if (CONTROL_CHARS.test(value) || HTML_TAG.test(value)) {
        errors.push({ field: itemPath, code: "unsafe_text" });
        return;
      }
      out.push(value);
    });
    return { value: out, errors };
  }

  if (spec.type === "list") {
    if (!Array.isArray(raw)) return { errors: [{ field: path, code: "not_list" }] };
    if (raw.length > spec.max) return { errors: [{ field: path, code: "too_many" }] };

    const out = [];
    const errors = [];

    raw.forEach((entry, index) => {
      const itemPath = `${path}[${index}]`;
      if (!isPlainObject(entry)) {
        errors.push({ field: itemPath, code: "not_object" });
        return;
      }

      Object.keys(entry).forEach((name) => {
        if (!Object.prototype.hasOwnProperty.call(spec.itemFields, name)) {
          errors.push({ field: `${itemPath}.${name}`, code: "unknown_field" });
        }
      });

      const item = {};
      Object.entries(spec.itemFields).forEach(([name, itemSpec]) => {
        if (!Object.prototype.hasOwnProperty.call(entry, name)) {
          errors.push({ field: `${itemPath}.${name}`, code: "missing" });
          return;
        }
        const result = validateField(itemSpec, entry[name], `${itemPath}.${name}`);
        errors.push(...result.errors);
        if (result.value !== undefined) item[name] = result.value;
      });
      out.push(item);
    });

    return { value: out, errors };
  }

  return validateStringField(spec, raw, path);
};

// ============================================================
//  validateSiteContent(key, partial, base)
// ------------------------------------------------------------
//  ورودی «کامل» لازم نیست: فیلدهای غایب از `base` (سند فعلی) و بعد
//  از پیش‌فرض برداشته می‌شوند؛ پس PATCH-مانند هم کار می‌کند و ذخیره
//  همیشه یک سند کامل است.
//  خروجی: { ok, value, errors: [{ field, code }] }
// ============================================================
const validateSiteContent = (key, partial, base) => {
  const schema = SITE_CONTENT_SCHEMA[key];
  if (!schema) {
    return { ok: false, value: null, errors: [{ field: "key", code: "unknown_key" }] };
  }
  if (!isPlainObject(partial)) {
    return { ok: false, value: null, errors: [{ field: "value", code: "not_object" }] };
  }

  const fallback = SITE_CONTENT_DEFAULTS[key] || {};
  const source = isPlainObject(base) ? base : fallback;

  const errors = [];
  Object.keys(partial).forEach((name) => {
    if (!Object.prototype.hasOwnProperty.call(schema.fields, name)) {
      errors.push({ field: name, code: "unknown_field" });
    }
  });

  const value = {};
  Object.entries(schema.fields).forEach(([name, spec]) => {
    const hasPartial = Object.prototype.hasOwnProperty.call(partial, name);
    const hasSource = Object.prototype.hasOwnProperty.call(source, name);
    const picked = hasPartial
      ? partial[name]
      : hasSource
        ? source[name]
        : fallback[name];

    const result = validateField(spec, picked, name);
    errors.push(...result.errors);
    if (result.value !== undefined) value[name] = result.value;
  });

  if (!errors.length) {
    let size = 0;
    try {
      size = JSON.stringify(value).length;
    } catch {
      size = Number.POSITIVE_INFINITY;
    }
    if (size > LIMITS.MAX_DOC_CHARS) {
      errors.push({ field: "value", code: "too_large" });
    }
  }

  return { ok: errors.length === 0, value: errors.length ? null : value, errors };
};

// ============================================================
//  mergeWithDefaults(rows)
//  ردیف‌های دیتابیس ⇒ سند نهایی هر کلید.
//  ردیف غیرفعال (is_active=false) یا کلید بازنشسته ⇒ پیش‌فرض کد.
// ============================================================
const mergeWithDefaults = (rows) => {
  const result = {};
  SITE_CONTENT_KEYS.forEach((key) => {
    result[key] = {
      value: SITE_CONTENT_DEFAULTS[key],
      isActive: false,
      updatedAt: null,
      updatedBy: null,
      fromDatabase: false,
    };
  });

  (Array.isArray(rows) ? rows : []).forEach((row) => {
    const key = String((row && row.key) || "");
    if (!SITE_CONTENT_SCHEMA[key]) return;

    const active = Boolean(row.is_active);
    const stored = isPlainObject(row.value) ? row.value : {};
    const fields = SITE_CONTENT_SCHEMA[key].fields;

    // 🔒 فقط فیلدهای whitelist ⇒ اگر کسی ردیف را دستی در DB دستکاری کند
    //    (یا ستون value از نسخهٔ قدیمی فیلد بازنشسته داشته باشد)، آن
    //    فیلد هرگز به خروجی عمومی نمی‌رسد.
    let value = SITE_CONTENT_DEFAULTS[key];
    if (active) {
      value = { ...SITE_CONTENT_DEFAULTS[key] };
      Object.keys(stored).forEach((name) => {
        if (Object.prototype.hasOwnProperty.call(fields, name)) {
          value[name] = stored[name];
        }
      });
    }

    result[key] = {
      value,
      isActive: active,
      updatedAt: row.updated_at || null,
      updatedBy: row.updated_by || null,
      fromDatabase: true,
    };
  });

  return result;
};

// ============================================================
//  مقادیر پیش‌فرض — آینهٔ وضعیت امروزِ سایت
// ------------------------------------------------------------
//  ⚠️ این متن‌ها از همین صفحات گرفته شده‌اند (login.html، register.html،
//  footer.service.js، app-info.const.js). تغییرشان در فاز ۱۴ فقط از
//  پنل ادمین انجام می‌شود؛ این‌جا «حالت بازگشت» است.
// ============================================================
const COPYRIGHT_LINE =
  "کلیه حقوق متعلق به واحد تحقیق و توسعه کارخانه ستاره کیان بیرجند است.";

const SITE_CONTENT_DEFAULTS = {
  "global.branding": {
    logoUrl: "/assets/images/skb-logo.png",
    logoAlt: "ستاره کیان بیرجند",
    companyName: "شرکت ستاره کیان بیرجند",
    companyShortName: "ستاره کیان بیرجند",
    slogan: "خوراک سالم، دام سالم، غذای سالم، انسان سالم",
    website: "https://setarehkian.com/",
    websiteLabel: "setarehkian.com",
    supportPhone: "۰۵۶-۹۱۰۰۹۰۵۰",
    supportEmail: "",
    address: "خراسان جنوبی، بیرجند، کیلومتر ۴۰ جاده بیرجند – زاهدان",
  },

  "global.header": {
    logoUrl: "/assets/images/skb-logo.png",
    logoAlt: "ستاره کیان بیرجند",
    // ✅ «خانه» = همان مقصد فعلی نوار ناوبری (header.html → آیتم داشبورد)
    homeHref: "/",
    announcementActive: false,
    announcementText: "",
    announcementTone: "info",
    announcementHref: "",
    showThemeToggle: true,
    showWhatsNew: true,
  },

  "global.footer": {
    description:
      "کلیه حقوق متعلق به واحد تحقیق و توسعه کارخانه ستاره کیان بیرجند است. این سامانه، نرم‌افزار مدیریت ارتباط با مشتریان کارخانه تولید خوراک طیور ستاره کیان بیرجند می‌باشد.",
    // ✅ فاز ۵ — `.footer-legal` تازه در فوتر ساخته شد، ولی پیش‌فرض
    //    خالی می‌ماند تا جملهٔ کپیرایتِ `description` دوبار دیده نشود
    //    (وضعیت امروزِ سایت = فقط توضیحات + بلوک نسخه).
    copyright: "",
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
    showYear: true,
    showVersion: true,
  },

  "page.login": {
    logoUrl: "/assets/images/skb-logo.png",
    logoAlt: "ستاره کیان بیرجند",
    title: "ورود به سِکاد",
    subtitle: "سامانه مدیریت اطلاعات، خدمات و ارتباطات با مشتریان",
    showRegisterLink: true,
    registerLabel: "ثبت‌نام مشتری",
    copyright: COPYRIGHT_LINE,
    quickLinks: [
      { label: "درباره ما", href: "/about", visible: true },
      { label: "راهنما", href: "/help", visible: true },
      { label: "تماس با ما", href: "/contact", visible: true },
    ],
  },

  "page.register": {
    logoUrl: "/assets/images/skb-logo.png",
    title: "ثبت‌نام مشتری در سِکاد",
    subtitle: "سامانه مدیریت اطلاعات، خدمات و ارتباطات با مشتریان",
    note: "پس از ثبت درخواست، کارشناسان ما اطلاعات شما را بررسی می‌کنند و پس از تأیید می‌توانید وارد پورتال مشتری شوید.",
    closedMessage:
      "ثبت‌نام عمومی در حال حاضر غیرفعال است. برای دریافت حساب کاربری با پشتیبانی تماس بگیرید.",
    autoApproveNote:
      "ثبت‌نام این سامانه خودکار تأیید می‌شود؛ پس از ارسال، حساب شما بی‌درنگ فعال و ورود با همین نام کاربری و رمز ممکن است.",
    successText:
      "درخواست ثبت‌نام شما ثبت شد. پس از بررسی و تأیید مدیر، می‌توانید وارد شوید.",
    copyright: COPYRIGHT_LINE,
  },

  "page.about": {
    title: "درباره ما",
    // ⚠️ فاز ۴: صفحه، این مقدار را در خط «{subtitle} — SKB CRM نسخهٔ X»
    //    می‌گذارد؛ پس پیش‌فرض = همان شعار شرکت است، نه یک جملهٔ کامل.
    subtitle: "خوراک سالم، دام سالم، غذای سالم، انسان سالم",
    sections: [
      {
        heading: "معرفی شرکت",
        body: "شرکت ستاره کیان بیرجند با هدف تکمیل زنجیرهٔ تولید گوشت مرغ و تحقق شعار «خوراک سالم، دام سالم، غذای سالم، انسان سالم» در سال ۱۳۹۳ یکی از بزرگ‌ترین کارخانجات تولید خوراک دام، طیور و آبزیان کشور را در زمینی به مساحت ۴۰٬۰۰۰ مترمربع و با ظرفیت ۵۰ تن در ساعت به بهره‌برداری رساند. این کارخانه با بهره‌گیری از دانش فنی متخصصان داخلی و همکاری با معتبرترین سازندگان بین‌المللی و زیر نظر Trouw Nutrition هلند راه‌اندازی شده است.",
      },
      {
        heading: "گروه صنعتی",
        body: "این شرکت به پشتوانهٔ بیش از ۳۵ سال تجربهٔ موفق مدیران خود و در راستای تکمیل زنجیرهٔ تولید، پس از بهره‌برداری از مجتمع تولیدی مرغ مادر جنوب خراسان به ظرفیت ۲۲۶٬۰۰۰ قطعه، واحدهای جوجه‌کشی با ظرفیت تولید ۳۶ میلیون جوجهٔ یک‌روزه در سال و فارم‌های تحقیقاتی گوشتی و تخم‌گذار به ظرفیت بیش از ۱۵۰٬۰۰۰ قطعه، اقدام به تأسیس این کارخانه نموده است.",
      },
    ],
    capabilities: [
      "دو خط بارگیری کیسه‌ای با ظرفیت ۶۰ تن در ساعت و خط بارگیری فله با ظرفیت ۱۰۰ تن در ساعت",
      "توان ذخیره‌سازی بیش از ۴۰٬۰۰۰ تن مواد",
      "مدیریت الکتریسیتهٔ ساکن در خط تولید جهت توزیع یکنواخت ریز مغذی‌ها",
      "سیستم اتوماسیون مرکزی (PLC) و پایش دقیق دما و رطوبت و هوادهی انبارها",
      "آزمایشگاه کنترل کیفی مجهز به دستگاه نیر (اسپکتروفتومتری مادون قرمز – FTIR)",
      "تزریق مایعات بعد از پلت کردن (Coating) و سیستم میکرودوزینگ اتوماتیک با دقت گرم",
      "فول‌فت سویا با ظرفیت ۴ تن در ساعت",
      "میکسر دابل شفت پدالی برای مخلوط همگن",
      "نرم‌افزار جیره‌نویسی Best Mix Feed با بانک اطلاعات آنالیز مواد اولیه",
    ],
    certificates: [
      "مجوز فعالیت زنجیرهٔ یکپارچهٔ تولید گوشت مرغ از سازمان نظام مهندسی کشاورزی و منابع طبیعی کشور",
      "استقرار سیستم‌های ISO 9001، ISO 22000، HACCP و GMP",
      "اخذ کد مجوز صادرات محصولات (IR-4017) از سازمان دامپزشکی کشور",
    ],
    awards: [
      "صادرکنندهٔ برگزیدهٔ استان — ۱۳۹۵، ۱۳۹۷ و ۱۳۹۸",
      "تولیدکنندهٔ نمونهٔ ملی خوراک دام، طیور و آبزیان — ۱۳۹۷",
      "کارآفرین برتر ملی در بخش کشاورزی — ۱۳۹۴",
      "واحد نمونهٔ صنایع تبدیلی و تکمیلی استانی — ۱۳۹۴",
      "واحد نمونهٔ ایمنی استانی — ۱۳۹۳",
    ],
  },

  "page.contact": {
    title: "تماس با ما",
    // ⚠️ فاز ۴: همین جمله در پاراگراف هدرِ صفحه (بعد از نام شرکت) نمایش
    //    داده می‌شود؛ تغییرش = تغییر همان جمله، بدون تغییر چیدمان.
    subtitle:
      "برای ارتباط با کارخانه یا ارسال نظر، پیشنهاد و گزارش اشکال، از راه‌های زیر استفاده کنید.",
    address: "خراسان جنوبی، بیرجند، کیلومتر ۴۰ جاده بیرجند – زاهدان",
    phones: ["۰۵۶-۹۱۰۰۹۰۵۰", "۰۵۶-۹۱۰۰۹۰۵۱"],
    emails: [],
    workingHours: "",
    mapEmbedUrl: "",
    note: "",
  },

  "page.help": {
    title: "راهنمای سامانه",
    subtitle: "آشنایی سریع با گردش کار، نقش‌ها و پاسخ پرسش‌های رایج کاربران",
    // ⚠️ فاز ۴: `intro` و `contactHint` امروز در مارک‌آپ صفحه جای دائمی
    //    ندارند؛ برایشان بندِ `hidden` ساخته شده که فقط با متن غیرخالی
    //    دیده می‌شود. پس پیش‌فرض خالی است تا ظاهر فعلی بایت‌به‌بایت بماند.
    intro: "",
    faqs: [],
    contactHint: "",
  },
};

module.exports = {
  SITE_CONTENT_PAGES,
  PAGE_KEYS,
  LIMITS,
  FIELDS,
  SITE_CONTENT_KEYS,
  SITE_CONTENT_SCHEMA,
  SITE_CONTENT_DEFAULTS,
  pageOfKey,
  keysForPage,
  validateSiteContent,
  mergeWithDefaults,
};
