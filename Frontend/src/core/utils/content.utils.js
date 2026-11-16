// ============================================================
// core/utils/content.utils.js
// کمک‌کننده‌های «اعمال محتوای مدیریت‌شده» روی DOM — فاز ۱۴.۰ (فاز ۳)
// ------------------------------------------------------------
//  🎯 قاعدهٔ مشترک صفحه‌ها (ورود/ثبت‌نام/درباره/تماس/راهنما):
//     متنِ پیش‌فرض داخل HTML می‌ماند و **فقط** وقتی مقدار
//     مدیریت‌شدهٔ سرور واقعاً متفاوت باشد بازنویسی می‌شود.
//     نتیجه: در حالت پیش‌فرض (جدول site_contents خالی) هیچ تغییری
//     در DOM رخ نمی‌دهد ⇒ ظاهر بایت‌به‌بایت همان قبل است.
//
//  ⚠️ این فایل فقط «نوشتن در DOM» است؛ اعتبارسنجی مقادیر
//     (href/src) در لایهٔ سرویس با safeHref/safeAsset انجام می‌شود.
// ============================================================

// فاصله/شکست خط/تورفتگی مارک‌آپ در مقایسه نادیده گرفته می‌شود
// (متن HTML چندخطی، با مقدار یک‌خطیِ سرور «یکی» است).
export const normalizeText = (value) =>
  String(value === null || value === undefined ? "" : value)
    .replace(/\s+/g, " ")
    .trim();

// متن را فقط در صورت تفاوت می‌نویسد؛ true = DOM عوض شد
export const applyText = (node, value) => {
  if (!node) return false;
  const text = String(value === null || value === undefined ? "" : value).trim();
  if (!text) return false;
  if (normalizeText(node.textContent) === normalizeText(text)) return false;
  node.textContent = text;
  return true;
};

// آدرس تصویر/متن جایگزین را فقط اگر داده شده باشد عوض می‌کند
// (src باید از قبل با safeAsset اعتبارسنجی شده باشد)
export const applyImage = (image, src, alt) => {
  if (!image) return false;
  let changed = false;

  const nextSrc = String(src === null || src === undefined ? "" : src).trim();
  if (nextSrc && image.getAttribute("src") !== nextSrc) {
    image.src = nextSrc;
    changed = true;
  }

  const nextAlt = String(alt === null || alt === undefined ? "" : alt).trim();
  if (nextAlt && image.getAttribute("alt") !== nextAlt) {
    image.alt = nextAlt;
    changed = true;
  }

  return changed;
};
