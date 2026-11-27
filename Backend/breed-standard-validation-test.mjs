// ============================================================
// breed-standard-validation-test.mjs
// گارد رگرسیون برای باگ واقعی کشف‌شده در لودتست G5:
//   POST /api/breed-standards با week_number خارج از ۱..۱۲ به‌جای ۴۰۰،
//   خطای ۵۰۰ برمی‌گرداند (خطای اعتبارسنجی مدل به «خطای سرور» نگاشت می‌شد).
// اجرا: node breed-standard-validation-test.mjs   (در پوشهٔ Backend)
// ============================================================
import fs from "node:fs";
import path from "node:path";

const here = import.meta.dirname;
const src = fs.readFileSync(
  path.join(here, "controllers", "breedStandardController.js"),
  "utf8",
);

const results = [];
const check = (name, ok) => {
  results.push(Boolean(ok));
  console.log(`${ok ? "PASS" : "FAIL"} - ${name}`);
};

// خطاهای اعتبارسنجی مدل باید ۴۰۰ شوند، نه ۵۰۰
check(
  "نگاشت خطای Sequelize به ۴۰۰ (نه ۵۰۰)",
  /const validationStatusOf = \(error\) => \{/.test(src) &&
    /name === "SequelizeValidationError"/.test(src) &&
    /name === "SequelizeUniqueConstraintError"/.test(src) &&
    /return 400;/.test(src),
);

check(
  "هر دو مسیر create/update از همان نگاشت استفاده می‌کنند",
  (src.match(/errorResponse\(res, error\.message, validationStatusOf\(error\)\);/g) || [])
    .length === 2,
);

check(
  "شاخهٔ قدیمی «قبلاً ثبت شده ⇒ ۴۰۰ / بقیه ۵۰۰» حذف شده است",
  !src.includes('if (error.message.includes("قبلاً ثبت شده"))'),
);

// پیش‌اعتبارسنجی بازه‌های مدل با پیام روشن
check(
  "شماره هفته پیش از ساخت بررسی می‌شود (۱..۱۲)",
  /weekNumber < 1 \|\| weekNumber > 12/.test(src) &&
    src.includes("شماره هفته باید بین ۱ و ۱۲ باشد"),
);
check(
  "سن پیش از ساخت بررسی می‌شود (۱..۱۰۰)",
  /ageDays < 1 \|\| ageDays > 100/.test(src) && src.includes("سن باید بین ۱ و ۱۰۰ روز باشد"),
);
check(
  "وزن هدف پیش از ساخت بررسی می‌شود (۰.۰۱..۱۰)",
  /target < 0\.01 \|\| target > 10/.test(src) &&
    src.includes("وزن هدف باید بین ۰.۰۱ و ۱۰ کیلوگرم باشد"),
);
check(
  "سازگاری min/max با وزن هدف بررسی می‌شود",
  /minWeight > target/.test(src) && /maxWeight < target/.test(src) && /minWeight > maxWeight/.test(src),
);

// رگرسیون مستقیم: رشتهٔ «۵۰۰» نباید در مسیر create بماند
const createBody = src.slice(src.indexOf("const createBreedStandard"), src.indexOf("const updateBreedStandard"));
check("مسیر create هیچ پاسخ ۵۰۰ مستقیم ندارد", !/500\)/.test(createBody));

const failed = results.filter((value) => !value).length;
console.log(`\n${failed === 0 ? "✅ ALL PASS" : `❌ ${failed} FAILED`}`);
process.exit(failed === 0 ? 0 : 1);
