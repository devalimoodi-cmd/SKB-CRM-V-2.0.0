# بازبینی موج ۱۳.۲۵.۲ — «پرمپت نصب می‌آید، ولی نصب نمی‌شود»

> این موج از **دومین عیب‌یابی زنده روی گوشی اندروید** بیرون آمد. در موج ۱۳.۲۵.۱
> مشکل «پیشنهاد نصب هیچ‌وقت نمی‌آمد» حل شد؛ این‌بار کاربر گزارش داد:
> **«پیام نصب می‌آید، ولی روی دکمه می‌زنم هیچ اتفاقی نمی‌افتد.»**
> پاسخ کوتاه: دو علت مستقل — یکی **محیطی** (`localhost` روی گوشی) و یکی
> **باگ واقعی در کد** (انتظار بی‌پایان روی `userChoice` + سکوت کامل).

---

## ۰) خلاصهٔ اجرایی

| # | چه دیده می‌شد | علت ریشه‌ای | ترمیم |
|---|---|---|---|
| ۱ | دکمهٔ نصب می‌زنی و **هیچ** اتفاقی نمی‌افتد؛ نه پیام، نه خطا | `await promptEvent.userChoice` **بدون سقف زمانی**: اگر Chrome پرمپت را نمایش ندهد، این Promise هرگز resolve نمی‌شود | `readPromptOutcome()` با `Promise` + `setTimeout(…, 4000)` ⇒ حالت `timeout` |
| ۲ | چیپ نصب بعد از هر کلیک **بی‌دلیل محو** می‌شد | `installPrompt = null` **قبل** از `prompt()` و `removeInstallChip()` **بی‌قیدوشرط** بعد از آن | رویداد فقط پس از مشخص‌شدن نتیجه پاک می‌شود؛ چیپ **فقط** با `accepted` حذف می‌شود |
| ۳ | نتیجهٔ کاربر (`accepted` / `dismissed`) خوانده نمی‌شد | `await` بدون بررسی `result.outcome` | سه‌شاخهٔ صریح: `accepted` → حذف چیپ؛ `dismissed` → چیپ می‌ماند؛ `timeout/error` → راهنما + عیب‌یاب |
| ۴ | روی گوشی با `localhost`، نصب **اصلاً ممکن نیست** و هیچ‌کس نمی‌گفت چرا | نصب اندروید = **WebAPK**؛ ساخت آن با سرویس Google Play است و باید `manifest`/آیکون‌ها را از **آدرس عمومی** بخواند. `localhost` گوشی از بیرون در دسترس نیست | تشخیص `isLocalhostOnMobile()` + پیام صریح «با آدرس HTTPS باز کن» + راهنمای دستی |
| ۵ | گارد فقط ساختار manifest/icons را می‌سنجید | `test:pwa` هیچ بررسی‌ای روی **جریان** `prompt()`/`userChoice` نداشت | ۱۲ بررسی تازه (۳۳ → **۴۵** بررسی) |

---

## ۱) تشخیص — چرا `localhost` روی گوشی نصب نمی‌شود؟

`http://localhost` در Chrome یک **origin امن** است (trustworthy)، پس:

- service worker ثبت می‌شود ✅
- معیارهای نصب‌پذیری برقرار است ✅
- `beforeinstallprompt` صادر می‌شود ✅ ⇒ **پیام/چیپ نصب دیده می‌شود**

اما **نصب واقعی روی اندروید** یک مرحلهٔ بیرونی هم دارد: Chrome یک **WebAPK** می‌سازد
و این کار را به سرویس Google Play می‌سپارد؛ آن سرویس باید `manifest.webmanifest` و
آیکون‌ها را از **آدرس عمومی سایت** دریافت کند. `localhost:3000` فقط تا وقتی
`adb reverse` زنده است و فقط از داخل خود گوشی در دسترس است ⇒ ساخت WebAPK شکست
می‌خورد ⇒ «نصب نمی‌شود».

نتیجهٔ مهم: **هیچ تغییر کدی این را ممکن نمی‌کند**؛ راه درست، آدرس HTTPS است.
(روی **دسکتاپ** همان `localhost` نصب می‌شود، چون مسیر WebAPK مخصوص اندروید است —
برای تأیید سریع جریان از دسکتاپ استفاده کنید: `chrome://apps`.)

### شواهد زندهٔ سمت سرور (هیچ‌کدام مشکل نبودند)

| قلم | پاسخ |
|---|---|
| `/manifest.webmanifest` | ۲۰۰ · `application/manifest+json; charset=utf-8` · `no-cache` · `start_url=/portal`، `scope=/`، `display=standalone` |
| `/sw.js` | ۲۰۰ · `text/javascript` · **`Service-Worker-Allowed: /`** · precache فقط `["/offline.html"]` |
| `icon-192/512` · `maskable-512` · `apple-180` | ۲۰۰ · `image/png` · امضای PNG سالم · ابعاد اعلام‌شده درست |
| `/offline.html` | ۲۰۰ · `text/html` · `no-cache` |

---

## ۲) ترمیم ۱ — `pwa.service.js`: نتیجهٔ پرمپت با سقف زمانی

```js
const readPromptOutcome = (promptEvent) => { /* Promise + setTimeout ۴s ⇒ "timeout" */ };

const promptInstallFromChip = async () => {
  const promptEvent = installPrompt;
  if (!promptEvent || typeof promptEvent.prompt !== "function") { /* راهنمای دستی */ }
  let outcome = "error";
  try {
    promptEvent.prompt();                           // ← اول پرمپت
    outcome = await readPromptOutcome(promptEvent); // ← بعد نتیجه (با سقف زمانی)
  } catch (error) { outcome = "error"; }
  installPrompt = null;                             // ← فقط اکنون رویداد مصرف‌شده پاک می‌شود
  if (outcome === "accepted") { removeInstallChip(); return; }
  renderInstallHelp(document, outcome);             // ← چیپ می‌ماند + راهنما
  if (outcome === "timeout" || outcome === "error") void diagnose();
};
```

هر شاخه یک لاگ تشخیصی دارد: `[PWA] install accepted` ·
`[PWA] install not completed (dismissed|timeout|error)` ·
`[PWA] install prompt unavailable`.

## ۳) ترمیم ۲ — راهنمای دستی روی چیپ

- `renderInstallHelp(doc, reason)` یک بلوک `role="note"` + `aria-live="polite"`
  را **از ابتدا در DOM** می‌سازد (خالی و `hidden`) و بعد پر می‌کند؛ اگر بعداً
  ساخته و هم‌زمان پر می‌شد، screen reader آن را اعلام نمی‌کرد.
- گام‌ها: هشدار `localhost` روی گوشی (در صورت وجود) → اندروید
  (`⋮ → «نصب برنامه» / «افزودن به صفحهٔ اصلی»`) → آیفون
  (`Share → Add to Home Screen`).
- `isLocalhostOnMobile()`: hostname در `{localhost, 127.0.0.1, ::1, [::1]}` **و** UA موبایل.
- چیپ با کلاس `is-blocked` از «قرص» به «کارت» تبدیل می‌شود و متن دکمه به
  «چطور نصب کنم؟» تغییر می‌کند (اگر Chrome رویداد تازه بفرستد، مسیر عادی برمی‌گردد).

## ۴) ترمیم ۳ — عیب‌یاب `?pwa=debug`

`pwaService.diagnose()` (و خودکار پس از `timeout/error`) این‌ها را یک‌جا در کنسول
چاپ می‌کند — بدون ارسال/کش هیچ داده‌ای:

`isSecureContext` · `origin` · UA · `display-mode: standalone` ·
`localhostOnMobile` · `promptReceived` · `lastPromptOutcome` ·
manifest (`status`/`content-type`/`name`/`start_url`/`scope`/`display`/تعداد آیکون) ·
هر آیکون (`status`/`content-type`) · service worker
(`scope`/`installing`/`waiting`/`activeState`/`controller`).

## ۵) ترمیم ۴ — `portal.extra.js` (نوار نصب پورتال)

- `promptInstall()` دیگر `hideInstallBox()` بی‌قیدوشرط ندارد: فقط `accepted` نوار را
  می‌بندد؛ `dismissed/timeout/error/unavailable` ⇒ `showInstallHint(outcome)`.
- `readInstallOutcome(installEvent, timeoutMs = 4000)` همان منطق سقف زمانی.
- `showInstallBox()` متن پیش‌فرض راهنما (`INSTALL_HINT_DEFAULT`) را بازمی‌گرداند تا
  گام‌های دستی با راهنمای iOS قاطی نشوند.
- `.portal-install__hint[hidden] { display: none }` لازم شد چون `display:flex` بر
  ویژگی `hidden` غلبه می‌کند.

## ۶) گاردها — `test:pwa` از ۳۳ به ۴۵ بررسی

بخش ۹ جدید (`۱۳.۲۵.۲`) قفل می‌کند:

1. رویداد نصب **پیش از** نتیجهٔ پرمپت پاک نمی‌شود (بررسی ترتیب با `indexOf`).
2. `PWA_PROMPT_TIMEOUT_MS = 4000` + `setTimeout(… "timeout")` + `clearTimeout`.
3. چیپ فقط با `accepted` حذف می‌شود؛ بقیهٔ حالت‌ها `renderInstallHelp`.
4. بلوک راهنما: `role="note"` + `aria-live="polite"` + از ابتدا در DOM.
5. متن گام‌های اندروید (`⋮`) و آیفون (`Add to Home Screen`).
6. `PWA_LOCAL_HOSTS` + `isLocalhostOnMobile` + پیام «آدرس HTTPS».
7. `diagnose()` + `?pwa=debug` + `describeFetch(icon.src)` + `getRegistration`.
8. خروجی‌های ماژول (`renderInstallHelp`/`diagnose`/`isLocalhostOnMobile`).
9. پورتال: `this.installEvent = null` **بعد** از `await readInstallOutcome` است.
10. پورتال: `showInstallHint` + `portal-install__step` + بازگرداندن متن پیش‌فرض.
11. CSS: `.skb-install-chip.is-blocked`/`__help`/`__step` + قاعدهٔ `[hidden]` برای هر دو نوار.
12. هیچ `alert(` تازه‌ای اضافه نشده (`no-alert` در ESLint).

## ۷) تست دستی ۶۰ ثانیه‌ای روی گوشی (نصب واقعی)

```powershell
# ۱) سرور سایت روی همین لپ‌تاپ
cd Frontend; npm start

# ۲) یک آدرس عمومی HTTPS (بدون حساب کاربری)
cloudflared tunnel --url http://localhost:3000
#    ⇒ آدرس https://xxxx.trycloudflare.com را روی گوشی باز کن
```

- بررسی سریع معیارها: `https://<tunnel>/?pwa=debug` → Console:
  `[PWA] diagnose { secureContext: true, manifest: { status: 200, … }, serviceWorker: { activeState: "activated" } }`
- سپس دکمهٔ نصب ⇒ WebAPK واقعاً ساخته می‌شود (چون manifest از اینترنت در دسترس است).
- تأیید بدون گوشی: همان `localhost:3000` روی **دسکتاپ** Chrome نصب می‌شود
  (`chrome://apps`) — جریان چیپ/prompt را ثابت می‌کند.
- `adb reverse` فقط برای **دیدن UI/لاگین** خوب است، نه برای نصب.

## ۸) چیزهایی که عمداً تغییر نکرد

`server.js` · `sw.js` · `manifest.webmanifest` · بک‌اند · هیچ فایل HTML
(تزریق سراسری ۱۳.۲۵.۱ دست‌نخورده) · قاعدهٔ دادهٔ ۱۳.۸/۱۳.۹ (precache فقط `/offline.html`).
