# بازبینی موج ۱۳.۲۵ — «صیقل پورتال مشتری»

> این موج از یک **بازبینی UI/UX کامل** پورتال مشتری بیرون آمد (چیدمان ریسپانسیو،
> عدد/تاریخ فارسی، جدول‌ها، ناوبری و مسیر بازگشت، کنترل‌های هدر، نمودارها،
> مجوزها و دسترس‌پذیری). هر ایراد با شاهد در کد شناسایی شد و بعد ترمیم شد؛
> هیچ‌کدام «حس شخصی» نبود.

---

## ۰) خلاصهٔ اجرایی

| # | چه دیده می‌شد | علت ریشه‌ای | ترمیم |
|---|---|---|---|
| ۱ | زیر ۱۲۰۰px تقریباً **همهٔ** استایل‌های پورتال (تب‌ها، پنل جزئیات، جدول، نمودار، تیکت…) بی‌اثر بود | یک `}` جاافتاده در `portal.css:290` ⇒ ~۲۰۹۵ خط (۸۸٪ فایل) داخل `@media (min-width:1200px)` زندانی شده بود | افزودن `}` + گارد ساختاری `test:portal-css` |
| ۲ | در یک صفحه هم «۱۲۳۴» دیده می‌شد هم «1,234» | دو منبع: `faNumber` (ارقام فارسی، بدون جداکننده) و `toLocaleString("en-US")` در `portal.views.js` | `formatNumberFa` مرکزی با «٬» و «٫» |
| ۳ | تاریخ‌ها ISO لاتین («2026-03-01») در دل متن فارسی | `dateOf()` فقط `slice(0,10)` می‌کرد | `dateOf()` روی `jalaliDate` |
| ۴ | دکمهٔ «منوی پورتال» در گوشی ته صفحه بود | `#portalNavToggle` بعد از hero/KPI/کارت‌ها در DOM، بدون چسبندگی در ≤۱۰۲۴px | `.portal-shell{display:contents}` + `order:-1` (بدون تغییر مارک‌آپ) |
| ۵ | هیچ ورودی ناوبری به `/portal` نبود | هدر و فوتر لینک پورتال نداشتند | آیتم «پورتال» در هدر + «بازگشت به پورتال» در سه صفحهٔ اطلاعاتی |
| ۶ | در هر صفحه «داشبورد» active بود (حتی `/portal`) | `currentPath.includes(href)` و `href="/"` | مقایسهٔ دقیق مسیر (`startsWith(`${href}/`)` برای زیرمسیر) |
| ۷ | ردیف دوم هدر خالی/کم‌محتوا + دراپ‌داون روی خود هدر می‌افتاد | `top: 60px`/`52px` سخت‌کد و `.header-nav-item span{display:none}` | متغیر `--header-h` از ارتفاع واقعی + برچسب‌ها تا ۴۸۰px + `data-permission-any` |
| ۸ | جدول تجهیزات فارم در موبایل به‌هم می‌ریخت | `display:grid` بی‌قید روی `<table class="portal-farm__items">` | محدود به `div` + پوشش کارتی ≤۷۶۸px |
| ۹ | عدد محور/نمودار بدون جداکننده، tooltip تنها منبع مقدار | `faNumber` بدون گروه‌بندی و بدون fallback متنی | گروه‌بندی + `autoSkip` + `<details>` جدول داده |
| ۱۰ | `data-permission-mode="disable"` روی `<a>` هیچ اثری نداشت | `disabled` روی لینک بی‌اثر است؛ `.is-disabled` هم فقط در `admin-panel.css` بود | `aria-disabled` + حذف `href` + قاعدهٔ سراسری |

---

## ۱) ریشهٔ اصلی — `}` جاافتاده در `portal.css`

### شاهد

| سنجه | قبل | بعد |
|---|---|---|
| آکولاد باز مانده (`open`) | **۱** | **۰** |
| کمینهٔ عمق (`min`) | ۰ | ۰ |
| بلوک‌های `@media` تودرتو در `min-width:1200px` | ۷ بلوک (خطوط ۴۱۹، ۹۶۵، ۹۷۶، ۱۲۹۹، ۱۷۰۰، ۲۳۰۱، ۲۳۶۰) | ۰ |
| خطوط بی‌اثر زیر ۱۲۰۰px | ≈۲۰۹۵ خط (۸۸٪) | ۰ |

مرورگر CSS خراب را **بی‌صدا** نادیده می‌گیرد؛ هیچ خطای کنسولی نبود — به همین دلیل
این ایراد تا امروز زنده ماند. ترمیم: یک `}` بعد از `.portal-sections` در بلوک
`min-width: 900px`، به‌همراه توضیح درجا.

### چرا گارد لازم بود؟

`portal-css-balance-test.mjs` (اجرا: `npm run test:portal-css`) این‌ها را قفل می‌کند:

1. توازن آکولاد **همهٔ** فایل‌های CSS پورتال (`portal.css`, `portal.nav.css`,
   `portal.inline.css`, `portal.charts.css`, `portal.responsive.css`).
2. قاعده‌های پایه در **سطح صفر** هستند (نه داخل `@media`): `.portal-detail`,
   `.portal-views`, `.portal-table`, `.portal-install`, `.portal-tk__compose`,
   `.portal-acc__row-actions`, `.portal-btn`.
3. نقطهٔ شکست کارتی‌شدن جدول = ۷۶۸px و برای هر دو خانوادهٔ جدول.
4. جدول فارم در دسکتاپ دیگر `display:grid` نمی‌گیرد.
5. سایدبار چسبان از `--header-h` می‌خواند.

> نکتهٔ فنی: شمارشگر، کامنت‌ها و رشته‌ها را قبل از شمردن آکولاد حذف می‌کند تا
> `content: "{"` باعث false-positive نشود.

---

## ۲) عدد و تاریخ — یک منبع واحد

| مکان | قبل | بعد |
|---|---|---|
| `core/utils/string.utils.js` | فقط `toPersianNumber` (بدون جداکننده، اعشار لاتین) | **`formatNumberFa(value, {digits, group, fallback})`** با «٬» (U+066C) و «٫» (U+066B) |
| `portal.renderer.js → faNumber` | `toPersianNumber(Number(v))` | `formatNumberFa(v)` |
| `portal.renderer.js → formatFileSize/readableSize` | `toPersianNumber(x.toFixed(1))` | `formatNumberFa(x, {digits:1, group:false})` |
| `portal.views.js → num()` | `toLocaleString("en-US")` | `faNumber()` (خروجی خالی برای نامعتبر، همان قرارداد قبلی) |
| `portal.views.js → dateOf()` | `slice(0,10)` (ISO خام) | `jalaliDate()` + fallback امن |

نمونه‌های رفتار قفل‌شده در گارد:

| ورودی | خروجی |
|---|---|
| `formatNumberFa(1234567)` | `۱٬۲۳۴٬۵۶۷` |
| `formatNumberFa(4.25, {digits:1})` | `۴٫۳` |
| `formatNumberFa("۱۲۳۴")` | `۱٬۲۳۴` |
| `formatNumberFa("1,234.5")` | `۱٬۲۳۴٫۵` |
| `formatNumberFa(null)` | `—` |

> ⚠️ پیامد آگاهانه: تست ۱۳.۱۹ در `portal-menu-guard-test.mjs` قبلاً `"1.9"` را
> می‌سنجید؛ به `"۱٫۹"` به‌روزرسانی شد (قرارداد تازه = ارقام فارسی).

---

## ۳) جدول‌ها — اسکرول داخل جدول، کارت در موبایل

| مورد | قبل | بعد |
|---|---|---|
| `.portal-table` در ≤۷۶۸px | کارتی می‌شد فقط ≤۶۴۰px | نقطهٔ شکست ۷۶۸ (تبلت عمودی هم کارتی) |
| `<table class="portal-farm__items">` | کلاس `portal-table` نداشت ⇒ نه `data-cards` نه برچسب | `TABLE_SELECTORS` در `portal.table.js` + قاعدهٔ کارتی مستقل |
| `div.portal-farm__items` (فهرست فرم) | `display:grid` بی‌قید — روی `<table>` هم اثر می‌گذاشت | فقط `div` (اثر جانبی حذف شد) |
| نگه‌دارنده‌های جدول | `overflow-x:auto` بدون کنترل لمس | `overscroll-behavior-x:contain` + `-webkit-overflow-scrolling:touch` + `scrollbar-width:thin` |
| سرستون | با اسکرول گم می‌شد | `position: sticky; top: 0` |
| اعداد | می‌لرزیدند | `font-variant-numeric: tabular-nums` |

> ترفند سازگاری: `TABLE_SELECTORS` آرایه است و هر سلکتور **جدا** صدا زده می‌شود
> (نه یک سلکتور لیستی) تا DOMهای ساختگی تست‌های ۱۳.۲۱ همان `"table.portal-table"`
> را ببینند و ۳۳/۳۳ سبز بماند.

---

## ۴) ناوبری — ورودی پورتال و راه بازگشت

| فایل | تغییر |
|---|---|
| `shared/layouts/Header/header.html` | لینک «پورتال» → `/portal` با `data-permission="customer.portal.view"` |
| `pages/about.html` · `help.html` · `contact.html` | `<a class="info-back" href="/portal">بازگشت به پورتال</a>` |
| `styles/info-pages.css` | `.info-back` (+`:hover`/`:focus-visible`، ۴۴px در موبایل) |
| `features/portal/portal.nav.css` | در ≤۱۰۲۴px: `.portal-shell{display:contents}` + `.portal-nav{order:-1}` |

### چرا `display:contents` و نه جابه‌جایی مارک‌آپ؟

`#portalNavToggle` داخل `.portal-shell` است و `.portal-shell` در DOM **پس از**
hero/KPI/سه کارت می‌آید. با `display:contents`، `nav` و `.portal-main` فرزند
مستقیم `.portal-content` می‌شوند و `order:-1` نوار منو را به بالای ستون می‌برد؛
هیچ تست گاردی ترتیب DOM را نمی‌سنجد و `drawer`/`backdrop` هر دو `position:fixed`
هستند و از این بازآرایی اثر نمی‌گیرند.

---

## ۵) هدر — CLS، active و ردیف دوم

| موضوع | ترمیم |
|---|---|
| CLS (پرش صفحه پس از fetch هدر) | `#main-header { display:block; min-height:60px }` |
| دراپ‌داون روی هدرِ دو‌ردیفی می‌افتاد | `header.service.js → syncHeaderHeight()` ارتفاع **واقعی** را در `--header-h` می‌گذارد؛ CSS: `top: var(--header-h, 60px)` |
| سایدبار چسبان پورتال | `top: calc(var(--header-h, 72px) + 16px)` |
| active اشتباه در همهٔ صفحات | تطابق دقیق مسیر؛ `"/"` فقط برای خانه |
| «ردیف دوم خالی» | برچسب آیتم‌ها تا ۴۸۰px می‌مانند؛ زیر ۴۸۰px آیکون با هدف لمسی ۴۴px |
| نوار خالی برای کاربر بی‌مجوز | `data-permission-any="dashboard.view,customers.list.view,admin.panel.access,customer.portal.view"` روی `.header-wrapper_center` |

`watchHeaderHeight()` اندازه‌گیری را در `resize` (حداکثر ~۷ بار در ثانیه) تکرار
می‌کند تا چرخش گوشی/بزرگ‌کردن فونت، دراپ‌داون را جابه‌جا نکند.

---

## ۶) نمودارها

| مورد | قبل | بعد |
|---|---|---|
| محور Y | `faNumber` بدون گروه‌بندی | «۱٬۲۰۰» + `maxTicksLimit: 6` |
| محور X | با ۲۰ هفته روی هم می‌افتاد | `autoSkip:true`, `maxTicksLimit:8`, `maxRotation:0` |
| fallback متنی | هیچ (مقدار فقط در tooltip) | `<details class="portal-chart__data">` با جدول همان اعداد (`specSummaryRows`) |
| کوررنگی | معنا فقط با رنگ سری | جدول داده، هر سری یک ستون با نام خودش |

`chartShellHtml` با `rows` خالی **همان پوستهٔ قبلی** را می‌دهد (سازگاری کامل با
گارد ۱۳.۲۳: ۲۴/۲۴ سبز ماند).

---

## ۷) مجوزها — `mode="disable"` واقعاً غیرفعال شد

`permission.service.applyGuards` در حالت `data-permission-mode="disable"` فقط
`disabled` می‌گذاشت؛ روی `<a>` این صفت **بی‌اثر** است ⇒ لینکِ «غیرفعال» کاملاً
کلیک‌پذیر می‌ماند. اکنون:

| حالت | رفتار |
|---|---|
| مجاز | `href` از `data-perm-href` بازگردانده می‌شود، `aria-disabled`/`tabindex` پاک می‌شوند |
| غیرمجاز (`<a>`) | `aria-disabled="true"` + `tabindex="-1"` + حذف `href` (کلیک و Tab بسته) |
| غیرمجاز (دکمه/فیلد) | همان `disabled` قبلی |
| ظاهر | قاعدهٔ `.is-disabled`/`[aria-disabled="true"]` به `global.css` منتقل شد |

> عمداً `pointer-events:none` **سراسری** نگذاشتیم تا tooltipِ «دلیل غیرفعالی»
> (نوار تأیید خودکار ثبت‌نام) از بین نرود؛ فقط برای `a` اعمال شد.

---

## ۸) دسترس‌پذیری

| مورد | قبل | بعد |
|---|---|---|
| پرش به محتوا | نداشت | `.portal-skip` (Tab اول ظاهر می‌شود) + `#portalMain tabindex="-1"` + حلقهٔ فوکوس |
| `aria-selected` روی `<a>` | ۷ مورد (نامعتبر) | حذف شد؛ `aria-current="page"` از `syncNav` |
| نواحی زندهٔ سراسری | hero + KPI هر بارگذاری کامل خوانده می‌شد | hero بدون `aria-live`؛ KPI با `aria-atomic`؛ `#portalStatus role="status"` |
| drawer | فوکوس پشت backdrop می‌ماند | فوکوس روی اولین لینک + **تلهٔ Tab** + بازگشت فوکوس به همبرگری |
| هدف لمسی | دکمهٔ منو ۳۶px | ≥۴۴px |
| جدول دادهٔ نمودار | نبود | `<details>` بومی (کار با کیبورد/لمس) |

---

## ۹) گاردهای تازه

| گارد | اسکریپت | بررسی |
|---|---|---|
| `Frontend/portal-css-balance-test.mjs` | `npm run test:portal-css` | **۲۳** |
| `Frontend/portal-wave1325-test.mjs` | `npm run test:portal-polish` | **۳۳** |

هر دو در `package.json`، `tools/gate.mjs` و `tools/gate.ps1` ثبت شدند.

---

## ۱۰) فایل‌های تغییر یافته

| فایل | تغییر |
|---|---|
| `Frontend/src/features/portal/portal.css` | `}` جاافتاده · `div.portal-farm__*` · کارتی‌شدن ≤۷۶۸ (پورتال + فارم) |
| `Frontend/src/features/portal/portal.responsive.css` | `.portal-skip` · فوکوس `portalMain` · `overscroll` · `sticky th` · `tabular-nums` · شکست ۷۶۸ |
| `Frontend/src/features/portal/portal.nav.css` | reorder موبایل · `top: calc(var(--header-h)…)` · تاچ ۴۴px |
| `Frontend/src/features/portal/portal.charts.css` | `.portal-chart__data*` |
| `Frontend/src/features/portal/portal.charts.js` | `specSummaryRows` · جدول `<details>` · `autoSkip`/`maxTicksLimit` |
| `Frontend/src/features/portal/portal.table.js` | `TABLE_SELECTORS` (پوشش جدول فارم) |
| `Frontend/src/features/portal/portal.renderer.js` | `faNumber`/`formatFileSize`/`readableSize` روی `formatNumberFa` |
| `Frontend/src/features/portal/portal.views.js` | `num()` فارسی · `dateOf()` شمسی |
| `Frontend/src/features/portal/portal.shell.js` | `navFocusables`/`focusNavPanel`/`restoreNavFocus` + تلهٔ Tab |
| `Frontend/src/core/utils/string.utils.js` | `formatNumberFa` (تازه) |
| `Frontend/src/core/services/permission.service.js` | غیرفعال‌سازی واقعی `<a>` |
| `Frontend/src/styles/global.css` | `.is-disabled` سراسری |
| `Frontend/src/styles/info-pages.css` | `.info-back` |
| `Frontend/src/shared/layouts/Header/header.html` | لینک پورتال · `data-permission-any` |
| `Frontend/src/shared/layouts/Header/header.css` | `#main-header` min-height · `--header-h` · برچسب‌ها · ۴۴px |
| `Frontend/src/shared/layouts/Header/header.service.js` | `syncHeaderHeight`/`watchHeaderHeight` · active دقیق |
| `Frontend/src/pages/portal.html` | skip-link · live-region · حذف `aria-selected` · `tabindex` |
| `Frontend/src/pages/about.html` · `help.html` · `contact.html` | «بازگشت به پورتال» |
| `Frontend/package.json` · `tools/gate.mjs` · `tools/gate.ps1` | ثبت دو گارد تازه |
| `Frontend/portal-menu-guard-test.mjs` | انتظار `"1.9"` → `"۱٫۹"` |

---

## ۱۱) بازبینی و نتیجه

دستورهای اجرا (از پوشهٔ `Frontend`):

```bash
npm run lint
npm run test:portal-css        # ۲۳/۲۳
npm run test:portal-polish     # ۳۳/۳۳
npm run test:portal-tree       # ۳۳/۳۳
npm run test:portal-charts     # ۲۴/۲۴
npm run test:portal-menu       # ۸۱/۸۱
npm run test:portal-inline     # ۲۱/۲۱
npm run test:customer-portal   # ۲۲۰/۲۲۰
npm run test:portal-schema-guard
npm run test:pwa               # ۲۱/۲۱
```

| سنجه | نتیجه |
|---|---|
| آکولاد باز `portal.css` | ۰ (قبلاً ۱) |
| توازن پنج فایل CSS پورتال | همه `open=0 min=0` |
| قاعده‌های پایه قفل‌شده در media | ۰ (قبلاً ۷ بلوک / ≈۲۰۹۵ خط) |
| گاردهای پورتال | بدون رگرسیون (۶۹۱ بررسی سبز) |

### آنچه در این موج انجام **نشد** (آگاهانه)

| مورد | دلیل |
|---|---|
| حذف کد مردهٔ SVG نمودار (`renderWeeklyChart`) | fallback رسمی ۱۳.۲۳ برای نبود Chart.js است |
| انتقال `.portal-*` به design tokens کامل | دامنهٔ موج بعدی؛ فعلاً همان توکن‌های موجود |
| skip-link برای همهٔ صفحات (نه فقط پورتال) | ریسک تغییر چیدمان صفحات خارج از دامنهٔ این بازبینی |
