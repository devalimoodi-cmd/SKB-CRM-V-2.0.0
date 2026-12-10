# موج ۱۴.۶.۱ — «مدیر میانی» با مجوز باز هم وارد پنل مدیریت نمی‌شد

> وضعیت: **کامل شد.** علت: سه گیت **هاردکد نقش** که مستقل از سیستم مجوز
> کار می‌کردند. اکنون «ورود به پنل مدیریت» **یک قاعده** دارد و از یک منبع
> می‌آید. **بدون مایگریشن.**

## علت دقیق (چرا آیکون بود ولی ورود نه)

| # | محل | رفتار قبلی | پیامد |
|---|---|---|---|
| ۱ | `core/services/auth.service.js` → `checkAdminPageAccess()` | `if (!hasRole(["super_admin","admin"])) redirect("/")` | `admin-panel.service.init()` همان اول «مدیر میانی» را به داشبورد پس می‌زد — **دلیل اصلی** |
| ۲ | `shared/layouts/Header/header.service.js` → `initNavigation()` | لینک «مدیریت» را با همان شرط نقش مخفی می‌کرد | ناهم‌خوانی |
| ۳ | `core/services/permission.service.js` → `applyGuards()` | وقتی مجوز مجاز باشد `style.display = ""` می‌گذارد | آیکونِ مخفی‌شده **برمی‌گشت** ⇒ «آیکون هست ولی صفحه پس می‌زند» |
| ۴ | `core/services/app.service.js` → `checkAccess()` | درست بود (نقش **یا** کلید) | تنها جایی که قاعدهٔ درست را داشت |

## قاعدهٔ تازه (یک منبع)

```js
permissionService.canAccessAdminPanel()
// super_admin            → همیشه بله
// دادهٔ مجوز در دسترس    → کلید admin.panel.access (برای هر نقش، از جمله مدیر میانی)
// داده نیامده (شبکه)     → فقط نقش admin (fail-safe؛ پنل قفل نمی‌شود)
```

سه مصرف‌کننده به همین متد وصل شدند: دروازهٔ صفحهٔ `/admin`
(`app.service`)، `init` پنل (`auth.service.checkAdminPageAccess` از راه
پل `authService.canAccessAdminPanel()` با **import داینامیک** تا چرخهٔ
`auth ⇄ permission` ساخته نشود) و منوی هدر.

## نکتهٔ «حالت dry-run»

بج «حالت آزمایشی (dry-run)» مربوط به **سرور** است
(`PERMISSIONS_ENFORCE`) و ربطی به ورود یا عدم ورود مدیر میانی ندارد:
در dry-run سرور ۴۰۳ نمی‌دهد و فقط لاگ می‌کند، ولی منو/دکمه‌های رابط
کاربری همچنان بر اساس مجوزها پنهان می‌شوند. متن/تولتیپ بج اصلاح شد تا
همین را روشن کند (و مسیر فعال‌سازی: `PERMISSIONS_ENFORCE=true` در
`Backend/.env` + ری‌استارت — در این نصب مقدار `true` است و اگر بج
dry-run دیده می‌شود یعنی پروسه پیش از تنظیم بالا آمده).

## فایل‌ها

| فایل | تغییر |
|---|---|
| `Frontend/src/core/services/permission.service.js` | متد مشترک `canAccessAdminPanel()` |
| `Frontend/src/core/services/auth.service.js` | `checkAdminPageAccess` مجوزمحور + پل `canAccessAdminPanel()` (import داینامیک) |
| `Frontend/src/core/services/app.service.js` | دروازهٔ صفحه از همان متد استفاده می‌کند (بدون کپی قاعده) |
| `Frontend/src/shared/layouts/Header/header.service.js` | نمایش لینک «مدیریت» با همان متد |
| `Frontend/src/features/admin-panel/permission.manager.js` | توضیح روشن dry-run + مسیر فعال‌سازی |
| `Frontend/permission-denied-test.mjs` | ۷ بررسی تازه (۱۴.۶.۱): قاعده در پنج حالت + یکتایی منبع + نبود گیت هاردکد |
| `Frontend/README.md` | بند «ورود به پنل مدیریت = کلید `admin.panel.access`» |

## تست
```
permission-denied-test   ✅ ۲۶/۲۶ (۷ بررسی تازهٔ ۱۴.۶.۱)
frontend-server-test     ✅ (گیت‌های data-permission بدون تغییر)
customer-portal / portal-menu / portal-ui / user-customer / activity / sessions / presence ✅
npm run gate             → GATE-PASS
```

## اگر بعد از این هم پنل خالی بود
ورود به پنل فقط با `admin.panel.access` است؛ **منوهای داخلی** کلیدهای
جدا دارند (`admin.menu.users` · `admin.menu.roles` · …). برای «مدیر میانی»
هر منویی که لازم است باید در همان ماتریس روشن شود؛ پیش‌فرض
`admin.menu.dictionary` و `admin.menu.settings` برای او باز است.
