# موج ۱۴.۹ — فرم هفتگی گرافیکی + چیپ‌های جست‌وجوشدنی

> وضعیت: **کامل شد.** فرم «ثبت اطلاعات هفتگی» از ۱۶ فیلد پشت‌سرهم به
> **پنج کارت آیکون‌دار** تبدیل شد و پنج گروه شناسه (بیماری/واکسن/دارو/خوراک)
> از چک‌باکس‌های ساده به **چیپ با جست‌وجوی زنده، شمارنده و «همه/هیچ»** رفتند.
> **بدون کلید/اعتبارسنجی/اندپوینت تازه و بدون تغییر بک‌اند.**

## ۱) بخش‌بندی فرم (فقط نمایش)

| بخش | آیکون | فیلدها |
|---|---|---|
| زمان‌بندی هفته | `fa-calendar-days` | شمارهٔ هفته · شروع · پایان · سن گله (همه خواندنی از خط زمانی) |
| تلفات و وزن | `fa-scale-balanced` | تلفات هفته · وزن هفته |
| خوراک و آب | `fa-wheat-awn` | دان روزانه ↔ هفتگی · ساعت خاموشی |
| سلامت | `fa-notes-medical` | بیماری‌ها · واکسن‌ها · داروها · نوع خوراک (چیپ) |
| توضیح هفته | `fa-comment-dots` | توضیحات |

- `section` روی هر فیلد در `portal.farm.rules.js` (همان `WEEKLY_FIELDS`).
- `farmSectionsOf(fields)` گروه‌بندی **پیوسته** می‌کند و ترتیب spec را حفظ
  می‌کند؛ فیلدهای بدون section (انتخاب دوره، یادداشت کارشناس) مثل قبل
  بی‌قاب و در جای خودشان می‌آیند ⇒ **هیچ فرم دیگری تغییر نمی‌کند**.
- شبکهٔ دوستونی فقط از ۵۶۰px به بالا؛ موبایل تک‌ستونی و فیلدهای wide
  تمام‌عرض می‌مانند.

## ۲) چیپ‌های انتخاب چندگانه (`portal.chips.js` — جدید)

```
[۲ انتخاب]                       [✓ همه] [⌫ هیچ]
[🔍 جست‌وجوی بیماری‌ها…]
(برونشیت ✓) (نیوکاسل) (گامبرو) …
```
- **قرارداد خواندن فرم عوض نشد:** ریشه `data-farm-multi="<key>"` و هر گزینه
  `input[data-farm-multi-value]` است؛ `readFarmMulti` همان کوئری قبلی را
  می‌زند ⇒ payload/اعتبارسنجی سرور دست‌نخورده.
- جست‌وجو با `data-chip-search` (فیلتر زندهٔ نام‌ها + پیام «موردی پیدا نشد»).
- «همه/هیچ» فقط روی چیپ‌های **قابل‌مشاهده** (نتیجهٔ جست‌وجو) اثر می‌گذارد.
- شمارندهٔ انتخاب با ارقام فارسی (`chipCountLabel`).
- نام‌ها از DB می‌آیند ⇒ همه با `escapeHtml`.

## ۳) فایل‌ها

| فایل | تغییر |
|---|---|
| `Frontend/src/features/portal/portal.chips.js` | **جدید** — `renderChipPicker` + `chipCountLabel` |
| `…/portal.farm.rules.js` | `FARM_FIELD_SECTIONS` · `farmSectionsOf` · `section`/`chips` روی فیلدهای هفته |
| `…/portal.farm.renderer.js` | `multiBox` ⇒ چیپ‌ها · گروه‌بندی `formFields` در `fieldset` + legend آیکون‌دار |
| `…/portal.farm.js` | `chipPickerOf` · `refreshChipPicker` · `filterChipPicker` · `setAllChips` + سه شنونده |
| `…/portal.inline.css` | `.portal-form__section`/`__legend`/`__grid` · `.portal-chips*` · `.portal-chip` |
| `Frontend/portal-weekly-form-test.mjs` | **جدید** — ۱۲ بررسی |
| `Frontend/customer-portal-guard-test.mjs` | بررسی ۱۳.۱۵ به «چیپ + جست‌وجو» به‌روز شد |
| `package.json` · `tools/gate.mjs` | `test:portal:weekly` + مرحلهٔ گیت |

## ۴) گارد (۱۲ بررسی)

بخش‌ها و ترتیب آن‌ها · متادیتای پنج بخش · گروه‌بندی پیوسته و رفتار `default` ·
۱۵ کلید payload بدون تغییر (پنج آرایه سر جای خود) · قرارداد `data-farm-multi` ·
وجود جست‌وجو/همه/هیچ/شمارنده/حالت خالی · فرار HTML (`<script>` ⇒ `&lt;script&gt;`) ·
`chipCountLabel` (۰ ⇒ «بدون انتخاب»، ۳ ⇒ «۳ انتخاب») · سیم‌کشی رندر و سرویس ·
CSS بدون `position:fixed`/`overflow:hidden` و با `overflow-y:auto` روی شبکه ·
**بدون تغییر بک‌اند**.

```
npm run test:portal:weekly   ✅ 12/12
test:customer-portal / portal-inline / portal-tree / portal-flow ✅
npm run gate                 → GATE-PASS (69 مرحله)
```

## گام بعدی (۱۴.۱۰)
نمای هفتگی موبایل: حذف آکاردئون تو در توی «گله ← سالن»، انتخاب سالن با چیپ، و
**نمایش اطلاعات ثبت‌شدهٔ هر هفته** (با `GET /portal/farm/weeklies/:id` که از قبل
وجود دارد) در یک کارت بازشو.
