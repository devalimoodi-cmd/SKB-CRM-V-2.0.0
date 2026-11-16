# بازبینی موج ۱۳.۲۵.۱ — «نصب‌پذیری PWA روی هر صفحه»

> این موج از یک **عیب‌یابی زنده روی گوشی اندروید** بیرون آمد: کاربر `localhost:3000`
> (با `adb reverse`) را باز می‌کرد، در DevTools می‌دید «service worker ثبت شده»،
> ولی دکمهٔ نصب Chrome نمی‌آمد و پیام **«Manifest not found» / Can not install** بود.
> هیچ‌کدام از این دو پیام در کد پروژه نیست؛ هر دو از خود Chrome می‌آیند.

---

## ۰) خلاصهٔ اجرایی

| # | چه دیده می‌شد | علت ریشه‌ای | ترمیم |
|---|---|---|---|
| ۱ | نصب اپ روی `/` (داشبورد) ممکن نبود؛ «Manifest not found» | شواهد: `/` → `dashboard.html` **هیچ** `<link rel="manifest">` نداشت | تزریق سراسری `injectPwaTags` در `server.js` |
| ۲ | `/help` و `/register` هم نصب‌پذیر نبودند | همان: manifest فقط در `login.html` و `portal.html` بود | همان تزریق (بدون ویرایش ۱۴ فایل HTML) |
| ۳ | manifest پیدا می‌شد ولی رویداد نصب نمی‌آمد | `pwa.service.js` روی `beforeinstallprompt` مقدار `preventDefault()` می‌زند ولی روی صفحه‌هایی که UI نصب ندارند هیچ جانشینی نمی‌ساخت ⇒ نوار خود Chrome خفه می‌شد | چیپ شناور `#skbInstallChip` (فقط در صفحه‌های بدون `[data-portal-install]`) |
| ۴ | یک بار «بستن» نوار پورتال = برای همیشه بسته | `localStorage.skb_portal_install_dismissed = "1"` دائمی بود و `initInstallPrompt` قبل از bind برمی‌گشت | تبدیل به **timestamp + TTL هفت‌روزه**؛ مقدار قدیمی `"1"` منقضی تلقی می‌شود |
| ۵ | گارد فقط manifest/icons را می‌سنجید، نه «هر صفحه manifest دارد» | `test:pwa` هیچ بررسی‌ای روی صفحه‌های سرو‌شده نداشت | ۱۲ بررسی تازه در `test:pwa` + ۱۸ بررسی e2e در `test:cache` |

---

## ۱) تشخیص — چرا «SW ثبت شده ولی نصب نمی‌شود»؟

Chrome نصب‌پذیری را **برای هر سند (صفحه)** می‌سنجد، نه یک‌بار برای کل دامنه.
اگر خودِ صفحه‌ای که باز است `rel="manifest"` نداشته باشد، رویداد
`beforeinstallprompt` صادر نمی‌شود — هرچند `sw.js` با `scope:"/"` برای کل دامنه
ثبت شده باشد. به همین دلیل «Application → Service Workers = activated» دیده
می‌شد ولی پنل Manifest خالی بود.

### جدول واقعی قبل از ترمیم (پاسخ HTTP زنده)

| مسیر | سند | manifest | theme-color | آیکون اپل | ثبت SW | نصب‌پذیر |
|---|---|---|---|---|---|---|
| `/` | `dashboard.html` | ❌ | ❌ | ❌ | ❌ | **نه** |
| `/help` | `help.html` | ❌ | ❌ | ❌ | ❌ | **نه** |
| `/register` | `register.html` | ❌ | ❌ | ❌ | ❌ | **نه** |
| `/login` | `login.html` | ✅ | ✅ | ✅ | ✅ | بله |
| `/portal` | `portal.html` | ✅ | ✅ | ✅ | ✅ (درون‌خطی) | بله |

مشترکات سالم (بن‌بست نبود به‌خاطر آن‌ها):

- `manifest.webmanifest` معتبر: `start_url=/portal`، `scope=/`، `display=standalone`،
  `dir=rtl`، `prefer_related_applications=false`، نوع پاسخ
  `application/manifest+json; charset=utf-8` + `no-cache`.
- آیکون‌ها با هدر واقعی PNG سنجیده شدند: `icon-192`=۱۹۲×۱۹۲، `icon-512`=۵۱۲×۵۱۲،
  `icon-maskable-512`=۵۱۲×۵۱۲، `apple-touch-icon-180`=۱۸۰×۱۸۰ — همه ۲۰۰ OK.
- `/sw.js` با `text/javascript; charset=utf-8` و هدر **`Service-Worker-Allowed: /`**؛
  precache فقط `["/offline.html"]` (قاعدهٔ دادهٔ ۱۳.۹ دست‌نخورده).

---

## ۲) ترمیم ۱ — تزریق سراسری در `Frontend/server.js`

`server.js` تنها نقطه‌ای است که هر صفحهٔ HTML را از `src/pages/*.html` می‌خواند و
می‌فرستد (`res.sendFile` بازنویسی‌شده). همان‌جا زنجیرهٔ موجود گسترش یافت:

```js
const renderPageHtml = (html, filePath, overrideStyle) =>
  injectPwaTags(
    injectPageLoader(
      injectThemeBootstrap(rewriteAssetUrls(html)),
      filePath,
      overrideStyle,
    ),
    filePath,
  );
```

- `PWA_HEAD_TAGS` — پنج تگ، هر کدام با یک regex «حضور»:
  `manifest` · `theme-color` · `apple-mobile-web-app-capable` ·
  `apple-mobile-web-app-title` · `apple-touch-icon`.
  هر تگ **فقط اگر نبود** اضافه می‌شود ⇒ idempotent (صفحه‌ای که خودش دارد تگ
  تکراری نمی‌گیرد؛ `/login` همچنان یک manifest دارد).
- `PWA_BOOTSTRAP_SCRIPT` — `<script type="module" src="/core/services/pwa.service.js">`
  فقط وقتی تزریق می‌شود که صفحه **نه** خودش این ماژول را می‌خواند و **نه**
  ثبت درون‌خطی `serviceWorker.register` دارد (`portal.html`).
- `PWA_SKIP_PAGES = ["admin-panel.html", "setup-admin.html", "404.html"]` — نصب اپ
  روی پنل ادمین/راه‌اندازی/۴۰۴ معنا ندارد.
- تزریق **آخرین** حلقه است (بعد از `rewriteAssetUrls`) تا اسکریپت تازه هرگز
  نسخه‌دار (`?v=`) نشود — قاعدهٔ «ماژول ES نسخه‌دار نمی‌شود» (ضد اجرای دوبارهٔ
  ماژول) دست‌نخورده می‌ماند.

### نتیجهٔ زندهٔ بعد از ترمیم

| مسیر | manifest | theme-color | apple-touch | اسکریپت PWA | ثبت SW |
|---|---|---|---|---|---|
| `/` | ۱ (تزریق) | ۱ | ۱ | `pwa.service.js` | ✅ |
| `/help` | ۱ | ۱ | ۱ | `pwa.service.js` | ✅ |
| `/register` | ۱ | ۱ | ۱ | `pwa.service.js` | ✅ |
| `/about` | ۱ | ۱ | ۱ | `pwa.service.js` | ✅ |
| `/login` | ۱ (بدون تکرار) | ۱ | ۱ | خودش | ✅ |
| `/portal` | ۱ | ۱ | ۱ | ثبت درون‌خطی (بدون تزریق) | ✅ |
| `/admin` | ۰ (مستثنا) | ۰ | ۰ | تزریق نمی‌شود | — |

---

## ۳) ترمیم ۲ — چیپ نصب در `core/services/pwa.service.js`

`pwa.service.js` رویداد نصب را با `preventDefault()` می‌گیرد تا نوار پیش‌فرض
مرورگر ظاهر نشود؛ ولی روی صفحه‌هایی مثل `/` و `/login` هیچ دکمه‌ای وجود نداشت ⇒
خفه‌کردن نوار = «هیچ راهی برای نصب».

- `ensureInstallChip()` روی `beforeinstallprompt` اجرا می‌شود.
- اگر صفحه خودش UI نصب دارد (`[data-portal-install]` — نوار پورتال) چیپ ساخته
  نمی‌شود ⇒ بدون UI تکراری.
- چیپ: `div#skbInstallChip.skb-install-chip` + دکمهٔ «نصب اپلیکیشن»
  (`min-height: 44px`) + دکمهٔ «×» با `aria-label="بستن پیشنهاد نصب"`.
- «بستن» فقط `sessionStorage.skb_install_chip_closed` را می‌نویسد ⇒ بن‌بست دائمی
  درست نمی‌کند.
- روی `appinstalled` چیپ حذف می‌شود.
- استایل در `src/styles/global.css` (روی همهٔ صفحه‌ها بار می‌شود)،
  `z-index: 1090` (بالای هدر ۱۰۰۰، پایین‌تر از مودال‌های ۹۹۹۹)، `inset-inline-start`
  برای RTL، و `@media print { display:none }`.
- لاگ تشخیصی بی‌خطر: `[PWA] service worker registered`،
  `[PWA] beforeinstallprompt received`، `[PWA] appinstalled` (هیچ داده‌ای چاپ نمی‌شود).

---

## ۴) ترمیم ۳ — TTL برای «بستن» نوار پورتال (`portal.extra.js`)

قبل:

```js
installDismissed() {
  return window.localStorage.getItem(INSTALL_DISMISS_KEY) === "1";
}
dismissInstall() {
  window.localStorage.setItem(INSTALL_DISMISS_KEY, "1");
}
```

بعد:

```js
const INSTALL_DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000;

installDismissed() {
  const stamp = Number(window.localStorage.getItem(INSTALL_DISMISS_KEY) || 0);
  if (!Number.isFinite(stamp) || stamp <= 0) return false;
  return Date.now() - stamp < INSTALL_DISMISS_TTL_MS;
}
dismissInstall() {
  window.localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now()));
}
```

- `Number("1") === 1` ⇒ `Date.now() - 1` بسیار بزرگ‌تر از TTL است ⇒ **مقدار قدیمی
  «1» منقضی** تلقی می‌شود. یعنی گوشی‌هایی که قبلاً یک‌بار «بستن» را زده‌اند از
  بن‌بست «هرگز نصب نکن» خارج می‌شوند.
- «بستن» حالا فقط **۷ روز** نمایش خودکار را خاموش می‌کند.
- شرط `if (this.installDismissed()) return;` و بقیهٔ رفتار پورتال (۱۳.۹) دست‌نخورده
  است ⇒ گارد `test:customer-portal` سبز ماند.

---

## ۵) گاردهای تازه

### `npm run test:pwa` — از ۲۱ به **۳۳** بررسی
بخش **۸** اضافه شد:

- وجود `PWA_HEAD_TAGS` با manifest/theme-color/آیکون اپل و وصل‌شدن `injectPwaTags`
  به `renderPageHtml` (چوک‌پوینت واحد سرو صفحه‌ها).
- idempotency (`PWA_HEAD_TAGS.filter((spec) => !spec.present.test(output))`).
- استثناها فقط همان سه فایل (قفل رشتهٔ دقیق آرایه).
- تزریق اسکریپت فقط وقتی صفحه ثبت درون‌خطی ندارد.
- چیپ نصب: شناسه، `hasPageInstallUi`، `[data-portal-install]`، `aria-label`،
  `min-height: 44px` در `global.css`، «بستن» با `sessionStorage`.
- `TTL` پورتال + رد مقدار قدیمی `"1"` + `String(Date.now())`.
- شمارش صفحه‌ها (`pages=14 skipped=3`) و اینکه `/` همان `dashboard.html` است.

### `npm run test:cache` — بخش PWA (e2e روی پاسخ واقعی HTTP)
برای `/`، `/help`، `/register`، `/about`: وجود `rel="manifest"`، ثبت service worker،
`theme-color` + آیکون اپل‌تاک، و **نبود تکرار** (هر تگ یک‌بار).
برای `/portal`: ثبت درون‌خطی حفظ شده و `pwa.service.js` تکراری تزریق نشده.
برای `/admin`: هیچ manifest و هیچ اسکریپت PWA تزریق نشود.
قاعدهٔ «ماژول‌های `type="module"` نسخه‌دار نمی‌شوند» (`modules>=3 && versioned=0`)
همچنان برقرار است.

---

## ۶) آزمون دستی روی گوشی (۳۰ ثانیه)

1. سرور را ری‌استارت کنید: `cd Frontend && npm start` (پورت ۳۰۰۰).
2. روی گوشی: `adb reverse tcp:3000 tcp:3000` و بعد `http://localhost:3000/` را باز کنید.
3. `chrome://inspect` → صفحهٔ باز‌شده → Console باید بگوید:
   `[PWA] service worker registered · scope: http://localhost:3000/`
4. منوی ⋮ → «Add to Home screen» باید فعال باشد و چیپ «نصب اپلیکیشن» پایین صفحه دیده شود.
5. اگر چیپ را قبلاً بسته‌اید: همان تب را ببندید/باز کنید (sessionStorage) یا
   `chrome://flags` → *Bypass user engagement checks* را فعال کنید.
6. برای صفر کردن حافظهٔ «بستن» قدیمی: در Console
   `localStorage.removeItem('skb_portal_install_dismissed')`.

> ⚠️ روی HTTP غیرلوکال (مثلاً `http://192.168.x.x:3000`) Chrome نصب PWA را
> نمی‌دهد؛ `localhost` + `adb reverse` یا HTTPS لازم است.

---

## ۷) فایل‌های تغییرکرده

| فایل | تغییر |
|---|---|
| `Frontend/server.js` | `PWA_HEAD_TAGS`، `PWA_SKIP_PAGES`، `PWA_BOOTSTRAP_SCRIPT`، `injectPwaTags()` و اتصال به `renderPageHtml` |
| `Frontend/src/core/services/pwa.service.js` | `ensureInstallChip`/`removeInstallChip`/`hasPageInstallUi`، چیپ + لاگ تشخیصی، `appinstalled` ⇒ حذف چیپ |
| `Frontend/src/features/portal/portal.extra.js` | `INSTALL_DISMISS_TTL_MS`، `installDismissed()` زمان‌محور، `dismissInstall()` ذخیرهٔ timestamp |
| `Frontend/src/styles/global.css` | `.skb-install-chip` + `__action` + `__close` (۴۴px، RTL، print) |
| `Frontend/pwa-install-test.mjs` | بخش ۸ — ۱۲ بررسی تازه (۲۱ → ۳۳) |
| `Frontend/frontend-server-test.mjs` | بخش PWA — ۱۸ بررسی e2e |
| `Frontend/README.md` | ردیف‌های ۱۳.۲۵.۱ در جدول PWA |
| `docs/REVIEW-WAVE-13.25.1.md` | همین سند |

**بدون تغییر:** هر منطق بک‌اند، سرویس مجوزها، `sw.js`، `manifest.webmanifest`،
و هیچ فایل `src/pages/*.html` (تزریق در لایهٔ سرو انجام می‌شود).


---

## پیوست — ادامهٔ همان عیب‌یابی (موج ۱۳.۲۵.۲)

پس از این موج، «پیشنهاد نصب» درست صادر می‌شد ولی **نصب تمام نمی‌شد**: کاربر پیام نصب
را می‌دید و با زدن دکمه هیچ اتفاقی نمی‌افتاد. علت دوم، انتظار بی‌پایان روی
`userChoice` (بدون سقف زمانی) و حذف بی‌قیدوشرط چیپ بود — به‌علاوهٔ اینکه آدرس
`localhost` روی گوشی **اصلاً نصب‌شدنی نیست** (WebAPK از سرویس Google Play ساخته
می‌شود و به localhost گوشی دسترسی ندارد). ترمیم‌ها، راهنمای دستی، عیب‌یاب
`?pwa=debug` و گاردهای تازه در `docs/REVIEW-WAVE-13.25.2.md` ثبت شده‌اند؛
گارد `test:pwa` از ۳۳ به **۴۵/۴۵** بررسی رسید.
