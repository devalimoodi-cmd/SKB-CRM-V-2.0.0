# بازبینی موج ۱۳.۲۶ — «پورتال گرافیکی + صفحه‌های اطلاعاتی درون‌برنامه»

> این موج از دو بازخورد ساده بیرون آمد: **«پورتال خیلی خشک و بی‌روح است»** و
> **«صفحه‌های درباره ما / راهنما / تماس با ما اصلاً از داخل اپ پیدا نیستند»**.
> پاسخ کوتاه: یک **لایهٔ بصری تازه** روی پورتال (بدون دست‌زدن به CSS قفل‌شده)
> و **سه درِ ورودی درون‌برنامه‌ای** به همان سه صفحهٔ موجود — بدون هیچ تغییری در
> `sw.js` و بدون کش‌کردن هیچ صفحه‌ای.

---

## ۰) خلاصهٔ اجرایی

| # | چه دیده می‌شد | علت ریشه‌ای | ترمیم |
|---|---|---|---|
| ۱ | سرصفحهٔ پورتال یک کارت سفیدِ بی‌هویت بود | `portal.css` فقط پایهٔ ساختاری داشت؛ لایهٔ بصری جدا وجود نداشت | `portal.ui.css`: هیرو گرادیانی + کاشی برند + چیپ «پورتال مشتری» + چیپ‌های متادیتا |
| ۲ | چهار کارت آماری همه یک‌شکل بودند | همه از یک `--primary` ارث می‌بردند | `data-kpi` + `--kpi-accent`/`--kpi-tint` ⇒ رنگ معنادار هر کارت (سالن/گله/هفته/بازدید) |
| ۳ | «چیزی ثبت نشده» فقط یک خط متن بود | `emptyRow` فقط `<li class="portal-empty">` می‌ساخت | آیکون دایره‌ای + متن، در `emptyRow` (همهٔ فهرست‌ها یک‌جا) |
| ۴ | از داخل اپ نصب‌شده راهی به About/Help/Contact نبود | هیچ لینکی در پنل پورتال و هیچ `shortcut`ی در مانیفست نبود | سری «راهنما و پشتیبانی» زیر KPI + گروه ثابت منو + سه `shortcut` |
| ۵ | سه صفحهٔ اطلاعاتی از هم جدا و بی‌نشانی بودند | هر صفحه فقط «بازگشت به پورتال» داشت | نوار مشترک `info-tabs` + `info-cta` + گام‌های شماره‌دار + برچسب‌های نسخه |
| ۶ | about فقط شرکت را معرفی می‌کرد | کارت‌های «نرم‌افزار» و «توسعه‌دهنده» از HTML حذف شده بودند (سرویس هنوز پرشان می‌کرد) | دو کارت با همان شناسه‌های `software*`/`dev*` برگشتند — `info-pages.service.js` دست‌نخورده |

**نتیجهٔ گاردها:** `test:portal-ui` تازه (۳۵ بررسی) + `test:portal-css` (اکنون
`portal.ui.css` را هم می‌سنجد) + بخش ۱۰ در `test:pwa` (۴۹ بررسی) — همه سبز،
به‌همراه `test:portal-polish`، `test:portal-menu`، `test:customer-portal`،
`test:theme` و `test:cache`.

---

## ۱) تصمیم طراحی: «درون‌برنامه» یعنی چه — و چرا کش نکردیم؟

سه گزینه روی میز بود:

| گزینه | چه می‌شد | چرا نه / چرا بله |
|---|---|---|
| **۱) همان صفحه‌های فعلی + ورودی درون‌برنامه‌ای** | لینک از منوی پورتال + `shortcuts` مانیفست؛ صفحه در همان پنجرهٔ اپ باز می‌شود (`scope="/"`) | ✅ **انتخاب شد** — صفر کد تازه، صفر ریسک داده |
| ۲) ساختن تب/مودال تازه داخل پورتال | محتوا داخل `portal.html` | ❌ مدل **۲۱ مسیر/۷ منو** می‌شکست؛ گاردهای ۱۳.۱۷/۱۳.۲۵ قفل‌اند |
| ۳) کش‌کردن صفحه‌های اطلاعاتی در `sw.js` | «آفلاین هم باز می‌شوند» | ❌ قاعدهٔ دادهٔ ۱۳.۸/۱۳.۹: هیچ HTML/JSON کش نمی‌شود؛ متن کهنه بدتر از «اتصال قطع است» |

نکتهٔ کلیدی: `manifest.scope = "/"` است، پس About/Help/Contact **از قبل** در
دامنهٔ اپ بودند؛ چیزی که کم بود فقط **مسیر رسیدن** به آن‌ها بود.

🔒 و چون `server.js` تگ‌های PWA + `pwa.service.js` را روی همهٔ صفحه‌های عمومی
تزریق می‌کند (گارد `frontend-server-test`)، این سه صفحه همان تجربهٔ «همان اپ» را
می‌دهند: همان هدر، همان فوتر، همان تم روشن/تیره.

---

## ۲) لایهٔ بصری تازهٔ پورتال — `portal.ui.css`

**چرا فایل جدا؟** `portal.css` زیر سه گارد است: اندازه/ساختار (۱۳.۳)، توازن
آکولاد و «قاعده در سطح صفر» (۱۳.۲۵). هر تغییر درون‌خطی یعنی ریسک شکستن آن‌ها.
پس لایهٔ تازه **افزودنی** است و هیچ قاعده‌ای جابه‌جا/حذف نشد.

**ترتیب لینک (مهم):**

```html
portal.css → portal.nav.css → portal.inline.css
           → portal.charts.css → portal.ui.css → portal.responsive.css
```

`portal.responsive.css` عمداً آخر می‌ماند تا همچنان غالب باشد (نقطه‌های شکست،
`100dvh`، `safe-area`، `prefers-reduced-motion`).

| انتخابگر | نقش |
|---|---|
| `.portal-hero` + `::before`/`::after` | گرادیان دو‌لایه + هالهٔ گِرد + شبکهٔ نقطه‌ای گوشه (همه با توکن) |
| `.portal-hero__brand` / `__logo` | کاشی لوگو با سایه (`skb-logo.png`، تزئینی و `aria-hidden`) |
| `.portal-hero__eyebrow` | چیپ «پورتال مشتری» بالای نام |
| `.portal-hero__meta span` | چیپ‌های کد مشتری/استان/وضعیت (به‌جای متن آزاد) |
| `.portal-kpi__accent` | نوار ۴px بالای هر کارت با `--kpi-accent` |
| `.portal-kpi[data-kpi=…]` | `halls`→`--primary`، `flocks`/`active_flocks`→`--info`، `weeks`→`--violet`، `visits`→`--warning`، `latest_week`→`--success-strong` |
| `.portal-quick` / `__tile` / `__icon` | سه کاشی «راهنما/تماس/درباره» (۶۴px هدف لمسی) |
| `.portal-empty__icon` | دایرهٔ آیکون‌دار برای پیام‌های خالی |
| `.portal-nav__group` / `__sub--static` | تیتر گروه و زیرمنوی ثابت «اطلاعات و پشتیبانی» (۴۴px) |
| `[data-portal-state="loading"]` | اسکلتون: نفس‌کشیدن هیرو + شیمر روی KPIها |
| `[hidden]` صریح | `display:flex/grid` قاعدهٔ `hidden` را می‌شکند ⇒ قاعدهٔ صریح برای هر عنصر تازه |

**قاعدهٔ رنگ:** فقط توکن‌های `global.css`؛ هیچ hex آزادی در فایل نیست
(`var(--token, #hex)` مجاز است چون گارد تم تیره آن را حذف می‌کند). نتیجه: تم
تیره بدون هیچ قاعدهٔ `[data-theme="dark"]` تازه‌ای درست می‌شود.

---

## ۳) رندرر و نمودارها — تغییر کم، اثر زیاد

`portal.renderer.js`:

- `renderHero` ⟶ `portal-hero__brand` (لوگو) + `portal-hero__eyebrow` +
  `h1.portal-hero__name` + `p.portal-hero__farm` + چیپ‌های `__meta` و
  `__status`. 🔒 همهٔ مقادیر همچنان از `escapeHtml` عبور می‌کنند و **هیچ**
  درپوش `${customer.…}` خام اضافه نشد (گارد بخش ۲).
- `renderCounters` و `renderDashboardSummary` ⟶ `<span class="portal-kpi__accent">`
  (صرفاً تزئینی، `aria-hidden`).
- `emptyRow` ⟶ آیکون + متن:
  `<li class="portal-empty"><span class="portal-empty__icon">…</span><span>متن</span></li>`.

`portal.charts.js` (فقط ظاهر، بدون تغییر رفتار):

| تغییر | مقدار | چرا |
|---|---|---|
| `borderRadius` / `borderSkipped` / `maxBarThickness` | `8` / `false` / `28` | میله‌های گوشه‌گرد و باریک‌تر، خوانا در موبایل |
| `grid.borderDash` | `[4, 4]` + `drawTicks: false` | خط راهنما پیش‌زمینه نباشد |
| `tooltip.padding` / `cornerRadius` | `10` / `8` | حباب خواندنی‌تر |

بدون تغییر: `fill: true`، `borderDash: index === 0 ? [] : [4, 3]`، `autoSkip`،
`tooltip.rtl` و قالب‌بند عدد فارسی — گارد `test:portal-charts` همه را می‌سنجد.

---

## ۴) صفحه‌های اطلاعاتی — یک شکل مشترک

سه صفحه حالا یک **نوار جابه‌جایی** دارند (`nav.info-tabs`) با حالت فعال
(`is-active` + `aria-current="page"`) و در انتها `section.info-cta` با دو
پیوند به صفحه‌های دیگر.

| صفحه | تازه |
|---|---|
| `about.html` | کارت «نرم‌افزار» (`softwareName/Summary/Version/StartYear/License/Features`) + کارت «توسعه‌دهنده» (`devName/Role/Note/Email/Github`) + `info-facts` |
| `help.html` | گردش کار به `<ol class="info-steps">` تبدیل شد (شمارهٔ دایره‌ای، بدون استایل inline) |
| `contact.html` | نوار جابه‌جایی + `info-cta`؛ همهٔ `id`های سرویس (`contactPhones`، `contactAddress`، `contactWebsite`، `contactSupportEmail`، `contactGithub`، `contactCopyAddress`) دست‌نخورده |

🔒 قفل‌های ۱۳.۲۵: `<a class="info-back" href="/portal">` و متن «بازگشت به پورتال»
و `min-height: 44px` همه سر جای خود هستند (گارد بخش ۵ و ۶).

⚠️ `about` هیچ متن تازه‌ای هاردکد نکرد: تمام محتوا از `app-info.const.js` ⟶
`info-pages.service.js` می‌آید (تک‌منبع حقیقت). سرویس **تغییر نکرد**.

---

## ۵) مانیفست: سه میان‌بر، بدون تغییر رفتار نصب

```json
"shortcuts": [
  { "name": "پروفایل من",     "url": "/portal?tab=profile" },
  { "name": "داشبورد تحلیلی", "url": "/portal?tab=dashboard" },
  { "name": "راهنمای سامانه", "url": "/help" },
  { "name": "تماس با ما",     "url": "/contact" },
  { "name": "درباره ما",      "url": "/about" }
]
```

- `start_url=/portal`، `scope="/"`، `display=standalone`، `dir=rtl`، آیکون‌های
  ۱۹۲/۵۱۲/ماسک‌بل **دست‌نخورده** (گارد بخش ۷).
- میان‌برها در همان **پنجرهٔ اپ** باز می‌شوند (چون در `scope` هستند) — این
  همان «درون‌برنامه‌ای بودن» است که خواسته شده بود.

### ⛔ `sw.js` دست‌نخورده

```js
const SHELL_VERSION = "13.9.0";
const SHELL_ASSETS = ["/offline.html"]; // فقط همین یک قلم
```

هیچ صفحهٔ تازه‌ای (نه `/help`، نه `/about`، نه `/contact`) به فهرست precache
اضافه نشد و شرط `request.mode !== "navigate"` هم تغییر نکرد. گاردِ بخش ۸ این
قاعده را صریح قفل می‌کند: `addAll` فقط یک‌بار و فهرست فقط `offline.html`.

---

## ۶) گاردها و تست‌ها

| گارد | نقش | شمارش |
|---|---|---|
| `portal-ui-test.mjs` (**تازه**) | لایهٔ بصری، رندرر، مدل ۲۱/۷، سه صفحه، مانیفست، `sw.js`، ثبت در npm/gate | ۳۵ بررسی |
| `portal-css-balance-test.mjs` | `portal.ui.css` هم به `CSS_FILES` اضافه شد (توازن آکولاد + قاعدهٔ سطح صفر) | ۲۳ → **۲۵** بررسی |
| `pwa-install-test.mjs` | بخش ۱۰: میان‌برهای مانیفست، ورودی بدون `data-portal-route`، نوار مشترک، قاعدهٔ عدم کش | ۴۵ → **۴۹** بررسی |
| `portal-wave1325-test.mjs` | بدون تغییر — قفل `info-back` و متن بازگشت | ۳۳ بررسی |
| `portal-menu-guard-test.mjs` | بدون تغییر — ۲۱ مسیر و ۷ منو | سبز |
| `customer-portal-guard-test.mjs` | بدون تغییر — `id="portalHero"` و اسکوپ | سبز |
| `dark-theme-test.mjs` | هیچ hex آزاد تازه‌ای در `src/**/*.css` نیست | سبز |
| `frontend-server-test.mjs` | تزریق manifest/`pwa.service` روی سه صفحهٔ اطلاعاتی | سبز |

ثبت: `package.json` (`test:portal-ui`) + `tools/gate.mjs` + `tools/gate.ps1`.

---

## ۷) چک‌لیست دستی (برای بازبینی در مرورگر)

> ⚠️ گاردهای خودکار فقط **ساختار** را می‌سنجند؛ آنچه در ادامه می‌آید مواردی
> است که باید با DevTools (حالت دستگاه) و یک‌بار نصب واقعی دیده شود. آنچه
> قطعی است: هیچ `position: fixed` یا عرض ثابتی اضافه نشده، بدنهٔ پورتال
> `overflow-x: hidden` دارد و همهٔ رنگ‌ها توکن‌اند.

| مورد | انتظار |
|---|---|
| `/portal` در ۳۶۰px | هیرو تک‌ستونه (برند بالای نام)، کاشی‌های «راهنما» تک‌ستون، بدون اسکرول افقی |
| `/portal` در ۷۶۸px | KPI دو‌ستونه، کاشی‌ها دو‌ستونه، سایدبار جمع‌شده |
| `/portal` در ۱۲۸۰px | KPI چهار‌ستونه، کاشی‌ها سه‌ستونه، هیرو در یک ردیف |
| `/about` `/help` `/contact` | نوار جابه‌جایی، حالت فعال درست، `info-cta`، بدون سرریز |
| تم روشن/تیره | هیچ رنگ ثابتی نمی‌شکند (همه توکن) |
| اپ نصب‌شده | About/Help/Contact در همان پنجرهٔ standalone باز می‌شوند |
| `?pwa=debug` | گزارش عیب‌یابی مثل قبل (بدون تغییر در `pwa.service.js`) |
| چاپ (`Ctrl+P`) | هیرو/کارت‌ها بدون سایه، نوار جابه‌جایی چاپ نمی‌شود |
| `prefers-reduced-motion` | شیمر/نفس‌کشیدن هیرو خاموش (وارث قاعدهٔ `portal.responsive.css`) |

---

## ۸) ریسک‌ها و محدودیت‌های شناخته‌شده (مستند، نه باگ)

1. **میان‌برها در همهٔ مرورگرها دیده نمی‌شوند.** `shortcuts` در Chrome/Edge
   (راست‌کلیک روی آیکون اپ) و اندروید پشتیبانی می‌شود؛ Safari/iOS آن را نشان
   نمی‌دهد. به همین دلیل **ورودی اصلی، منوی پورتال است** نه `shortcuts`.
2. **بدون کش، صفحه‌های اطلاعاتی آفلاین باز نمی‌شوند.** این یک انتخاب آگاهانه
   است: قاعدهٔ «هیچ HTML کش نمی‌شود» مقدم است؛ کاربر پیام «اتصال قطع است» را
   می‌بیند (همان‌طور که برای خود پورتال هم هست).
3. **`maxBarThickness: 28`** در نمودارهای میله‌ای: با بیش از ~۲۰ ستون، میله‌ها
   باریک می‌شوند ولی خوانا می‌مانند. اگر روزی سری‌های بسیار زیاد شد، بهتر است
   از نمودار خطی استفاده شود (تغییر داده، نه ظاهر).
4. **`borderRadius` مخصوص `bar` است**؛ سری‌های خطی (وزن/استاندارد) دست نخورده‌اند.
5. **گاردها به متن فارسی برچسب‌ها حساس نیستند** ولی به `id`/`class`ها هستند:
   تغییر نام `portal-quick*`، `info-tabs*`، `info-cta*` یعنی به‌روزرسانی گارد.

---

## ۹) فایل‌های این موج

| فایل | تغییر |
|---|---|
| `Frontend/src/features/portal/portal.ui.css` | **تازه** — لایهٔ بصری ۱۳.۲۶ |
| `Frontend/src/pages/portal.html` | لینک CSS تازه + `section.portal-quick` + گروه ثابت منو |
| `Frontend/src/features/portal/portal.renderer.js` | هیرو گرافیکی، اکسنت KPI، empty-state آیکون‌دار |
| `Frontend/src/features/portal/portal.charts.js` | گوشهٔ میله‌ها، grid نقطه‌چین، tooltip خواناتر |
| `Frontend/src/styles/info-pages.css` | بخش ۱۳.۲۶ افزودنی (tabs/cta/steps/facts/موبایل/چاپ) |
| `Frontend/src/pages/about.html` `help.html` `contact.html` | نوار جابه‌جایی + CTA + کارت‌های برگشتی about |
| `Frontend/src/public/manifest.webmanifest` | سه `shortcut` تازه |
| `Frontend/portal-ui-test.mjs` | **تازه** — گارد ۱۳.۲۶ |
| `Frontend/portal-css-balance-test.mjs` · `pwa-install-test.mjs` · `package.json` | گسترش گاردها و ثبت |
| `tools/gate.mjs` · `tools/gate.ps1` | افزودن `test:portal-ui` به فهرست گام‌ها |
| `Frontend/README.md` | بخش «ظاهر گرافیکی پورتال + صفحه‌های اطلاعاتی درون‌برنامه» |

**اجرا:**

```powershell
cd Frontend
npm run test:portal-ui
npm run test:portal-css
npm run test:pwa
npm run lint
npm run lint:guards
node ..\tools\gate.mjs      # انتظار: GATE-PASS
```
