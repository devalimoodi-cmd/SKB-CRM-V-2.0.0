# بازبینی موج ۱۴.۱۶ — «روند شاخص‌ها» به‌عنوان گزینهٔ مستقل نوبار

## درخواست
> «نمودار روند شاخص‌ها» در «خانه» بود و همان نمودار در «مدیریت هفتگی» هم تکرار
> می‌شد؛ باید یک گزینهٔ مشخص در نوبار شود و تب «گزارش‌ها» در نوار پایین جایش
> را به آن بدهد.

## تغییرها

| فایل | تغییر |
|---|---|
| `Frontend/src/pages/portal.html` | حذف `#portalTrendSection` از پنل داشبورد · حذف `#portalChartSection` از پنل هفتگی · **پنل تازهٔ `data-portal-panel="trend"`** با `#portalTrendControls`/`#portalTrendChart`/`#portalTrendStatus` · آیتم منو `data-portal-menu="trend"` در Drawer · **تب پایین: «گزارش‌ها» ⇒ «روند شاخص‌ها»** (`#/trend`) |
| `Frontend/src/features/portal/portal.menu.js` | منوی مستقل `trend` (route `#/trend`، panel `trend`، contentKey `customer.portal.weeks`) · حذف زیرمنوی `#/weekly/trend` · نقشهٔ قدیمی: `#/weekly/trend → #/trend` |
| `portal.extra.js` | `EXTRA_TABS.trend` + وضعیت `extra.trend` + `loadExtraTab('trend')` · حذف هندلرهای نمودار هفتگی · گوش‌دادن به کنترل‌های تب تازه |
| `portal.extra.dashboard.js` | `loadDashboardTrend`/`renderDashboardTrend` ⇒ **`loadTrendTab`/`renderTrendPanel`** (Chart.js تنبل، fallback: SVG روند → نمودار کلاسیک هفتگی) · حذف فراخوانی روند از `loadDashboardCharts` |
| `portal.service.js` | حذف `renderChart` + importهای نمودار هفتگی (SQL/CSS کوچک‌تر، یک درخواست کمتر) |
| `Backend/config/permissions.js` | کلید منوی `customer.portal.menu.trend` (کلید قدیمی `weekly.trend` برای سازگاری ماند) |
| `Backend/config/portalSchema.js` | پنل `trend` با محتوای `KEYS.WEEKS` |

## نتیجه
- یک نمودار، یک جا: `#/trend`. خانه دیگر نمودار روند ندارد؛ هفتگی هم پاک شد.
- نوار پایین: **خانه · واحدها · جوجه‌ریزی · هفتگی · روند شاخص‌ها** (گزارش‌ها از
  Drawer در دسترس است).
- گاردها به‌روزرسانی شدند: `portal-menu` (۸ منو/۱۳ زیرمنو/۲۱ مسیر/۱۴ پنل)،
  `portal-schema(-guard)`، `portal-tree` (۹ لینک قدیمی)، `portal-ui`,
  `customer-portal` (۲۳۰ کلید)، `portal-charts`/`portal-week-trend`،
  `portal-smoke-chrome` (متدهای `loadTrendTab`/`renderTrendPanel`)،
  `docs/service-surface.json` بازتولید شد.
