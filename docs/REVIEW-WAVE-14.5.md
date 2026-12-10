# موج ۱۴.۵ — ترتیب و عنوان‌های سری «جوجه‌ریزی» در پورتال

> وضعیت: **کامل شد.** ترتیب زیرمنوهای «جوجه‌ریزی» و عنوان‌های چهار پنل
> به‌درخواست مشتری تغییر کرد. هیچ مسیر، شناسهٔ پنل، کلید مجوز یا کلید
> محتوایی عوض نشد؛ فقط ترتیب نمایش و برچسب‌ها.

## ترتیب تازه

| # | عنوان | مسیر | پنل | کلید منو | کلید محتوا |
|---|---|---|---|---|---|
| ۱ | **تعریف گله** | `#/hatchery/placements` | `placements` | `customer.portal.menu.hatchery.placements` | `customer.portal.farm` |
| ۲ | **مدیریت هفتگی گله‌ها** | `#/hatchery/flocks` | `flocks` | `…hatchery.flocks` | `customer.portal.flocks` |
| ۳ | **پایان دوره گله** | `#/hatchery/completion` | `completion` | `…hatchery.completion` | `customer.portal.completion` |
| ۴ | **ضدعفونی پایان دوره** | `#/hatchery/hygiene` | `hygiene` | `…hatchery.hygiene` | `customer.portal.farm` |

## نکتهٔ فنی (لنگر منو)
- `#/hatchery` (لنگر منوی «جوجه‌ریزی») حالا پنل **`placements`** را باز
  می‌کند تا «تعریف گله» — که اولین آیتم است — صفحهٔ فرود باشد.
- به همین دلیل `contentKey` همان آیتم از `FLOCKS` به `FARM` تغییر کرد،
  وگرنه گارد «کلید محتوای هر مسیر = کلید محتوای پنل در اسکیما» می‌شکست
  (`portal-schema-guard-test`). هر دو کلید برای نقش مشتری پیش‌فرض روشن‌اند.
- `data-portal-tab` لینک منو در `portal.html` هم به `placements` تغییر کرد
  تا HTML و مدل منو هم‌خوان بمانند.

## فایل‌ها

| فایل | تغییر |
|---|---|
| `Frontend/src/features/portal/portal.menu.js` | ترتیب آیتم‌ها + برچسب‌های تازه + `panel/contentKey` لنگر |
| `Frontend/src/pages/portal.html` | ترتیب لینک‌های زیرمنو + متن‌ها + `aria-label`/تیتر چهار پنل |
| `Frontend/src/features/portal/portal.views.js` | `VIEW_TABS.{placements,completion,hygiene}.title` |
| `Backend/config/portalSchema.js` | `PORTAL_PANELS` عنوان چهار پنل (هم‌نام با منو) |
| `Backend/config/permissions.js` | برچسب کاتالوگ چهار کلید منو (متن مدیریتی) |

## تست‌ها
```
portal-menu-guard-test    ✅ (۷ منو + ۱۴ زیرمنو = ۲۱ مسیر بدون تغییر)
portal-schema-guard-test  ✅ (کلید محتوای مسیر = کلید محتوای پنل)
portal-app-shell-test     ✅ (مسیرها/لنگرها)
portal-ui / portal-tree / portal-inline / customer-portal ✅
Backend/portal-schema-test ✅ (۳۰ اندپوینت، بدون تغییر)
npm run gate              → GATE-PASS
```
**بدون مایگریشن** — فقط نمایش.
