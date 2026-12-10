# موج ۱۴.۲ — «ثبت بی‌درنگ + لاگ کارشناس» و تقویم گله

> وضعیت: **کامل شد.** این موج مدل «درخواست مشتری ⇒ تأیید کارشناس» را
> بازنشسته می‌کند: هر ۱۹ نوع نوشتن پورتال **بی‌درنگ** اعمال می‌شوند و
> کارشناس/مدیر فقط «لاگ ثبت مشتریان» را می‌بیند. هم‌زمان تقویم گله
> (پایان‌یافته / آلارم ۱۰ هفته)، سن خودکار هفته، دان دوسویه و
> نام‌گذاری خودکار سالن اصلاح شد.

| فاز | موضوع | وضعیت |
|---|---|---|
| ۱ | ثبت بی‌درنگ در همان تراکنش (بدون صف) | ✅ |
| ۲ | ستون `auto_applied` + مایگریشن | ✅ |
| ۳ | «لاگ ثبت مشتریان» (مسیر + کلید مجوز + پنل) | ✅ |
| ۴ | تقویم گله: پایان‌یافته، سن، آلارم ۱۰ هفته | ✅ |
| ۵ | فرم هفته: سن یک‌فرمولی + دان دوسویه | ✅ |
| ۶ | سالن: نام/شمارهٔ خودکار و بسته + رفع باگ انتخاب | ✅ |
| ۷ | تست‌ها/گاردها/مستندات | ✅ |

---

## ۱) تصمیم‌ها (D1–D5)

### D1 — «بی‌درنگ» در همان مسیر اعمال قبلی
به‌جای ساختن مسیر نوشتن دوم، `createRequest` برای انواع بی‌درنگ یک
تراکنش باز می‌کند و **همان** `applyRequest` را صدا می‌زند:

```
POST /api/portal/farm/requests
  → sanitizePayload + validatePayload        (بدون تغییر)
  → trx: ردیف portal_requests + applyRequest + approvalPatch(autoApplied)
  → { request, applied: true, summary }
```

**چرا؟** مالکیت/اعتبارسنجی/قیدهای یکتایی/سقف‌ها همه از یک جا می‌آیند؛
اگر مسیر دوم ساخته می‌شد، دو نسخه قاعده داشتیم.

### D2 — `auto_applied` به‌جای وضعیت پنجم
`status` همان چهار مقدار قبلی است (`pending/approved/rejected/cancelled`)
و ستون تازهٔ `auto_applied` می‌گوید «بی‌درنگ اعمال شد». با این کار
شمارنده‌ها/فیلترها/گاردها نمی‌شکنند و `reviewed_by = NULL` هم دیگر
با «تأیید دستیِ کارشناسِ حذف‌شده» قاطی نمی‌شود.

### D3 — صف قدیمی می‌ماند، لاگ اضافه می‌شود
ردیف‌های `pending` قبل از این موج با همان `approve/reject` تعیین تکلیف
می‌شوند. برای ثبت‌های تازه، مسیر `GET /api/portal-requests/logs` با
کلید مجوز مستقل `portal.requests.logs` اضافه شد (پیش‌فرض: مدیران؛
برای هر کارشناس به‌صورت per-user قابل دادن است).

### D4 — تقویم گله، یک منبع
`services/farm/flockTimeline.js` تنها منبع «بسته؟ / سن / سقف هفته /
آلارم» است و `optionsFor` آن را برای هر گله و دوره برمی‌گرداند. کلاینت
هیچ فرمول موازی ندارد.

- «بسته» = `status ∈ {completed, cancelled}` یا `ended_at` یا وجود
  `flock_completions` یا نبودِ هیچ جوجه‌ریزی فعال.
- «سقف ساخت هفته» = `ended_at → completion_date → slaughter_end →
  slaughter_date → آخرین هفتهٔ ثبت‌شده → امروز`.
- آلارم ۱۰ هفته: `!is_ended && age_days > 70`.

### D5 — یک فرمول سن + دان دوسویه
سن هفته = `daysBetween(placement_date, week_end) + 1` (همان
`weekScheduleFor` سرور) و کلاینت هم همان را نشان می‌دهد. برای دان،
پر کردن یکی از دو فیلد، دیگری را می‌سازد (×۷ / ÷۷) و قفل می‌کند؛

---

## ۲) تغییرات کلیدی

| فایل | تغییر |
|---|---|
| `Backend/migrations/20261115000000-add-auto-applied-to-portal-requests.js` | تازه — ستون `auto_applied` (idempotent) |
| `Backend/models/PortalRequest.js` | فیلد `auto_applied` |
| `Backend/services/portalRequestRules.js` | `DIRECT_TYPES` (۱۹ نوع) · `isDirectType` · `approvalPatch({autoApplied})` · `auto_applied` در نمای خروجی · حذف `hall_name/hall_number` از فهرست سفید |
| `Backend/services/portalRequestService.js` | ثبت بی‌درنگ در تراکنش · `mergePayloadPatch` · `applyHallCreate` نام/شمارهٔ سرور · `applyWeeklyCreate` ثبت تقویم در سابقه · `optionsFor` (تقویم/پیش‌نمایش سالن/خلاصهٔ گله) · `listLogs` + `batchContextFor` |
| `Backend/services/farm/flockTimeline.js` | تازه — تقویم گله (خالص و تست‌پذیر) |
| `Backend/services/farm/weeklyWrite.js` | `normalizeFeedPair` + مشتق‌سازی در `createWeekly`/`updateWeekly` |
| `Backend/services/farm/unitWrite.js` | `hallLetter` (A..Z, AA..) برای ۹۹ سالن |
| `Backend/controllers/portalFarmController.js` | پاسخ `{ applied, summary }` |
| `Backend/controllers/portalRequestAdminController.js` | `listLogs` |
| `Backend/routes/portalRequestRoutes.js` | `GET /logs` (قبل از `/:id`) |
| `Backend/config/permissions.js` | کلید `portal.requests.logs` (پیش‌فرض مدیران) |
| `Frontend/src/features/portal/portal.farm.rules.js` | سالن: نام/شماره `static` + `payload:false` · دان: `feedPair` |
| `Frontend/src/features/portal/portal.farm.renderer.js` | `groupedOptions({ selected })` (رفع باگ) · برچسب چهار نشانگر سالن · متن‌های ثبت بی‌درنگ · بج «ثبت‌شده (خودکار)» |
| `Frontend/src/features/portal/portal.farm.js` | `syncFarmFeedPair` · پیش‌نمایش سالن · `refreshFarmPanels` · پیام موفقیت از پاسخ سرور |
| `Frontend/src/features/portal/portal.farm.weeks.js` | `weekPlanFor` = آینهٔ `weekScheduleFor` |
| `Frontend/src/features/portal/portal.weekplan.js` | گلهٔ بسته (بج/برش/بدون دکمه) · آلارم ۱۰ هفته · ترتیب باز اول |
| `Frontend/src/features/portal/portal.views.farm.parts.js` | `hallDetailChips` · `unitFlockChips` |
| `Frontend/src/features/portal/portal.views.js` | بج بخش‌های ثبت‌شدهٔ سالن + چیپ گله‌های واحد |
| `Frontend/src/features/portal-requests/portal-requests.logs.js` | تازه — رندر/مدیر لاگ (فقط خواندن) |
| `Frontend/src/features/portal-requests/portal-requests.api.js` · `core/constants/api.const.js` | `logs()` + `PORTAL_REQUESTS.LOGS` |
| `Frontend/src/pages/admin-panel.html` · `admin-panel.service.js` | کارت «لاگ ثبت مشتریان» + راه‌اندازی |

---

## ۳) باگ تأییدشده‌ای که رفع شد

«در فرم اطلاعات سالن، سالن انتخاب نمی‌شود»:
`groupedOptions` پارامتر `selected` نداشت و هر تغییر، فرم را دوباره
رندر می‌کرد ⇒ `<select>` به «— انتخاب کنید —» برمی‌گشت و
`readFarmInputs()` خالی می‌خواند. حالا `selected` رندر می‌شود و
برچسب هر سالن وضعیت چهار بخش و «در حال پرورش» را نشان می‌دهد.

---

## ۴) تست‌ها

| فایل | پوشش |
|---|---|
| `Backend/portal-wave-14-2-test.mjs` | ۲۶ بررسی: ۱۹ نوع بی‌درنگ · `auto_applied` · اعتبارسنجی سالن · تقویم گله (۶ حالت) · دان ×۷/÷۷ · نگهبان مسیر/کلید/مایگریشن |
| `Frontend/portal-wave-14-2-test.mjs` | ۱۸ بررسی: فرمول سن · سالن `static` · `feedPair` · `selected` · گلهٔ بسته/آلارم · ماژول لاگ فقط‌خواندنی |
| `Backend/portal-request-test.mjs` | ۸۳/۸۳ (به‌روزرسانی: حذف نام/شمارهٔ سالن از payload) |
| `Frontend/customer-portal-guard-test.mjs` | شمارش کلیدها ۲۲۸ ⇒ ۲۲۹ · متادیتا ۷۲ ⇒ ۷۰ کلید · سن هفته ۱۵ ⇒ ۲۱ |
| `Frontend/portal-menu-guard-test.mjs` | شمارش کاتالوگ ۲۲۹ / ۱۹ |

اجرا:
```
cd Backend  && node portal-wave-14-2-test.mjs
cd Frontend && npm run test:portal:wave142
```

---

## ۵) اجرا روی سرور

```
cd Backend && npm run db:migrate && npm run db:verify
```

⚠️ بدون این مایگریشن، ثبت‌های تازه خطا می‌دهند (ستون `auto_applied`
در مدل هست ولی در جدول نیست). ردیف‌های قبلی با مقدار پیش‌فرض `false`
بی‌تغییر می‌مانند.

سرور هم مستقل مشتق می‌کند (`weeklyWrite.normalizeFeedPair`).
