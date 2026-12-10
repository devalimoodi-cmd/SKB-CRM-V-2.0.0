# موج ۱۴.۳ — سقف هفته‌های گله + نمودار وزن به‌تفکیک گله

> وضعیت: **کامل شد.** دو شکایت پایدار از پورتال مشتری رفع شد:
> (۱) گله‌های تمام‌شده/قدیمی دیگر تا «امروز» هفته نمی‌سازند و سقف
> نمایش ۱۰ هفته است؛ (۲) «روند وزن هفتگی» یک نمودار تک‌کارتی است که
> برای **هر گله یک خط جدا** می‌کشد، پیش‌فرض روی **آخرین گله** و
> هفته‌به‌هفته.

| فاز | موضوع | وضعیت |
|---|---|---|
| ۱ | `real_end_on` / `max_weeks` در تقویم سرور | ✅ |
| ۲ | تشخیص پایان دورهٔ دادهٔ قدیمی با `hall_id` | ✅ |
| ۳ | کش `flocks` در کلاینت (ریشهٔ «هفته تا امروز») | ✅ |
| ۴ | سقف ۱۰ هفته در `buildWeekPlan` + گلهٔ بستهٔ بی‌تاریخ | ✅ |
| ۵ | ادغام دو نمودار در یک کارت (موتور trend) | ✅ |
| ۶ | fallback SVG چندخطی (بدون Chart.js) | ✅ |
| ۷ | تست‌ها/گاردها/مستندات | ✅ |

---

## ۱) ریشه‌ها (چرا هفته‌ها تا امروز ساخته می‌شدند؟)

| # | ریشه | شاهد |
|---|---|---|
| R1 | `farmOptionsCached()` فیلد `flocks` را کش نمی‌کرد ⇒ خط زمانی هیچ‌وقت `status/ended_at` گله را نمی‌دید | `portal.views.js` (پیش از این موج) |
| R2 | زنجیرهٔ «تاریخ پایان» در سرور به **امروز** می‌رسید؛ پس گلهٔ بستهٔ بی‌تاریخ، «پایان = امروز» می‌گرفت | `flockTimeline.js` (`ended_on` از `todayIso`) |
| R3 | هیچ سقفی روی تعداد هفته نبود: `weekCount = ceil(age/7)` | `portal.farm.weeks.js` |
| R4 | پایان دورهٔ دادهٔ قدیمی (`flock_id = NULL`) با `FlockCompletion` تطبیق داده نمی‌شد | `buildFlockTimelines` |

## ۲) تصمیم‌ها

### D1 — تفکیک «پایان واقعی» از «سقف محافظه‌کارانه»
- `real_end_on` فقط از `ended_at` / `completion_date` / `slaughter_end_date` /
  `slaughter_date` می‌آید و در نبودشان **null** می‌ماند.
- `cap_date` همان سقف مؤثر است (real_end → آخرین هفتهٔ ثبت‌شده → امروز).
- کلاینت: گلهٔ بسته با `real_end_on` ⇒ تا همان تاریخ؛ بدون آن ⇒ فقط
  هفته‌های ثبت‌شده؛ بی‌سابقه ⇒ **هیچ ردیفی**.

### D2 — سقف ۱۰ هفته، بدون پنهان‌کردن داده
`PORTAL_MAX_WEEKS = 10` (سرور) و `PORTAL_MAX_WEEKS = 10` (کلاینت) و
`max_weeks` در `options.flock_limits`:

```js
allowed  = max(maxWeeks, lastRecordedWeek);   // هفتهٔ ثبت‌شده هرگز پنهان نمی‌شود
weekCount = min(ceil(ageDays / 7), allowed);  // ردیف خالی بیشتر از سقف ساخته نمی‌شود
```

### D3 — یک نمودار، یک موتور
نمودار «روند وزن هفتگی» از `portal.trend.js` استفاده می‌کند:
یک سری برای هر گله، محور x هفته‌به‌هفته، **پیش‌فرض = آخرین گله**
(`selectedTrendKeys` → اولین گلهٔ مرتب‌شده بر اساس `placement_date` نزولی)،
تجمیع چند سالن یک گله با وزنِ «جوجهٔ زنده»، انتخاب شاخص/گله/بازه از همان
کارت. کارت دوم (`portalWeekTrendSection`) و سازنده‌های تک‌خطی
(`weeklyWeightSpec`/`renderWeeklyLiveChart`/`mountWeeklyLiveChart`) حذف شدند.

### D4 — fallback واقعی
`renderTrendLiveChart` بدون `Chart.js` رشتهٔ خالی می‌دهد و
`renderTrendFallback` همان spec را به **SVG چندخطی** (یک polyline برای هر
گله + راهنمای رنگ) تبدیل می‌کند؛ پیش از این پوستهٔ canvas خالی ساخته

---

## ۳) تغییرات فایل‌ها

| فایل | تغییر |
|---|---|
| `Backend/services/farm/flockTimeline.js` | `PORTAL_MAX_WEEKS = 10` · تفکیک `real_end_on` از `cap_date` · `max_weeks` در خروجی · تشخیص پایان دوره با `hall_id` |
| `Backend/services/portalRequestService.js` | `hall_id` در کوئری پایان دوره + `flock_limits: { max_weeks }` در options |
| `Frontend/src/features/portal/portal.views.js` | `farmOptionsCached()` ⇒ کش `flocks` + `flockLimits` |
| `Frontend/src/features/portal/portal.farm.weeks.js` | `PORTAL_MAX_WEEKS` · پارامترهای `isEnded/endedOnReal/maxWeeks` · سقف ردیف خالی · گلهٔ بستهٔ بی‌تاریخ |
| `Frontend/src/features/portal/portal.weekplan.js` | پاس‌دادن `realEndOn`/`maxWeeks` · متن راهنمای سقف |
| `Frontend/src/features/portal/portal.service.js` | `renderChart` از موتور trend (کنترل‌ها در `#portalChartControls`) · حذف فراخوانی کارت دوم |
| `Frontend/src/features/portal/portal.trend.js` | `renderTrendFallback` (SVG چندخطی) · گارد `hasChartJs` در `renderTrendLiveChart` |
| `Frontend/src/features/portal/portal.charts.js` | حذف `weeklyWeightSpec` / `renderWeeklyLiveChart` / `mountWeeklyLiveChart` |
| `Frontend/src/features/portal/portal.extra.dashboard.js` | حذف `loadWeekTrend` / `renderWeekTrend` |
| `Frontend/src/features/portal/portal.extra.js` | کنترل‌های کارت واحد ⇒ `renderChart(items)` |
| `Frontend/src/features/portal/portal.menu.js` | لنگر زیرمنوی «نمودار روند» ⇒ `portalChartSection` |
| `Frontend/src/pages/portal.html` | حذف `#portalWeekTrendSection` · افزودن `#portalChartControls` |

## ۴) تست‌ها

| فایل | پوشش |
|---|---|
| `Frontend/portal-weekplan-limit-test.mjs` | **۹ بررسی** — سقف ۱۰ · هفتهٔ ثبت‌شدهٔ ۱۲ پنهان نمی‌شود · گلهٔ بسته با/بدون پایان واقعی · سازگاری `endDate` |
| `Frontend/portal-week-trend-test.mjs` | **۹ بررسی** — پیش‌فرض آخرین گله · محور هفته‌به‌هفته · دو سری مستقل · تجمیع دو سالن · SVG fallback · سیم‌کشی HTML/سرویس |
| `Backend/portal-wave-14-2-test.mjs` | ۲۹/۲۹ — سه بررسی تازه: `real_end_on=null` برای گلهٔ بستهٔ بی‌تاریخ · `max_weeks` · fallback `hall_id` |
| `Frontend/portal-charts-test.mjs` | بازنویسی بخش نمودار هفته روی موتور trend (fixture محلی جای `weeklyWeightSpec`) |
| `Frontend/customer-portal-guard-test.mjs` · `portal-ui-test.mjs` | به‌روزرسانی برای حذف سازنده‌های تک‌خطی |

```
cd Frontend && npm run gate      → GATE-PASS (65/65)
```

## ۵) بدون مایگریشن
فقط محاسبه/نمایش تغییر کرده است؛ هیچ ستون یا جدول تازه‌ای لازم نیست و
دادهٔ ثبت‌شدهٔ قبلی دست‌نخورده می‌ماند.

## ۶) نتیجهٔ کاربری

| قبل | بعد |
|---|---|
| گلهٔ ۲۰ هفته‌ای ⇒ ۲۰ ردیف هفته | حداکثر ۱۰ ردیف؛ هفتهٔ ثبت‌شده همیشه دیده می‌شود |
| گلهٔ تمام‌شدهٔ بی‌تاریخ ⇒ هفته تا امروز | فقط هفته‌های ثبت‌شده |
| «روند وزن هفتگی» یک خط ترکیبی از همهٔ گله‌ها | یک خط برای هر گله، پیش‌فرض آخرین گله، هفته‌به‌هفته |
| دو کارت نمودار با تیتر یکسان | یک کارت با کنترل شاخص/گله/بازه |

می‌شد و نمودار «نامرئی» بود.
