# موج ۱۴.۱۱ — نظم و نگهداشت پورتال (CSS بهداشتی + راهنمای UX)

> وضعیت: **کامل شد.** ۳۶ کلاس CSS بازنشسته حذف شد
> (`portal.css` ۵۳٫۹KB → ۵۰٫۸KB)، یک گارد بهداشت CSS اضافه شد که
> برگشتن آن‌ها و رشد دوبارهٔ CSS مرده را می‌گیرد، و راهنمای تجربهٔ کاربری
> پورتال (`docs/PORTAL-UX.md`) نوشته شد.
> **بدون تغییر رفتار/اندپوینت/کلید/مایگریشن.**

## ۱) چرا فقط CSS؟

برنامهٔ اولیهٔ این موج «شکستن فایل‌های بزرگ» بود. با ممیزی معلوم شد:

- `portal.views.js` (~۱۶۰۰ خط) در **۵۰+ بررسی** گاردها به‌صورت متن
  (`SRC.portalViews`) ارجاع داده می‌شود؛ شکستن آن بدون تغییر گاردها یعنی
  شکستن گیت یا گاردِ سست‌شده. ⇒ به موج اختصاصی بعد موکول شد (با نقشهٔ
  دقیق در `docs/PORTAL-UX.md` بخش ۷).
- `portal.css` ترتیب لینک دارد (app/responsive آخر می‌آیند)؛ شکستنش فقط با
  هم‌زمان به‌روزرسانی `portal-css-balance-test` و چند گارد CSS امن است.

در عوض کاری که **مستقیم** ارزش داشت و ریسک نداشت انجام شد: حذف CSS مردهٔ
جای‌مانده از ۱۴.۷/۱۴.۹/۱۴.۱۰ + قفل کردنش با گارد.

## ۲) ممیزی (بر اساس شاهد، نه حدس)

اسکریپت ممیزی، هر کلاس CSS را در همهٔ `Frontend/src/**/*.js` و `*.html`
جست‌وجو می‌کند و **کلاس‌های داینامیک** (`...--${tone}`) را کنار می‌گذارد تا
false-positive ندهد. نتیجه: ۳۴ کلاس مرده در `portal.css` + ۲ کلاس جامانده
در selectorهای ترکیبی = **۳۶ کلاس**.

## ۳) حذف‌شده‌ها

| گروه | کلاس‌ها | جای‌گزین |
|---|---|---|
| ردیف هفته (۱۴.۱۰) | `portal-week-row`, `__main`, `__number`, `__dates`, `__age` | `portal-week-card*` (inline.css) |
| لیست «درخواست‌های من» (۱۴.۷) | `portal-farm__list`, `__filters`, `__chip`, `__chip-count`, `__pager`, `__card*`, `__summary`, `__kv`, `__details`, `__ids*`, `__badge*`, `__note`, `__reject`, `__result`, `__empty`, `__tag`, `__tags` | حذف کامل قابلیت + چیپ‌های ۱۴.۹ |
| چک‌باکس‌های هفتگی (۱۴.۹) | `portal-farm__multi`, `__multi-item` | `portal-chips*` / `portal-chip` |
| عمومی | `portal-btn--small`, `portal-sections` | `portal-action*` / `portal-chip` |

نتیجهٔ اندازه:

```
portal.css: 53,881 → 50,818 bytes  (−3,063)
!important در portal.css: 0
```

## ۴) گارد تازه — `portal-css-hygiene-test.mjs` (۷ بررسی)

1. **۳۴ کلاس بازنشسته** در `portal.css` برنگشته باشند.
2. کلاس‌های زندهٔ پرکاربرد سر جایشان باشند (`portal-card`, `portal-table`,
   `portal-row`, `portal-farm__type`, `portal-farm__group-title`, `portal-acc__sum`).
3. کلاس‌های **داینامیک** (تُن‌ها) حذف نشوند: `portal-acc--l2`,
   `portal-week-badge--{ok,warn,current,muted}`, `portal-action--delete`,
   `portal-form__section--{create,edit}`.
4. **بودجهٔ حجم** هر ۷ فایل CSS و سقف `!important` هر فایل.
5. توازن آکولاد همهٔ فایل‌ها + لینک‌شدن هر فایل در `portal.html`.
6. **CSS مردهٔ تازه** (کلاس بی‌ارجاع، منهای الگوهای `${}`) ⇒ صفر.

اجرا: `npm run test:portal:css-hygiene` و مرحلهٔ تازه در `tools/gate.mjs`.

## ۵) مستند تازه — `docs/PORTAL-UX.md`

نقشهٔ کامل UX پورتال: سلسله‌مراتب داده، پنج مقصد پایین، سه مسیر اصلی
(ویزارد/گله/هفته)، قواعد ثابت UI، جدول «کدام فایل مسئول چه چیزی است» و
فهرست گاردها + کارهای فنی باقی‌مانده با نقشهٔ اجرا.

## ۶) فایل‌ها

| فایل | تغییر |
|---|---|
| `Frontend/src/features/portal/portal.css` | حذف ۳۶ کلاس مرده (۳۴ بلوک + ۲ جامانده) |
| `Frontend/portal-css-hygiene-test.mjs` | **جدید** — ۷ بررسی |
| `Frontend/package.json` · `tools/gate.mjs` | `test:portal:css-hygiene` + مرحلهٔ گیت |
| `Frontend/README.md` | بند «بهداشت CSS پورتال» |
| `docs/PORTAL-UX.md` | **جدید** — راهنمای UX و نقشهٔ فایل‌ها |
| `docs/REVIEW-WAVE-14.11.md` | همین سند |

## ۷) تست

```
npm run test:portal:css-hygiene ✅ 7/7
test:customer-portal / portal-ui / portal-tree / portal-inline / portal-charts ✅
portal-app-shell / portal-menu / portal-weekly-view / test:theme ✅
npm run gate                     → GATE-PASS (71 مرحله)
```
