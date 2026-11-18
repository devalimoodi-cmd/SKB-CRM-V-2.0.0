# نتایج تست بار SKB-CRM

> تاریخ اجرا: **۲۰۲۶-۱۱-۱۷** · محیط: ویندوز · PostgreSQL 18.1 · Node.js 24.13.0 · k6 2.4.0
>
> دیتابیس تست: `SKB-CRM-loadtest` (جدا از `SKB-CRM`) · backend تست: پورت `5100`
> · پوشهٔ تست: `tools/load-tests/` (git-ignored)

---

## ۱. خلاصهٔ مدیریتی

- مسیرهای عمومی و پورتال مشتری در بار ۴۰ VU سالم بودند:
  **p95 = 50.5ms**، **۰٪ خطا**، حدود **۱۹۰ درخواست در ثانیه**.
- در ۱۰۰ VU، **دو اندپوینت داشبورد کارشناس** به‌شدت افت کردند:
  `GET /api/dashboard/flocks` → **p95 ≈ 4.77s**
  و `GET /api/dashboard/flock-cards` → **p95 ≈ 4.56s**.
- در ۲۵۰ VU همان دو اندپوینت به **p95 ≈ 12–13 ثانیه** رسیدند، در حالی که
  همهٔ درخواست‌ها همچنان `200` بودند (صف‌شدن در Node، نه خطای HTTP).
- با **۱۰۰٬۰۰۰ جوجه‌ریزی فعال** و **۱٬۰۰۰٬۰۰۰ ردیف هفتگی**:
  `GET /api/dashboard/flocks` بیش از **۱۲۰ ثانیه** و
  `GET /api/dashboard/flock-cards` بیش از **۶۰ ثانیه** پاسخ ندادند و timeout شدند.
- همان حجم داده برای مسیرهای مشتری و `GET /api/weekly` مشکلی نساخت:
  `/api/portal/me` حدود **۱۷۴ms** و `/api/weekly?page=1&limit=20` حدود **۴۱۸ms**.
- کوئری‌های ایندکس‌محور PostgreSQL در ۱M ردیف سالم بودند:
  حدود **۲۱٬۸۰۰ TPS** برای `weekly_management` با **۰ خطا** و
  `EXPLAIN` با `Index Scan` روی `idx_weekly_customer_id` و execution **۰.۰۹ms**.

**نتیجه:** گلوگاه اصلی، دیتابیس یا ایندکس‌های `weekly_management` نیست؛
**الگوی N+1 و خواندن بدون صفحه‌بندی در دو اندپوینت داشبورد کارشناس** است.

---

## ۲. محیط و تنظیمات

| مورد | مقدار |
|---|---|
| OS | Windows |
| Node.js | `v24.13.0` |
| npm | `11.6.2` |
| PostgreSQL | `18.1` |
| k6 | `v2.4.0` (`C:\Program Files\k6\k6.exe`) |
| pgbench | `C:\Program Files\PostgreSQL\18\bin\pgbench.exe` |
| backend تست | `http://127.0.0.1:5100` |
| دیتابیس تست | `SKB-CRM-loadtest` |
| دیتابیس اصلی | `SKB-CRM` (فقط `pg_dump --schema-only`) |
| rate limit | خاموش در backend تست (`RATE_LIMIT_DISABLED=true`) |
| activity log | خاموش در backend تست (`ACTIVITY_LOG_ENABLED=false`) |
| OTP / Captcha | خاموش |
| SMS | sandbox/disabled |
| Permissions | مثل production (`PERMISSIONS_ENFORCE=true`) |
| JWT | ۴۰ توکن مشتری + ۲ توکن کارکنان، بدون `sid` |

> `/health` عمومی نیست و پشت `protect` است. probe عمومی `/api/ping` است.
> در اجرای اول `/health` بدون توکن ۴۰۱ شد؛ از اجرای نهایی حذف شد.

اعتبارسنجی ساختار تست:

```powershell
$env:DB_NAME = "SKB-CRM-loadtest"
npm --prefix Backend run db:verify
```

```text
PASS - همهٔ 49 جدول کلیدی موجود است
PASS - همهٔ 20 مایگریشن اعمال شده است
PASS - انواع مشتری: 4 نوع ثبت شده (4 فعال)
✅ ALL PASS
```

---

## ۳. دادهٔ تست

### ۳-۱. دادهٔ پایه (bootstrap)

| موجودیت | تعداد |
|---|---:|
| مشتری (`customer_personal_information`) | ۴۰ |
| کاربر (`users`) | ۴۲ (۴۰ مشتری + admin + expert) |
| واحد / سالن / گله / جوجه‌ریزی | ۴۰ / ۴۰ / ۴۰ / ۴۰ |
| ردیف هفتگی (`weekly_management`) | ۴۰۰ |
| migration ثبت‌شده در `SequelizeMeta` | ۲۰ |

### ۳-۲. دادهٔ حجیم (bulk)

| موجودیت | تعداد |
|---|---:|
| مشتری مصنوعی | ۱۰۰٬۰۰۰ |
| جوجه‌ریزی فعال | ۱۰۰٬۰۰۰ |
| ردیف `weekly_management` | ۱٬۰۰۰٬۰۰۰ |
| `portal_requests` | ۱۰۰٬۰۰۰ |

جمع نهایی دیتابیس تست:

| مورد | مقدار |
|---|---:|
| `weekly_management` | ۱٬۰۰۰٬۴۰۰ |
| `customer_personal_information` | ۱۰۰٬۰۴۰ |
| `chick_placements` | ۱۰۰٬۰۴۰ |
| `users` | ۴۲ |
| `portal_requests` | ۱۰۰٬۰۰۰ |
| حجم دیتابیس | ۷۱۸ MB |

شناسهٔ مشتری‌های bulk پیوسته است: `1000001` تا `1100000`.
هیچ داده‌ای از main کپی نشد؛ فقط ساختار با `pg_dump --schema-only` گرفته شد.

---

## ۴. نتایج k6

### ۴-۱. خلاصهٔ اجراها

| پروفایل | VUها | مدت | کل درخواست | RPS | p95 | p99 | خطا |
|---|---:|---:|---:|---:|---:|---:|---:|
| `public` | ۲۰ | ۱m | ۵٬۲۵۴ | ۸۶.۸ | **۸.۳۹ms** | ۱۲.۷۳ms | ۰٪ |
| `load` (public + portal) | ۴۰ | ۱m | ۱۱٬۵۶۶ | ۱۹۰.۱ | **۵۰.۵۴ms** | ۹۸.۷۵ms | ۰٪ |
| `ramp` (mixed) | ۰→۱۰۰ | ۳m | ۱۴٬۳۳۰ | ۷۸.۷ | **۲.۹۸s** | ۴.۷۴s | ۰٪ |
| `stress` (mixed) | ۰→۲۵۰ | ۳m | ۱۸٬۲۰۰ | ۱۰۰.۴ | **۹.۳۳s** | ۱۳.۱۱s | ۰٪ |

> p95/p99 کل در `ramp` و `stress` تحت تأثیر دو اندپوینت داشبورد کارشناس است.
> اگر فقط مسیرهای پورتال مشتری را جدا کنیم، p95 آن‌ها زیر ۲۴۰ms (ramp) و
> زیر ۶۰۰ms (stress) باقی ماند.

### ۴-۲. p95 به تفکیک اندپوینت — ramp (۱۰۰ VU)

| اندپوینت | p95 | p99 | max |
|---|---:|---:|---:|
| `staff_dashboard_flocks` | **۴٬۷۷۰.۸ms** | ۵٬۲۶۳.۹ms | ۵٬۳۷۹.۶ms |
| `staff_flock_cards` | **۴٬۵۵۸.۵ms** | ۵٬۱۶۴.۳ms | ۵٬۴۱۰.۵ms |
| `portal_weeks_all` | ۲۳۸.۰ms | ۳۰۹.۷ms | ۵۵۱.۵ms |
| `staff_dashboard_summary` | ۱۹۷.۴ms | ۲۶۲.۷ms | ۴۷۹.۵ms |
| `portal_me` | ۱۶۳.۲ms | ۲۲۷.۷ms | ۴۵۳.۷ms |
| `portal_farm_options` | ۱۵۵.۷ms | ۲۱۱.۰ms | ۲۹۸.۹ms |
| `staff_weekly` | ۱۲۳.۵ms | ۱۶۹.۹ms | ۲۸۸.۵ms |
| `portal_dashboard_summary` | ۱۱۵.۶ms | ۱۴۳.۱ms | ۲۷۹.۳ms |
| `ping` | ۲۳.۶ms | ۴۷.۲ms | ۸۹.۸ms |
| `site_content` | ۲۲.۴ms | ۳۰.۴ms | ۹۴.۹ms |

### ۴-۳. p95 به تفکیک اندپوینت — stress (۲۵۰ VU)

| اندپوینت | p95 | p99 | max |
|---|---:|---:|---:|
| `staff_dashboard_flocks` | **۱۳٬۲۱۰.۱ms** | ۱۳٬۴۷۰.۴ms | ۱۳٬۵۸۶.۴ms |
| `staff_flock_cards` | **۱۲٬۴۳۷.۸ms** | ۱۳٬۴۵۵.۶ms | ۱۳٬۶۱۵.۹ms |
| `portal_weeks_all` | ۶۰۰.۰ms | ۶۶۵.۲ms | ۷۵۱.۹ms |
| `staff_dashboard_summary` | ۴۷۳.۲ms | ۵۳۳.۲ms | ۶۴۰.۷ms |
| `portal_me` | ۳۷۸.۹ms | ۴۵۴.۰ms | ۵۲۶.۰ms |
| `portal_farm_options` | ۳۷۵.۵ms | ۴۳۸.۴ms | ۴۹۲.۸ms |
| `staff_weekly` | ۲۶۱.۸ms | ۳۲۱.۵ms | ۵۱۵.۰ms |
| `portal_dashboard_summary` | ۲۵۷.۷ms | ۳۲۱.۹ms | ۴۴۴.۶ms |
| `ping` | ۲۲.۸ms | ۵۴.۸ms | ۹۵.۲ms |
| `site_content` | ۲۱.۱ms | ۲۹.۴ms | ۹۵.۴ms |

**تفسیر:** با افزایش VU، خطای HTTP صفر ماند؛ یعنی سیستم «خطا» نداد،
بلکه درخواست‌ها را در صف نگه داشت. این بدترین نوع افت است، چون کاربر
به‌جای خطای سریع، ثانیه‌ها منتظر می‌ماند.

---

## ۵. نتایج pgbench

هر تست: `10 clients`، `2 threads`، `30s`، `-n`، دیتابیس `SKB-CRM-loadtest`.

| حجم داده | کوئری | TPS | latency avg | خطا |
|---|---|---:|---:|---:|
| ۱۰۰٬۰۰۰ ردیف هفتگی | `weekly-by-customer` | ۲۶٬۹۶۳.۳ | ۰.۳۵۹ms | ۰ |
| ۱۰۰٬۰۰۰ ردیف هفتگی | `weekly-by-placement` (unique) | ۳۶٬۲۴۴.۲ | ۰.۲۶۱ms | ۰ |
| ۱۰۰٬۰۰۰ درخواست | `portal-requests-by-customer` | ۴۰٬۷۸۶.۳ | ۰.۲۲۹ms | ۰ |
| **۱٬۰۰۰٬۰۰۰ ردیف هفتگی** | `weekly-by-customer` | **۲۱٬۸۱۹.۵** | **۰.۴۴۸ms** | ۰ |
| ۱٬۰۰۰٬۰۰۰ ردیف هفتگی | `portal-requests-by-customer` | ۳۸٬۲۶۱.۳ | ۰.۲۴۶ms | ۰ |

### EXPLAIN روی ۱M ردیف

```text
Limit  (actual time=0.055..0.056 rows=10)
  ->  Sort  (actual time=0.054..0.055 rows=10)
        Sort Key: week_start_date DESC, id DESC
        ->  Index Scan using idx_weekly_customer_id on weekly_management
              Index Cond: (customer_id = 1000001)
              Buffers: shared hit=4
Execution Time: 0.090 ms
```

**نتیجه:** `idx_weekly_customer_id` برای این کوئری کافی است. هر مشتری
۱۰ ردیف دارد و sort روی ۱۰ ردیف ارزان است. اضافه‌کردن ایندکس ترکیبی
`(customer_id, week_start_date DESC, id DESC)` فقط وقتی معنا دارد که
هر مشتری صدها/هزاران ردیف هفتگی داشته باشد؛ باید با `EXPLAIN` واقعی
و اثر منفی روی نوشتن سنجیده شود.

---

## ۶. رفتار API با ۱۰۰٬۰۰۰ جوجه‌ریزی فعال

| درخواست | نتیجه |
|---|---|
| `GET /api/dashboard/flocks?page=1&limit=20` | **timeout بیش از ۱۲۰ ثانیه** |
| `GET /api/dashboard/flock-cards` | **timeout بیش از ۶۰ ثانیه** |
| `GET /api/weekly?page=1&limit=20` | ۲۰۰ · حدود ۴۱۸ms |
| `GET /api/portal/me` | ۲۰۰ · حدود ۱۷۴ms |

این دقیقاً همان چیزی است که تحلیل کد پیش‌بینی می‌کرد:

- `dashboardController.getActiveFlocks` همهٔ جوجه‌ریزی‌های فعال را می‌خواند،
  بعد در حافظه صفحه‌بندی می‌کند و برای هر گله چند کوئری جدا می‌زند.
- `dashboardController.getActiveFlockCards` برای هر گله یک کوئری هفتگی جدا می‌زند.
- `dashboardController.getChartsData`/`getAnalysisData` هم همهٔ داده را
  بدون سقف می‌خوانند.

با ۱۰۰٬۰۰۰ گله، این الگو به **صدها هزار کوئری** و صف طولانی در Node/DB می‌رسد.

---

## ۷. ریشهٔ مشکل (با ارجاع به کد)

| محل | مشکل |
|---|---|
| `Backend/controllers/dashboardController.js` — `getActiveFlocks` | خواندن همهٔ ردیف‌های فعال + `3N+1` کوئری (هفتگی، count بوکمارک، آخرین SMS) |
| همان فایل — `getActiveFlockCards` | یک `WeeklyManagement.findAll` جدا برای هر گله |
| همان فایل — `getChartsData` / `getAnalysisData` | خواندن همهٔ جوجه‌ریزی‌های فعال با includeهای سنگین |
| `Backend/controllers/dashboardController.js` — `getActiveFlocks` | صفحه‌بندی در حافظه بعد از خواندن همهٔ ردیف‌ها |
| `Backend/services/portalRequestService.js` — `optionsFor` | حدود ۲۵ کوئری برای هر `farm/options` (۱۶ کوئری دیکشنری + ۴ کوئری داده + ۴ جزئیات + counts) |
| `Backend/controllers/weeklyController.js` — `getWeeklyRecords` | `findAndCountAll` با ۵ include تودرتو |
| `Backend/config/database.js` | pool ثابت `max: 15` برای یک پروسهٔ Node |
| `Backend/middleware/rateLimit.js` | limit در حافظهٔ هر پروسه؛ در چند-instance بی‌اثر می‌شود |

---

## ۸. پیشنهادهای اولویت‌دار

### اولویت ۱ — داشبورد کارشناس (بحرانی)

1. **صفحه‌بندی در SQL** برای `/api/dashboard/flocks`:
   - ابتدا `findAndCountAll` با `limit/offset` روی `chick_placements`
     (فقط ۲۰ ردیف)، نه خواندن همه و `slice`.
2. **حذف N+1**:
   - هفته‌ها/بوکمارک/آخرین SMS را با یک یا چند کوئری گروهی
     (`WHERE chick_placement_id IN (...)`, `GROUP BY`) بگیرید.
   - `getActiveFlockCards` هم باید برای کل صفحه یک کوئری هفتگی بزند، نه N کوئری.
3. **سقف سخت** روی تعداد جوجه‌ریزی/گلهٔ فعال در هر درخواست؛
   اگر بیش از حد بود، صفحه‌بندی اجباری یا ۴۲۲ با پیام واضح.
4. **کش کوتاه** (۳۰–۶۰ ثانیه) برای summary/flock-cards با کلید scope،
   تا بارهای تکراری داشبورد به DB نرسند.

### اولویت ۲ — پورتال مشتری

1. کش ۱–۵ دقیقه‌ای برای ۱۶ دیکشنری `farm/options` (با invalidation).
2. بررسی `portal/me`: ۹ کوئری دارد؛ می‌توان counts را گروهی کرد.
3. `portal/weeks?all=1&limit=500` را برای مشتری‌های با هفته‌های زیاد
   به سقف واقعی/صفحه‌بندی keyset محدود کنید.

### اولویت ۳ — زیرساخت

1. pool را قابل تنظیم کنید (`DB_POOL_MAX`) و بعد از رفع N+1 دوباره تست کنید.
2. اگر چند instance/PM2 دارید، rate limit و presence را به Redis منتقل کنید؛
   در غیر این صورت limit هر پروسه جدا است.
3. `GET /api/activity/summary` را سقف‌دار کنید.
4. ایندکس ترکیبی جدید فقط بعد از `EXPLAIN` و تست write اضافه شود.

### اولویت ۴ — تست‌های نگهبان

- یک تست بار سبک در CI/شبانه برای `/api/dashboard/flocks` با ۱۰۰۰ گله.
- threshold روی `p95 < 500ms` و `error < 1%`.
- گارد کد برای «هیچ `findAll` بدون limit در dashboardController».

---

## ۹. محدودیت‌ها و کارهای انجام‌نشده

- تست روی **همان PostgreSQL instance** دیتابیس اصلی انجام شد (دیتابیس جدا،
  ولی CPU/IO/WAL مشترک). برای اعداد production-like، cluster دوم یا ماشین
  جدا لازم است.
- تست روی Windows انجام شد؛ production احتمالاً Linux است.
- مسیرهای **نوشتن** (POST/PUT) و login/bcrypt/OTP تست نشدند.
- `RATE_LIMIT_DISABLED=true` بود تا ظرفیت واقعی API دیده شود؛ در production
  سقف‌های ۱۲۰۰/دقیقه (کل API) و ۹۰/دقیقه (کپچا) می‌توانند نتیجه را تغییر دهند.
- `pgbench` فقط SELECT بود؛ INSERT/UPDATE و اثر ایندکس‌های اضافی روی write
  هنوز اندازه‌گیری نشده است.
- frontend proxy (`:3000`) تست نشد؛ تست مستقیم backend بود.
- نتایج `stress` نشان می‌دهد Node درخواست‌ها را صف می‌کند؛ برای تفکیک
  CPU/DB/pool به `pg_stat_activity` و profiling نیاز است.
- دیتابیس `SKB-CRM-loadtest` در حال حاضر با ۱M ردیف و حجم حدود ۷۱۸MB باقی
  مانده است. حذف آن فقط با دستور صریح `DROP DATABASE "SKB-CRM-loadtest";`
  انجام می‌شود؛ هرگز روی `SKB-CRM` اجرا نشود.
- backend تست در پایان متوقف شده است؛ پورت `5100` آزاد و backend اصلی روی
  پورت `5000` دست‌نخورده است.

---

## ۱۰. بازتولید

راهنمای کامل: [`tools/load-tests/README.md`](../tools/load-tests/README.md)

خلاصه:

```powershell
node tools/load-tests/setup/bootstrap.mjs --recreate
node tools/load-tests/setup/make-jwt.mjs
powershell -ExecutionPolicy Bypass -File tools/load-tests/setup/start-test-backend.ps1
```

سپس در ترمینال دیگر:

```powershell
$env:BASE_URL = "http://127.0.0.1:5100"
$env:PROFILE = "load"
& 'C:\Program Files\k6\k6.exe' run --quiet `
  --summary-export=tools/load-tests/results/load-summary.json `
  --out json=tools/load-tests/results/load.json `
  tools/load-tests/k6/public-and-protected.js
```

خروجی‌های خام در `tools/load-tests/results/` (git-ignored) هستند.

---

## ۱۱. اصلاح انجام‌شده و نتیجهٔ قبل/بعد

### ۱۱-۱. تغییرات

| فایل | تغییر |
|---|---|
| `Backend/services/dashboardQueueService.js` | **جدید** — ایندکس کش‌شدهٔ وضعیت جوجه‌ریزی/گله + صفحه‌بندی + کوئری‌های جزئیات فقط برای صفحه |
| `Backend/controllers/dashboardController.js` | `getActiveFlocks`/`getActiveFlockCards` به wrapper نازک تبدیل شدند؛ `getSummary` از ایندکس کش‌شده استفاده می‌کند |
| `Backend/services/farm/weeklyWrite.js` | `invalidate()` بعد از هر نوشتن هفته |
| `Backend/services/farm/placementWrite.js` | `invalidate()` بعد از هر تغییر جوجه‌ریزی |
| `Backend/server.js` | `warm()` غیرمسدودکننده در startup |
| `Frontend/src/features/dashboard/dashboard.service.js` | دو صف سروری `danger/success` با صفحه‌بندی + شمارنده‌های سروری |
| `Backend/dashboard-queue-test.mjs` | **جدید** — ۱۰ بررسی منطق تاریخ/وضعیت |
| `Backend/package.json` | اسکریپت `test:dashboard-queue` |
| `Backend/.env.example` | `DASHBOARD_QUEUE_TTL_MS` · `DASHBOARD_PAGE_CACHE_TTL_MS` |

### ۱۱-۲. رفتار جدید

- ایندکس وضعیت یک‌بار ساخته می‌شود و تا **۵ دقیقه** کش می‌شود.
- بعد از هر نوشتن هفتگی/جوجه‌ریزی، کش **فوراً باطل** می‌شود.
- بازسازی کش به‌صورت **stale-while-revalidate** است؛ درخواست‌ها پشت بازسازی نمی‌مانند.
- پاسخ هر صفحه ۲ ثانیه کش می‌شود (`DASHBOARD_PAGE_CACHE_TTL_MS`).
- SMS/جزئیات هر صفحه همیشه تازه خوانده می‌شوند؛ فقط وضعیت/شمارش کش می‌شود.
- `/dashboard/flock-cards` قرارداد جدید دارد:
  `?status=danger|success|normal|all&page=1&limit=5`
  و `pagination` + `summary` برمی‌گرداند.

### ۱۱-۳. نتیجهٔ اندازه‌گیری

| سناریو | قبل | بعد |
|---|---:|---:|
| `/dashboard/flocks` در ۱۰۰ VU (۴۰۰ ردیف) | **۴٬۷۷۰ms** | — |
| `/dashboard/flock-cards` در ۱۰۰ VU (۴۰۰ ردیف) | **۴٬۵۵۸ms** | — |
| `/dashboard/flocks` با ۱۰۰K گله | **timeout >۱۲۰s** | **۱۲۰ms** (۵۰ VU) |
| `/dashboard/flock-cards` با ۱۰۰K گله | **timeout >۶۰s** | **۱۰۱ms** (۵۰ VU) |
| `/dashboard/summary` با ۱۰۰K گله | — | **۱۰۹ms** (۵۰ VU) |

**تست ایزولهٔ داشبورد، ۵۰ VU، ۳۰ ثانیه، ۱۰۰K گله / ۱M ردیف:**

```text
p(95) کل:              110.1ms
dashboard_flocks:      119.8ms
dashboard_cards_normal:101.2ms
dashboard_summary:     109.4ms
نرخ خطا:               0.00%
RPS:                   484
```

**همان تست با ۱۰۰ VU:**

```text
p(95) کل:              426.1ms
dashboard_flocks:      570.6ms
dashboard_cards_normal:565.0ms
dashboard_summary:     375.0ms
نرخ خطا:               0.00%
RPS:                   399.6
```

### ۱۱-۴. اعتبارسنجی

```text
node Backend/dashboard-queue-test.mjs        → ۱۰/۱۰ PASS
npm --prefix Backend run lint               → ۰ error (۲ warning قدیمی خارج از این تغییر)
npm --prefix Frontend run lint              → ۰ error
npm --prefix Frontend run test:dashboard-surface → SURFACE PASS (۷۸ عضو prototype)
DB_NAME=SKB-CRM-loadtest npm --prefix Backend run db:verify → ALL PASS
```

### ۱۱-۵. گلوگاه باقی‌مانده (خارج از این اصلاح)

در تست `ramp` مختلط با ۱۰۰K/۱M، اندپوینت `/api/weekly?page=1&limit=20`
همچنان تحت ۱۰۰ VU به چند ثانیه می‌رسد و کل صف Node را تحت تأثیر می‌گذارد.
این اندپوینت از ایندکس جدید داشبورد استفاده نمی‌کند و در همین گزارش
به‌عنوان اولویت بعدی ثبت شده است. تست ایزولهٔ داشبورد نشان می‌دهد
گلوگاه N+1 داشبورد برطرف شده است.
