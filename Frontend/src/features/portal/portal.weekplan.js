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
import { treeAccordion } from "./portal.tree.js";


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

// ✅ ۱۴.۱۰ — هر سالن یک پنل ساده (بدون آکاردئون تو در تو)
const hallPanel = (placement, plan, hallById, canWrite, index) =>
  `<section class="portal-week-hall" data-week-hall-panel="${escapeHtml(placement.id)}"${
    index === 0 ? "" : " hidden"
  }>
    <div class="portal-week-hall__head">
      <span class="portal-week-hall__name">
        <i class="fas fa-door-open" aria-hidden="true"></i>
        ${escapeHtml(hallNameOf(placement, hallById))}
      </span>
      <span class="portal-week-hall__date">
        جوجه‌ریزی: ${escapeHtml(jalaliDate(placement.placement_date))}
      </span>
      <span class="portal-week-hall__count">${faNumber(plan.length)} هفته</span>
    </div>
    <ul class="portal-week-list">${plan
      .map((week) => weekCard(week, placement, canWrite))
      .join("")}</ul>
  </section>`;

// ✅ ۱۴.۱۰ — چیپ‌های انتخاب سالن داخل همان گله (فقط وقتی بیش از یک سالن است)
const hallChips = (plans, hallById) => {
  if (!Array.isArray(plans) || plans.length < 2) return "";
  return `<div class="portal-week-halls" role="group" aria-label="انتخاب سالن">
    ${plans
      .map(
        (row, index) => `<button type="button"
          class="portal-week-hall__chip${index === 0 ? " is-active" : ""}"
          data-week-hall="${escapeHtml(row.placement.id)}"
          aria-pressed="${index === 0 ? "true" : "false"}">
          <i class="fas fa-door-open" aria-hidden="true"></i>
          ${escapeHtml(hallNameOf(row.placement, hallById))}
        </button>`,
      )
      .join("")}
  </div>`;
};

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

export const renderWeekPlan = (data = {}, { canWrite = false } = {}) => {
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

  const options = groups
    .map(
      (group) =>
        `<option value="${escapeHtml(group.key)}">گلهٔ ${escapeHtml(
          group.flockNumber ?? "—",
        )}${group.placementDate ? ` — ${escapeHtml(jalaliDate(group.placementDate))}` : ""}${
          group.isEnded
            ? " — پایان‌یافته"
            : group.shouldWarn
              ? " — بیش از ۱۰ هفته"
              : ""
        }</option>`,
    )
    .join("");

  const blocks = groups
    .map((group) => {
      const totalWeeks = group.plans.reduce((sum, row) => sum + row.plan.length, 0);
      const recorded = group.plans.reduce(
        (sum, row) => sum + row.plan.filter((week) => week.recorded).length,
        0,
      );
      // ✅ ۱۴.۲ — وضعیت زمانی گله: پایان‌یافته / آلارم ۱۰ هفته / عادی
      const ageText =
        group.ageDays === null || group.ageDays === undefined
          ? ""
          : ` · سن: ${faNumber(group.ageDays)} روز${
              group.ageWeeks ? ` (${faNumber(group.ageWeeks)} هفته)` : ""
            }`;
      const stateLabel = group.isEnded
        ? "پایان‌یافته"
        : group.shouldWarn
          ? "بیش از ۱۰ هفته"
          : "";
      const subtitle = `${
        group.placementDate ? `جوجه‌ریزی: ${jalaliDate(group.placementDate)}` : ""
      }${ageText}${
        group.isEnded && group.endedAt ? ` · پایان: ${jalaliDate(group.endedAt)}` : ""
      }`;
      const badge = [stateLabel, `${faNumber(recorded)} از ${faNumber(totalWeeks)} هفته ثبت‌شده`]
        .filter(Boolean)
        .join(" · ");
      const alarm = group.shouldWarn
        ? `<div class="portal-week-alert portal-week-alert--danger" role="alert">
             <i class="fas fa-triangle-exclamation" aria-hidden="true"></i>
             <span><strong>گله از ۱۰ هفته گذشته است.</strong> پایان دوره را ثبت کنید تا هفته‌های اضافه ساخته نشود.</span>
           </div>`
        : "";

      return `<div class="portal-week-group${
        group.isEnded ? " portal-week-group--ended" : ""
      }" data-week-flock-group="${escapeHtml(group.key)}"${
        group.isEnded ? ' data-week-flock-ended="true"' : ""
      }${group.shouldWarn ? ' data-week-flock-alarm="true"' : ""}>${treeAccordion({
        id: `week-flock-${group.key}`,
        title: `گلهٔ ${faNumber(group.flockNumber ?? "—")}`,
        subtitle,
        badge,
        level: 1,
        // گلهٔ بسته پیش‌فرض بسته می‌ماند تا با گلهٔ فعال اشتباه نشود
        open: !group.isEnded,
        body: `${alarm}${hallChips(group.plans, hallById)}${group.plans
          .map((row, index) =>
            hallPanel(
              row.placement,
              row.plan,
              hallById,
              canWrite && !group.isEnded,
              index,
            ),
          )
          .join("")}`,
      })}</div>`;
    })
    .join("");

  return `<div class="portal-week-plan" data-week-plan>
    <div class="portal-week-plan__toolbar">
      <label class="portal-week-plan__filter">
        <span>انتخاب گله</span>
        <select data-week-flock-filter>${options}</select>
      </label>
      <span class="portal-week-plan__hint">هفته‌ها از تاریخ جوجه‌ریزی ساخته می‌شوند؛ تاریخ‌ها را سیستم تعیین می‌کند و حداکثر ${faNumber(
        maxWeeks,
      )} هفته نمایش داده می‌شود.</span>
    </div>
    <div class="portal-week-plan__groups">${blocks}</div>
  </div>`;
};
