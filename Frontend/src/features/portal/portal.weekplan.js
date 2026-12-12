// ============================================================
// features/portal/portal.weekplan.js
// خط زمانی هفته‌های گله در پورتال مشتری
// ------------------------------------------------------------
//  • هفته‌ها از تاریخ جوجه‌ریزی هر سالن ساخته می‌شوند.
//  • هفته‌های ثبت‌شده روی همان خط زمانی merge می‌شوند.
//  • هر ردیف: شماره، تاریخ شمسی، سن، وضعیت، پیشنهاد کارشناس،
//    دکمهٔ ثبت/ویرایش.
// ============================================================
import { escapeHtml } from "../../core/utils/string.utils.js";
import { faNumber, jalaliDate } from "./portal.renderer.js";
import { buildWeekPlan } from "./portal.farm.weeks.js";


const weekStatus = {
  recorded: { label: "ثبت‌شده", tone: "ok" },
  partial: { label: "ناقص", tone: "warn" },
  current: { label: "در جریان", tone: "current" },
  missing: { label: "ثبت‌نشده", tone: "muted" },
};

const flockKeyOf = (placement = {}) => {
  const flockId = Number(placement.flock_id);
  if (Number.isInteger(flockId) && flockId > 0) return `g:${flockId}`;
  const placementId = Number(placement.id);
  return Number.isInteger(placementId) && placementId > 0
    ? `p:${placementId}`
    : "";
};

const hallNameOf = (placement = {}, hallById = new Map()) =>
  hallById.get(Number(placement.hall_id)) ||
  `سالن ${placement.hall_id ?? "—"}`;

const suggestionAlert = (suggestions = []) => {
  const rows = Array.isArray(suggestions) ? suggestions : [];
  if (!rows.length) return "";
  return `<div class="portal-week-alert" role="status">
    <i class="fas fa-bell" aria-hidden="true"></i>
    <span><strong>پیشنهاد کارشناس:</strong> ${rows
      .map((row) => escapeHtml(row.name || row.description || "پیشنهاد"))
      .join("، ")}</span>
  </div>`;
};

// ✅ ۱۴.۱۰ — کارت هفته: اطلاعات ثبت‌شدهٔ همان هفته با «نمایش» باز می‌شود
//  (GET /portal/farm/weeklies/:id — از قبل وجود دارد، فقط خواندن)
const weekCard = (week, placement, canWrite) => {
  const status = weekStatus[week.status] || weekStatus.missing;
  const weekId = Number(week.week_id) || 0;
  const canView = Boolean(week.recorded && weekId > 0);
  const detailId = `week-detail-${weekId}`;

  const viewBtn = canView
    ? `<button type="button" class="portal-btn portal-btn--sm portal-action portal-action--view"
         data-week-open="${escapeHtml(weekId)}" aria-expanded="false" aria-controls="${escapeHtml(detailId)}">
         <i class="fas fa-eye" aria-hidden="true"></i>
         <span class="portal-action__label">نمایش</span>
       </button>`
    : "";

  const editBtn = canWrite
    ? week.recorded
      ? `<button type="button" class="portal-btn portal-btn--sm portal-action portal-action--edit"
           data-farm-action="weekly_update" data-farm-weekly="${escapeHtml(week.week_id)}">
           <i class="fas fa-pen-to-square" aria-hidden="true"></i>
           <span class="portal-action__label">ویرایش</span>
         </button>`
      : `<button type="button" class="portal-btn portal-btn--sm portal-action portal-action--create"
           data-farm-action="weekly_create"
           data-farm-placement="${escapeHtml(placement.id)}" data-farm-week-number="${escapeHtml(week.week_number)}">
           <i class="fas fa-calendar-plus" aria-hidden="true"></i>
           <span class="portal-action__label">ثبت هفته</span>
         </button>`
    : "";

  return `<li class="portal-week-card" data-week-card="${escapeHtml(weekId)}"
      data-week-status="${escapeHtml(week.status)}">
    <div class="portal-week-card__head">
      <span class="portal-week-card__title">
        <i class="fas fa-calendar-week" aria-hidden="true"></i>
        هفتهٔ ${faNumber(week.week_number)}
      </span>
      <span class="portal-week-badge portal-week-badge--${escapeHtml(status.tone)}">${escapeHtml(
        status.label,
      )}</span>
    </div>
    <div class="portal-week-card__meta">
      <span><i class="fas fa-clock" aria-hidden="true"></i>
        ${escapeHtml(jalaliDate(week.week_start_date))} تا ${escapeHtml(
          jalaliDate(week.week_end_date),
        )}
      </span>
      <span><i class="fas fa-hourglass-half" aria-hidden="true"></i>
        سن: ${faNumber(week.flock_age_days)} روز
      </span>
    </div>
    ${suggestionAlert(week.suggestions)}
    ${
      viewBtn || editBtn
        ? `<div class="portal-week-card__actions">${viewBtn}${editBtn}</div>`
        : ""
    }
    ${
      canView
        ? `<div class="portal-week-card__detail" id="${escapeHtml(detailId)}"
             data-week-detail="${escapeHtml(weekId)}" hidden></div>`
        : ""
    }
  </li>`;
};

const TILE_TONES = ["a", "b", "c", "d", "e"];
const tileTone = (index) => TILE_TONES[Math.abs(Number(index) || 0) % TILE_TONES.length];

// ✅ ۱۴.۲۰ — کاشی گله (سطح ۱): شماره، تاریخ، سالن‌ها و «x از y هفته»
const flockTile = (group, hallCount, recorded, total, tone = "a") =>
  `<button type="button" class="portal-tile portal-tile--flock portal-tile--tone-${tone}${
    group.isEnded ? " portal-tile--muted" : ""
  }" data-week-drill-flock="${escapeHtml(group.key)}"${
    group.isEnded ? ' data-week-flock-ended="true"' : ""
  }${group.shouldWarn ? ' data-week-flock-alarm="true"' : ""}>
    <span class="portal-tile__icon"><i class="fas fa-egg" aria-hidden="true"></i></span>
    <span class="portal-tile__title">گلهٔ ${faNumber(group.flockNumber ?? "—")}</span>
    <span class="portal-tile__meta">
      ${escapeHtml(jalaliDate(group.placementDate) || "بدون تاریخ")}
      · ${faNumber(hallCount)} سالن
    </span>
    <span class="portal-tile__badges">
      <span class="portal-week-badge portal-week-badge--${
        group.isEnded ? "muted" : group.shouldWarn ? "warn" : "ok"
      }">${escapeHtml(
        group.isEnded ? "پایان‌یافته" : group.shouldWarn ? "بیش از ۱۰ هفته" : "فعال",
      )}</span>
      <span class="portal-tile__note">${faNumber(recorded)} از ${faNumber(
        total,
      )} هفته ثبت‌شده</span>
    </span>
    <span class="portal-tile__cta">مشاهدهٔ سالن‌ها
      <i class="fas fa-chevron-left" aria-hidden="true"></i>
    </span>
  </button>`;

// ✅ ۱۴.۲۰ — کاشی سالن (سطح ۲): نام، تاریخ جوجه‌ریزی و تعداد هفته
const hallTile = (row, name, recorded, total, tone = "a") =>
  `<button type="button" class="portal-tile portal-tile--hall portal-tile--tone-${tone}" data-week-drill-hall="${escapeHtml(
    row.placement.id,
  )}">
    <span class="portal-tile__icon"><i class="fas fa-door-open" aria-hidden="true"></i></span>
    <span class="portal-tile__title">${escapeHtml(name)}</span>
    <span class="portal-tile__meta">جوجه‌ریزی: ${escapeHtml(
      jalaliDate(row.placement.placement_date),
    )}</span>
    <span class="portal-tile__badges">
      <span class="portal-week-badge portal-week-badge--ok">${faNumber(total)} هفته</span>
      <span class="portal-tile__note">${faNumber(recorded)} ثبت‌شده</span>
    </span>
    <span class="portal-tile__cta">مشاهدهٔ هفته‌ها
      <i class="fas fa-chevron-left" aria-hidden="true"></i>
    </span>
  </button>`;

// ✅ ۱۴.۲۰ — دکمهٔ برگشت ایکون‌دار + مسیر (breadcrumb)
const drillBack = (label) =>
  `<button type="button" class="portal-tile__back" data-week-drill-back
     aria-label="بازگشت به ${escapeHtml(label)}">
     <i class="fas fa-arrow-right" aria-hidden="true"></i>
     <span>${escapeHtml(label)}</span>
   </button>`;

const drillCrumbs = (items = []) =>
  `<nav class="portal-week-plan__crumbs" aria-label="مسیر">${items
    .map(
      (item, index) =>
        `<span class="portal-week-plan__crumb${
          index === items.length - 1 ? " is-current" : ""
        }">${escapeHtml(item)}</span>`,
    )
    .join('<i class="fas fa-chevron-left" aria-hidden="true"></i>')}</nav>`;

// ورودی: options (flocks/placements/halls) + هفته‌های خودم
export const buildFlockWeekPlans = ({
  flocks = [],
  placements = [],
  halls = [],
  weeks = [],
  today = null,
  // ✅ ۱۴.۳ — سقف نمایش هفته‌ها (از options.flock_limits سرور)
  maxWeeks = null,
} = {}) => {
  const weekLimit = Number(maxWeeks) > 0 ? Number(maxWeeks) : null;
  const hallById = new Map(
    (Array.isArray(halls) ? halls : []).map((hall) => [
      Number(hall.id),
      hall.hall_name || "",
    ]),
  );
  const flockById = new Map(
    (Array.isArray(flocks) ? flocks : []).map((flock) => [Number(flock.id), flock]),
  );
  const weeksByPlacement = new Map();
  (Array.isArray(weeks) ? weeks : []).forEach((week) => {
    const id = Number(week.chick_placement_id);
    if (!Number.isInteger(id) || id <= 0) return;
    if (!weeksByPlacement.has(id)) weeksByPlacement.set(id, []);
    weeksByPlacement.get(id).push(week);
  });

  const groups = new Map();
  (Array.isArray(placements) ? placements : []).forEach((placement) => {
    const key = flockKeyOf(placement);
    if (!key) return;
    if (!groups.has(key)) {
      const flockId = Number(placement.flock_id);
      const flock = flockById.get(flockId) || {};
      // ✅ ۱۴.۲ — «پایان‌یافته؟» از تقویم سرور می‌آید (flockTimeline)، نه
      //  از استنتاج کلاینت. fallback فقط برای پاسخ‌های قدیمی است.
      const isEnded =
        flock.is_ended === true ||
        placement.is_ended === true ||
        Boolean(flock.ended_at);
      const capDate =
        placement.cap_date ||
        flock.cap_date ||
        flock.ended_at ||
        placement.ended_on ||
        null;
      const ageDays =
        placement.age_days === null || placement.age_days === undefined
          ? null
          : Number(placement.age_days);
      const ageWeeks =
        placement.age_weeks === null || placement.age_weeks === undefined
          ? null
          : Number(placement.age_weeks);

      groups.set(key, {
        key,
        flockNumber: flock.flock_number ?? placement.flock_number ?? null,
        placementDate: flock.placement_date || placement.placement_date || null,
        endedAt: flock.ended_at || placement.ended_on || null,
        status: flock.status || null,
        isEnded,
        capDate,
        // ✅ ۱۴.۳ — پایان واقعی (بدون fallback) برای بریدن خط زمانی
        realEndOn: placement.real_end_on || flock.real_end_on || null,
        ageDays,
        ageWeeks,
        shouldWarn: placement.should_warn_10w === true,
        placements: [],
      });
    }
    groups.get(key).placements.push(placement);
  });

  return [...groups.values()]
    .map((group) => {
      const plans = group.placements
        .map((placement) => {
          const plan = buildWeekPlan({
            placement,
            weeks: weeksByPlacement.get(Number(placement.id)) || [],
            today,
            // ✅ ۱۴.۳ — گلهٔ بسته: خط زمانی فقط با «پایان واقعی» بریده می‌شود
            //  (اگر پایان واقعی نیست، endDate نمی‌دهیم تا buildWeekPlan
            //  به‌جای «تا امروز»، فقط هفته‌های ثبت‌شده را نگه دارد)
            endDate: group.isEnded && group.realEndOn ? group.capDate : null,
            isEnded: group.isEnded,
            endedOnReal: group.realEndOn,
            maxWeeks:
              weekLimit ||
              Number(placement.max_weeks) ||
              undefined,
          });
          return { placement, plan };
        })
        .filter((row) => row.plan.length)
        .sort((a, b) =>
          hallNameOf(a.placement, hallById).localeCompare(
            hallNameOf(b.placement, hallById),
            "fa",
          ),
        );
      return { ...group, plans };
    })
    .filter((group) => group.plans.length)
    // ✅ ۱۴.۲ — گله‌های باز اول؛ گلهٔ بسته دیگر «فعال» دیده نمی‌شود
    .sort((a, b) => {
      if (a.isEnded !== b.isEnded) return a.isEnded ? 1 : -1;
      return String(b.placementDate || "").localeCompare(
        String(a.placementDate || ""),
      );
    });
};

export const renderWeekPlan = (
  data = {},
  { canWrite = false, drill = {} } = {},
) => {
  // ✅ ۱۴.۳ — سقف نمایش هفته (خودِ سرور تعیین می‌کند؛ پیش‌فرض ۱۰)
  const maxWeeks =
    Number(data.maxWeeks) ||
    Number(data.flockLimits && data.flockLimits.max_weeks) ||
    10;
  const groups = buildFlockWeekPlans({ ...data, maxWeeks });
  if (!groups.length) {
    return `<div class="portal-views__empty">
      <i class="fas fa-calendar-days" aria-hidden="true"></i>
      هنوز گله‌ای با تاریخ جوجه‌ریزی برای ساخت هفته‌ها وجود ندارد.
    </div>`;
  }

  const hallById = new Map(
    (Array.isArray(data.halls) ? data.halls : []).map((hall) => [
      Number(hall.id),
      hall.hall_name || "",
    ]),
  );

  // ✅ ۱۴.۲۰ — حالت پیمایش (گله → سالن → هفته‌ها)
  const state = {
    flockKey: String((drill && drill.flockKey) || "").trim(),
    placementId: Number(drill && drill.placementId) || 0,
  };
  const group = groups.find((row) => row.key === state.flockKey) || null;

  // ---------- سطح ۱: کاشی گله‌ها ----------
  if (!group) {
    const tiles = groups
      .map((row, index) => {
        const total = row.plans.reduce((sum, item) => sum + item.plan.length, 0);
        const recorded = row.plans.reduce(
          (sum, item) => sum + item.plan.filter((week) => week.recorded).length,
          0,
        );
        return flockTile(row, row.plans.length, recorded, total, tileTone(index));
      })
      .join("");
    return `<div class="portal-week-plan" data-week-plan data-week-level="flocks">
      ${drillCrumbs(["گله‌های من"])}
      <p class="portal-week-plan__hint">
        <i class="fas fa-hand-pointer" aria-hidden="true"></i>
        روی کاشی گله بزنید تا سالن‌هایش را ببینید؛ بعد هفته‌های همان سالن.
      </p>
      <div class="portal-tile-grid" role="list">${tiles}</div>
    </div>`;
  }

  const totalWeeks = group.plans.reduce((sum, item) => sum + item.plan.length, 0);
  const recordedWeeks = group.plans.reduce(
    (sum, item) => sum + item.plan.filter((week) => week.recorded).length,
    0,
  );
  const alarm = group.shouldWarn
    ? `<div class="portal-week-alert portal-week-alert--danger" role="alert">
         <i class="fas fa-triangle-exclamation" aria-hidden="true"></i>
         <span><strong>گله از ۱۰ هفته گذشته است.</strong> پایان دوره را ثبت کنید تا هفته‌های اضافه ساخته نشود.</span>
       </div>`
    : "";

  // ---------- سطح ۲: کاشی سالن‌های همان گله ----------
  const selected = group.plans.find(
    (item) => Number(item.placement.id) === state.placementId,
  );
  if (!selected) {
    const tiles = group.plans
      .map((item, index) =>
        hallTile(
          item,
          hallNameOf(item.placement, hallById),
          item.plan.filter((week) => week.recorded).length,
          item.plan.length,
          tileTone(index),
        ),
      )
      .join("");
    return `<div class="portal-week-plan" data-week-plan data-week-level="halls">
      ${drillBack("همهٔ گله‌ها")}
      ${drillCrumbs([`گلهٔ ${group.flockNumber ?? "—"}`, "سالن‌ها"])}
      <p class="portal-week-plan__hint">
        ${faNumber(recordedWeeks)} از ${faNumber(totalWeeks)} هفته ثبت شده · روی کاشی سالن بزنید.
      </p>
      ${alarm}
      <div class="portal-tile-grid" role="list">${tiles}</div>
    </div>`;
  }

  // ---------- سطح ۳: هفته‌های سالن انتخاب‌شده ----------
  const hallName = hallNameOf(selected.placement, hallById);
  return `<div class="portal-week-plan" data-week-plan data-week-level="weeks">
    ${drillBack(`سالن‌های گلهٔ ${group.flockNumber ?? "—"}`)}
    ${drillCrumbs([`گلهٔ ${group.flockNumber ?? "—"}`, hallName])}
    <div class="portal-week-plan__head">
      <span class="portal-week-plan__title">
        <i class="fas fa-door-open" aria-hidden="true"></i>
        ${escapeHtml(hallName)}
      </span>
      <span class="portal-week-plan__hint">
        جوجه‌ریزی: ${escapeHtml(jalaliDate(selected.placement.placement_date))}
        · حداکثر ${faNumber(maxWeeks)} هفته
      </span>
    </div>
    ${alarm}
    <ul class="portal-week-list">${selected.plan
      .map((week) => weekCard(week, selected.placement, canWrite && !group.isEnded))
      .join("")}</ul>
  </div>`;
};

