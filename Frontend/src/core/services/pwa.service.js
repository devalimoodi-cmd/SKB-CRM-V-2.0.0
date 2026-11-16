// ============================================================
// core/services/pwa.service.js — راه‌اندازی یکپارچهٔ PWA (موج ۱۳.۲۴)
// ------------------------------------------------------------
//  چرا این ماژول؟
//   پیش از این، تگ‌های PWA فقط در portal.html بودند و ثبت service
//   worker هم فقط در همان صفحه (به‌صورت درون‌خطی) انجام می‌شد.
//   نتیجه: کاربری که روی /login بود نه manifest داشت، نه آیکون
//   اپل‌تاک، نه service worker ⇒ مرورگر هرگز رویداد
//   `beforeinstallprompt` را نمی‌فرستاد و «افزودن به صفحهٔ اصلی»
//   هیچ‌وقت پیشنهاد نمی‌شد.
//
//  🔒 چهار قاعده:
//   ۱) هیچ دادهٔ مشتری کش نمی‌شود (منطق کش در sw.js است و همان
//      قاعدهٔ ۱۳.۸/۱۳.۹ را نگه می‌دارد: فقط /offline.html).
//   ۲) افزودن تگ‌ها **idempotent** است: اگر صفحه خودش تگ را دارد
//      (مثل portal.html) تکراری ساخته نمی‌شود.
//   ۳) همهٔ خطاها بی‌صدا/با console.info رد می‌شوند؛ نبود PWA
//      نباید هیچ صفحه‌ای را بشکند.
//   ۴) ✅ موج ۱۳.۲۵.۱ — چون این ماژول رویداد نصب را با
//      preventDefault می‌گیرد، نوار پیش‌فرض مرورگر نمایش داده
//      نمی‌شود؛ پس اگر صفحه UI نصب خودش را نداشته باشد یک چیپ
//      شناور کوچک می‌سازیم (وگرنه preventDefault = «هیچ راهی برای
//      نصب»، دقیقاً همان باگ قبلی روی / و /login).
//
//  استفاده:
//    <script type="module" src="/core/services/pwa.service.js"></script>
//    (خودش روی DOMContentLoaded راه می‌افتد)
// ============================================================

const PWA_MANIFEST_HREF = "/manifest.webmanifest";
const PWA_SW_URL = "/sw.js";
const PWA_SW_SCOPE = "/";
const PWA_THEME_COLOR = "#2c7a6e";
const PWA_APPLE_ICON = "/assets/images/pwa/apple-touch-icon-180.png";
const PWA_APPLE_TITLE = "پورتال SKB";

// ✅ ۱۳.۲۵.۱ — چیپ شناور نصب (برای صفحه‌هایی که UI نصب خودشان را ندارند)
const PWA_INSTALL_CHIP_ID = "skbInstallChip";
const PWA_CHIP_CLOSED_KEY = "skb_install_chip_closed"; // فقط در همین نشست (sessionStorage)
const PWA_PAGE_INSTALL_UI = "[data-portal-install]"; // نوار اختصاصی پورتال (۱۳.۹)

// ✅ ۱۳.۲۵.۲ — چرا این ثابت‌ها اضافه شدند؟
//   روی اندروید، مرورگر پرمپت نصب را نشان می‌داد ولی نصب تمام نمی‌شد و
//   هیچ پیامی هم دیده نمی‌شد. دو علت واقعی:
//     ۱) `userChoice` اگر پرمپت نمایش داده نشود **هرگز** resolve نمی‌شود ⇒
//        `await` بی‌پایان و دکمهٔ «بی‌اثر». ⇒ سقف ۴ ثانیه.
//     ۲) آدرس `localhost` روی گوشی: origin امن است (SW ثبت می‌شود و
//        `beforeinstallprompt` می‌آید) ولی نصب اندروید یعنی WebAPK و
//        سرویس Google Play نمی‌تواند manifest را از localhost گوشی
//        بخواند ⇒ نصب شکست می‌خورد. پس باید صریح راهنما بدهیم.
const PWA_PROMPT_TIMEOUT_MS = 4000;
const PWA_LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1", "[::1]"];
let lastPromptOutcome = "none";

// تگ‌هایی که برای «نصب‌پذیری» لازم‌اند (اگر صفحه نداشته باشد اضافه می‌شوند)
const HEAD_TAGS = [
  { tag: "link", attrs: { rel: "manifest", href: PWA_MANIFEST_HREF } },
  { tag: "meta", attrs: { name: "theme-color", content: PWA_THEME_COLOR } },
  {
    tag: "meta",
    attrs: { name: "apple-mobile-web-app-capable", content: "yes" },
  },
  {
    tag: "meta",
    attrs: { name: "apple-mobile-web-app-title", content: PWA_APPLE_TITLE },
  },
  { tag: "link", attrs: { rel: "apple-touch-icon", href: PWA_APPLE_ICON } },
];

let started = false;
let installBound = false;
let swRegistering = null;
let installPrompt = null;

// ============================================================
// ۱) تگ‌های <head> (فقط اگر نبودند)
// ============================================================
const hasTag = (doc, spec) => {
  const attrs = spec.attrs || {};
  if (spec.tag === "link") {
    if (!attrs.rel) return false;
    return Boolean(doc.querySelector(`link[rel="${attrs.rel}"]`));
  }
  if (spec.tag === "meta") {
    if (!attrs.name) return false;
    return Boolean(doc.querySelector(`meta[name="${attrs.name}"]`));
  }
  return false;
};

const ensureHeadLinks = (doc = typeof document === "undefined" ? null : document) => {
  if (!doc || !doc.head) return 0;

  let added = 0;
  HEAD_TAGS.forEach((spec) => {
    if (hasTag(doc, spec)) return;
    const element = doc.createElement(spec.tag);
    Object.keys(spec.attrs).forEach((key) => {
      element.setAttribute(key, spec.attrs[key]);
    });
    doc.head.appendChild(element);
    added += 1;
  });
  return added;
};


// ============================================================
// ۲) ثبت service worker (یک‌بار)
// ------------------------------------------------------------
// 🔒 scope را صریح «/» می‌دهیم؛ خود فایل هم در ریشه سرو می‌شود و
//    هدر Service-Worker-Allowed: / را دارد (Frontend/server.js).
// ============================================================
const registerServiceWorker = () => {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return Promise.resolve(null);
  }
  if (swRegistering) return swRegistering;

  swRegistering = navigator.serviceWorker
    .register(PWA_SW_URL, { scope: PWA_SW_SCOPE })
    .then((registration) => {
      // 🩺 تشخیص زنده در chrome://inspect → Console (هیچ داده‌ای چاپ نمی‌شود)
      console.info(
        "[PWA] service worker registered · scope:",
        registration && registration.scope,
      );
      return registration;
    })
    .catch((error) => {
      // سایت روی HTTP غیرلوکال یا مرورگر بدون پشتیبانی ⇒ بی‌خطر رد شو
      console.info(
        "ℹ️ service worker ثبت نشد (صفحه بدون PWA کار می‌کند)",
        error && error.message,
      );
      return null;
    });

  return swRegistering;
};

// ============================================================
// ۳) چیپ نصب (فقط اگر صفحه UI نصب خودش را ندارد)
// ------------------------------------------------------------
// 🔒 چرا لازم است؟ این ماژول روی `beforeinstallprompt`
//    preventDefault می‌زند؛ روی صفحه‌های بدون دکمهٔ نصب (مثل `/`
//    و `/login`) این یعنی کاربر هیچ راهی برای نصب ندارد.
// 🔒 پورتال نوار خودش را دارد (`[data-portal-install]`) ⇒ چیپ
//    ساخته نمی‌شود (بدون UI تکراری).
// 🔒 «بستن» چیپ فقط در sessionStorage ثبت می‌شود ⇒ بن‌بست دائمی
//    درست نمی‌کند.
// ============================================================
const hasPageInstallUi = (doc) => Boolean(doc.querySelector(PWA_PAGE_INSTALL_UI));

const chipClosedThisSession = () => {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(PWA_CHIP_CLOSED_KEY) === "1";
  } catch {
    return false;
  }
};

const removeInstallChip = (doc = typeof document === "undefined" ? null : document) => {
  if (!doc) return;
  const chip = doc.getElementById(PWA_INSTALL_CHIP_ID);
  if (chip && chip.parentNode) chip.parentNode.removeChild(chip);
};

// آیا کاربر روی گوشی است؟ (فقط برای انتخاب متن راهنما — هیچ رفتار دیگری)
const isMobileUserAgent = () => {
  if (typeof navigator === "undefined") return false;
  const userAgent = navigator.userAgent || "";
  return /android|iphone|ipad|ipod|mobile/i.test(userAgent);
};

// آدرس محلی است؟ (localhost / 127.0.0.1 / ::1)
const isLocalhostOnMobile = () => {
  if (typeof window === "undefined" || !window.location) return false;
  const host = String(window.location.hostname || "").toLowerCase();
  if (!PWA_LOCAL_HOSTS.includes(host)) return false;
  return isMobileUserAgent();
};

// ✅ ۱۳.۲۵.۲ — نتیجهٔ `userChoice` با سقف زمانی.
// اگر مرورگر پرمپت را نشان ندهد، Promise هرگز resolve نمی‌شود؛ بدون
// این سقف، دکمه برای همیشه «هیچ کاری نمی‌کند».
const readPromptOutcome = (promptEvent) => {
  const choice = promptEvent && promptEvent.userChoice;
  if (!choice || typeof choice.then !== "function") return Promise.resolve("dismissed");
  if (typeof setTimeout !== "function") {
    return choice.then(
      (result) => (result && result.outcome) || "dismissed",
      () => "error",
    );
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const timer = setTimeout(() => finish("timeout"), PWA_PROMPT_TIMEOUT_MS);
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
};

const promptInstallFromChip = async () => {
  const promptEvent = installPrompt;
  if (!promptEvent || typeof promptEvent.prompt !== "function") {
    // رویداد در دسترس نیست (مثلاً پس از یک‌بار مصرف) ⇒ راهنمای دستی
    lastPromptOutcome = "unavailable";
    console.info("[PWA] install prompt unavailable — manual instructions shown");
    renderInstallHelp(document, "unavailable");
    return;
  }

  let outcome = "error";
  try {
    promptEvent.prompt();
    // 🔒 تا اینجا رویداد پاک نمی‌شود: اگر پاک شود و پرمپت خطا بدهد،
    //    کاربر هیچ راهی برای تلاش دوباره ندارد.
    outcome = await readPromptOutcome(promptEvent);
  } catch (error) {
    console.info("[PWA] prompt failed", error && error.message);
    outcome = "error";
  }

  // رویداد نصب یک‌بارمصرف است ⇒ در هر حالت مصرف شد و پاک می‌شود.
  installPrompt = null;
  if (typeof window !== "undefined") window.__skbInstallPrompt = null;
  lastPromptOutcome = outcome;

  if (outcome === "accepted") {
    console.info("[PWA] install accepted");
    removeInstallChip();
    return;
  }

  // dismissed / timeout / error ⇒ چیپ می‌ماند و راهنمای دستی نشان می‌دهد
  console.info(`[PWA] install not completed (${outcome})`);
  renderInstallHelp(document, outcome);
  if (outcome === "timeout" || outcome === "error") void diagnose();
};

const ensureInstallChip = (doc = typeof document === "undefined" ? null : document) => {
  if (!doc || !doc.body) return null;
  if (hasPageInstallUi(doc)) return null; // نوار خود پورتال کافی است
  if (chipClosedThisSession()) return null;

  const existing = doc.getElementById(PWA_INSTALL_CHIP_ID);
  if (existing) return existing;

  const chip = doc.createElement("div");
  chip.id = PWA_INSTALL_CHIP_ID;
  chip.className = "skb-install-chip";
  chip.setAttribute("role", "region");
  chip.setAttribute("aria-label", "پیشنهاد نصب اپلیکیشن");

  const action = doc.createElement("button");
  action.type = "button";
  action.className = "skb-install-chip__action";
  action.textContent = "نصب اپلیکیشن";
  action.addEventListener("click", promptInstallFromChip);

  const close = doc.createElement("button");
  close.type = "button";
  close.className = "skb-install-chip__close";
  close.setAttribute("aria-label", "بستن پیشنهاد نصب");
  close.textContent = "×";
  close.addEventListener("click", () => {
    try {
      window.sessionStorage.setItem(PWA_CHIP_CLOSED_KEY, "1");
    } catch {
      /* حالت خصوصی مرورگر — بی‌صدا */
    }
    removeInstallChip(doc);
  });

  // ✅ ۱۳.۲۵.۲ — بلوک راهنما از ابتدا در DOM است (خالی و پنهان) تا
  //    `aria-live` هنگام پر شدن واقعاً خوانده شود.
  const help = doc.createElement("div");
  help.className = "skb-install-chip__help";
  help.setAttribute("role", "note");
  help.setAttribute("aria-live", "polite");
  help.hidden = true;

  chip.appendChild(action);
  chip.appendChild(close);
  chip.appendChild(help);
  doc.body.appendChild(chip);
  return chip;
};

// ============================================================
// ۳-ب) راهنمای دستی نصب (موج ۱۳.۲۵.۲)
// ------------------------------------------------------------
// 🔒 چرا؟ وقتی پرمپت «dismissed/timeout» می‌شود کاربر هیچ اتفاقی
//    نمی‌بیند و فکر می‌کند دکمه خراب است. بدتر: روی گوشی با آدرس
//    `localhost` نصب اندروید اصلاً ممکن نیست (WebAPK را سرویس
//    Google Play می‌سازد و به localhost گوشی دسترسی ندارد) ⇒ باید
//    صریح بگوییم «با آدرس HTTPS باز کن».
// ============================================================
const installHelpSteps = (reason) => {
  const steps = [];
  if (isLocalhostOnMobile()) {
    steps.push(
      "آدرس localhost روی گوشی نصب‌شدنی نیست؛ همین سایت را با یک آدرس HTTPS (مثل تونل cloudflared) باز کنید.",
    );
  }
  if (reason === "timeout" || reason === "error") {
    steps.push("مرورگر پرمپت نصب را نشان نداد؛ یک‌بار صفحه را تازه کنید.");
  }
  steps.push("اندروید (Chrome): منوی ⋮ ← «نصب برنامه» یا «افزودن به صفحهٔ اصلی».");
  steps.push("آیفون (Safari): دکمهٔ اشتراک‌گذاری ← «Add to Home Screen».");
  return steps;
};

const renderInstallHelp = (
  doc = typeof document === "undefined" ? null : document,
  reason = "dismissed",
) => {
  if (!doc || !doc.body) return null;
  const chip = ensureInstallChip(doc);
  if (!chip) return null; // صفحه UI نصب خودش را دارد (پورتال)

  chip.classList.add("is-blocked");
  let help = chip.querySelector(".skb-install-chip__help");
  if (!help) {
    help = doc.createElement("div");
    help.className = "skb-install-chip__help";
    help.setAttribute("role", "note");
    help.setAttribute("aria-live", "polite");
    chip.appendChild(help);
  }

  while (help.firstChild) help.removeChild(help.firstChild);
  installHelpSteps(reason).forEach((text) => {
    const line = doc.createElement("span");
    line.className = "skb-install-chip__step";
    line.textContent = text;
    help.appendChild(line);
  });
  help.hidden = false;

  const action = chip.querySelector(".skb-install-chip__action");
  if (action) action.textContent = "چطور نصب کنم؟";
  return help;
};

// ============================================================
// ۴) رویداد نصب (نگه‌داشتن + چیپ در صورت نبود UI صفحه)
// ------------------------------------------------------------
// 🔒 preventDefault می‌کنیم تا نوار پیش‌فرض مرورگر ظاهر نشود؛
//    هر صفحه می‌تواند با رویداد `skb:install-available` دکمه‌اش را
//    باز کند و با window.__skbInstallPrompt.prompt() بپرسد.
//    (پورتال نوار خودش را در portal.extra.js دارد — ۱۳.۹)
// ============================================================
const bindInstallPrompt = () => {
  if (installBound) return;
  if (typeof window === "undefined" || typeof window.addEventListener !== "function") {
    return;
  }
  installBound = true;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    window.__skbInstallPrompt = event;
    // 🩺 تشخیص زنده در chrome://inspect → Console
    console.info("[PWA] beforeinstallprompt received");
    // ✅ ۱۳.۲۵.۱ — اگر صفحه دکمهٔ نصب ندارد، چیپ بساز
    ensureInstallChip();
    try {
      window.dispatchEvent(new CustomEvent("skb:install-available"));
    } catch {
      /* CustomEvent در دسترس نیست — بی‌صدا */
    }
  });

  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    window.__skbInstallPrompt = null;
    console.info("[PWA] appinstalled");
    removeInstallChip();
    try {
      window.dispatchEvent(new CustomEvent("skb:installed"));
    } catch {
      /* بی‌صدا */
    }
  });
};

// ============================================================
// ۴-ب) عیب‌یاب نصب (موج ۱۳.۲۵.۲)
// ------------------------------------------------------------
// 🔒 با `?pwa=debug` یا خودکار پس از شکست پرمپت اجرا می‌شود و همهٔ
//    چیزهایی که در نصب‌پذیری نقش دارند را یک‌جا در کنسول چاپ می‌کند
//    (chrome://inspect → Console). فقط «خواندن» است — هیچ داده‌ای
//    ارسال یا کش نمی‌شود.
// ============================================================
const debugEnabled = () => {
  if (typeof window === "undefined" || !window.location) return false;
  try {
    return new URLSearchParams(window.location.search).get("pwa") === "debug";
  } catch {
    return false;
  }
};

const describeFetch = async (url) => {
  try {
    const response = await fetch(url, { cache: "no-store" });
    return {
      url,
      status: response.status,
      contentType: response.headers.get("content-type") || "",
    };
  } catch (error) {
    return { url, status: 0, error: String((error && error.message) || error) };
  }
};

const diagnose = async () => {
  const report = {
    secureContext: typeof window === "undefined" ? false : window.isSecureContext === true,
    origin: typeof window === "undefined" || !window.location ? "" : window.location.origin,
    userAgent: typeof navigator === "undefined" ? "" : navigator.userAgent,
    standalone:
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(display-mode: standalone)").matches
        : false,
    localhostOnMobile: isLocalhostOnMobile(),
    promptReceived: Boolean(installPrompt),
    lastPromptOutcome,
    manifest: null,
    icons: [],
    serviceWorker: null,
  };

  if (typeof fetch === "function") {
    try {
      const response = await fetch(PWA_MANIFEST_HREF, { cache: "no-store" });
      let manifest = null;
      try {
        manifest = await response.json();
      } catch (error) {
        report.manifestError = String((error && error.message) || error);
      }
      const icons = manifest && Array.isArray(manifest.icons) ? manifest.icons : [];
      report.manifest = {
        status: response.status,
        contentType: response.headers.get("content-type") || "",
        name: manifest && manifest.name,
        startUrl: manifest && manifest.start_url,
        scope: manifest && manifest.scope,
        display: manifest && manifest.display,
        iconCount: icons.length,
      };
      report.icons = await Promise.all(
        icons.map((icon) => (icon && icon.src ? describeFetch(icon.src) : null)).filter(Boolean),
      );
    } catch (error) {
      report.manifest = { error: String((error && error.message) || error) };
    }
  }

  const container = typeof navigator === "undefined" ? null : navigator.serviceWorker;
  if (container && typeof container.getRegistration === "function") {
    try {
      const registration = await container.getRegistration(PWA_SW_SCOPE);
      report.serviceWorker = {
        registered: Boolean(registration),
        scope: registration ? registration.scope : "",
        installing: Boolean(registration && registration.installing),
        waiting: Boolean(registration && registration.waiting),
        activeState: registration && registration.active ? registration.active.state : "none",
        controller: Boolean(container.controller),
      };
    } catch (error) {
      report.serviceWorker = { error: String((error && error.message) || error) };
    }
  }

  console.info("[PWA] diagnose", report);
  return report;
};

// ============================================================
// ۵) راه‌اندازی
// ------------------------------------------------------------
// options.register = false ⇒ فقط تگ‌های head (صفحه‌هایی که خودشان
// service worker را ثبت می‌کنند، مثل portal.html).
// ============================================================
const initPwa = (options = {}) => {
  if (typeof document === "undefined") return false;
  if (started) return true;
  started = true;

  ensureHeadLinks(document);
  bindInstallPrompt();
  // 🩺 `?pwa=debug` ⇒ گزارش کامل نصب‌پذیری در کنسول (۱۳.۲۵.۲)
  if (debugEnabled()) void diagnose();

  if (options.register === false) return true;

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    if (document.readyState === "complete") registerServiceWorker();
    else window.addEventListener("load", registerServiceWorker, { once: true });
  } else {
    registerServiceWorker();
  }

  return true;
};

// ============================================================
// ۶) اجرای خودکار
// ============================================================
if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => initPwa(), { once: true });
  } else {
    initPwa();
  }
}

export const pwaService = {
  init: initPwa,
  ensureHeadLinks,
  registerServiceWorker,
  ensureInstallChip,
  removeInstallChip,
  renderInstallHelp,
  hasPageInstallUi,
  diagnose,
  isLocalhostOnMobile,
  isInstallAvailable: () => Boolean(installPrompt),
  getInstallPrompt: () => installPrompt,
  getLastPromptOutcome: () => lastPromptOutcome,
};

export { initPwa, ensureHeadLinks, registerServiceWorker, ensureInstallChip, renderInstallHelp, diagnose };
