# موج ۱۴.۰ — بازطراحی تجربهٔ پورتال مشتری

> وضعیت: **همهٔ فازهای ۱ تا ۷ تکمیل شدند — موج بسته است.** فاز ۱ «ستون فقرات
> داده» را ساخت، فاز ۲ هدر/فوتر را به همان API وصل کرد، صفحه‌های عمومی
> (فازهای ۳ و ۴) فقط وقتی مقدار مدیریت‌شده با متن فعلی تفاوت داشته باشد
> بازنویسی می‌شوند، فاز ۵ برندینگ را به پوستهٔ پورتال و خط حقوقی فوتر آورد،
> فاز ۶ ویرایشگر «محتوای سایت» را به پنل ادمین آورد و فاز ۷ گارد
> `test:site-content` را ساخت و به گیت اضافه کرد.

| فاز | موضوع | وضعیت |
|---|---|---|
| ۱ | بک‌اند `site_contents` (مایگریشن/مدل/API/مجوز/کش) | ✅ |
| ۲ | اتصال هدر/فوتر به API (با fallback به مقادیر فعلی) | ✅ |
| ۳ | صفحه‌های ورود/ثبت‌نام | ✅ |
| ۴ | صفحه‌های درباره ما/تماس/راهنما | ✅ |
| ۵ | پوستهٔ پورتال مشتری | ✅ |
| ۶ | پنل ادمین «محتوای سایت» | ✅ |
| ۷ | تست‌ها/گیت/مستندات پایانی | ✅ |

---

## ۱) تصمیم‌های طراحی (D1–D5)

### D1 — پیش‌فرض در کد، ذخیره در دیتابیس (نه seed)
هر سند در `Backend/config/siteContentDefaults.js` مقدار پیش‌فرض دارد و
`mergeWithDefaults()` ردیف دیتابیس را **روی** پیش‌فرض می‌نشاند.
- نکتهٔ مهم: اگر ردیفی نباشد یا `is_active=false` باشد، خروجی **بایت‌به‌بایت**
  همان متن امروزِ سایت است ⇒ مهاجرت بی‌ریسک و برگشت‌پذیر.
- مایگریشن هیچ داده‌ای درج نمی‌کند؛ اجرای دوباره هم بی‌خطر است.

### D2 — خواندن عمومی، نوشتن مدیریتی
- خواندن: `GET /api/public/site-content` و `GET /api/public/site-content/:page`
  (قبل از ورود کاربر هم لازم است؛ هدر/فوتر صفحهٔ ورود همین را می‌خواند).
- نوشتن: `/api/site-content` با `protect` + `authorize(کارکنان)` + کلید مجوز.
- کش: snapshot با TTL ۵ دقیقه (`SITE_CONTENT_CACHE_MS`) + `invalidate()` در هر نوشتن،
  و `ETag`/`304` تا مرورگر محتوای بی‌تغییر را دوباره نگیرد.

### D3 — اعتبارسنجی سخت‌گیرانه به‌جای اعتماد به ورودی
`validateSiteContent(key, partial, base)`:
- کلید ناشناخته ⇒ `unknown_key`؛ فیلد ناشناخته ⇒ `unknown_field` (whitelist بسته).
- متن: بدون `<`/`>` و کاراکتر کنترلی، با سقف طول هر فیلد.
- لینک: فقط `#`، مسیر داخلی `/…`، یا `http(s)://…`
  ⇒ `javascript:`، `data:`، `vbscript:` و `//host` (پروتکل‌نسبی) رد می‌شوند.
- تصویر: فقط `/uploads/…`، `/assets/…` یا `http(s)://…` و بدون `..`.
- آیکون: فقط الگوی `fas|farr|fab… fa-…`.
- سقف تعداد آیتم‌ها و سقف اندازهٔ کل سند (`MAX_DOC_CHARS = 20000`).
- آپلود تصویر: فقط JPG/PNG/WEBP تا ۲MB در `uploads/site/` با نام کاملاً تصادفی
  (SVG عمداً پذیرفته نمی‌شود؛ سرور استاتیک هم `svg` را ۴۰۴ می‌کند).

### D4 — «بازگشت به پیش‌فرض» بدون حذف
ریست = `is_active=false` (ردیف و `updated_by`/`updated_at` می‌مانند) تا سابقهٔ
تصمیم حفظ شود و بازگرداندن محتوای قبلی ممکن باشد. عنوان فارسی موجودیت در
«ردّ فعالیت» اضافه شد: `entity = site-content` ⇒ «محتوای سایت»؛ پس هر
`PUT`/`POST /api/site-content/...` خودکار در ردّ فعالیت ثبت می‌شود.

### D5 — مجوزها: تفکیک دیدن از ویرایش + منوی مستقل
| کلید | پیش‌فرض | کار |
|---|---|---|
| `site.content.view` | همهٔ کارکنان (`D.all`) | فهرست سندها |
| `site.content.edit` | مدیران (`D.admin`) | ذخیره/ریست/آپلود |
| `admin.menu.content` | مدیران (`D.admin`) | نمایش منوی «محتوای سایت» در سایدبار پنل |

- گروه تازه: «پنل مدیریت — محتوای سایت» (`siteContent`).
- کاتالوگ: **۲۲۵ ⇒ ۲۲۸ کلید** و **۱۸ ⇒ ۱۹ گروه**.
- لایهٔ دفاعی دوم: مسیرهای نوشتن `authorize` کارکنان هم دارند ⇒ اعطای کلید
  به نقش `customer` بی‌اثر است.

---

## ۲) فایل‌های فاز ۱

| فایل | نوع | توضیح |
|---|---|---|
| `Backend/migrations/20261114000000-create-site-contents.js` | تازه | جدول `site_contents` + ایندکس‌های `site_contents_key_unique` (یکتا) و `site_contents_page`؛ idempotent |
| `Backend/models/SiteContent.js` | تازه | مدل با `isIn` روی کلید/صفحه (whitelist در سطح ORM) |
| `Backend/config/siteContentDefaults.js` | تازه | ۸ سند، پیش‌فرض‌ها، `validateSiteContent`، `mergeWithDefaults` (بدون DB) |
| `Backend/services/siteContentCache.js` | تازه | snapshot + TTL + `invalidate()` + `ETag` |
| `Backend/controllers/siteContentController.js` | تازه | ۶ اکشن (عمومی/فهرست/ذخیره/ریست/آپلود) |
| `Backend/routes/siteContentRoutes.js` | تازه | مسیرهای نوشتن (`/upload` قبل از `/:key`) |
| `Backend/config/permissions.js` | ویرایش | گروه `siteContent` + ۳ کلید |
| `Backend/routes/publicRoutes.js` | ویرایش | `GET /site-content` و `/:page` |
| `Backend/middleware/upload.js` | ویرایش | `uploadSiteAsset` (تصویر، ۲MB، `uploads/site/`) |
| `Backend/server.js` | ویرایش | mount `/api/site-content` + `site_contents` در `CRITICAL_TABLES` |
| `Backend/scripts/verify-db.js` | ویرایش | جدول/ستون‌ها/ایندکس‌ها/شمارندهٔ `site_contents` |
| `Backend/services/activityRules.js` | ویرایش | `"site-content": "محتوای سایت"` |
| تست‌ها | ویرایش | `permissions-test`، `portal-completion-test`، `activity-guard-test`، `customer-portal-guard-test`، `portal-menu-guard-test` ⇒ ۲۲۸/۱۹ |

### سندهای محتوا (۸ کلید)
`global.branding` · `global.header` · `global.footer` · `page.login` ·
`page.register` · `page.about` · `page.contact` · `page.help`

---

## ۳) تأیید فاز ۱ (Verification)

بدون دیتابیس (همیشه قابل اجرا):

```bat
cd Backend && node permissions-test.mjs          :: ALL PASS (۲۲۸ کلید / ۱۹ گروه)
cd Backend && node portal-completion-test.mjs    :: 31/31 PASS
cd Frontend && node activity-guard-test.mjs      :: 71/71 PASS
cd Frontend && node customer-portal-guard-test.mjs :: 220/220 PASS
cd Frontend && node portal-menu-guard-test.mjs   :: 81/81 PASS
```

با دیتابیس (نیاز به اجرای مایگریشن):

```bat
cd Backend
npx sequelize-cli db:migrate
npm run db:verify                 :: site_contents + ستون‌ها + ۲ ایندکس
```

بررسی دستی پس از مایگریشن:

```bat
curl http://localhost:5000/api/public/site-content
curl http://localhost:5000/api/public/site-content/login
curl -X PUT http://localhost:5000/api/site-content/page.login ^
  -H "Authorization: Bearer <توکن مدیر>" -H "Content-Type: application/json" ^
  -d "{\"value\":{\"title\":\"ورود به سِکاد\"}}"          :: 200
curl -X PUT http://localhost:5000/api/site-content/__evil__ ...  :: 404
curl -X PUT ... -d "{\"value\":{\"logoUrl\":\"javascript:alert(1)\"}}"  :: 400
```

---

## ۴) آن‌چه فاز ۱ **انجام نداد** (به‌عمد)

- هیچ فایل فرانت‌اند تغییر نکرد ⇒ ظاهر سایت عیناً همان است.
- `site_contents` هیچ ردیفی seed نکرد ⇒ مقدار مؤثر همان پیش‌فرض کد است.
- منوی پنل ادمین و فرم ویرایش در فاز ۶ ساخته می‌شود؛ کلید `admin.menu.content`
  از الان در کاتالوگ هست تا ماتریس نقش‌ها آماده باشد.

---

## ۵) فاز ۲ — اتصال هدر/فوتر به API

### قرارداد «رندر اول، محتوای بعد» (بدون تغییر دیدنی)
۱. هدر/فوتر همان لحظه با همان مقادیر امروزِ خودشان (`header.html` و
   پیش‌فرض‌های `footer.service.js`) ساخته می‌شوند ⇒ اولین رنگ‌آمیزی و
   چیدمان صفحه دقیقاً مثل قبل است و منتظر شبکه نمی‌ماند.
۲. بعد از رسیدن پاسخ `GET /api/public/site-content`، همان DOM با
   مقادیر مدیریت‌شده به‌روزرسانی می‌شود (اگر ردیفی در DB نباشد، مقدار
   همان پیش‌فرض است ⇒ هیچ تفاوتی دیده نمی‌شود).
۳. اگر بک‌اند خاموش/کند/خطا باشد: `load()` مقدار `null` می‌دهد، هیچ
   فیلدی بازنویسی نمی‌شود و **هیچ توستی هم نشان داده نمی‌شود**.

### فایل‌های این فاز
| فایل | نوع | توضیح |
|---|---|---|
| `Frontend/src/core/services/site-content.service.js` | تازه | خواندن عمومی + کش + `safeHref`/`safeAsset` |
| `Frontend/src/shared/layouts/Header/header.service.js` | ویرایش | `applySiteContent()` + استخراج `markActiveNav()` از `initNavigation()` |
| `Frontend/src/shared/layouts/Footer/footer.service.js` | ویرایش | رندر داده‌محور از `global.footer` + `hydrate()` |
| `Frontend/src/shared/layouts/Header/header.css` | ویرایش | استایل نوار اطلاعیه (پیش‌فرض دیده نمی‌شود) |
| `Frontend/src/core/constants/api.const.js` | ویرایش | بلوک `ENDPOINTS.SITE_CONTENT` (ALL/PAGE/LIST/UPDATE/RESET/UPLOAD) |
| `Backend/config/siteContentDefaults.js` | ویرایش | `global.header.homeHref`: `"/dashboard"` ⇒ `"/"` (هم‌تراز با `header.html`) |

### نگاشت فیلد → رفتار
**هدر (`global.header` + `global.branding`)**

| فیلد | رفتار |
|---|---|
| `logoUrl` (هدر، بعد برندینگ) | `src` لوگو (فقط با `safeAsset`) |
| `logoAlt` | `alt` لوگو |
| `homeHref` | `href` آیتم «داشبورد» + بازمحاسبهٔ کلاس active |
| `showThemeToggle` / `showWhatsNew` | نمایش/پنهان‌کردن دکمه‌ها |
| `announcementActive/Text/Tone/Href` | نوار اطلاعیهٔ بالای هدر (پیش‌فرض خاموش) |

**فوتر (`global.footer`)**

| فیلد | رفتار |
|---|---|
| `description` | متن زیر آیکون © |
| `links[]` | آیتم‌های «درباره ما/راهنما/تماس با ما» (فیلتر `visible`) |
| `socials[]` | آیکون‌های شبکه‌های اجتماعی (فیلتر `visible`) |
| `showVersion` | نمایش بلوک «نسخه» |

> ⚠️ فیلدهای `copyright` و `showYear` در این فاز **اعمال نمی‌شوند**: در
> مارک‌آپ فعلی فوتر هیچ عنصر جداگانه‌ای برای سال/کپی‌رایت وجود ندارد
> (`.footer-year` هیچ‌وقت رندر نشده است). افزودنشان = تغییر دیدنی ⇒ فاز ۵.
> ✅ در فاز ۵ با `.footer-legal` اعمال شدند (بخش ۹).

### امنیت (لایهٔ دفاعی دوم)
- همهٔ مقادیر API با `escapeHtml` درج می‌شوند (متن و attribute).
- `safeHref()` و `safeAsset()` در فرانت **آینهٔ** قاعدهٔ سرور هستند:
  لینک فقط `#`، `/…` (بدون `//`)، `http(s)://`؛ تصویر فقط
  `/uploads/…`، `/assets/…`، `http(s)://` و بدون `..`.
- اگر ردیف DB دستکاری شده باشد، لینک/لوگوی ناامن **نادیده** گرفته
  می‌شود (لینک ناامن حتی رندر نمی‌شود).

### کش سمت فرانت
- حافظه (طول عمر صفحه) + `localStorage` با TTL ۵ دقیقه
  (`skb_cache_site-content:all`) ⇒ هدر و فوتر یک درخواست مشترک می‌زنند.
- `load({ force: true })` برای بازخوانی اجباری و `reset()` برای پاک‌سازی
  کش (مصرف: پنل ادمین در فاز ۶).
- هدر احراز هویت (`Authorization`) عمداً فرستاده نمی‌شود.

### تأیید (Verification)

```bat
cd Frontend && npx eslint src      :: 0 error
node tools/gate.mjs                :: همهٔ گام‌ها سبز
```

بررسی زمان اجرا (اسکریپت موقت، سپس حذف شد):
- سرویس: ۳۵/۳۵ (کش حافظه/محلی، `force`، خطای شبکه، HTTP 500 ⇒ `null`،
  escape و فیلتر آیتم‌ها، `safeHref`/`safeAsset`).
- هدر با DOM ساختگی: ۱۱/۱۱ (لوگو، `homeHref` + active، پنهان‌سازی
  دکمه‌ها، ساخت/حذف نوار اطلاعیه، نادیده‌گرفتن آدرس‌های ناامن).
- API زنده: `GET /api/public/site-content` → ۲۰۰ + `ETag`؛ درخواست
  دوباره با `If-None-Match` → ۳۰۴ (مستقیم روی بک‌اند).

> 📌 نکتهٔ شناخته‌شده: پروکسی `Frontend/server.js` فقط `Content-Type` و
> `Content-Disposition` را عبور می‌دهد؛ `ETag`/`Cache-Control` به مرورگر
> نمی‌رسد و بازاعتبارسنجی ۳۰۴ از طریق پروکسی کار نمی‌کند. به همین دلیل
> کش ۵ دقیقه‌ای سمت فرانت اضافه شد. (بهبود پروکسی خارج از دامنهٔ این موج
> ماند و در «محدودیت‌های شناخته‌شده» بخش ۱۰ ثبت شد.)

### آن‌چه این فاز عمداً انجام نداد
- صفحه‌های ورود/ثبت‌نام و درباره/تماس/راهنما هنوز از متن‌های خودشان
  می‌خوانند (فازهای ۳ و ۴).
- `branding.companyName`/`slogan`/`website`/`address` در این فاز مصرف
  نشدند (در هدر/فوتر جایی برایشان نبود)؛ ✅ فاز ۵ آن‌ها را در پوستهٔ پورتال
  و صفحهٔ تماس/درباره اعمال کرد.
- منوی ادمین و فرم ویرایش (فاز ۶) و `test:site-content` در گیت (فاز ۷).

## ۶) فاز ۳ — محتوای صفحهٔ ورود و ثبت‌نام

### همان قرارداد فاز ۲، این بار روی دو صفحهٔ «پیش از ورود»
این دو صفحه `app.service.js` را اجرا نمی‌کنند (عمداً: نه سایدبار، نه گیت
مجوز)؛ بنابراین محتوا را خودِ هر صفحه با یک ماژول کوچک اعمال می‌کند:

- **`/login`** → `features/login/login-page.service.js` (تازه؛ تنها اسکریپت
  ماژولی است که به `login.html` اضافه شد).
- **`/register`** → متد `applySiteContent()` در
  `features/registration/registration.service.js` که در ابتدای `init()`
  **بدون `await`** صدا زده می‌شود (فرم نباید منتظر شبکه بماند).

قاعدهٔ مشترک (در `core/utils/content.utils.js`): متنِ پیش‌فرض در HTML
می‌ماند و **فقط** وقتی مقدار مدیریت‌شده با متن فعلی تفاوت داشت بازنویسی
می‌شود؛ مقایسه با `normalizeText` انجام می‌شود تا تفاوت شکست خط/تورفتگیِ
مارک‌آپ باعث «تغییر کاذب» نشود. نتیجه: با DB خالی، DOM بایت‌به‌بایت همان
قبل است (تست‌شده).

### فایل‌های این فاز
| فایل | نوع | توضیح |
|---|---|---|
| `Frontend/src/core/utils/content.utils.js` | تازه | `normalizeText` / `applyText` / `applyImage` (نوشتن فقط در صورت تفاوت) |
| `Frontend/src/features/login/login-page.service.js` | تازه | اعمال `page.login` روی صفحهٔ ورود (بی‌صدا) |
| `Frontend/src/pages/login.html` | ویرایش | `id` روی لوگو/عنوان/زیرعنوان/کپی‌رایت + دو `span` برای پاورقی + یک `<script type="module">` |
| `Frontend/src/pages/register.html` | ویرایش | `id` روی لوگو/عنوان/زیرعنوان/پیام بسته/یادداشت/کپی‌رایت (فقط `span`، بدون تغییر ساختار) |
| `Frontend/src/features/registration/registration.service.js` | ویرایش | `applySiteContent()` + `state.successText` (متن «در انتظار تأیید» از API) |

### نگاشت فیلد → رفتار
**`page.login`**

| فیلد | رفتار |
|---|---|
| `logoUrl` / `logoAlt` | `src`/`alt` لوگو (فقط با `safeAsset`) |
| `title` | متن `h1` |
| `subtitle` | متن زیرعنوان |
| `showRegisterLink` | پنهان‌کردن **کل** آیتم «ثبت‌نام مشتری» (`span` نگه‌دارنده، همراه با جداکنندهٔ «•») |
| `registerLabel` | متن همان لینک |
| `copyright` | خط کپی‌رایت پاورقی (`span` داخل `p`) |
| `quickLinks[]` | لینک‌های «درباره ما · راهنما · تماس با ما»؛ فیلتر `visible` + `safeHref` |

**`page.register`**

| فیلد | رفتار |
|---|---|
| `logoUrl` | لوگوی سربرگ (فقط `safeAsset`) |
| `title` / `subtitle` / `note` | سربرگ و زیرعنوان دوخطی |
| `closedMessage` | متن حالت «ثبت‌نام بسته است» |
| `autoApproveNote` | یادداشت «تأیید خودکار» |
| `successText` | متن اولیهٔ پیام موفقیت **و** جایگزین پیام «در انتظار تأیید» هنگام ارسال (پیام سرور همیشه اولویت دارد) |
| `copyright` | خط کپی‌رایت پاورقی |

### امنیت و رفتار در خطا
- هیچ مقدار API به `innerHTML` نمی‌رود؛ متن‌ها با `textContent` می‌نشینند.
- `safeAsset`/`safeHref` همان قواعد سرور را دوباره اعمال می‌کنند؛ لینک
  `javascript:` حتی رندر نمی‌شود و لوگوی ناامن نادیده گرفته می‌شود.
- خطای شبکه/۵۰۰ ⇒ هیچ فیلدی عوض نمی‌شود و هیچ پیامی به کاربر نشان داده
  نمی‌شود (سرویس `load()` مقدار `null` می‌دهد).
- `#regSuccessText` هنگام ارسال با پیام سرور بازنویسی می‌شود؛ بنابراین متن
  مدیریت‌شده فقط «حالت پیش‌فرض» است.

### تأیید (Verification)
```bat
cd Frontend && npx eslint src        :: 0 error
cd Frontend && npm run gate          :: GATE-PASS (همهٔ گام‌ها، از جمله test:registration ۸۹/۸۹)
```

بررسی زمان اجرا (اسکریپت موقت با DOM ساختگی، سپس حذف شد) — ۱۱/۱۱:
- `content.utils`: مقایسهٔ نرمال‌شده، رد مقدار خالی، نوشتن فقط در تفاوت.
- `login`: پیش‌فرض‌های سرور ⇒ **صفر تغییر** در DOM؛ مقادیر تازه روی
  عنوان/زیرعنوان/کپی‌رایت/برچسب/لوگو می‌نشیند؛ `showRegisterLink=false`
  آیتم را پنهان می‌کند؛ `quickLinks` بازسازی و آیتم `visible=false` و
  `javascript:` حذف می‌شوند؛ شبکهٔ قطع ⇒ صفر تغییر.
- `register`: پیش‌فرض‌ها ⇒ صفر تغییر؛ مقادیر تازه روی هر هفت گره؛
  `logoUrl` ناامن (`http://evil/../x.png`) نادیده؛ شبکهٔ قطع ⇒ صفر تغییر.

### آن‌چه این فاز عمداً انجام نداد
- صفحه‌های درباره/تماس/راهنما (فاز ۴) و `page.about|contact|help` هنوز
  مصرف نمی‌شوند.
- `showRegisterLink` در صفحهٔ ورود فقط **نمایش** را کنترل می‌کند؛ «باز/بسته
  بودن واقعی ثبت‌نام» همچنان از `GET /api/registrations/config` می‌آید.
- فرم ویرایش در پنل ادمین (فاز ۶) و `test:site-content` در گیت (فاز ۷).

## ۷) فاز ۴ — محتوای صفحه‌های «درباره ما»، «تماس با ما» و «راهنما»

### همان قرارداد فاز ۲/۳، این بار روی سه صفحهٔ اطلاعاتی
این سه صفحه `app.service.js` را اجرا نمی‌کنند؛ هر سه از یک اسکریپت مشترک
(`features/info-pages/info-pages.service.js`) استفاده می‌کنند که:

۱. **اول** مارک‌آپ را با ثابت‌های `app-info.const.js` پر می‌کند
   (`fillAbout()`/`fillContact()` — همان رفتار امروز) تا اولین رنگ‌آمیزی و
   چیدمان دقیقاً مثل قبل و بدون انتظار شبکه باشد.
۲. **بعد** `infoPagesService.applySiteContent()` را صدا می‌زند (عمداً
   `await` نمی‌شود) و اگر API سند `page.about` / `page.contact` /
   `page.help` را بدهد، همان DOM را بازنویسی می‌کند.

قاعدهٔ مقایسه همان `normalizeText`/`applyText` فاز ۳ است: فیلد خالی یا
هم‌مقدار با متن فعلی ⇒ **هیچ نوشتنی** در DOM رخ نمی‌دهد. در نبود شبکه هم
صفر تغییر و صفر توست.

«راهنما» امروز متن ثابت دارد (گردش کار، نقش‌ها، شش پرسش، پشتیبانی)؛ برای
فیلدهای مدیریت‌شده‌اش عناصر `hidden` در HTML آماده شد تا در حالت پیش‌فرض
هیچ چیز اضافه‌ای دیده نشود و فقط با مقدار مدیریت‌شده باز شوند.

### فایل‌های این فاز
| فایل | نوع | توضیح |
|---|---|---|
| `Frontend/src/features/info-pages/info-pages.service.js` | ویرایش | `applySiteContent()` + نه تابع اعمال (درباره/تماس/راهنما) |
| `Frontend/src/pages/about.html` | ویرایش | `id` روی `h1`، `#aboutSections` (پیش‌فرض `hidden`) |
| `Frontend/src/pages/contact.html` | ویرایش | `id` روی `h1`، `#contactSubtitle`، `#contactNote`، ردیف‌های اختیاری ساعات کاری/ایمیل شرکت/نقشه (همه `hidden`) |
| `Frontend/src/pages/help.html` | ویرایش | `id` روی عنوان/زیرعنوان، `#helpIntro`، `#helpFaqs`، `#helpContactHint` |
| `Frontend/src/styles/info-pages.css` | ویرایش | `.contact-item[hidden]{display:none}` (چون `display:flex` قاعدهٔ `[hidden]` مرورگر را خنثی می‌کند) |
| `Backend/config/siteContentDefaults.js` | ویرایش | هم‌ترازسازی پیش‌فرض‌های `page.about/contact/help` با متن واقعی صفحه‌ها (پایین توضیح داده شده) |

### نگاشت فیلد → رفتار
**`page.about`**

| فیلد | رفتار |
|---|---|
| `title` | متن `h1` صفحه |
| `subtitle` | بخش شعارِ خط هدر: «{subtitle} — SKB CRM نسخهٔ X» (شمارهٔ نسخه از کد می‌آید) |
| `sections[0].body` / `sections[1].body` | دو بند معرفی شرکت (`#companyAbout` / `#companyGroup`) |
| `sections[2+]` | بلوک «عنوان + متن» در `#aboutSections` (بدون داده ⇒ `hidden`) |
| `capabilities` / `certificates` / `awards` | فهرست‌های ✓ دار کارت‌های مربوطه |

**`page.contact`**

| فیلد | رفتار |
|---|---|
| `title` | متن `h1` |
| `subtitle` | جملهٔ دوم پاراگراف هدر (`#contactSubtitle`) |
| `address` | `#contactAddress` **و** حافظهٔ دکمهٔ «کپی آدرس» (کپی هم به‌روز می‌شود) |

| `phones[]` | بازسازی ردیف‌های تلفن؛ `href` از ارقام فارسی/عربیِ همان متن ساخته می‌شود |
| `emails[]` | ردیف «ایمیل شرکت» (جدا از «ایمیل پشتیبانی نرم‌افزار»)؛ فیلتر `visible` ندارد، ولی قالب ایمیل سخت‌گیرانه سنجیده می‌شود |
| `workingHours` | ردیف «ساعات کاری» (`hidden` تا مقدار نگیرد) |
| `mapEmbedUrl` | ردیف «نقشه» به‌صورت **لینک** (`target=_blank`)، هرگز `iframe` |
| `note` | بند زیر عنوان کارت «راه‌های ارتباطی» (`hidden` تا مقدار نگیرد) |

**`page.help`**

| فیلد | رفتار |
|---|---|
| `title` / `subtitle` | `h1` و پاراگراف هدر |
| `intro` | بند مقدمهٔ کارت «گردش کار اصلی» (`hidden` تا مقدار نگیرد) |
| `faqs[]` | بازنویسی فهرست «پرسش‌های رایج» با «پرسش (پررنگ) + پاسخ»؛ فیلتر `visible` |
| `contactHint` | بند بالای دکمهٔ «رفتن به تماس با ما» (`hidden` تا مقدار نگیرد) |

### هم‌ترازسازی پیش‌فرض‌های بک‌اند (چرا لازم بود؟)
قاعدهٔ D1 می‌گوید «پیش‌فرض کد = حالت امروز سایت». چند پیش‌فرض `page.*` با
متن واقعی صفحه یکی نبود؛ اگر همان‌ها اعمال می‌شدند، در حالت DB خالی ظاهر
عوض می‌شد. پس پیش‌فرض‌ها با متن واقعی **هم‌تراز** شدند:

| کلید | پیش‌فرض قبلی | پیش‌فرض فعلی |
|---|---|---|
| `page.about.subtitle` | «دربارهٔ شرکت ستاره کیان بیرجند» | شعار شرکت (چون صفحه آن را در خط «شعار — نام نرم‌افزار نسخهٔ X» می‌گذارد) |
| `page.contact.subtitle` | «راه‌های ارتباط با شرکت ستاره کیان بیرجند» | همان جملهٔ پاراگراف هدر صفحه |
| `page.help.title` | «راهنما» | «راهنمای سامانه» (متن `h1`) |
| `page.help.subtitle` | «پاسخ پرسش‌های پرتکرار دربارهٔ سامانه» | متن پاراگراف هدر |
| `page.help.intro` / `page.help.contactHint` | متن آماده (که جایی نمایش داده نمی‌شد) | خالی، چون عنصر نمایششان تازه ساخته شده و باید پیش‌فرض پنهان بماند |

> 📌 `page.about.subtitle` عمداً شمارهٔ نسخه را در خود ندارد؛ شماره همیشه از
> `SOFTWARE.versionLabel` می‌آید تا با بالا رفتن نسخه، دیتابیس کهنه نشود.

### امنیت (لایهٔ دفاعی دوم)
- متن‌ها با `textContent`؛ فهرست‌ها/لینک‌ها با `escapeHtml` ساخته می‌شوند.
- `mapEmbedUrl` با `safeHref` سنجیده می‌شود و **فقط** به‌صورت لینک باز
  می‌شود؛ `javascript:`/`data:` ⇒ ردیف پنهان (تست‌شده).
- ایمیل‌ها با یک الگوی سخت‌گیرانه (`EMAIL_RE`) و `mailto:` بازسازی می‌شوند؛
  مقدار نامعتبر حذف می‌شود.
- `href` تلفن فقط از ارقام ASCII ساخته می‌شود (`telDigits`)؛ تلفن بی‌رقم یا
  خیلی کوتاه نادیده گرفته می‌شود و فهرست فعلی دست‌نخورده می‌ماند.
- هیچ فیلد API به `innerHTML` نمی‌رود مگر پس از `escapeHtml` (فهرست‌ها و
  آیکون‌های ثابت مارک‌آپ).

### تأیید (Verification)
```bat
cd Frontend && npx eslint src        :: 0 error
cd Frontend && npm run gate          :: GATE-PASS (همهٔ گام‌ها، از جمله test:registration ۸۹/۸۹)
```

بررسی زمان اجرا (اسکریپت موقت با DOM ساختگی + پیش‌فرض‌های واقعیِ بک‌اند، سپس
حذف شد) — **۲۷/۲۷**:
- سه صفحه با `SITE_CONTENT_DEFAULTS` ⇒ تفاوتِ نوشتن در DOM با حالت
  «سند نیست» صفر است (یعنی DB خالی = ظاهر امروز، بایت‌به‌بایت).
- `about`: عنوان، شعار+نسخه، دو بند، بازسازی فهرست‌ها، نمایش بخش سوم در
  `#aboutSections`.
- `contact`: عنوان/زیرعنوان/نشانی، تلفن (href از «۰۲۱-۱۲۳۴۵۶۷۸» ⇒
  `tel:02112345678`)، ایمیل (مقدار نامعتبر فیلتر شد)، ساعات کاری، نقشه،
  یادداشت، و به‌روز شدن متنِ کپی‌شده در دکمهٔ «کپی آدرس».
- `help`: عنوان/زیرعنوان/مقدمه، جای‌گذاری پرسش‌ها (فقط `visible`)، بند راه تماس.
- امنیت: `javascript:` در نقشه نادیده، تلفن نامعتبر ⇒ فهرست پیش‌فرض
  دست‌نخورده، ایمیل نامعتبر نادیده، فیلد خالی ⇒ ردیف پنهان.

اسموک زنده روی `Frontend/server.js` (PORT=3999): `/about`، `/contact`،
`/help` هر سه ۲۰۰ و شامل شناسه‌های تازه؛ `/features/info-pages/info-pages.service.js`
و `/styles/info-pages.css` هم ۲۰۰.

### آن‌چه این فاز عمداً انجام نداد
- **عنوان دو بخش اول** `page.about.sections` اعمال نمی‌شود؛ در مارک‌آپ فعلی
  کارت معرفی شرکت فقط دو **بند** دارد و عنوان‌هایش بخشی از چیدمان
  کارت‌هاست. (عنوانِ بخش‌های سوم به بعد رندر می‌شود.)
- `faqs` خالی ⇒ شش پرسش ثابتِ صفحه می‌مانند؛ «پاک‌کردن کامل» یعنی بازگشت به
  پیش‌فرض (هم‌قاعدهٔ D4).
- `mapEmbedUrl` با `iframe` نمایش داده نمی‌شود (خطر امنیتی/allowlist)؛ فقط لینک.
- `branding.companyName` در این فاز در `#contactCompanyName` مصرف نمی‌شد؛
  ✅ فاز ۵ آن را (همراه شعار/وب‌سایت/ایمیل پشتیبانی/نشانی) اعمال کرد.
- فرم ویرایش در پنل ادمین (فاز ۶) و `test:site-content` در گیت (فاز ۷).

## ۸) فاز ۶ — پنل ادمین «محتوای سایت»

### چرا ماژول مستقل با بارگذاری دینامیک؟
`features/admin-panel/admin-panel.service.js` بیش از ۲۵۰۰ خط است و هر بخش تازه
که داخلش بنشیند آن را غیرقابل‌نگهداری‌تر می‌کند. این بخش هم‌الگوی
`portal-requests` (موج ۱۳.۱۱) و `activity-log` (فاز ۱۲.۳) است:

- پنج فایل مستقل در `Frontend/src/features/site-content/`
  (schema / validation / api / renderer / manager + css)؛
- سرویس پنل فقط یک `case` و یک متد `initSiteContentManager()` دارد که با
  `await import()` ماژول را می‌آورد؛
- هیچ polling و هیچ وابستگی به وضعیت بقیهٔ بخش‌ها ندارد (ورود به منو فقط یک
  `GET` می‌زند).

### دو لایهٔ مجوز — مستقل از هم
| لایه | کلید | اثر |
|---|---|---|
| نمایش منو | `admin.menu.content` | آیتم سایدبار با `data-permission` پنهان می‌شود |
| خواندن | `site.content.view` | `GET /api/site-content` (سرور مستقل می‌سنجد) |
| نوشتن | `site.content.edit` | `PUT`/`reset`/`upload`؛ بدون آن فرم **فقط‌خواندنی** است |

- گیت منو همان مکانیزم موجود `permissionService.applyGuards()` است؛ کد تازه‌ای
  برای پنهان‌سازی نوشته نشد.
- اگر `permissionService` داده نداشته باشد، `canEditContent()` محافظه‌کارانه
  `true` می‌دهد (fail-open در UI) چون **سرور** همچنان `site.content.edit` را
  روی هر سه مسیر نوشتن می‌سنجد؛ نتیجه: یا ۲۰۰ یا ۴۰۳ روشن، نه ذخیرهٔ ناخواسته.
- فرم فقط‌خواندنی همهٔ کنترل‌ها را `disabled` می‌کند و به‌جای دکمهٔ ذخیره، نوار
  «دسترسی ویرایش ندارید» نشان می‌دهد و همان متن در صفحهٔ ویرایشگر می‌ماند.

### فایل‌های این فاز
| فایل | نوع | توضیح |
|---|---|---|
| `Frontend/src/features/site-content/site-content.schema.js` | تازه | فرادادهٔ ۸ سند: برچسب، آیکون، توضیح، نوع کنترل، سقف، الزام، ترتیب فیلدها |
| `Frontend/src/features/site-content/site-content.validation.js` | تازه | اعتبارسنج خالص (بدون DOM) — آینهٔ `validateSiteContent` سرور |
| `Frontend/src/features/site-content/site-content.api.js` | تازه | `list/update/reset/upload` روی `API_CONSTANTS.ENDPOINTS.SITE_CONTENT` |
| `Frontend/src/features/site-content/site-content.renderer.js` | تازه | پوسته، فهرست گروه‌بندی‌شده، فرم سند، ۹ نوع کنترل |
| `Frontend/src/features/site-content/site-content.manager.js` | تازه | وضعیت/رویدادها: انتخاب سند، افزودن‑حذف ردیف، ذخیره، ریست، آپلود |
| `Frontend/src/features/site-content/site-content.css` | تازه | خودبسنده با پیشوند `sc-` (بدون دست‌زدن به `admin-panel.css`) |
| `Frontend/src/pages/admin-panel.html` | ویرایش | `<link>` استایل + آیتم سایدبار + `<div id="site-content" class="content-section">` |
| `Frontend/src/features/admin-panel/admin-panel.service.js` | ویرایش | `menuPermissions` + `case "site-content"` + `initSiteContentManager()` |

### رفتار رابط کاربری
- **فهرست سندها** بر اساس صفحه گروه‌بندی می‌شود (`global` / `login` / …) و
  کنار هر سند یک نشان وضعیت دارد: «ذخیره‌شده» (ردیف فعال در DB) یا
  «پیش‌فرض» (مقدار از کد).
- ترتیب صفحه‌ها از `pages` پاسخ سرور می‌آید (`siteContentPageOrder`)؛ سندی که
  صفحه‌اش در پاسخ نبود هم گم نمی‌شود و به انتهای فهرست اضافه می‌شود.
- **ویرایشگر** فقط فیلدهای شناخته‌شدهٔ همان سند را می‌سازد (کلید ناشناخته از
  پاسخ نادیده گرفته می‌شود). انواع کنترل:
  `text` · `textarea` · `link` (LTR) · `icon` (LTR) · `enum` (select) ·
  `bool` (سوییچ) · `asset` (ورودی + پیش‌نمایش + آپلود) ·
  `texts` (هر خط یک مورد + شمارندهٔ زنده) · `list` (ردیف‌های تکرارشدنی).
- **افزودن/حذف ردیف** بدون رفت‌وبرگشت شبکه: مقدار فعلی فرم با `collect()` خوانده
  و در `state.draft` نگه داشته می‌شود؛ سقف `max` هر فهرست همان‌جا اعمال می‌شود
  (پیام روشن، بدون درخواست).
- **آپلود تصویر**: گارد نوع/اندازه (JPG/PNG/WEBP، ۲MB) → `POST /site-content/upload`
  → نشانی در فیلد همان تصویر می‌نشیند و پیش‌نمایش با `safeAsset` تازه می‌شود؛
  سپس پیام «برای اعمال، ذخیره را بزنید» (آپلود به‌تنهایی سند را عوض نمی‌کند).
- **ذخیره**: `collect()` → `siteContentValidate` (کلاینت) → `PUT` →
  `siteContentService.reset()` (پاک‌سازی کش هدر/فوتر همین تب) → بازخوانی فهرست
  با حفظ سند فعال.
- **بازگشت به پیش‌فرض**: تأیید دومرحله‌ای (`notificationService.confirm`) →
  `POST /site-content/:key/reset` → همان پاک‌سازی کش و بازخوانی.
- خطاها: پیام اعتبارسنجی در نوار بالای فرم (`#siteContentFormError`) و
  فیلدهای مشکل‌دار با `.is-invalid` + فوکوس؛ خطای شبکه هم همان‌جا و در توست
  ضدتکرار (`notifyOnce`) دیده می‌شود. هیچ خطایی «بی‌صدا» نیست.

### قواعد سمت کلاینت (آینهٔ سرور)
| قاعده | کد خطا |
|---|---|
| خالی‌بودن فیلد الزامی | `required` |
| عبور از سقف کاراکتر | `too_long` |
| عبور از سقف تعداد فهرست | `too_many` |
| `<`/`>` یا کاراکتر کنترلی در متن | `unsafe_text` |
| لینک خارج از `#` / `/…` / `http(s)://` | `unsafe_link` |
| تصویر خارج از `/uploads/…` / `/assets/…` / `http(s)://` یا دارای `..` | `unsafe_asset` |
| آیکون خارج از `fa* fa-…` | `bad_icon` |
| مقدار خارج از فهرست مجاز | `not_allowed` |
| فیلد بولین غیر بولی | `not_boolean` |
| ساختار فهرست/آیتم نامعتبر | `not_list` / `not_object` |

> ⚠️ این لایه فقط برای «پیام سریع» است. اگر کلاینت دور زده شود، `PUT` نامعتبر
> باز هم به سرور می‌رسد؛ پاسخ ۴۰۰ سرور (همان قواعد + whitelist سند + سقف
> ۲۰۰۰۰ کاراکتری) مرجع نهایی است.

### امنیت
- همهٔ مقادیر API در رندرر با `escapeHtml` (متن و attribute) درج می‌شوند؛
  `logoUrl` فقط پس از `safeAsset` به `src` می‌رود.
- هیچ مقدار API با `innerHTML` خام به DOM نمی‌نشیند؛ `showFormError` از
  `textContent` استفاده می‌کند.
- پیش از هر درخواست، کلید سند با الگوی
  `^(global|page)\.[A-Za-z][A-Za-z0-9]{1,30}$` سنجیده می‌شود ⇒ کلید نامعتبر
  حتی به شبکه نمی‌رسد.
- `admin.menu.content` فقط نمایش را کنترل می‌کند؛ سه مسیر نوشتن
  (`PUT`/`reset`/`upload`) پشت `site.content.edit` سرور هستند.

### تأیید (Verification)
```bat
cd Frontend && npx eslint src        :: 0 error / 0 warning
cd Frontend && npm run gate          :: همهٔ گام‌ها سبز
```

بررسی با هارنس موقت Node (سپس حذف شد) — ۰ مشکل:
- هم‌خوانی فراداده با بک‌اند: ۸/۸ سند، نام همهٔ فیلدها، نوع، `max`،
  `itemMax`، `required`، `values` و فیلدهای آیتم‌ها با
  `Backend/config/siteContentDefaults.js → FIELDS` یکسان‌اند
  (تنها تفاوت عمدی: `text` ⇔ `textarea` که فقط انتخاب ویجت UI است).
- پیش‌فرض هر ۸ سند از `SITE_CONTENT_DEFAULTS` در اعتبارسنج کلاینت **معتبر** است
  ⇒ باز کردن فرم روی دادهٔ واقعی هیچ خطای کاذبی نمی‌دهد.
- موارد ناامن: `javascript:` در `logoUrl` ⇒ `unsafe_asset`؛ فیلد الزامی خالی ⇒
  `required`؛ `<b>` در متن ⇒ `unsafe_text`؛ `//evil.com` + آیکون نامعتبر +
  بولین رشته‌ای + آیتم `null` ⇒ چهار خطای درست.
- رندر: هر ۸ سند بدون `undefined`/`NaN` رندر شد، همهٔ فیلدها مارکر
  `data-sc-field`/`data-sc-list` گرفتند، حالت فقط‌خواندنی `disabled` دارد و
  مقدار ناقص (`value: {}`) هم خطا نمی‌دهد.
- XSS: `companyName = <img src=x onerror=…>` در خروجی به `&lt;img` تبدیل شد
  و `onerror` خام در HTML نماند.

### آن‌چه این فاز عمداً انجام نداد
- ✅ فاز ۷: `test:site-content` ساخته و به هر دو runner گیت اضافه شد.
- ویرایشگر JSON خام یا import/export سندها؛ فرم فقط فیلدهای شناخته‌شده را
  می‌شناسد و فیلد ناشناختهٔ آیندهٔ بک‌اند را «پاک» نمی‌کند (سرور فیلد غایب را
  از سند فعلی پر می‌کند).
- پیش‌نمایش زندهٔ هدر/فوتر داخل پنل؛ اعمال واقعی بعد از ذخیره روی صفحه‌های
  عمومی دیده می‌شود.
- صفحه‌بندی/جست‌وجو در فهرست سندها؛ ۸ سند ثابت است و نیازی ندارد.

---

## ۹) فاز ۵ — پوستهٔ پورتال مشتری

### چه‌چیز استفاده‌نشده مانده بود؟
پس از فازهای ۲ تا ۴، سه دسته مقدار مدیریت‌شده در API بود ولی جایی در
فرانت مصرف نمی‌شد:

۱. `branding.companyName`/`slogan`/`website`/`websiteLabel`/`supportEmail`/`address`
   (فقط `logoUrl`/`logoAlt` در هدر استفاده می‌شد).
۲. `global.footer.copyright` و `showYear` — مارک‌آپ جداگانه‌ای نداشتند
   (`.footer-year` هیچ‌وقت رندر نشده بود).
۳. پوستهٔ پورتال مشتری لوگوی **ثابت** `skb-logo.png` و چیپ **ثابت**
   «پورتال مشتری» داشت؛ یعنی دقیقاً همان پوسته‌ای که این موج نامش را دارد.

### تصمیم‌های تازه (D6–D10)

| # | تصمیم | چرا |
|---|---|---|
| D6 | خط حقوقی = `.footer-legal` مستقل (سال + کپی‌رایت) | توضیحات بلند فوتر و خط حقوقی دو معنای متفاوت‌اند؛ سال هم بدون JS و مستقیماً در HTML می‌آید |
| D7 | پیش‌فرض `global.footer.copyright` **خالی** شد | جملهٔ کپی‌رایت از قبل داخل `description` است؛ نمایش دوبارهٔ همان جمله = تکرار دیدنی (پیش‌فرض خالی = همان ظاهر امروز + فقط سال) |
| D8 | اولویت: پیش‌فرض امروز < `global.branding` < سند صفحه | `page.contact.address`/`phones` باید بتوانند برندینگ را بازنویسی کنند؛ در نبود ردیف DB، مقدار برندینگ = همان مقدار امروز |
| D9 | `branding.supportPhone` اعمال **نشد** | پیش‌فرض برندینگ یک شماره است، ولی صفحهٔ تماس دو شماره دارد؛ جایگزینی فهرست با یک شماره = رگرسیون دیدنی. فهرست اختصاصی `page.contact.phones` مرجع می‌ماند |
| D10 | در پورتال فقط **patch** هیرو، نه re-render | `render()` دوباره‌کاری، innerHTML فهرست‌ها/صفحه‌بندی و شنونده‌ها را صفر می‌کند؛ هیرو هیچ هندلری ندارد و فقط دو عنصر (لوگو/چیپ) عوض می‌شوند |

### نگاشت فیلد → رفتار

| مقدار | مصرف‌کننده | رفتار |
|---|---|---|
| `branding.logoUrl` / `logoAlt` | هیروی پورتال | فقط با `safeAsset`؛ `alt` امن؛ نبود API ⇒ لوگوی امروز |
| `branding.companyShortName` | چیپ هیرو | «پورتال مشتری · ستاره کیان بیرجند» (با `textContent`) |
| `branding.companyName` | `#contactCompanyName` | نام کامل شرکت در صفحهٔ تماس |
| `branding.slogan` | `#aboutSlogan` | «شعار — نام نرم‌افزار نسخهٔ X»؛ `page.about.subtitle` اولویت دارد |
| `branding.website` / `websiteLabel` | `#contactWebsite` | فقط با `safeHref`؛ برچسب خالی ⇒ خود آدرس |
| `branding.supportEmail` | `#contactSupportEmail` | فقط ایمیل معتبر (`EMAIL_RE`)؛ خالی ⇒ ایمیل امروزِ صفحه |
| `branding.address` | `#contactAddress` + متغیر دکمهٔ «کپی آدرس» | پیش‌فرض برندینگ؛ `page.contact.address` اولویت |
| `footer.copyright` | `.footer-copyright` | `escapeHtml`؛ خالی ⇒ فقط سال |
| `footer.showYear` | `.footer-year` | `© <سال جاری>` مستقیم در HTML + بازتنظیم در `setupYear()` |

### فایل‌های این فاز

| فایل | نوع | توضیح |
|---|---|---|
| `Frontend/src/shared/layouts/Footer/footer.service.js` | ویرایش | `copyright` در مدل امن + `.footer-legal` + `setupYear` مقاوم به re-render |
| `Frontend/src/shared/layouts/Footer/footer.css` | ویرایش | استایل `.footer-legal`/`.footer-year`/`.footer-copyright` + نسخهٔ تیره؛ **ترمیم باگ**: چهار `var(--c-fff, #fff)fff` نامعتبر به `var(--c-fff, #fff)` |
| `Frontend/src/features/info-pages/info-pages.service.js` | ویرایش | `applyBranding()` پیش از اسناد صفحه (نام/شعار/وب‌سایت/ایمیل/نشانی) |
| `Frontend/src/features/portal/portal.renderer.js` | ویرایش | متن چیپ هیرو در `span.portal-hero__eyebrow-text` (قابل patch بدون بازسازی) |
| `Frontend/src/features/portal/portal.extra.js` | ویرایش | `hydrateBranding()` + `paintHeroBranding()` (کش مشترک، بدون درخواست اضافه) |
| `Frontend/src/features/portal/portal.service.js` | ویرایش | فراخوانی hydrate در `init()` (بدون await) و paint بعد از رندر هیرو |
| `Frontend/src/features/site-content/site-content.schema.js` | ویرایش | راهنمای فیلدهای `copyright`/`showYear` با رفتار واقعی هم‌راستا شد |
| `Backend/config/siteContentDefaults.js` | ویرایش | پیش‌فرض `global.footer.copyright` از متن بلند به `""` (D7) |

### امنیت
- لوگوی هیرو فقط بعد از `safeAsset` در `src` می‌نشیند و `alt` از `textContent`
  امن (رشته) می‌آید؛ هیچ `innerHTML` تازه‌ای با دادهٔ API ساخته نمی‌شود.
- چیپ هیرو با `textContent` عوض می‌شود (نه درج رشته در HTML).
- کپی‌رایت با `escapeHtml` و سال با `Date` محلی (نه ورودی کاربر).
- وب‌سایت/نشانی با `safeHref`/`setText`؛ ایمیل با `EMAIL_RE` و `mailto:`.

### تأیید (Verification)
```bat
cd Frontend && npx eslint src          :: 0 error
cd Frontend && npm run test:theme      :: remaining=0
cd Frontend && npm run test:portal-ui  :: 35/35
cd Frontend && npm run test:customer-portal :: 220/220
cd Frontend && npm run test:portal-css :: 25/25
cd Frontend && npm run test:portal-polish :: 33/33
cd Frontend && npm run test:portal-schema-guard :: 30/30
cd Frontend && npm run test:cache      :: ALL PASS
```

هارنس موقت Node (سپس حذف شد) — ۱۰/۱۰:
- پیش‌فرض فوتر: `.footer-legal` + `.footer-year-text` ساخته می‌شود و
  `.footer-copyright` (چون خالی است) ساخته **نمی‌شود**.
- `copyright` مدیریت‌شده نمایش داده می‌شود و `<script>` به `&lt;script&gt;` تبدیل می‌شود.
- `showYear=false` + کپی‌رایت خالی ⇒ هیچ بلوک حقوقی؛ `showYear=false` + متن ⇒
  بلوک بدون `.footer-year`.
- رندرر: `portal-hero__eyebrow-text` موجود است؛ پوسته با `safeAsset` و
  `logoAlt` امن کار می‌کند؛ برندینگ در صفحه‌های اطلاعاتی **قبل** از سند صفحه
  اعمال می‌شود و هر پنج فیلد مصرف می‌شوند.

### آن‌چه این فاز عمداً انجام نداد
- `branding.supportPhone` (دلیل در D9).
- نشاندن لوگوی برندینگ روی هیروی صفحه‌های «درباره/تماس/راهنما»؛ آن صفحه‌ها
  هنوز لوگوی ثابت خود را دارند و هدر بالایشان برندینگ‌شده است.
- تغییر `document.title` یا مانیفست PWA از پنل (خارج از دامنهٔ این موج).
- پیش‌نمایش زندهٔ پوسته در پنل ادمین (همان محدودیت فاز ۶).

---

## ۱۰) فاز ۷ — تست‌ها، گیت و مستندات پایانی

### گارد تازهٔ `test:site-content`
`Frontend/site-content-test.mjs` — **۴۴ بررسی** در شش بخش، بدون DB/مرورگر:

| بخش | چه چیزی را قفل می‌کند |
|---|---|
| ۱) فایل‌ها | ۱۵ فایل زنجیره (بک‌اند/فرانت/ادمین/مستند) موجود و غیرخالی |
| ۲) قرارداد بک‌اند | ۸ سند/۶ صفحه، `pageOfKey`، `keysForPage`، پیش‌فرض فوتر خالی، معتبر بودن هر ۸ پیش‌فرض |
| ۳) اعتبارسنجی واقعی | کلید/فیلد/آیتم ناشناخته، `javascript:`/`data:`/`//host`، `..` در تصویر، `<b>` و کاراکتر کنترلی، سقف طول/تعداد، آیکون، بولین رشته‌ای، enum، ذخیرهٔ جزئی و merge (فیلد ناشناختهٔ ردیف حذف، ردیف غیرفعال ⇒ پیش‌فرض) |
| ۴) آینهٔ ادمین | نام/نوع/الزام/`values`/سقف‌های اعلام‌شدهٔ `FIELDS` ⇔ `SITE_CONTENT_DOC_META`؛ معتبر بودن هر ۸ پیش‌فرض در اعتبارسنج کلاینت + نمونه‌های ناامن |
| ۵) اجرای واقعی | `safeHref`/`safeAsset`، `load()` با شبکهٔ قطع ⇒ `null` (بدون throw)، رندر `.footer-legal`/سال/escape کپی‌رایت، `footer-copyright`؛ هیرو پورتال (چیپ/برند) و escape نام مشتری |
| ۶) سیم‌کشی | اندپوینت‌ها، کنترلر (`cache.invalidate`)، `protect` + `authorize(کارکنان)` + دو کلید مجوز، مسیر عمومی، جدول/ایندکس‌ها، ۲۲۸ کلید/۱۹ گروه، منو/`case`/بارگذاری دینامیک ادمین، برندینگ فاز ۵ در Info-pages/پورتال/فوتر، ثبت در npm و هر دو runner، بخش‌های مستند |

### ثبت در زنجیرهٔ کیفیت
- `Frontend/package.json`: `"test:site-content": "node site-content-test.mjs"`.
- `tools/gate.mjs` و `tools/gate.ps1`: گام `test:site-content` **قبل از**
  `audit:*` اضافه شد (برنامهٔ موج: هر موج گاردش را به انتهای فهرست اضافه می‌کند).

### نتیجهٔ اجرا
```bat
cd Frontend && npx eslint src           :: 0 error / 0 warning
cd Frontend && npx eslint src *.mjs     :: 0 error / 0 warning
cd Frontend && npm run test:site-content:: 44/44 PASS (exit 0)
node tools/gate.mjs                     :: GATE-PASS — ۶۰ گام، صفر FAIL
```
گام‌های تازه در گیت: `test:site-content :: exit=0 pass=44 fail=0`.

### ترمیم‌های جانبی (در همین مسیر)
- برچسب موج در هدر ماژول‌های «محتوای سایت» و پنل ادمین از `فاز ۱۴.۶`
  (تایپو) به `فاز ۱۴.۰` اصلاح شد — ۹ فایل.
- در `footer.css` چهار اعلان رنگ نامعتبر `var(--c-fff, #fff)fff` به
  `var(--c-fff, #fff)` اصلاح شد (هاور لینک/آیکون‌های فوتر در تم تیره
  قبلاً بی‌اثر بود).

### محدودیت‌های شناخته‌شده (آگاهانه، خارج از دامنهٔ موج)
- `Frontend/server.js` هدرهای `ETag`/`Cache-Control` بک‌اند را عبور نمی‌دهد؛
  بازاعتبارسنجی ۳۰۴ از طریق پروکسی انجام نمی‌شود و کش ۵ دقیقه‌ای فرانت
  جای آن را گرفته است.
- `branding.supportPhone` مصرف نمی‌شود (دلیل: D9 در بخش ۹).
- پیش‌نمایش زندهٔ هدر/فوتر/پوسته داخل پنل ادمین وجود ندارد؛ اعمال واقعی
  بعد از ذخیره در صفحه‌های عمومی دیده می‌شود.
- «آپلود تصویر» بدون اجرای بک‌اند و مایگریشن قابل بررسی خودکار نیست
  (در چک‌لیست دستی زیر آمده است).

### چک‌لیست دستی پیشنهادی (پس از اجرای بک‌اند + مایگریشن)
1. نقش بدون `admin.menu.content` ⇒ منوی «محتوای سایت» دیده نمی‌شود.
2. نقش با `site.content.view` ولی بدون `site.content.edit` ⇒ فرم فقط‌خواندنی
   است و `PUT` از کنسول هم ۴۰۳ می‌دهد.
3. ذخیرهٔ کپی‌رایت/سال/لوگو ⇒ در هدر/فوتر و (برای لوگو) هیروی پورتال
   بعد از بازخوانی دیده می‌شود.
4. ریست ⇒ بازگشت به پیش‌فرض بدون حذف ردیف (ردّ فعالیت ثبت می‌شود).
5. آپلود JPG/PNG/WEBP تا ۲MB ⇒ مسیر `/uploads/site/…` در سند؛ SVG رد می‌شود.
6. نوار اطلاعیه (Phase 2) و لینک‌های فوتر (Phase 2) دست‌نخورده کار می‌کنند.

### وضعیت پایانی موج
| فاز | خروجی | گارد |
|---|---|---|
| ۱ | جدول/مدل/API/مجوز/کش | `test:customer-portal` (کاتالوگ) |
| ۲ | هدر/فوتر داده‌محور | `test:cache` + `test:site-content` |
| ۳ | ورود/ثبت‌نام | `test:registration` + `test:site-content` |
| ۴ | درباره/تماس/راهنما | `test:portal-ui` + `test:site-content` |
| ۵ | پوستهٔ پورتال + برندینگ + خط حقوقی | `test:portal-*` + `test:site-content` |
| ۶ | پنل ادمین «محتوای سایت» | `test:site-content` |
| ۷ | گارد/گیت/مستند | `node tools/gate.mjs` |

**موج ۱۴.۰ بسته شد:** هیچ فاز باز، هیچ `TODO` باقی‌مانده در دامنهٔ این موج،
و گیت سراسری سبز است.
