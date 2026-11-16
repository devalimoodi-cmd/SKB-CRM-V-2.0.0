// ============================================================
// features/portal/portal.weekplan.js
// خط زمانی هفته‌های گله در پورتال مشتری
// ------------------------------------------------------------
//  • هفته‌ها از تاریخ جوجه‌ریزی هر سالن ساخته می‌شوند.
//  • هفته‌های ثبت‌شده روی همان خط زمانی merge می‌شوند.
//  • هر ردیف: شماره، تاریخ شمسی، سن، وضعیت، پیشنهاد کارشناس،
//    دکمهٔ ثبت/ویرایش.
// ============================================================
import { faNumber, jalaliDate } from "./portal.renderer.js";
import { buildWeekPlan } from "./portal.farm.weeks.js";
import { treeAccordion } from "./portal.tree.js";

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });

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
      .map((row) => esc(row.name || row.description || "پیشنهاد"))
      .join("، ")}</span>
  </div>`;
};

const weekRow = (week, placement, canWrite) => {
  const status = weekStatus[week.status] || weekStatus.missing;
  const action = canWrite
    ? week.recorded
      ? `<button type="button" class="portal-btn portal-btn--small" data-farm-action="weekly_update"
           data-farm-weekly="${esc(week.week_id)}">
           <i class="fas fa-pen-to-square" aria-hidden="true"></i> ویرایش
         </button>`
      : `<button type="button" class="portal-btn portal-btn--small" data-farm-action="weekly_create"
           data-farm-placement="${esc(placement.id)}" data-farm-week-number="${esc(week.week_number)}">
           <i class="fas fa-calendar-plus" aria-hidden="true"></i> ثبت هفته
         </button>`
    : "";
  return `<li class="portal-week-row" data-week-status="${esc(week.status)}">
    <div class="portal-week-row__main">
      <span class="portal-week-row__number">هفتهٔ ${faNumber(week.week_number)}</span>
      <span class="portal-week-row__dates">
        ${esc(jalaliDate(week.week_start_date))} تا ${esc(jalaliDate(week.week_end_date))}
      </span>
      <span class="portal-week-row__age">سن: ${faNumber(week.flock_age_days)} روز</span>
      <span class="portal-week-badge portal-week-badge--${esc(status.tone)}">${esc(status.label)}</span>
      ${action}
    </div>
    ${suggestionAlert(week.suggestions)}
  </li>`;
};

const hallBlock = (placement, plan, hallById, canWrite) =>
  treeAccordion({
    id: `week-hall-${placement.id}`,
    title: hallNameOf(placement, hallById),
    subtitle: `جوجه‌ریزی: ${jalaliDate(placement.placement_date)}`,
    badge: `${faNumber(plan.length)} هفته`,
    level: 2,
    open: true,
    body: `<ul class="portal-week-list">${plan
      .map((week) => weekRow(week, placement, canWrite))
      .join("")}</ul>`,
  });

// ورودی: options (flocks/placements/halls) + هفته‌های خودم
export const buildFlockWeekPlans = ({
  flocks = [],
  placements = [],
  halls = [],
  weeks = [],
  today = null,
} = {}) => {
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
      groups.set(key, {
        key,
        flockNumber: flock.flock_number ?? placement.flock_number ?? null,
        placementDate: flock.placement_date || placement.placement_date || null,
        endedAt: flock.ended_at || null,
        status: flock.status || null,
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
            endDate: group.endedAt,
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
    .sort((a, b) => String(b.placementDate || "").localeCompare(String(a.placementDate || "")));
};

export const renderWeekPlan = (data = {}, { canWrite = false } = {}) => {
  const groups = buildFlockWeekPlans(data);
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
        `<option value="${esc(group.key)}">گلهٔ ${esc(
          group.flockNumber ?? "—",
        )}${group.placementDate ? ` — ${esc(jalaliDate(group.placementDate))}` : ""}</option>`,
    )
    .join("");

  const blocks = groups
    .map((group) => {
      const totalWeeks = group.plans.reduce((sum, row) => sum + row.plan.length, 0);
      const recorded = group.plans.reduce(
        (sum, row) => sum + row.plan.filter((week) => week.recorded).length,
        0,
      );
      return `<div class="portal-week-group" data-week-flock-group="${esc(group.key)}">${treeAccordion({
        id: `week-flock-${group.key}`,
        title: `گلهٔ ${faNumber(group.flockNumber ?? "—")}`,
        subtitle: group.placementDate ? `جوجه‌ریزی: ${jalaliDate(group.placementDate)}` : "",
        badge: `${faNumber(recorded)} از ${faNumber(totalWeeks)} هفته ثبت‌شده`,
        level: 1,
        open: true,
        body: group.plans
          .map((row) => hallBlock(row.placement, row.plan, hallById, canWrite))
          .join(""),
      })}</div>`;
    })
    .join("");

  return `<div class="portal-week-plan" data-week-plan>
    <div class="portal-week-plan__toolbar">
      <label class="portal-week-plan__filter">
        <span>انتخاب گله</span>
        <select data-week-flock-filter>${options}</select>
      </label>
      <span class="portal-week-plan__hint">هفته‌ها از تاریخ جوجه‌ریزی ساخته می‌شوند؛ تاریخ‌ها را سیستم تعیین می‌کند.</span>
    </div>
    <div class="portal-week-plan__groups">${blocks}</div>
  </div>`;
};
