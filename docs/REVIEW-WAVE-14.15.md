# بازبینی موج ۱۴.۱۵ — «گزینه‌های خالی، پاک‌شدن فرم، ویزارد و بازه‌های اعتبارسنجی»

## ۱) باگ‌های گزارش‌شده و ریشه

### الف) «نوع سالن / مبدأ جوجه / نژاد» هیچ آیتمی نداشت
`resolveFarmOptions` پاسخ سرور را خام به `farmOptionsOf` می‌داد، ولی پاسخ واقعی
`{ success, data: { options, meta } }` است و این تابع فقط `source.options` را
می‌شناخت ⇒ با نبود کش، **همهٔ گزینه‌ها و همهٔ دیکشنری‌ها خالی** می‌شد (بدون هیچ
خطایی). اثبات با اجرای واقعی:
```text
$ node -e "resolveFarmOptions({ load: async () => ({success:true,data:{options:{...}}}) })"
→ from=none  units=0  dictKeys=0
```
**رفع:** `farmOptionsOf` هر سه شکل را می‌خواند (`data.options` / `options` / شیء
خام) و `dictionaries` را از همان سطح می‌گیرد. پس از رفع: `from=network units=1 dictKeys=1`.

### ب) بعد از خطای اعتبارسنجی همهٔ فیلدها پاک می‌شد
`submitFarmRequest` روی خطا `renderFarm()` می‌زد تا پیام خطا نشان دهد، ولی
`this.farm.values` خالی بود و فرم از state خالی بازسازی می‌شد.
**رفع:** پیش از رندر دوباره، `readFarmInputs()` داخل `farm.values` اسنپ‌شات
می‌شود؛ سپس خطا، `.is-invalid` روی **همان فیلد** و فوکوس روی آن.

### پ) چیپ سالن در مرحلهٔ سوم «سالن #id» بود
`flowContextAfter` نام را از `values.hall_name` می‌گیرد که در ویزارد hidden است.
**رفع:** `prefillFlowHallPreview()` نام/شمارهٔ خودکار را از `options.units`
(`next_hall_name`/`next_hall_number`) پیش‌پر می‌کند و نام واقعی وارد context می‌شود.

## ۲) اعتبارسنجی‌های درخواستی

| فیلد | کلاینت (`portal.farm.rules.js`) | سرور (پورتال) |
|---|---|---|
| ظرفیت واحد | `min:1 max:100000 step:1` + hint | `validateUnitPayload` ⇒ ۱..۱۰۰٬۰۰۰ |
| تلفن مدیر | `minlength/maxlength=11` + `inputmode=numeric` + فقط-عددی | ۱۱ رقم (بدون تغییر) |
| نام واحد / آدرس | `minLength 2 / 5` (هم‌راستا با سرور) | بدون تغییر |
| میانگین وزن اولیه | `min:0 max:100` + hint | `validatePlacementPayload` ⇒ ۰..۱۰۰ |
| تعداد کل جوجه | `min:1 max:100000` + hint | ⇒ ۱..۱۰۰٬۰۰۰ |
| ظرفیت اسمی سالن | `min:1 max:200000` | ۱..۲۰۰٬۰۰۰ (بدون تغییر) |

⚠️ اعتبارسنجی مشترک کارشناس (`validations/unitValidation.js` و
`chickPlacementValidation.js`) **دست‌نخورده** ماند؛ سقف‌های تازه فقط در مسیر
پورتال اعمال می‌شوند.

## ۳) گاردها

`portal-farm-render-test.mjs` از ۱۱ به **۲۰** بررسی رسید:
سه شکل پاسخ + `from=network` · بازه‌های spec · `min/max/length` در HTML ·
**ماندن مقادیر بعد از خطا** (اجرای واقعی `submitFarmRequest` روی DOM قلابی) ·
کف طول/فقط-عددی · پیش‌پر نام سالن · چیپ سالن با نام واقعی.

`loadFarmTargetDetails` هم به سه متد کوچک شکسته شد تا از بودجهٔ «متد بزرگ» عبور کند.
