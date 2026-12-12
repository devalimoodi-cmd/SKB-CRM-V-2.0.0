// ============================================================
//  portal-smoke-chrome.mjs — تست دودی *رفتاری* پورتال مشتری
// ------------------------------------------------------------
//  چرا این فایل؟
//   گاردهای موجود (customer-portal-guard-test، portal-*) متن فایل را
//   با regex می‌سنجند: «شکل کد» را تضمین می‌کنند، نه رفتار. با
//   jsdom هم نمی‌شود پورتال را بوت کرد (jsdom ماژول‌های ES را اجرا
//   نمی‌کند؛ تگ <script type="module"> را نادیده می‌گیرد).
//   پس این تست همان کار را با **Chrome نصب‌شده روی سیستم** و پروتکل
//   DevTools (CDP) انجام می‌دهد: بدون وابستگی npm، با DOM و layout
//   واقعی.
//
//  چه چیزی را تضمین می‌کند؟
//   ۱) کل گراف ماژول پورتال با دادهٔ ساختگی بوت می‌شود و بدون هیچ
//      استثنا/خطای کنسول به وضعیت ready می‌رسد (این تست، خطای واقعی
//      «import/export شکسته» یا «تابع حذف‌شده» را می‌گیرد).
//   ۲) در عرض‌های ۳۶۰/۳۹۰/۴۱۴/۷۶۸/۱۰۲۴ اسکرول افقی وجود ندارد
//      (همان چیزی که با بازرسی CSS نمی‌شد قطعی گفت).
//   ۳) تبِ بسته هیچ درخواستی نمی‌فرستد و `/api/portal/me` دقیقاً یک‌بار
//      صدا زده می‌شود.
//
//  🔒 اگر Chrome پیدا نشود یا راه نیفتد ⇒ SKIP با exit=0 (تست دودی
//     نباید توسعهٔ بدون مرورگر را قفل کند). با SMOKE_STRICT=1 خطا می‌دهد.
//
//  اجرا:  npm run test:portal-smoke      (در پوشهٔ Frontend)
// ============================================================
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const HERE = import.meta.dirname;
const PORT = Number(process.env.SMOKE_PORT || 3995);
const DEBUG_PORT = Number(process.env.SMOKE_DEBUG_PORT || 9333);
const STRICT = process.env.SMOKE_STRICT === "1";

const results = [];
const check = (name, ok, extra = "") => {
  results.push(Boolean(ok));
  console.log(`${ok ? "PASS" : "FAIL"} - ${name}${extra ? " :: " + extra : ""}`);
};

const skip = (reason) => {
  console.log(`SKIP - تست دودی مرورگر اجرا نشد :: ${reason}`);
  process.exit(STRICT ? 1 : 0);
};

// ===== ۱) پیدا کردن Chrome =====
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  path.join(process.env["ProgramFiles"] || "", "Google/Chrome/Application/chrome.exe"),
  path.join(process.env["ProgramFiles(x86)"] || "", "Google/Chrome/Application/chrome.exe"),
  path.join(process.env["ProgramFiles(x86)"] || "", "Microsoft/Edge/Application/msedge.exe"),
  path.join(process.env["ProgramFiles"] || "", "Microsoft/Edge/Application/msedge.exe"),
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter(Boolean);

const CHROME = CHROME_CANDIDATES.find((p) => {
  try {
    return fs.existsSync(p);
  } catch {
    return false;
  }
});
if (!CHROME) skip("Chrome/Edge روی این سیستم پیدا نشد");

// ===== ۲) ابزار CDP =====
class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 0;
    this.pending = new Map();
    this.handlers = new Map();
  }

  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", reject, { once: true });
    });
    const cdp = new Cdp(ws);
    ws.addEventListener("message", (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (msg.id && cdp.pending.has(msg.id)) {
        const { resolve, reject } = cdp.pending.get(msg.id);
        cdp.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
        return;
      }
      if (msg.method) {
        for (const fn of cdp.handlers.get(msg.method) || []) fn(msg.params);
      }
    });
    return cdp;
  }

  send(method, params = {}, timeoutMs = 15000) {
    const id = (this.nextId += 1);
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (error) {
        this.pending.delete(id);
        reject(error);
        return;
      }
      setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, timeoutMs);
    });
  }

  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }

  close() {
    try {
      this.ws.close();
    } catch {
      /* بی‌صدا */
    }
  }
}

const waitForHttp = async (url, attempts = 80) => {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return await response.json();
    } catch {
      /* هنوز بالا نیامده */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return null;
};

// فقط «۲۰۰ شد یا نه» (برای صفحات HTML که JSON نیستند)
const waitForOk = async (url, attempts = 80) => {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch {
      /* هنوز بالا نیامده */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
};

// ===== ۳) دادهٔ ساختگی API =====
// همهٔ کلیدهای پورتالِ مشتری از منبع حقیقت بک‌اند گرفته می‌شوند تا با
// افزودن تب تازه، این تست بدون تغییر معتبر بماند.
const allPortalPermissions = () => {
  try {
    const perms = require("../Backend/config/permissions.js");
    // ✅ منبع تخت: PERMISSION_KEYS (کاتالوگ واقعی) — پیش‌تر با walk روی
    //    شیء PERMISSIONS کلیدی جمع نمی‌شد و همهٔ آیتم‌ها بی‌مجوز می‌ماندند.
    const keys = Array.isArray(perms.PERMISSION_KEYS) ? perms.PERMISSION_KEYS : [];
    const portal = keys.filter((key) => key.startsWith("customer.portal"));
    if (portal.length) return portal;

    // جایگزین: استخراج از نقشهٔ تخت
    const map = perms.PERMISSIONS || {};
    return Object.keys(map).filter((key) => key.startsWith("customer.portal"));
  } catch {
    return [];
  }
};

// تبِ بستهٔ عمدی: halls را نمی‌دهیم تا «صفر درخواست» سنجیده شود
const DENIED_KEY = "customer.portal.halls";

const PERMISSIONS_BODY = JSON.stringify({
  success: true,
  data: {
    role: "customer",
    roleTitle: "مشتری",
    enforced: true,
    version: 1,
    deniedTitles: {},
    permissions: allPortalPermissions().filter((key) => key !== DENIED_KEY),
  },
});

const SUMMARY_BODY = JSON.stringify({
  success: true,
  data: {
    customer: {
      id: 4242,
      full_name: "مشتری تست دودی",
      farm_name: "مرغداری تست دودی",
      mobile_number: "09120000000",
      province: "تهران",
      county: "تهران",
    },
    sections: { halls: false, flocks: true, weeks: true, visits: true },
    latest: { flocks: [], weeks: [], visits: [] },
    counts: { flocks: 0, weeks: 0, visits: 0 },
  },
});

const emptyListBody = () =>
  JSON.stringify({
    success: true,
    data: { items: [], pagination: { page: 1, pages: 1, total: 0, limit: 25 } },
  });

const fixtureFor = (url) => {
  if (url.includes("/api/permissions/me")) return PERMISSIONS_BODY;
  if (url.includes("/api/portal/me")) return SUMMARY_BODY;
  if (url.includes("/api/public/site-content")) {
    return JSON.stringify({ success: true, data: {} });
  }
  return emptyListBody();
};

const b64 = (text) => Buffer.from(text, "utf8").toString("base64");

// ===== ۴) اجرا =====
const server = spawn(process.execPath, ["server.js"], {
  cwd: HERE,
  env: {
    ...process.env,
    PORT: String(PORT),
    API_URL: "http://127.0.0.1:5999/api", // فقط برای CSP connect-src
    PROXY_STRICT: "true",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
server.stdout.on("data", (d) => (serverLog += d.toString()));
server.stderr.on("data", (d) => (serverLog += d.toString()));

const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "skb-smoke-"));
let chrome = null;
let cdp = null;

const cleanup = () => {
  try {
    cdp && cdp.close();
  } catch {
    /* بی‌صدا */
  }
  try {
    chrome && chrome.kill();
  } catch {
    /* بی‌صدا */
  }
  try {
    spawnSync("taskkill", ["/pid", String(chrome?.pid || 0), "/T", "/F"], {
      stdio: "ignore",
    });
  } catch {
    /* بی‌صدا */
  }
  try {
    server.kill();
  } catch {
    /* بی‌صدا */
  }
  try {
    spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  } catch {
    /* بی‌صدا */
  }
  try {
    fs.rmSync(profileDir, { recursive: true, force: true });
  } catch {
    /* بی‌صدا */
  }
};

const WIDTHS = [360, 390, 414, 768, 1024];

const run = async () => {
  const ready = await waitForOk(`http://127.0.0.1:${PORT}/login`);
  if (!ready) throw new Error("سرور فرانت بالا نیامد: " + serverLog.slice(-400));

  chrome = spawn(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--disable-background-networking",
      "--hide-scrollbars",
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${profileDir}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );

  const version = await waitForHttp(
    `http://127.0.0.1:${DEBUG_PORT}/json/version`,
  );
  if (!version) throw new Error("Chrome با remote debugging بالا نیامد");

  const created = await fetch(
    `http://127.0.0.1:${DEBUG_PORT}/json/new?about:blank`,
    { method: "PUT" },
  ).then((r) => r.json());
  cdp = await Cdp.connect(created.webSocketDebuggerUrl);

  const exceptions = [];
  const consoleErrors = [];
  const apiCalls = [];

  cdp.on("Runtime.exceptionThrown", (params) => {
    exceptions.push(
      params?.exceptionDetails?.exception?.description ||
        params?.exceptionDetails?.text ||
        "exception",
    );
  });
  cdp.on("Runtime.consoleAPICalled", (params) => {
    if (params.type !== "error") return;
    const text = (params.args || [])
      .map((a) => a.value ?? a.description ?? "")
      .join(" ");
    if (text) consoleErrors.push(text);
  });

  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Network.enable");

  // ✅ همهٔ /api/* با دادهٔ ساختگی پاسخ می‌گیرند (بدون بک‌اند/دیتابیس)
  await cdp.send("Fetch.enable", {
    patterns: [{ urlPattern: "*/api/*", requestStage: "Request" }],
  });
  cdp.on("Fetch.requestPaused", async (params) => {
    const url = params.request.url;
    apiCalls.push(url);
    try {
      await cdp.send("Fetch.fulfillRequest", {
        requestId: params.requestId,
        responseCode: 200,
        responseHeaders: [
          { name: "Content-Type", value: "application/json; charset=utf-8" },
          { name: "Cache-Control", value: "no-store" },
        ],
        body: b64(fixtureFor(url)),
      });
    } catch {
      /* درخواست لغو شده */
    }
  });

  // توکن ساختگی + آدرس API هم‌مبدأ، پیش از اجرای اسکریپت‌های صفحه
  // ⚠️ بدون __API_BASE_URL__، تابع resolveApiBaseUrl برای «127.0.0.1» روی
  //    هر پورتی جز ۳۰۰۰ آدرس مطلق http://localhost:5000/api می‌دهد
  //    (حالت Live Server) ⇒ درخواست از CSP همین صفحه بلاک می‌شد.
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `try {
      window.__API_BASE_URL__ = "/api";
      localStorage.setItem("adminToken", "smoke-test-token");
      localStorage.setItem("user", JSON.stringify({ role: "customer", id: 4242 }));
      localStorage.setItem("skb_theme", "light");
    } catch (e) {}`,
  });

  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });

  await cdp.send("Page.navigate", {
    url: `http://127.0.0.1:${PORT}/portal`,
  });

  // ===== انتظار برای وضعیت ready =====
  const evaluate = async (expression) => {
    const result = await cdp.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    return result?.result?.value;
  };

  let state = "";
  for (let i = 0; i < 60; i += 1) {
    state = await evaluate(
      `(document.querySelector("#portalRoot") || {}).dataset?.portalState || ""`,
    );
    if (state === "ready" || state === "error" || state === "unlinked") break;
    await new Promise((r) => setTimeout(r, 250));
  }

  check(
    "بوت پورتال با دادهٔ ساختگی به وضعیت ready می‌رسد",
    state === "ready",
    `state=${state} exceptions=${exceptions.length} consoleErrors=${consoleErrors.length}`,
  );
  check(
    "هیچ استثنای اجرایی در گراف ماژول‌ها رخ نمی‌دهد",
    exceptions.length === 0,
    exceptions.slice(0, 2).join(" | "),
  );
  check(
    "هیچ خطای کنسولی ثبت نمی‌شود",
    consoleErrors.length === 0,
    consoleErrors.slice(0, 2).join(" | "),
  );

  const heroText = await evaluate(
    `(document.querySelector("#portalRoot") || {}).textContent || ""`,
  );
  check(
    "نام مشتری از دادهٔ سرور در صفحه رندر می‌شود",
    String(heroText).includes("مشتری تست دودی"),
    String(heroText).slice(0, 60),
  );

  const visibleLinks = await evaluate(
    `Array.from(document.querySelectorAll("#portalNav [data-portal-route]")).filter((n) => !n.hidden).length`,
  );
  check(
    "منوی پورتال با آیتم‌های مجاز ساخته می‌شود",
    Number(visibleLinks) > 0,
    `links=${visibleLinks}`,
  );

  // ===== بایندرهای نما: split شدن bindViews نباید اتصال رویدادها را بشکند =====
  const binders = await evaluate(`(() => {
    const service = window.portalService || {};
    const names = [
      "bindViews",
      "bindFarmActionButtons",
      "bindWeeksFlockFilter",
      "bindHallAccordionToggles",
      "bindPlacementCards",
      "bindCompletionCards",
      "bindReportSelect",
    ];
    return {
      bound: service.viewsBound === true,
      missing: names.filter((name) => typeof service[name] !== "function"),
    };
  })()`);
  check(
    "بایندرهای نمای پورتال وصل شده‌اند (bindViews + پنج بایندر کوچک)",
    binders.bound === true && binders.missing.length === 0,
    `bound=${binders.bound} missing=${(binders.missing || []).join(",")}`,
  );

  // ===== خواننده‌های فرم درون‌خطی (mixin جدا‌شده از portal.farm.js) =====
  const farmReaders = await evaluate(`(() => {
    const service = window.portalService || {};
    return [
      "readFarmInputs",
      "readFarmMulti",
      "readFarmExtraHalls",
      "readFarmItems",
      "farmFormError",
    ].filter((name) => typeof service[name] !== "function");
  })()`);
  check(
    "خواننده‌های فرم درون‌خطی روی سرویس وصل شده‌اند (mixin جدا‌شده)",
    farmReaders.length === 0,
    `missing=${(farmReaders || []).join(",")}`,
  );

  // ===== تبِ بسته (کلید محتوایی) هیچ درخواستی نمی‌رود =====
  // منو باز است ولی `customer.portal.halls` در payload نیست ⇒ activateTab
  // باید بدون هیچ درخواستی رد شود.
  const hallsPanelHidden = await evaluate(
    `(document.querySelector('[data-portal-panel="halls"]') || {}).hidden === true`,
  );
  check(
    "پنل تبِ بسته (سالن‌ها) پنهان می‌ماند",
    hallsPanelHidden === true,
    `hidden=${hallsPanelHidden}`,
  );

  await evaluate(`(() => {
    const link = document.querySelector('[data-portal-route="#/farm/halls"]');
    if (link) link.click();
    location.hash = "#/farm/halls";
    return true;
  })()`);
  await new Promise((r) => setTimeout(r, 700));
  const hallsCalls = apiCalls.filter((u) => u.includes("/api/portal/halls"));
  check(
    "تبِ بسته هیچ درخواستی به سرور نمی‌فرستد",
    hallsCalls.length === 0,
    `calls=${hallsCalls.length}`,
  );

  const meCalls = apiCalls.filter((u) => u.includes("/api/portal/me"));
  check(
    "خلاصهٔ پورتال فقط یک‌بار خوانده می‌شود (بدون درخواست تکراری)",
    meCalls.length === 1,
    `calls=${meCalls.length}`,
  );

  // ===== نمای «پایان دوره»: مسیر سازنده‌های گزارش/کارت =====
  await evaluate(`(() => { location.hash = "#/hatchery/completion"; return true; })()`);
  await new Promise((r) => setTimeout(r, 900));
  const completionView = await evaluate(`(() => {
    const panel = document.querySelector('[data-portal-panel="completion"]');
    const body = document.getElementById("portalCompletionBody");
    return {
      visible: panel ? !panel.hidden : false,
      len: body ? body.innerHTML.length : 0,
      err: window.__smokeErrors || 0,
    };
  })()`);
  check(
    "نمای «پایان دوره» رندر می‌شود (مسیر سازنده‌های گزارش)",
    completionView.visible === true && completionView.len > 0,
    `visible=${completionView.visible} len=${completionView.len}`,
  );
  check(
    "پس از باز کردن نمای پایان دوره هم خطای کنسولی/استثنا نداریم",
    exceptions.length === 0 && consoleErrors.length === 0,
    `exceptions=${exceptions.length} consoleErrors=${consoleErrors.length}`,
  );

  // ===== نمای «داشبورد تحلیلی»: مسیر mixin جدا‌شده =====
  await evaluate(`(() => { location.hash = "#/dashboard"; return true; })()`);
  await new Promise((r) => setTimeout(r, 900));
  const dashboardView = await evaluate(`(() => {
    const service = window.portalService || {};
    const panel = document.querySelector('[data-portal-panel="dashboard"]');
    const body = document.getElementById("portalDashboardBody");
    return {
      visible: panel ? !panel.hidden : false,
      len: body ? body.innerHTML.length : 0,
      mixin: [
        "loadDashboardTab",
        "loadDashboardCharts",
        // ✅ ۱۴.۱۶ — نمودار «روند شاخص‌ها» تب مستقل دارد
        "loadTrendTab",
        "renderTrendPanel",
        "exportDashboardCsv",
      ].filter((name) => typeof service[name] !== "function"),
    };
  })()`);
  check(
    "نمای «داشبورد تحلیلی» رندر می‌شود (متدهای mixin جدا‌شده)",
    dashboardView.visible === true &&
      dashboardView.len > 0 &&
      dashboardView.mixin.length === 0,
    `visible=${dashboardView.visible} len=${dashboardView.len} missing=${(dashboardView.mixin || []).join(",")}`,
  );
  check(
    "پس از باز کردن داشبورد تحلیلی هم خطای کنسولی/استثنا نداریم",
    exceptions.length === 0 && consoleErrors.length === 0,
    `exceptions=${exceptions.length} consoleErrors=${consoleErrors.length}`,
  );

  // ===== سرریز افقی در عرض‌های هدف =====
  // 🔒 اسکن واقعی: هر المانِ نمایان که از لبهٔ چپ/راست بیرون بزند، به‌جز
  //    المان‌های داخل نگه‌دارندهٔ اسکرول‌پذیر (جدول‌های overflow-x: auto) و
  //    منوی بستهٔ drawer (visibility: hidden).
  for (const width of WIDTHS) {
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width,
      height: 900,
      deviceScaleFactor: 1,
      mobile: width < 768,
    });
    await new Promise((r) => setTimeout(r, 400));
    const metrics = await evaluate(`(() => {
      // ⚠️ مرجع درست «عرض چیدمان» است، نه window.innerWidth:
      //    در emulation موبایلِ Chrome، هر دو می‌توانند فرق کنند
      //    (اینجا یک zoom ثابت ۱.۱۷۷ دیده شد).
      const docEl = document.documentElement;
      const vw = docEl.clientWidth;
      const inScroller = (el) => {
        let p = el.parentElement;
        while (p && p !== document.body) {
          const ox = getComputedStyle(p).overflowX;
          if (ox === "auto" || ox === "scroll") return true;
          p = p.parentElement;
        }
        return false;
      };
      const bad = [];
      const root = document.querySelector("#portalRoot");
      const nodes = root ? root.querySelectorAll("*") : [];
      for (const el of nodes) {
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") continue;
        if (cs.position === "fixed") continue;
        const r = el.getBoundingClientRect();
        if (!r.width && !r.height) continue;
        if (inScroller(el)) continue;
        if (r.right > vw + 1 || r.left < -1) {
          bad.push((el.className || el.tagName).toString().slice(0, 40) +
            " [" + Math.round(r.left) + ".." + Math.round(r.right) + "]");
        }
      }
      const content = document.querySelector(".portal-app__content");
      const allContent = Array.from(document.querySelectorAll(".portal-app__content")).map(
        (el) =>
          (el.id || el.tagName) +
          "<" +
          ((el.parentElement &&
            (el.parentElement.id || el.parentElement.className)) ||
            "?") +
          " " +
          el.clientWidth +
          "px>",
      );
      const rootRect = root ? root.getBoundingClientRect() : null;
      return {
        vw,
        innerW: window.innerWidth,
        docScrollW: docEl.scrollWidth,
        nodes: nodes.length,
        count: bad.length,
        sample: bad.slice(0, 3).join(" | "),
        contentW: content ? content.clientWidth : -1,
        allContent: allContent.join(" , "),
        contentDisplay: content ? getComputedStyle(content).display : "none-el",
        rootW: rootRect ? Math.round(rootRect.width) : -1,
        rootH: rootRect ? Math.round(rootRect.height) : -1,
      };
    })()`);
    check(
      `بدون سرریز افقی در عرض ${width}px`,
      // 🔒 دو معیار پایدار: (۱) سند اسکرول افقی ندارد، (۲) هیچ المان
      //    نمایانی از لبه‌های viewport بیرون نمی‌زند. (عرض clientWidth
      //    خودِ content در emulation موبایلِ Chrome گاهی بزرگ‌تر گزارش
      //    می‌شود؛ چون rect آن در محدوده است، معیار قرار نمی‌گیرد.)
      metrics.count === 0 &&
        metrics.nodes > 50 &&
        metrics.docScrollW <= metrics.vw + 1,
      `vw=${metrics.vw} docScroll=${metrics.docScrollW} content=${metrics.contentW} bad=${metrics.count} root=${metrics.rootW}x${metrics.rootH} [${metrics.allContent}] ${metrics.sample || ""}`,
    );
  }
};

run()
  .catch((error) => {
    console.error("❌ Test error:", error.message);
    if (serverLog) console.error(serverLog.slice(-600));
    results.push(false);
  })
  .finally(() => {
    cleanup();
    const failed = results.filter((x) => !x).length;
    console.log(
      failed === 0 ? "\n✅ ALL PASS" : `\n❌ ${failed} FAILED`,
    );
    process.exit(failed === 0 ? 0 : 1);
  });
