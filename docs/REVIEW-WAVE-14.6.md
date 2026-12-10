# موج ۱۴.۶ — ویرایش/حذف «گله» و «دوره» در پنل تعریف گله

> وضعیت: **کامل شد.** مشتری حالا می‌تواند از داخل پنل «تعریف گله»
> هر دوره را ویرایش/حذف/فعال/غیرفعال کند و هر **گله** را (به‌معنی گروه
> همهٔ دوره‌های یک واحد) ویرایش یا با همهٔ سوابقش حذف کند.
> دو نوع درخواست تازه: `flock_update` و `flock_delete` (۱۹ → **۲۱ نوع**).
> **بدون مایگریشن.**

## چرا؟

| مشکل قبلی | پیامد |
|---|---|
| `placementWrite.deleteFlockGroup` هفته‌ها، پایان دوره، آزمون کشتار و نشان‌ها را حذف نمی‌کرد | حذف گله با خطای قید FK می‌شکست (یا سوابق یتیم می‌ماند) |
| پنل «تعریف گله» فقط «جزئیات و هفته‌ها» داشت | مشتری برای هر اصلاح باید به کارشناس زنگ می‌زد |
| دکمهٔ حذف/ویرایش فقط در پنل «واحدها» بود | گله (که واحد ندارد) راهی برای اصلاح شماره/تاریخ نداشت |

## قواعد تازه (سرور)

- **مالکیت:** `Flock.customer_id = کاربر` با `lock: UPDATE` روی همان
  تراکنش؛ `unit_id`/`customer_id` هرگز از payload خوانده نمی‌شود.
- **`flock_update`:** شمارهٔ گله (یکتا در «مشتری + واحد»)، توضیح، و
  تاریخ جوجه‌ریزی **فقط وقتی هیچ هفته‌ای ثبت نشده** (`flock_has_weeks`).
  شماره/تاریخ روی همهٔ `chick_placements` همان گله هم‌گام می‌شود تا برچسب
  هفته‌ها و تقویم (`flockTimeline`) هم‌خوان بماند.
- **`flock_delete`:** حذف اتمیک کل گروه با ترتیب فرزند → والد:
  `weekly_{diseases,vaccines,medicines,feeds,suggestions}` →
  `weekly_management` → `flock_completion_halls` → `flock_completions` →
  `crop_tests` → `bookmarks(flock_id)` → `chick_placements` → `flocks`.
- هر دو نوع در `DIRECT_TYPES` هستند (بی‌درنگ، بدون صف تأیید) و در لاگ
  درخواست‌ها با کلید طبیعی `flock_id` تکرارگیری می‌شوند.

## فایل‌ها

| فایل | تغییر |
|---|---|
| `Backend/services/farm/flockWrite.js` | **جدید** — `deleteFlockGroup` (cascade امن) + `updateFlockGroup` + کمکی‌های `placementIdsOf`/`weeksCountOf` |
| `Backend/services/portalRequestRules.js` | دو نوع تازه، گروه `placement`، فهرست سفید/عددی/تاریخی، اعتبارسنج‌ها، پیام‌های `flock_number_taken`/`flock_has_weeks` |
| `Backend/services/portalRequestService.js` | `requireOwnedFlock` + `applyFlockUpdate`/`applyFlockDelete`، کلید تکرار، `notes` در `options.flocks` |
| `Frontend/src/features/portal/portal.farm.rules.js` | دو نوع + `FARM_FORM_SPEC` + `flockSelect()` (`filter:"all"`) + عضویت در گروه «دوره» |
| `Frontend/src/features/portal/portal.farm.renderer.js` | پشتیبانی `filter:"all"` در فیلد `flock` (گله‌های پایان‌یافته هم قابل انتخاب) + راهنمای حذف گله |
| `Frontend/src/features/portal/portal.views.js` | چهار اکشن روی ردیف دوره، دو اکشن روی سرآکاردئون گله (`flockGroupActions`)، خواندن `data-farm-flock`، گیت `unitsCanWrite()` |
| `Frontend/src/features/portal/portal.farm.js` | پیش‌پرکردن فرم گله از `options.flocks` + `flock_update` در `CHANGE_TYPES` |
| `Backend/portal-request-test.mjs` / `portal-wave-14-2-test.mjs` | ۱۹ → ۲۱ نوع، فهرست حذفی، هدف `flock_id` |
| `Frontend/customer-portal-guard-test.mjs` / `portal-tree-test.mjs` | شمارش ۲۱ نوع + گاردهای تازهٔ ۱۴.۶ |

## تجربهٔ کاربری

```
تعریف گله ▸ گله ۱۲ — ۱۴۰۵/۰۳/۰۲        [ویرایش گله] [حذف گله]
   ├ دورهٔ ۱۴۰۵/۰۳/۰۲  ← [جزئیات و هفته‌ها] [ویرایش] [پایان دوره] [حذف]
   └ دورهٔ ۱۴۰۴/۱۱/۱۰  ← [جزئیات و هفته‌ها] [ویرایش] [فعال‌سازی] [حذف]
```

- روی «ویرایش گله» فرم با مقادیر فعلی پر می‌شود و فقط فیلدهای تغییرکرده
  ارسال می‌شوند (`nothing_to_change` سمت کلاینت و سرور).
- «حذف گله» هشدار قرمز اختصاصی دارد و بازگشت‌ناپذیر است.
- تا ۱۰ هفتهٔ گله همان سقف موج ۱۴.۳ است؛ تغییری نکرد.

## تست‌ها
```
Backend/portal-request-test          ✅ (۲۱ نوع، فهرست حذفی، applier/کلید تکرار)
Backend/portal-wave-14-2-test        ✅ (DIRECT_TYPES = ۲۱)
Backend/portal-schema-test           ✅ (۳۰ اندپوینت بدون تغییر)
Frontend/customer-portal-guard-test  ✅ (۲۱ نوع کلاینت = سرور + گارد ۱۴.۶)
Frontend/portal-tree / portal-inline / portal-menu / portal-charts ✅
Frontend/portal-weekplan-limit / portal-week-trend / portal-css   ✅
npm run gate → GATE-PASS
```

## نکتهٔ مهاجرت
**بدون مایگریشن.** `flock_update`/`flock_delete` فقط از دو نوع موجود
استفاده می‌کنند و `auto_applied` از موج ۱۴.۲ آماده است. اگر رکورد
`pending` قدیمی از این دو نوع وجود نداشته باشد (که ندارد) هیچ داده‌ای
نیاز به backfill ندارد.
