# بازبینی موج ۱۴.۱۷ — حذف «آخرین فعالیت‌ها» از سایدبار پورتال

## درخواست
> «از منوی سایدبار توی پورتال مشتری گزینهٔ «آخرین فعالیت‌ها» نمی‌خاد باشه چون
> کاربر گیج می‌کنه.»

## تغییرها

| فایل | تغییر |
|---|---|
| `Frontend/src/pages/portal.html` | حذف کامل بلوک `<details class="portal-nav__recent-block">` (سه کارت «گله‌های من / آخرین هفته‌ها / آخرین بازدیدها») |
| `Frontend/src/features/portal/portal.service.js` | حذف `this.el("portalFlocks"/"portalWeeks"/"portalVisits")` و سه خط رندر |
| `Frontend/src/features/portal/portal.renderer.js` | حذف اکسپورت‌های `renderFlocks`/`renderWeeks`/`renderVisits` (کد مرده؛ `emptyRow` برای فهرست‌های دیگر ماند) |
| `Frontend/src/features/portal/portal.app.css` | حذف قواعد `.portal-nav__recent-*` و `.portal-home-recent__grid` |
| تست‌ها | `portal-app-shell-test` و `customer-portal-guard-test` حالا **نبودِ** این شناسه‌ها را الزام می‌کنند |

## نتیجه
- داده‌ای حذف نشد: KPIها در «خانه» و فهرست‌های کامل در پنل‌های تخصصی
  (گله‌ها/هفته‌ها/بازدیدها) باقی‌اند؛ فقط تکرار گیج‌کنندهٔ Drawer رفت.
- CSS و JS مرده پاک شد (بودجهٔ CSS پورتال سبک‌تر).
