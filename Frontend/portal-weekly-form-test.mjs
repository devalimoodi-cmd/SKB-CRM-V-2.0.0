// ============================================================
//  گارد «فرم هفتگی گرافیکی + چیپ‌ها» — موج ۱۴.۹
// ------------------------------------------------------------
//  چه چیزی را قفل می‌کند؟
//   ۱) بخش‌بندی فیلدهای هفته (زمان‌بندی/تلفات و وزن/خوراک/سلامت/توضیح)
//      با ترتیب spec و بدون تغییر کلید یا اعتبارسنجی.
//   ۲) چیپ‌های انتخاب چندگانه: جست‌وجو، شمارنده، «همه/هیچ»، فرار HTML.
//   ۳) سازگاری خواندن: همان `data-farm-multi` / `data-farm-multi-value`.
//   ۴) سیم‌کشی سرور/کلاینت بدون کلید payload تازه و بدون تغییر بک‌اند.
//
//  اجرا:  npm run test:portal:weekly      (در پوشهٔ Frontend)
// ============================================================
import fs from "node:fs";
import path from "node:path";

const here = import.meta.dirname;
const ROOT = path.join(here, "..");

const results = [];
const check = (name, ok, extra = "") => {
  results.push(Boolean(ok));
  console.log(`${ok ? "PASS" : "FAIL"} - ${name}${extra ? " :: " + extra : ""}`);
};

const read = (rel) => {
  try {
    return fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/^\uFEFF/, "");
  } catch {
    return "";
  }
};

const RULES = await import("./src/features/portal/portal.farm.rules.js");
const CHIPS = await import("./src/features/portal/portal.chips.js");

const RENDERER = read("Frontend/src/features/portal/portal.farm.renderer.js");
const FARM = read("Frontend/src/features/portal/portal.farm.js");
const READERS = read("Frontend/src/features/portal/portal.farm.readers.js");
const CSS = read("Frontend/src/features/portal/portal.inline.css");
const BACKEND_RULES = read("Backend/services/portalRequestRules.js");

const weeklySpec = RULES.farmSpecOf("weekly_create");

// ============================================================
// ۱) بخش‌بندی فیلدهای هفته
// ============================================================
check(
  "۱۴.۹ · هر فیلد هفته یک بخش معتبر دارد و ترتیب بخش‌ها درست است",
  weeklySpec.every(
    (field) =>
      !field.section || Boolean(RULES.FARM_FIELD_SECTIONS[field.section]),
  ) &&
    RULES.farmSectionsOf(weeklySpec.filter((field) => field.section))
      .map((section) => section.key)
      .join(",") === "time,performance,feed,health,notes" &&
    // فیلدهای بیرون از دسته‌ها (انتخاب دوره + یادداشت کارشناس) بی‌قاب می‌مانند
    RULES.farmSectionsOf(weeklySpec).filter((section) => section.key === "default")
      .length >= 1,
);

check(
  "۱۴.۹ · متادیتای بخش‌ها: عنوان + آیکون + تُن برای هر پنج بخش",
  ["time", "performance", "feed", "health", "notes"].every((key) => {
    const meta = RULES.FARM_FIELD_SECTIONS[key];
    return (
      meta &&
      String(meta.title || "").length > 2 &&
      /^fa-[a-z-]+$/.test(meta.icon) &&
      ["info", "create", "warn", "edit", "muted"].includes(meta.tone)
    );
  }),
);

check(
  "۱۴.۹ · گروه‌بندی پیوسته: فیلدهای بدون بخش جدا و بی‌قاب می‌مانند",
  (() => {
    const sample = [
      { key: "a", section: "feed" },
      { key: "b", section: "feed" },
      { key: "c" },
      { key: "d", section: "notes" },
    ];
    const groups = RULES.farmSectionsOf(sample);
    return (
      groups.map((group) => group.key).join(",") === "feed,default,notes" &&
      groups[0].fields.length === 2 &&
      groups[1].fields[0].key === "c" &&
      groups[1].title === "" &&
      RULES.farmSectionsOf([]).length === 0
    );
  })(),
);

check(
  "۱۴.۹ · کلیدها/اعتبارسنجی دست‌نخورده: همان فیلدها و همان پنج آرایه",
  weeklySpec.length === 16 &&
    RULES.FARM_PAYLOAD_KEYS.weekly_create.join(",") ===
      [
        "chick_placement_id",
        "week_number",
        "week_start_date",
        "week_end_date",
        "flock_age_days",
        "weekly_mortality",
        "weekly_weight",
        "daily_feed_intake",
        "weekly_feed_intake",
        "blackout_hours",
        "disease_ids",
        "vaccine_ids",
        "medicine_ids",
        "feed_type_ids",
        "additional_notes",
        "note",
      ].join(",") &&
    weeklySpec.filter((field) => field.required).length === 7 &&
    weeklySpec.filter((field) => field.type === "multi").length === 4,
);

// ============================================================
// ۲) چیپ‌های انتخاب چندگانه
// ============================================================
const picker = CHIPS.renderChipPicker({
  key: "disease_ids",
  label: "بیماری‌ها",
  items: [
    { id: 3, name: "برونشیت" },
    { id: 7, name: "نیوکاسل" },
    { id: 9, name: "<script>x</script>" },
  ],
  chosen: ["7"],
  hint: "با جست‌وجو سریع‌تر پیدا کنید",
});

check(
  "۱۴.۹ · چیپ‌ها: قرارداد خواندن فرم حفظ شده (data-farm-multi)",
  /data-farm-multi="disease_ids"/.test(picker) &&
    /data-chip-picker="disease_ids"/.test(picker) &&
    (picker.match(/data-farm-multi-value="/g) || []).length === 3 &&
    /input type="checkbox" data-farm-multi-value="7" checked/.test(picker) &&
    READERS.includes('`[data-farm-multi="${key}"] input:checked`'),
);

check(
  "۱۴.۹ · چیپ‌ها: جست‌وجو + «همه/هیچ» + شمارنده + حالت خالی",
  /data-chip-search/.test(picker) &&
    /data-chip-all/.test(picker) &&
    /data-chip-none/.test(picker) &&
    /data-chip-count/.test(picker) &&
    /data-chip-empty/.test(picker) &&
    /data-chip-name="/.test(picker) &&
    // شمارندهٔ اولیه از انتخاب‌های پیش‌پر (۱ انتخاب)
    /data-chip-count>۱ انتخاب</.test(picker),
);

check(
  "۱۴.۹ · چیپ‌ها: نام‌ها فرار می‌شوند و انتخاب‌شده کلاس می‌گیرد",
  !/<script>/.test(picker) &&
    /&lt;script&gt;/.test(picker) &&
    /portal-chip is-selected/.test(picker) &&
    // بدون گزینه ⇒ پیام راهنما (نه فقط «هیچ»)
    CHIPS.renderChipPicker({ key: "x", label: "واکسن‌ها", items: [] }).includes(
      "تعریف نشده است",
    ),
);

check(
  "۱۴.۹ · شمارنده: صفر ⇒ «بدون انتخاب» و n ⇒ «n انتخاب» با ارقام فارسی",
  CHIPS.chipCountLabel(0) === "بدون انتخاب" &&
    CHIPS.chipCountLabel("3") === "۳ انتخاب" &&
    CHIPS.chipCountLabel(-2) === "بدون انتخاب",
);

// ============================================================
// ۳) سیم‌کشی رندر و رویدادها
// ============================================================
check(
  "۱۴.۹ · رندر: multiBox از چیپ‌ها استفاده می‌کند و بخش‌ها با آیکون می‌آیند",
  /renderChipPicker\(\{/.test(RENDERER) &&
    /import \{ renderChipPicker \} from "\.\/portal\.chips\.js"/.test(RENDERER) &&
    /farmSectionsOf\(spec\)/.test(RENDERER) &&
    /portal-form__section portal-form__section--/.test(RENDERER) &&
    /portal-form__legend/.test(RENDERER) &&
    /portal-form__grid/.test(RENDERER) &&
    /section\.fields\.map\(renderFarmField\)/.test(RENDERER),
);

check(
  "۱۴.۹ · سرویس: جست‌وجو/همه-هیچ/شمارنده سیم‌کشی شده‌اند",
  /chipPickerOf\(node\)/.test(FARM) &&
    /refreshChipPicker\(picker\)/.test(FARM) &&
    /filterChipPicker\(picker/.test(FARM) &&
    /setAllChips\(picker/.test(FARM) &&
    /\[data-chip-search\]/.test(FARM) &&
    /\[data-chip-all\]/.test(FARM) &&
    /\[data-chip-none\]/.test(FARM) &&
    /\[data-farm-multi-value\]/.test(FARM) &&
    /chipCountLabel/.test(FARM),
);

check(
  "۱۴.۹ · CSS: بخش‌ها/چیپ‌ها + بدون لایهٔ شناور و قفل سرریز",
  /\.portal-form__section \{/.test(CSS) &&
    /\.portal-form__legend \{/.test(CSS) &&
    /\.portal-form__grid \{/.test(CSS) &&
    /\.portal-chips \{/.test(CSS) &&
    /\.portal-chip \{/.test(CSS) &&
    /\.portal-chip\.is-selected/.test(CSS) &&
    /\.portal-chips__grid \{[\s\S]{0,160}overflow-y: auto/.test(CSS) &&
    /font-size: 16px/.test(CSS) &&
    !/position:\s*fixed/.test(CSS) &&
    !/overflow:\s*(hidden|clip)/.test(CSS) &&
    !/z-index:\s*1[0-9]{3}/.test(CSS),
);

// ============================================================
// ۴) بدون تغییر بک‌اند/قرارداد
// ============================================================
check(
  "۱۴.۹ · بدون تغییر بک‌اند: هیچ کلید/اعتبارسنجی تازه‌ای اضافه نشده",
  RULES.FARM_TYPE_KEYS.length === 21 &&
    !/section:|chips:|portal-form__|portal-chip/.test(BACKEND_RULES) &&
    /weekly_create: WEEKLY_PORTAL_KEYS/.test(BACKEND_RULES),
);

// ============================================================
// خروجی
// ============================================================
const failed = results.filter((ok) => !ok).length;
console.log(
  `\n${failed === 0 ? "PASS" : "FAIL"} — ${results.length - failed}/${results.length} بررسی موفق`,
);
process.exit(failed === 0 ? 0 : 1);

