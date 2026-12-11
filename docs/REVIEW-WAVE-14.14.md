# بازبینی موج ۱۴.۱۴ — «فرم درخواست باز است ولی خالی است» (`types of null`)

## ۱) گزارش مشتری

```text
portal.farm.renderer.js:658 Uncaught (in promise) TypeError:
Cannot read properties of null (reading 'types')
    at renderFarmPanel (portal.farm.renderer.js:658:42)
    at PortalService.renderFarm (portal.farm.js:776:22)
    at PortalService.switchFarmType (portal.farm.js:893:10)
    at PortalService.openRequestForm (portal.farm.js:629:10)
    at HTMLDocument.<anonymous> (portal.farm.js:527:19)
```

هر کلیک روی «درخواست تازه» یک خطای تازه می‌داد؛ فرم باز می‌شد ولی **بدنهٔ فرم
خالی می‌ماند** (رندر پیش از رسیدن به `body.innerHTML` شکسته می‌شد).

## ۲) ریشه (با شاهد گیت)

| جای کد | وضعیت |
|---|---|
| `portal.farm.js` → `initFarmTab()` | `meta: null` در وضعیت اولیه |
| `portal.farm.js` → `renderFarm()` | `meta: this.farm.meta` به رندرر پاس می‌شد |
| `portal.farm.renderer.js` | `renderFarmPanel({ meta = {} })` سپس `Array.isArray(meta.types)` |

مقدار پیش‌فرض در destructuring **فقط** وقتی اعمال می‌شود که آرگومان
`undefined` باشد؛ با `null` مقدار همان `null` می‌ماند ⇒ `null.types` ⇒ TypeError.

**چه کسی `null` را همیشه‌گی کرد؟** موج ۱۴.۷ (کامیت `682b28c`، حذف فهرست
«درخواست‌های من») تنها خطی که این فیلد را پر می‌کرد پاک شد:

```text
$ git log -S 'farm.meta'
682b28c … fix(portal): mobile shell edge-to-edge…
           -    this.farm.meta = meta || this.farm.meta;   ← حذف شد
           -      meta: null,                               ← ماند
             meta: this.farm.meta,                          ← ماند
```

یعنی از ۱۴.۷ تا ۱۴.۱۳ هر `renderFarm()` (از `switchFarmType`، `loadFarm` و
`setFarmError`) استثنا می‌داد. سرور همان `meta.types` را در پاسخ
`GET /api/portal/farm/options` می‌دهد (`Backend/controllers/portalFarmController.js`
→ `uiMeta(counts)`)، فقط کلاینت آن را وصل نمی‌کرد.

### چرا گاردها نگرفتند؟

- `portal-farm-boot-test.mjs` همیشه `renderFarmPanel({ options, activeType })`
  را **بدون `meta`** صدا می‌زد ⇒ پیش‌فرض `{}` ⇒ سالم.
- `test:portal-smoke` (Chrome واقعی) هرگز دکمهٔ «درخواست تازه» را نمی‌زد ⇒
  `renderFarm` اجرا نمی‌شد.
- هیچ تستی `renderFarm`/`switchFarmType` را از مسیر **mixin واقعی سرویس** با
  DOM قلابی اجرا نمی‌کرد؛ کلاس باگ «فیلد وضعیت = null» نامرئی بود.

## ۳) تغییرها

| فایل | تغییر |
|---|---|
| `Frontend/src/features/portal/portal.farm.renderer.js` | `meta = null` + نرمال‌سازی `metaSafe`؛ پایهٔ تب‌ها `FARM_TYPE_KEYS ∩ FARM_FORM_SPEC` (برچسب/آیکون فارسی) و فهرست سرور فقط کوچک‌کننده |
| `Frontend/src/features/portal/portal.farm.js` | حذف فیلد مردهٔ `meta` از `initFarmTab`/`renderFarm` · `renderFarm` در `try/catch` با `FARM_RENDER_FALLBACK_HTML` · `openRequestForm` پوشش‌دار (پیکربندی به `openRequestFormInner`) ⇒ پایان «Uncaught (in promise)» |
| `Frontend/portal-farm-render-test.mjs` | گارد تازه (۱۱ بررسی) |
| `Frontend/customer-portal-guard-test.mjs` | بررسی «تب بدون فرم» با پیاده‌سازی تازه هم‌راستا شد |
| `Frontend/package.json` · `tools/gate.mjs` | `test:portal:farm-render` (گیت ۷۴ گام) |
| `docs/PORTAL-UX.md` · `Frontend/README.md` | ردیف عیب‌یابی + مستند موج |

## ۴) رفتار تازه

1. `renderFarmPanel` با `meta` نامعتبر (`null`/`undefined`/`{}`/`types:[]`/رشته)
   **استثنا نمی‌دهد** و همان ۲۱ نوع دارای فرم را تب می‌کند.
2. برچسب تب‌ها از کاتالوگ محلی (`FARM_REQUEST_TYPES`) می‌آید ⇒ فارسی؛ پیش‌تر
   در مسیر بی‌`meta` کلید خام (`unit_create`) نمایش داده می‌شد.
3. اگر سرور `meta.types` بفرستد، همان فهرست «مجاز» است (فقط کوچک‌کردن).
4. رندر فرم در `try/catch` است: هر خطای آیندهٔ رندر ⇒ پیام
   «نمایش فرم این بخش ناموفق بود…» در همان بخش، نه فرم خالی.
5. `openRequestForm` هیچ‌گاه rejection بی‌صاحب تولید نمی‌کند؛ پیام
   «فرم درخواست نمایش داده نشد؛ دوباره تلاش کنید.» در بخش می‌ماند.

## ۵) گارد `test:portal:farm-render` (۱۱ بررسی)

1. ماتریس `meta` نامعتبر ⇒ بدون استثنا و همان تعداد نوع (۲۱).
2. برچسب فارسی بدون `meta` (و نبود کلید خام به‌عنوان متن دکمه).
3. `meta.types` فقط کوچک می‌کند (۲ نوع ⇒ ۲ تب).
4. نوع ناشناخته در `meta` تب نمی‌سازد و کاتالوگ کامل حفظ می‌شود.
5. **اجرای واقعی** `renderFarm` با `farm.meta = null` ⇒ فرم ساخته می‌شود.
6. **زنجیرهٔ گزارش‌شده** `switchFarmType → renderFarm` ⇒ بدون استثنا و با
   `portal-flow` (ویزارد مرحلهٔ ۱).
7. وجود `FARM_RENDER_FALLBACK_HTML` و استفادهٔ آن در `catch`.
8. `openRequestForm` خطا را می‌گیرد و پیام داخلی می‌دهد (نه rejection).
9. نبود `meta: null` و `meta: this.farm.meta` در سرویس.
10. وجود `metaSafe` + `FARM_TYPE_KEYS` و نبود `Array.isArray(meta.types)` در رندرر.
11. ثبت اسکریپت در `package.json` و `tools/gate.mjs`.

## ۶) دیپلوی

فقط دو فایل رفتاری تغییر کرده‌اند:

```text
Frontend/src/features/portal/portal.farm.js
Frontend/src/features/portal/portal.farm.renderer.js
```

…به‌همراه `Frontend/portal-farm-render-test.mjs` و مستندات (غیرضروری برای
اجرا). بعد از آپلود: **Ctrl+F5**.

## ۷) نتیجهٔ گیت

```text
npm run test:portal:farm-render → PASS 11/11
npm run gate                    → GATE-PASS (۷۴ گام)
```
