# بازبینی موج ۱۴.۲۰ — «مدیریت هفتگی» کاشی‌محور: گله ← سالن ← هفته‌ها

## درخواست
> «توی گزینهٔ هفتگی نوبار، گله‌ها را کاشی ببینم؛ با ضربه وارد شوم، سالن‌ها را هم
> کاشی ببینم و بعد هفته‌های هر سالن؛ کلید برگشت ایکون‌دار هم داشته باشد.»

## تغییرها

| فایل | تغییر |
|---|---|
| `Frontend/src/features/portal/portal.weekplan.js` | `renderWeekPlan(data, { canWrite, drill })` سه‌سطحی شد: **سطح ۱** کاشی گله‌ها (`data-week-drill-flock`) · **سطح ۲** کاشی سالن‌ها (`data-week-drill-hall`) · **سطح ۳** کارت‌های هفته. `drillBack` (آیکون + aria) و `drillCrumbs` (مسیر) اضافه شد. انتخاب‌گر `<select>` و آکاردئون/چیپ قدیمی حذف شدند |
| `Frontend/src/features/portal/portal.views.js` | `this.weekDrill = { flockKey, placementId }` در `initViews` · هندلر کلیک روی `#portalWeeksList`: کاشی گله/سالن و **برگشت یک‌پله‌ای** (هفته‌ها → سالن‌ها → گله‌ها) با `renderSection("weeks")` |
| `Frontend/src/features/portal/portal.service.js` | `renderSection("weeks")` مقدار `drill: this.weekDrill` را به رندرر می‌دهد |
| `Frontend/src/features/portal/portal.tiles.css` | **فایل تازه**: `.portal-tile-grid`, `.portal-tile`, `__icon/__title/__meta/__badges/__note/__cta`, `__back` (۴۴px)، `__crumbs`؛ فوکوس‌رینگ، دارک/لایت، `prefers-reduced-motion` |
| `Frontend/src/pages/portal.html` | لینک `portal.tiles.css` (قبل از لایهٔ ریسپانسیو) |
| `Frontend/src/features/portal/portal.css` | حذف قواعد مردهٔ `portal-week-plan__toolbar/__filter` و `portal-week-group` (بازبینی بهداشت CSS) |
| تست‌ها | `portal-weekly-view-test` بازنویسی برای سه سطح + CSS کاشی · `portal-css-hygiene-test` بودجهٔ `portal.tiles.css` |

## رفتار
1. ورود به «مدیریت هفتگی» ⇒ **کاشی گله‌ها** (شماره، تاریخ جوجه‌ریزی، تعداد سالن، «x از y هفته»، بَج فعال/پایان‌یافته/بیش از ۱۰ هفته).
2. ضربه روی کاشی گله ⇒ **کاشی سالن‌های همان گله** + دکمهٔ «بازگشت به همهٔ گله‌ها».
3. ضربه روی کاشی سالن ⇒ **هفته‌های همان سالن** با همان کارت‌های قبلی (نمایش/ثبت/ویرایش) + «بازگشت به سالن‌های گلهٔ N».
4. مسیر (breadcrumb) در هر سطح دیده می‌شود؛ هیچ درخواست شبکه‌ای تازه‌ای اضافه نشد (همان دادهٔ `GET /portal/weeks?all=1` + options).

گیت: **GATE-PASS (۷۴/۷۴)**.
