# موج ۱۴.۷ — پوستهٔ موبایل پورتال: یک لبه، یک نوبار

> وضعیت: **کامل شد.** سه گزارش مشتری در یک موج بسته شد: (۱) نوار سفید زیر
> نوبار پایین، (۲) نبود زبان بصری یکدست برای اکشن‌های ثبت/ویرایش/حذف،
> (۳) نمایش بی‌فایدهٔ «درخواست‌های من» در پورتال.
> **بدون مایگریشن، بدون endpoint تازه، بدون کلید مجوز تازه.**

## ۱) شکاف زیر نوبار (ریشه و اصلاح)

| مورد | پیش از این | حالا |
|---|---|---|
| ارتفاع اپ | `height: 100dvh` (تنها منبع) | `height: 100%` + `min-height: 100dvh` (dvh فقط کف) |
| رنگ لبه | `body { background: var(--bg-body) }` (خاکستری روشن) | `var(--bg-surface)` = رنگ نوبار |
| نوبار پایین | `padding-bottom: calc(6px + env(...))` | `min-height: var(--portal-nav-h)` + `padding-bottom: max(6px, env(...))` |
| انتهای محتوا | فقط `padding-bottom` | `scroll-padding-bottom: calc(var(--portal-nav-h) + 10px)` |
| فضای هدر | ۶۰px همیشگی | ۵۲px + خودپنهان‌شو روی اسکرول |

`viewport-fit=cover` از قبل بود؛ مشکل از زنجیرهٔ ارتفاع بود، نه `safe-area`.

## ۲) App Bar خودپنهان‌شو (`bindAppbarAutoHide`)

- اسکرول به پایین (>۵۶px) ⇒ `.is-hidden` (`translateY(-100%)`)؛ اسکرول به بالا یا
  بازگشت به ابتدا ⇒ نمایش.
- یک‌بار در هر فریم (`requestAnimationFrame`)، شنوندهٔ `{ passive: true }`، بدون
  `setInterval` و بدون `position: fixed` (ساختار گرید دست‌نخورده).
- با `hashchange` (تغییر مسیر) هدر برمی‌گردد.
- `@media (prefers-reduced-motion: reduce)` انیمیشن را خاموش می‌کند.

## ۳) حذف «درخواست‌های من»

| فایل | تغییر |
|---|---|
| `portal.farm.renderer.js` | حذف `payloadSummary`/`payloadDetails`/`statusBadge`/`requestCard`/`statusFilterHtml`/`listPagerHtml` و بلوک فهرست از `renderFarmPanel` (**−۱۰٫۶KB**) |
| `portal.farm.js` | `loadFarm` فقط `GET /portal/farm/options` · حذف state فهرست/شمارنده‌ها، `setFarmStatus`، `loadMoreFarm`، `canCancelFarmRequest` و سه متد لغو، و پارامترهای `items/meta/canCancel/list` (**−۴٫۹KB**) |
| `portal.api.js` | بدون تغییر — روت سرور برای «لاگ ثبت مشتریان» می‌ماند |
| `Backend/config/portalSchema.js` | پرچم نمایشی `farm_cancel` از `PORTAL_FEATURES` **بازنشسته** شد (کلید مجوز و مسیر `FARM_REQUEST_CANCEL` برای سازگاری می‌مانند) تا «قابلیت اعلام‌شده ولی خوانده‌نشده» نماند |
| بک‌اند | **هیچ** تغییر رفتاری/داده‌ای |

نتیجه: یک درخواست شبکه کمتر در هر بار بازکردن فرم، و پنل فقط «فرم» است.

## ۴) آکشن‌چیپ یکدست

`portal.views.farm.parts.js`:

```js
actionToneOf("unit_create")    // create  → برند
actionToneOf("hall_update")    // edit    → آبی
actionToneOf("flock_delete")   // delete  → سرخ
actionToneOf("placement_deactivate") // warn → کهربایی
```
- هر دکمه: آیکون + `title` + `aria-label` + `portal-action__label`.
- `portal.inline.css`: پنج تُن، هدف لمسی ۴۴px در ≤۷۶۸px، و در ≤۴۰۰px برچسب
  بصری پنهان (با `clip-path`) ولی برای صفحه‌خوان خوانا.
- 🔒 `portal.inline.css` همچنان بدون لایهٔ شناور است (گارد ۱۳.۲۳).

## ۵) گارد و مستندات

- `Frontend/portal-mobile-guard-test.mjs` — **۱۲ بررسی**: زنجیرهٔ ارتفاع · رنگ لبه ·
  `viewport-fit` · نوبار/`safe-area` · `scroll-padding` · هدر ۵۲px و خودپنهان‌شو ·
  پنج تُن اکشن · `aria-label` · ۴۴px · شناسه‌های HTML.
- گارد ۱۳.۱۶ سه بررسی «کارت/فیلتر/صفحه‌بندی» را به یک بررسی **«حذف‌شده»** تبدیل کرد؛
  گارد ۱۳.۱۱ دیگر `canCancelFarmRequest` را نمی‌خواهد.
- `Frontend/package.json`: `test:portal:mobile` · `tools/gate.mjs`: مرحلهٔ تازه.

```
npm run test:portal:mobile      ✅ 12/12
test:customer-portal            ✅ (بدون FAIL)
portal-inline / portal-tree / portal-ui / portal-menu / portal-app-shell ✅
portal-css-balance / portal-polish / portal-wave142 ✅
npm run gate                    → GATE-PASS (67 مرحله)
```

## ۶) گام بعدی (۱۴.۸)
ویزارد سه‌مرحله‌ای **واحد ← سالن‌ها ← گله** روی همین پوسته، با استپر و آیکون.
