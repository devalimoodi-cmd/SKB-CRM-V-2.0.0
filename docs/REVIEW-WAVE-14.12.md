# موج ۱۴.۱۲ — «دریافت این بخش ناموفق بود» هنگام ثبت واحد

> وضعیت: **کامل شد.** فرمِ ثبت هرگز به‌خاطر شکست شبکه/مجوز ناپدید نمی‌شود؛
> گزینه‌ها اول از کشِ مشترک پنل‌ها می‌آیند، در صورت شکست یک **بنر با دکمهٔ
> «تلاش دوباره»** داخل فرم نشان داده می‌شود و دادهٔ قبلی قابل استفاده می‌ماند.
> **بدون تغییر بک‌اند/اندپوینت/کلید/مایگریشن.**

## ۱) علت (چرا پیام می‌آمد)

مسیر باز شدن فرم:

```
کلیک «ثبت واحد تازه» → openRequestForm
   → mountRequestForm(units)                 // فرم باز می‌شد
   → if (!extra.farm.loaded) loadFarmTab()   // ← همین‌جا
       → loadFarm()  →  GET /portal/farm/options
       → catch ⇒ setExtraStatus("farm","error", پیام)
                 ⇒ renderNotice("دریافت این بخش ناموفق بود", …)
```

از موج ۱۴.۷، `loadFarm()` یک **GET تازه** می‌زد (بدون استفاده از کشی که پنل
واحدها از قبل داشت) و هر شکستی (۴۰۳/۵۰۰/شبکه) مستقیم به «وضعیت خطای بخش»
تبدیل می‌شد ⇒ کل ناحیهٔ فرم با پیام عوض می‌شد. پیام واقعی در خط دومِ همان
کادر بود (`errorMessageOf`).

## ۲) اصلاح ساختاری (سه لایه)

| لایه | فایل | تغییر |
|---|---|---|
| تصمیم داده | `portal.farm.options.js` (**جدید، خالص**) | `resolveFarmOptions({ cached, load, force })` → `{ options, error, from }` با `from ∈ cache · network · stale · none`؛ **هرگز throw نمی‌کند** |
| سرویس | `portal.farm.js` | `loadFarm({ force })` از ماژول بالا استفاده می‌کند: کش اولویت دارد، تنها یک بار موفقِ شبکه کشِ مشترک (`unitsCache`) را هم تازه می‌کند؛ خطا فقط در `farm.optionsError` می‌نشیند |
| ترتیب باز شدن | `portal.farm.js` → `openRequestForm` | **اول** فرم با دادهٔ موجود رندر می‌شود، **بعد** گزینه‌ها تازه می‌شوند ⇒ شکست شبکه فرم را ناپدید نمی‌کند |
| نمایش خطا | `portal.farm.renderer.js` + `portal.inline.css` | `renderFarmPanel({ optionsError, optionsStale })` ⇒ بنر داخل فرم با `data-farm-options-error` و دکمهٔ `data-farm-retry` (زرد = دادهٔ کهنه، سرخ = بدون داده) |
| تلاش دوباره | `portal.farm.js` | هندلر موجود `data-farm-retry` حالا `loadFarmTab({ force: true })` صدا می‌زند (قبلاً روی کش می‌نشست و درخواست نمی‌زد) |
| ابطال کش | `portal.farm.js` | پس از هر ثبت موفق `this.unitsCache = null` ⇒ واحد/سالن تازه **بلافاصله** در فهرست پنل دیده می‌شود (باگ خاموش قبلی) |

## ۳) پیام دقیق‌تر

- بنر متن `errorMessageOf(error)` را نشان می‌دهد (همان پیام فارسی سرور) و در
  حالت `stale` با لحن **هشدار** می‌گوید داده‌ها تازه نشدند.
- فرم و همهٔ دکمه‌ها (از جمله «ثبت و ادامه» ویزارد) فعال می‌مانند.

## ۴) تست رانتایم تازه — `portal-farm-boot-test.mjs` (۱۵ بررسی)

این تست چیزی را می‌سنجد که گاردهای متنی نمی‌دیدند:

1. `farmOptionsOf` / `hasFarmOptions` (نرمال‌سازی پاسخ سرور و کش).
2. `resolveFarmOptions`: کش ⇒ بدون درخواست · `force` ⇒ شبکه و تازه‌سازی ·
   شکست با `force` ⇒ `stale` + پیام · شکست بدون کش ⇒ `none` + گزینهٔ خالی ·
   پاسخ خالی ⇒ شکست حساب نمی‌شود.
3. **رندر واقعی ویزارد** در سه مرحله با `renderFarmPanel` (بدون استثنا):
   استپر، فیلد نام واحد، پنهان‌بودن `unit_id`/`hall_name`، چیپ سالن در مرحلهٔ
   گله، پنهان‌بودن `hall_id`، کارت پایان.
4. بنر: `data-farm-options-error` + `data-farm-retry` + فرار HTML + باقی‌ماندن فرم.
5. سیم‌کشی: `resolveFarmOptions`، کش/`force`، ابطال `unitsCache`، ترتیب
   «رندر سپس تازه‌سازی»، و CSS بنر بدون لایهٔ شناور.

```
npm run test:portal:farm-boot   ✅ 15/15
test:customer-portal ✅ · portal-inline ✅ · portal-flow ✅ · portal:weekly ✅
portal:week-view ✅ · portal-menu ✅ · portal:css-hygiene ✅ · test:theme ✅
npm run gate                     → GATE-PASS (72 مرحله)
```

## ۵) اگر باز هم خطا دیدید (عیب‌یابی)

1. تب **Network** → `/api/portal/farm/options`:
   - **403** ⇒ کلید `customer.portal.farm` برای نقش «مشتری» بسته است (پنل
     مدیریت → نقش‌ها). بنر حالا همین پیام را نشان می‌دهد و دکمهٔ تلاش دوباره دارد.
   - **401** ⇒ نشست منقضی؛ خروج/ورود.
   - **500** ⇒ لاگ بک‌اند.
2. اگر فرم باز شد و بنر زرد داشت ⇒ دادهٔ کش نمایش داده می‌شود؛ با رفع مجوز/
   شبکه، «تلاش دوباره» آن را تازه می‌کند.
3. پس از دیپلوی فرانت، یک بار **Ctrl+F5** (ماژول‌های ES کش می‌شوند).

## ۶) فایل‌ها

| فایل | تغییر |
|---|---|
| `Frontend/src/features/portal/portal.farm.options.js` | **جدید** — تصمیم کش/شبکه/کهنه |
| `portal.farm.js` | `loadFarm({force})` · `loadFarmTab({force})` · بنر به‌جای ناپدید شدن · `unitsCache` invalidation · retry با force |
| `portal.farm.renderer.js` | `optionsError`/`optionsStale` + `optionsBanner` |
| `portal.inline.css` | `.portal-farm__banner` (error/warn) |
| `Frontend/portal-farm-boot-test.mjs` | **جدید** — ۱۵ بررسی |
| `customer-portal-guard-test.mjs` | امضای جدید `loadFarm` |
| `package.json` · `tools/gate.mjs` | `test:portal:farm-boot` + مرحلهٔ گیت |
| `docs/PORTAL-UX.md` · `Frontend/README.md` | بخش عیب‌یابی/بند موج |
