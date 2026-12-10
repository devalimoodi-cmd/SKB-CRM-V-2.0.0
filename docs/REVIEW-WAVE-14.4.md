# موج ۱۴.۴ — حذف فیلد «نام واحد را برای تأیید بنویسید»

> وضعیت: **کامل شد.** در فرم حذف واحد (پورتال مشتری) فیلد بازتایپ نام
> (`confirm_name`) از فرم، اعتبارسنجی کلاینت و گارد سرور حذف شد. حذف
> واحد فقط با **انتخاب واحد** و **تأیید دوم UI** (بنر قرمز + دکمهٔ
> «بله، ثبت کن») انجام می‌شود.

## چرا؟
- کاربر باید نام واحد را عیناً تایپ می‌کرد؛ در عمل فقط اصطکاک بود و
  جلوی اشتباه را نمی‌گرفت (کاربر همان نام را از فهرست کپی می‌کرد).
- محافظ واقعی، «تأیید دوم» است؛ آن هم دست‌نخورده باقی ماند.

## لایه‌هایی که هم‌زمان تغییر کردند

| لایه | فایل | تغییر |
|---|---|---|
| فرم | `Frontend/src/features/portal/portal.farm.rules.js` | `unit_delete: [unitSelect(), noteField()]` |
| راهنما/پیش‌پر | `Frontend/src/features/portal/portal.farm.js` | پیام هشدار به‌جای «همان نام را بنویسید» |
| اعتبارسنجی کلاینت | همان فایل (`farmFormError`) | حذف گام «تطابق نام» |
| فهرست سفید سرور | `Backend/services/portalRequestRules.js` | `unit_delete: ["unit_id", "note"]` + حذف از `TEXT_LIMITS`/`NON_CHANGE_KEYS` |
| اعتبارسنج سرور | همان فایل | `validateUnitDeletePayload` فقط `unit_id` |
| اعمال سرور | `Backend/services/portalRequestService.js` | حذف مقایسهٔ نام؛ فقط `requireOwnedUnit` + `unitWrite.deleteUnit` |
| پیام‌ها | `Backend/services/portalRequestRules.js` | حذف `confirm_name_required` / `confirm_name_mismatch` |

## چه چیزی حفظ شد
- `requireOwnedUnit` (مالکیت + `SELECT … FOR UPDATE` داخل تراکنش)
- `DESTRUCTIVE_TYPES` + بنر قرمز `portal-farm__danger` + پنل تأیید دوم
- `portalWriteLimiter` و همهٔ قواعد اعتبارسنجی دیگر
- ردیف‌های `pending` قدیمی که `confirm_name` در payload دارند بدون مشکل
  تأیید می‌شوند (کلید اضافه در `sanitizePayload` حذف می‌شود).

## تست‌ها

| فایل | تغییر |
|---|---|
| `Backend/portal-request-test.mjs` | «حذف واحد فقط با `unit_id` معتبر است» (و `confirm_name` ذخیره نمی‌شود) |
| `Frontend/portal-wave-14-2-test.mjs` | ۳ بررسی تازه: فرم فقط `unit_id,note` · `farmPayload` نام را دور می‌ریزد · سرور وابسته به `confirm_name` نیست |
| `Frontend/customer-portal-guard-test.mjs` | دو بررسی از «بازتایپ نام» به «بدون بازتایپ + تأیید دوم» تغییر کرد · اتحاد کلیدهای payload ۷۰ ⇒ ۶۹ |

```
cd Frontend && npm run gate   → GATE-PASS
```

## بدون مایگریشن
هیچ ستون/جدولی عوض نشد؛ فقط اعتبارسنجی و فرم.
