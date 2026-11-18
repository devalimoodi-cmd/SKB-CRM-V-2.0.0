// ============================================================
// services/dashboardQueueService.js
// ایندکس کش‌شدهٔ «گله‌های فعال» برای داشبورد کارشناس
// ------------------------------------------------------------
// چرا؟ داشبورد قبلاً همهٔ جوجه‌ریزی‌ها را می‌خواند و برای هر ردیف
// چند کوئری جدا می‌زد (N+1 / 3N+1). با ۱۰۰K جوجه‌ریزی این به
// timeout می‌رسید. این سرویس:
//   ۱) یک‌بار ایندکس پایه + وضعیت‌ها را می‌سازد (single-flight)
//   ۲) ۵ دقیقه کش می‌کند (DASHBOARD_QUEUE_TTL_MS)
//   ۳) صفحه‌بندی/فیلتر را روی همان ایندکس انجام می‌دهد
//   ۴) جزئیات هر صفحه (هفته/SMS/بوکمارک) را فقط برای همان صفحه
//      با تعداد ثابتی کوئری می‌خواند
// ⚠️ این سرویس هیچ نوشتنی ندارد.
// ============================================================
"use strict";

const { QueryTypes } = require("sequelize");
const { sequelize } = require("../config/database");
const { parsePagination } = require("../utils/pagination");

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_TTL_MS = 5 * 60 * 1000;
const TTL_MS = Math.max(
  0,
  Number(process.env.DASHBOARD_QUEUE_TTL_MS || DEFAULT_TTL_MS),
);
const PAGE_TTL_MS = Math.max(
  0,
  Number(process.env.DASHBOARD_PAGE_CACHE_TTL_MS || 2000),
);
const pageCache = new Map();
const pageInflight = new Map();

const withPageCache = async (key, builder) => {
  if (PAGE_TTL_MS > 0) {
    const hit = pageCache.get(key);
    if (hit && Date.now() - hit.at < PAGE_TTL_MS) return hit.payload;
  }
  if (pageInflight.has(key)) return pageInflight.get(key);

  const promise = builder()
    .then((payload) => {
      if (PAGE_TTL_MS > 0) {
        pageCache.set(key, { at: Date.now(), payload });
        if (pageCache.size > 500) {
          const oldest = pageCache.keys().next().value;
          if (oldest) pageCache.delete(oldest);
        }
      }
      return payload;
    })
    .finally(() => {
      pageInflight.delete(key);
    });

  pageInflight.set(key, promise);
  return promise;
};

// ============================================================
// توابع خالص تاریخ/وضعیت — دقیقاً هم‌رفتار با dashboardController
// ============================================================
const toIsoDate = (value) => {
  const date = new Date(value);
  return date.toISOString().split("T")[0];
};

const calculateFlockAge = (placementDate) => {
  const today = new Date();
  const start = new Date(placementDate);
  if (start > today) return 0;
  return Math.floor((today - start) / DAY_MS) + 1;
};

const calculateCurrentWeek = (placementDate) => {
  const today = new Date();
  const start = new Date(placementDate);
  if (start > today) return 1;
  return Math.floor((today - start) / DAY_MS / 7) + 1;
};

const calculateWeekRange = (placementDate, weekNumber) => {
  const start = new Date(placementDate);
  if (start > new Date()) {
    const today = new Date();
    return {
      weekStartDate: toIsoDate(today),
      weekEndDate: toIsoDate(today),
    };
  }
  const weekStart = new Date(start);
  weekStart.setDate(start.getDate() + (weekNumber - 1) * 7);
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekStart.getDate() + 6);
  return {
    weekStartDate: toIsoDate(weekStart),
    weekEndDate: toIsoDate(weekEnd),
  };
};

const calculateStatus = (weekEndDate) => {
  const diffDays = Math.ceil(
    (new Date(weekEndDate) - new Date()) / DAY_MS,
  );
  if (diffDays <= 0) return "danger";
  if (diffDays <= 2) return "success";
  return "normal";
};

// ============================================================
// وضعیت هر سالن بر اساس رکوردهای هفتگی (هم‌منطق با کنترلر قبلی)
// ============================================================
// نسخهٔ سبک برای ساخت ایندکس: فقط status را برمی‌گرداند
// (بدون آرایه‌های recorded/complete/overdue) تا ۱۰۰K گله سریع پردازش شود.
const computeWeeklyStatusOnly = (placementDate, rows, todayInput = new Date()) => {
  const todayStart = new Date(todayInput);
  todayStart.setHours(0, 0, 0, 0);

  const placementStart = new Date(placementDate);
  placementStart.setHours(0, 0, 0, 0);
  const mondayAnchor = new Date(placementStart);
  mondayAnchor.setDate(
    placementStart.getDate() - ((placementStart.getDay() + 6) % 7),
  );

  const rowByWeek = new Map();
  let lastRowWeek = 0;
  let week1Start = mondayAnchor;

  for (const row of rows || []) {
    const week = Number(row.weekNumber);
    if (!Number.isFinite(week)) continue;
    rowByWeek.set(week, row);
    if (week > lastRowWeek) lastRowWeek = week;
    if (week === 1 && row.weekStartDate) {
      week1Start = new Date(row.weekStartDate);
      week1Start.setHours(0, 0, 0, 0);
    }
  }

  const currentWeek = calculateCurrentWeek(placementDate);
  const ceiling = Math.max(currentWeek, lastRowWeek) + 1;
  let nearDeadline = false;

  for (let week = 1; week <= ceiling; week += 1) {
    const row = rowByWeek.get(week);
    if (row?.complete) continue;

    const end = row?.weekEndDate
      ? new Date(row.weekEndDate)
      : new Date(week1Start);
    if (!row) {
      end.setDate(week1Start.getDate() + (week - 1) * 7 + 6);
    }
    end.setHours(0, 0, 0, 0);

    const diffDays = Math.ceil((end - todayStart) / DAY_MS);
    if (diffDays <= 0) return "danger";
    if (diffDays <= 2) nearDeadline = true;
  }

  return nearDeadline ? "success" : "normal";
};

const computeWeeklyFlags = (placementDate, rows, todayInput = new Date()) => {
  const todayStart = new Date(todayInput);
  todayStart.setHours(0, 0, 0, 0);

  const placementStart = new Date(placementDate);
  placementStart.setHours(0, 0, 0, 0);
  const mondayAnchor = new Date(placementStart);
  mondayAnchor.setDate(
    placementStart.getDate() - ((placementStart.getDay() + 6) % 7),
  );

  const rowByWeek = new Map();
  const recordedWeeks = [];
  const completeWeeks = [];
  let lastRowWeek = 0;
  let week1Start = mondayAnchor;

  for (const row of rows || []) {
    const week = Number(row.weekNumber);
    if (!Number.isFinite(week)) continue;
    rowByWeek.set(week, row);
    recordedWeeks.push(week);
    if (week > lastRowWeek) lastRowWeek = week;
    if (Number(week) === 1 && row.weekStartDate) {
      week1Start = new Date(row.weekStartDate);
      week1Start.setHours(0, 0, 0, 0);
    }
    if (row.complete) completeWeeks.push(week);
  }

  recordedWeeks.sort((a, b) => a - b);
  completeWeeks.sort((a, b) => a - b);

  const currentWeek = calculateCurrentWeek(placementDate);
  const ceiling = Math.max(currentWeek, lastRowWeek) + 1;
  const overdueWeeks = [];
  let nearDeadline = false;

  for (let week = 1; week <= ceiling; week += 1) {
    const row = rowByWeek.get(week);
    if (row?.complete) continue;

    const end = row?.weekEndDate
      ? new Date(row.weekEndDate)
      : new Date(week1Start);
    if (!row) {
      end.setDate(week1Start.getDate() + (week - 1) * 7 + 6);
    }
    end.setHours(0, 0, 0, 0);

    const diffDays = Math.ceil((end - todayStart) / DAY_MS);
    if (diffDays <= 0) {
      overdueWeeks.push(week);
    } else if (diffDays <= 2) {
      nearDeadline = true;
    }
  }

  const status =
    overdueWeeks.length > 0
      ? "danger"
      : nearDeadline
        ? "success"
        : "normal";

  return {
    status,
    recordedWeeks,
    completeWeeks,
    overdueWeeks,
    nearDeadline,
    rows: rows || [],
  };
};

// ============================================================
// ایندکس پایه و کش
// ============================================================
const BASE_SQL = `
  SELECT
    p.id AS "id",
    p.customer_id AS "customerId",
    p.unit_id AS "unitId",
    p.hall_id AS "hallId",
    p.flock_id AS "flockId",
    p.placement_date AS "placementDate",
    p.flock_number AS "flockNumber",
    f.status AS "flockStatus",
    f.placement_date AS "flockPlacementDate",
    c.full_name AS "customerName",
    c.farm_name AS "farmName",
    c.mobile_number AS "mobile",
    c.county AS "county",
    c.province AS "province",
    h.hall_name AS "hallName",
    h.service_expert_id AS "serviceExpertId",
    u.unit_name AS "unitName",
    b.name AS "breedName"
  FROM chick_placements p
  JOIN customer_personal_information c ON c.id = p.customer_id
  JOIN halls h ON h.id = p.hall_id
  LEFT JOIN flocks f ON f.id = p.flock_id
  LEFT JOIN units u ON u.id = p.unit_id
  LEFT JOIN chicken_breeds b ON b.id = p.breed_id
  WHERE p.is_active = true
`;

const WEEKLY_SQL = `
  SELECT
    w.chick_placement_id AS "placementId",
    w.week_number AS "weekNumber",
    w.week_start_date AS "weekStartDate",
    w.week_end_date AS "weekEndDate",
    (w.weekly_weight IS NOT NULL
      AND w.weekly_mortality IS NOT NULL
      AND w.weekly_feed_intake IS NOT NULL) AS "complete"
  FROM weekly_management w
  JOIN chick_placements p ON p.id = w.chick_placement_id
  JOIN flocks f ON f.id = p.flock_id
  WHERE p.is_active = true AND f.status = 'active'
`;

let cache = null;
let refreshPromise = null;

const sortPlacements = (a, b) => {
  const dateCompare = String(b.placementDate).localeCompare(String(a.placementDate));
  if (dateCompare !== 0) return dateCompare;
  return Number(b.id) - Number(a.id);
};

const sortFlocks = (a, b) => {
  const dateCompare = String(a.firstDate).localeCompare(String(b.firstDate));
  if (dateCompare !== 0) return dateCompare;
  return Number(a.id) - Number(b.id);
};

const buildCache = async () => {
  const startedAt = Date.now();
  const placements = await sequelize.query(BASE_SQL, {
    type: QueryTypes.SELECT,
  });
  const weeklyRows = await sequelize.query(WEEKLY_SQL, {
    type: QueryTypes.SELECT,
  });
  const customerCountRows = await sequelize.query(
    `SELECT count(*)::int AS count
     FROM customer_personal_information
     WHERE active = true`,
    { type: QueryTypes.SELECT },
  );

  const rowsByPlacement = new Map();
  for (const row of weeklyRows) {
    const placementId = Number(row.placementId);
    if (!rowsByPlacement.has(placementId)) {
      rowsByPlacement.set(placementId, []);
    }
    rowsByPlacement.get(placementId).push(row);
  }

  const byId = new Map();
  const placementQueues = { danger: [], success: [], normal: [] };
  const placementCounts = { danger: 0, success: 0, normal: 0 };
  const flockStatusById = new Map();
  const flockFirstDate = new Map();
  const expertFlockIds = new Map();

  for (const placement of placements) {
    const placementDate = placement.placementDate;
    const week = calculateCurrentWeek(placementDate);
    const range = calculateWeekRange(placementDate, week);
    const status = calculateStatus(range.weekEndDate);

    placement.status = status;
    placement.weekNumber = week;
    placement.weekStartDate = range.weekStartDate;
    placement.weekEndDate = range.weekEndDate;
    placement.flockAge = calculateFlockAge(placementDate);
    placement.daysRemaining =
      status === "danger"
        ? 0
        : status === "success"
          ? Math.ceil((new Date(range.weekEndDate) - new Date()) / DAY_MS)
          : -1;

    placementQueues[status].push(placement);
    placementCounts[status] += 1;
    byId.set(Number(placement.id), placement);

    if (
      placement.serviceExpertId !== null &&
      placement.serviceExpertId !== undefined
    ) {
      const expertId = Number(placement.serviceExpertId);
      if (!expertFlockIds.has(expertId)) expertFlockIds.set(expertId, new Set());
      if (placement.flockId !== null && placement.flockId !== undefined) {
        expertFlockIds.get(expertId).add(Number(placement.flockId));
      }
    }

    if (placement.flockStatus !== "active") continue;
    if (placement.flockId === null || placement.flockId === undefined) continue;

    const flockId = Number(placement.flockId);
    const rows = rowsByPlacement.get(Number(placement.id)) || [];
    const flockPlacementStatus = computeWeeklyStatusOnly(placementDate, rows);

    const previous = flockStatusById.get(flockId);
    if (
      !previous ||
      flockPlacementStatus === "danger" ||
      (flockPlacementStatus === "success" && previous === "normal")
    ) {
      flockStatusById.set(flockId, flockPlacementStatus);
    }

    const firstDate = placement.flockPlacementDate || placementDate;
    const previousFirst = flockFirstDate.get(flockId);
    if (!previousFirst || String(firstDate) < String(previousFirst)) {
      flockFirstDate.set(flockId, firstDate);
    }
  }

  placementQueues.danger.sort(sortPlacements);
  placementQueues.success.sort(sortPlacements);
  placementQueues.normal.sort(sortPlacements);

  const flockEntries = [];
  const flockCounts = { danger: 0, success: 0, normal: 0 };
  for (const [flockId, status] of flockStatusById.entries()) {
    flockEntries.push({
      id: flockId,
      status,
      firstDate: flockFirstDate.get(flockId) || "",
    });
  }
  flockEntries.sort(sortFlocks);

  const flockQueues = { danger: [], success: [], normal: [] };
  for (const entry of flockEntries) {
    flockQueues[entry.status].push(entry.id);
    flockCounts[entry.status] += 1;
  }

  const allPlacements = [
    ...placementQueues.danger,
    ...placementQueues.success,
    ...placementQueues.normal,
  ].sort(sortPlacements);

  return {
    generatedAt: Date.now(),
    buildMs: Date.now() - startedAt,
    placements: allPlacements,
    byId,
    placementQueues,
    placementCounts,
    flockStatusById,
    flockQueues,
    flockCounts,
    allFlocks: flockEntries.map((entry) => entry.id),
    expertFlockIds,
    customerCount: Number(customerCountRows[0]?.count || 0),
  };
};

const startRefresh = () => {
  if (refreshPromise) return refreshPromise;
  refreshPromise = buildCache()
    .then((next) => {
      cache = next;
      return next;
    })
    .catch((error) => {
      if (cache) {
        console.warn(
          "⚠️ بازسازی ایندکس داشبورد ناموفق بود؛ از کش قبلی استفاده می‌شود:",
          error.message,
        );
        return cache;
      }
      throw error;
    })
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
};

const getIndex = async () => {
  // Stale-while-revalidate: بعد از warm-up، درخواست‌ها هیچ‌وقت
  // پشت بازسازی چندثانیه‌ای نمی‌مانند؛ نسخهٔ قبلی فوراً برمی‌گردد
  // و بازسازی در پس‌زمینه انجام می‌شود.
  if (cache) {
    if (Date.now() - cache.generatedAt >= TTL_MS) startRefresh();
    return cache;
  }
  return startRefresh();
};

const invalidate = () => {
  cache = null;
  pageCache.clear();
};

const warm = async () => {
  try {
    await getIndex();
  } catch (error) {
    console.warn("⚠️ warm-up ایندکس داشبورد ناموفق بود:", error.message);
  }
};

// ============================================================
// /dashboard/flocks — قرارداد قبلی حفظ می‌شود
// ============================================================
const buildActiveFlocksPayload = async (query = {}) => {
  const index = await getIndex();
  const { page, limit, offset } = parsePagination(query, {
    defaultLimit: 20,
  });
  const status = String(query.status || "all");
  const search = String(query.search || "").trim().toLowerCase();

  const filtered = index.placements.filter((item) => {
    if (status !== "all" && item.status !== status) return false;
    if (!search) return true;
    const name = String(item.customerName || "").toLowerCase();
    const farm = String(item.farmName || "").toLowerCase();
    return name.includes(search) || farm.includes(search);
  });

  const pageRows = filtered.slice(offset, offset + limit);
  const placementIds = pageRows.map((item) => Number(item.id));
  const customerIds = [
    ...new Set(pageRows.map((item) => Number(item.customerId)).filter(Boolean)),
  ];

  const weeksByPlacement = new Map();
  const bookmarksByPlacement = new Map();
  const smsByPlacement = new Map();

  if (placementIds.length) {
    const weekRows = await sequelize.query(
      `SELECT chick_placement_id AS "placementId", week_number AS "weekNumber"
       FROM weekly_management
       WHERE chick_placement_id = ANY($1::int[])
       ORDER BY week_number ASC`,
      { bind: [placementIds], type: QueryTypes.SELECT },
    );
    for (const row of weekRows) {
      const id = Number(row.placementId);
      if (!weeksByPlacement.has(id)) weeksByPlacement.set(id, []);
      weeksByPlacement.get(id).push(Number(row.weekNumber));
    }

    const bookmarkRows = await sequelize.query(
      `SELECT flock_id AS "flockId", count(*)::int AS "count"
       FROM bookmarks
       WHERE status = 'active'
         AND flock_id = ANY($1::int[])
         AND customer_id = ANY($2::int[])
       GROUP BY flock_id`,
      { bind: [placementIds, customerIds], type: QueryTypes.SELECT },
    );
    for (const row of bookmarkRows) {
      bookmarksByPlacement.set(Number(row.flockId), Number(row.count) || 0);
    }

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date();
    endOfDay.setHours(23, 59, 59, 999);

    const smsRows = await sequelize.query(
      `SELECT s.flock_id AS "flockId", s.status, s.message_id AS "messageId",
              s.sent_at AS "sentAt", s.delivered_at AS "deliveredAt",
              u.id AS "senderId", u.first_name AS "firstName",
              u.last_name AS "lastName", u.username AS "username"
       FROM sms_logs s
       LEFT JOIN users u ON u.id = s.sent_by
       WHERE s.flock_id = ANY($1::int[])
         AND s.sent_at BETWEEN $2 AND $3
       ORDER BY s.sent_at DESC`,
      { bind: [placementIds, startOfDay, endOfDay], type: QueryTypes.SELECT },
    );
    for (const row of smsRows) {
      const id = Number(row.flockId);
      if (smsByPlacement.has(id)) continue;
      smsByPlacement.set(id, {
        status: row.status,
        message_id: row.messageId,
        sent_at: row.sentAt,
        delivered_at: row.deliveredAt,
        sender: row.senderId
          ? {
              id: row.senderId,
              first_name: row.firstName,
              last_name: row.lastName,
              username: row.username,
            }
          : null,
      });
    }
  }

  const flocks = pageRows.map((item) => ({
    customer: {
      id: item.customerId,
      name: item.customerName || "نامشخص",
      farmName: item.farmName || "نامشخص",
      phone: item.mobile || "-",
      city: item.county || "-",
      province: item.province || "-",
    },
    flock: {
      id: item.id,
      flockNumber: item.flockNumber,
      hallName: item.hallName || "سالن نامشخص",
      unitName: item.unitName || "-",
      breedName: item.breedName || "-",
      placementDate: item.placementDate,
      weekNumber: item.weekNumber,
      weekStartDate: item.weekStartDate,
      weekEndDate: item.weekEndDate,
      flockAge: item.flockAge,
      status: item.status,
      daysRemaining: item.daysRemaining,
      completedWeeks: weeksByPlacement.get(Number(item.id)) || [],
      bookmarkCount: bookmarksByPlacement.get(Number(item.id)) || 0,
    },
    smsLog: smsByPlacement.get(Number(item.id)) || null,
  }));

  return {
    flocks,
    pagination: {
      total: filtered.length,
      page,
      totalPages: Math.ceil(filtered.length / limit),
      limit,
    },
    summary: {
      dangerCount: index.placementCounts.danger,
      successCount: index.placementCounts.success,
      normalCount: index.placementCounts.normal,
      totalActiveFlocks: index.placements.length,
    },
  };
};

// ============================================================
// /dashboard/flock-cards — صفحه‌بندی سروری
// ============================================================
const normalizeRole = (value) =>
  String(value || "")
    .replace(
      /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu,
      "",
    )
    .trim();

const addSmsRow = (bucket, row) => {
  bucket.count += 1;
  if (!bucket.latest) {
    bucket.latest = {
      status: row.status,
      message_id: row.messageId,
      sent_at: row.sentAt,
      delivered_at: row.deliveredAt,
      sender: row.senderId
        ? {
            id: row.senderId,
            first_name: row.firstName,
            last_name: row.lastName,
            username: row.username,
          }
        : null,
    };
  }
  if (row.recipientRole) bucket.roles.add(normalizeRole(row.recipientRole));
};

const summarizeToday = (bucket, expectedRoles) => {
  const count = bucket?.count || 0;
  const roles = bucket?.roles ? Array.from(bucket.roles) : [];
  const remaining = expectedRoles.filter((role) => !roles.includes(role));
  return {
    count,
    latest: bucket?.latest || null,
    roles,
    remaining,
    allSent: count > 0 && remaining.length === 0,
  };
};

const getFlockCounts = (index, allowed) => {
  if (!allowed) {
    return {
      dangerCount: index.flockCounts.danger,
      successCount: index.flockCounts.success,
      normalCount: index.flockCounts.normal,
      total: index.allFlocks.length,
    };
  }
  const counts = { danger: 0, success: 0, normal: 0 };
  for (const flockId of allowed) {
    const status = index.flockStatusById.get(Number(flockId));
    if (status) counts[status] += 1;
  }
  return {
    dangerCount: counts.danger,
    successCount: counts.success,
    normalCount: counts.normal,
    total: counts.danger + counts.success + counts.normal,
  };
};

const buildActiveFlockCardsPayload = async (query = {}, user = {}) => {
  const index = await getIndex();
  const { page, limit, offset } = parsePagination(query, {
    defaultLimit: 5,
    maxLimit: 50,
  });
  const status = ["danger", "success", "normal"].includes(String(query.status))
    ? String(query.status)
    : "all";

  const expertMode = user?.role === "expert" && user?.id;
  const allowed = expertMode
    ? index.expertFlockIds.get(Number(user.id)) || new Set()
    : null;

  const queue =
    status === "all" ? index.allFlocks : index.flockQueues[status] || [];
  const candidates = allowed
    ? queue.filter((flockId) => allowed.has(Number(flockId)))
    : queue;

  const pageFlockIds = candidates.slice(offset, offset + limit);
  const counts = getFlockCounts(index, allowed);

  if (!pageFlockIds.length) {
    return {
      flocks: [],
      pagination: {
        total: candidates.length,
        page,
        totalPages: Math.ceil(candidates.length / limit),
        limit,
      },
      summary: counts,
    };
  }

  const placements = await sequelize.query(
    `SELECT
       p.id, p.customer_id AS "customerId", p.unit_id AS "unitId",
       p.hall_id AS "hallId", p.flock_id AS "flockId",
       p.placement_date AS "placementDate", p.flock_number AS "flockNumber",
       p.is_active AS "isActive",
       f.flock_number AS "flockFlockNumber",
       f.placement_date AS "flockPlacementDate",
       f.unit_id AS "flockUnitId",
       fu.unit_name AS "flockUnitName",
       fu.manager_name AS "flockManagerName",
       fu.manager_phone AS "flockManagerPhone",
       c.full_name AS "customerName", c.farm_name AS "farmName",
       c.mobile_number AS "mobile", c.county AS "county",
       c.province AS "province",
       h.hall_name AS "hallName", h.service_expert_id AS "serviceExpertId",
       b.name AS "breedName"
     FROM chick_placements p
     JOIN flocks f ON f.id = p.flock_id
     JOIN customer_personal_information c ON c.id = p.customer_id
     JOIN halls h ON h.id = p.hall_id
     LEFT JOIN units fu ON fu.id = f.unit_id
     LEFT JOIN chicken_breeds b ON b.id = p.breed_id
     WHERE p.flock_id = ANY($1::int[]) AND f.status = 'active'
     ORDER BY f.placement_date ASC, p.id ASC`,
    { bind: [pageFlockIds], type: QueryTypes.SELECT },
  );

  const placementIds = placements.map((item) => Number(item.id));
  const unitIds = [
    ...new Set(
      placements.map((item) => Number(item.flockUnitId)).filter(Boolean),
    ),
  ];
  const unitExpertRows = unitIds.length
    ? await sequelize.query(
        `SELECT unit_id AS "unitId", expert_name AS "expertName",
                expert_phone AS "expertPhone"
         FROM unit_experts
         WHERE deleted_at IS NULL AND unit_id = ANY($1::int[])`,
        { bind: [unitIds], type: QueryTypes.SELECT },
      )
    : [];

  const weeklyRows = placementIds.length
    ? await sequelize.query(
        `SELECT chick_placement_id AS "placementId",
                week_number AS "weekNumber",
                week_start_date AS "weekStartDate",
                week_end_date AS "weekEndDate",
                weekly_weight AS "weeklyWeight",
                weekly_mortality AS "weeklyMortality",
                weekly_feed_intake AS "weeklyFeedIntake"
         FROM weekly_management
         WHERE chick_placement_id = ANY($1::int[])`,
        { bind: [placementIds], type: QueryTypes.SELECT },
      )
    : [];

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date();
  endOfDay.setHours(23, 59, 59, 999);

  const smsRows = await sequelize.query(
    `SELECT s.flock_id AS "flockId", s.flock_period_id AS "flockPeriodId",
            s.recipient_role AS "recipientRole", s.status,
            s.message_id AS "messageId", s.sent_at AS "sentAt",
            s.delivered_at AS "deliveredAt",
            u.id AS "senderId", u.first_name AS "firstName",
            u.last_name AS "lastName", u.username AS "username"
     FROM sms_logs s
     LEFT JOIN users u ON u.id = s.sent_by
     WHERE s.sent_at BETWEEN $1 AND $2
       AND (s.flock_id = ANY($3::int[]) OR s.flock_period_id = ANY($4::int[]))
     ORDER BY s.sent_at DESC`,
    {
      bind: [startOfDay, endOfDay, placementIds, pageFlockIds],
      type: QueryTypes.SELECT,
    },
  );

  const expertIds = [
    ...new Set(
      placements
        .map((item) => Number(item.serviceExpertId))
        .filter((value) => Number.isFinite(value) && value > 0),
    ),
  ];
  const expertNameById = new Map();
  if (expertIds.length) {
    const expertRows = await sequelize.query(
      `SELECT id, first_name AS "firstName", last_name AS "lastName"
       FROM users WHERE id = ANY($1::int[])`,
      { bind: [expertIds], type: QueryTypes.SELECT },
    );
    for (const row of expertRows) {
      expertNameById.set(
        Number(row.id),
        `${row.firstName || ""} ${row.lastName || ""}`.trim() ||
          `کارشناس ${row.id}`,
      );
    }
  }

  const unitExpertsByUnit = new Map();
  for (const row of unitExpertRows) {
    const unitId = Number(row.unitId);
    if (!unitExpertsByUnit.has(unitId)) unitExpertsByUnit.set(unitId, []);
    unitExpertsByUnit.get(unitId).push({
      expert_name: row.expertName,
      expert_phone: row.expertPhone,
    });
  }

  const weekRowsByPlacement = new Map();
  for (const row of weeklyRows) {
    const id = Number(row.placementId);
    if (!weekRowsByPlacement.has(id)) weekRowsByPlacement.set(id, []);
    weekRowsByPlacement.get(id).push({
      weekNumber: Number(row.weekNumber),
      weekStartDate: row.weekStartDate,
      weekEndDate: row.weekEndDate,
      complete:
        row.weeklyWeight !== null &&
        row.weeklyMortality !== null &&
        row.weeklyFeedIntake !== null,
    });
  }

  const todaySmsByPlacement = new Map();
  const todaySmsByFlock = new Map();
  for (const row of smsRows) {
    if (row.flockId !== null && row.flockId !== undefined) {
      const placementId = Number(row.flockId);
      if (!todaySmsByPlacement.has(placementId)) {
        todaySmsByPlacement.set(placementId, {
          count: 0,
          latest: null,
          roles: new Set(),
        });
      }
      addSmsRow(todaySmsByPlacement.get(placementId), row);
    }
    if (row.flockPeriodId !== null && row.flockPeriodId !== undefined) {
      const flockId = Number(row.flockPeriodId);
      if (!todaySmsByFlock.has(flockId)) {
        todaySmsByFlock.set(flockId, {
          count: 0,
          latest: null,
          roles: new Set(),
        });
      }
      addSmsRow(todaySmsByFlock.get(flockId), row);
    }
  }

  const placementsByFlock = new Map();
  for (const row of placements) {
    const flockId = Number(row.flockId);
    if (!placementsByFlock.has(flockId)) placementsByFlock.set(flockId, []);
    placementsByFlock.get(flockId).push(row);
  }

  const flocks = [];
  for (const flockId of pageFlockIds.map(Number)) {
    const rows = placementsByFlock.get(flockId) || [];
    const activePlacements = rows.filter((item) => item.isActive);
    if (!activePlacements.length) continue;

    const first = activePlacements[0];
    const cust = {
      id: first.customerId,
      full_name: first.customerName,
      farm_name: first.farmName,
      mobile_number: first.mobile,
      county: first.county,
      province: first.province,
    };
    const unitRow = {
      id: first.flockUnitId,
      unit_name: first.flockUnitName,
      manager_name: first.flockManagerName,
      manager_phone: first.flockManagerPhone,
      experts: unitExpertsByUnit.get(Number(first.flockUnitId)) || [],
    };

    const primaryExpert =
      unitRow.experts.find((item) => item.expert_phone) ||
      unitRow.experts[0] ||
      null;
    const expectedRecipients = [];
    if (primaryExpert?.expert_phone) {
      expectedRecipients.push({
        role: "کارشناس فارم",
        name: primaryExpert.expert_name || "کارشناس",
        mobile: primaryExpert.expert_phone,
      });
    }
    if (unitRow.manager_phone) {
      expectedRecipients.push({
        role: "مدیر فارم",
        name: unitRow.manager_name || "مدیر",
        mobile: unitRow.manager_phone,
      });
    }
    if (cust.mobile_number) {
      expectedRecipients.push({
        role: "مرغدار",
        name: cust.full_name || "مرغدار",
        mobile: cust.mobile_number,
      });
    }
    const expectedRoles = expectedRecipients.map((item) => item.role);

    const flagsByPlacement = new Map();
    for (const item of rows) {
      flagsByPlacement.set(
        Number(item.id),
        computeWeeklyFlags(
          item.placementDate,
          weekRowsByPlacement.get(Number(item.id)) || [],
        ),
      );
    }

    const halls = rows.map((item) => {
      const flags = flagsByPlacement.get(Number(item.id));
      const isActive = Boolean(item.isActive);
      const smsBucket = todaySmsByPlacement.get(Number(item.id)) || {
        count: 0,
        latest: null,
        roles: new Set(),
      };
      return {
        id: item.id,
        hallId: item.hallId,
        hallName: item.hallName || `سالن ${item.hallId}`,
        breedName: item.breedName || "-",
        isActive,
        placementDate: item.placementDate,
        ageDays: calculateFlockAge(item.placementDate),
        weekNumber: calculateCurrentWeek(item.placementDate),
        weekStartDate: calculateWeekRange(
          item.placementDate,
          calculateCurrentWeek(item.placementDate),
        ).weekStartDate,
        weekEndDate: calculateWeekRange(
          item.placementDate,
          calculateCurrentWeek(item.placementDate),
        ).weekEndDate,
        status: isActive ? flags.status : null,
        completedWeeks: flags.recordedWeeks,
        completeWeeks: flags.completeWeeks,
        overdueWeeks: isActive ? flags.overdueWeeks : [],
        smsLog: smsBucket.latest || null,
        smsToday: summarizeToday(smsBucket, expectedRoles),
        expert: item.serviceExpertId
          ? {
              id: item.serviceExpertId,
              name:
                expertNameById.get(Number(item.serviceExpertId)) || "نامشخص",
            }
          : null,
      };
    });

    const activeHalls = halls.filter((item) => item.isActive);
    const worstStatus =
      index.flockStatusById.get(flockId) ||
      (activeHalls.some((item) => item.status === "danger")
        ? "danger"
        : activeHalls.some((item) => item.status === "success")
          ? "success"
          : "normal");

    const expertAgg = new Map();
    for (const hall of activeHalls) {
      if (!hall.expert) continue;
      const entry = expertAgg.get(hall.expert.id) || {
        id: hall.expert.id,
        name: hall.expert.name,
        halls: [],
      };
      entry.halls.push(hall.hallName || `سالن ${hall.hallId}`);
      expertAgg.set(hall.expert.id, entry);
    }

    const flockBucket = todaySmsByFlock.get(flockId) || {
      count: 0,
      latest: null,
      roles: new Set(),
    };
    const flockPlacementDate = first.flockPlacementDate || first.placementDate;
    const flockWeek = calculateCurrentWeek(flockPlacementDate);
    const flockRange = calculateWeekRange(flockPlacementDate, flockWeek);

    flocks.push({
      customer: {
        id: cust.id,
        name: cust.full_name || "نامشخص",
        farmName: cust.farm_name || "نامشخص",
        city: cust.county || cust.province || "-",
        phone: cust.mobile_number || "-",
      },
      flock: {
        id: flockId,
        flockNumber: first.flockFlockNumber ?? first.flockNumber,
        unitId: first.flockUnitId,
        unitName: unitRow.unit_name || "-",
        placementDate: flockPlacementDate,
        flockAge: calculateFlockAge(flockPlacementDate),
        weekNumber: flockWeek,
        weekStartDate: flockRange.weekStartDate,
        weekEndDate: flockRange.weekEndDate,
        status: worstStatus,
        halls,
        smsToday: summarizeToday(flockBucket, expectedRoles),
        experts: Array.from(expertAgg.values()),
      },
    });
  }

  return {
    flocks,
    pagination: {
      total: candidates.length,
      page,
      totalPages: Math.ceil(candidates.length / limit),
      limit,
    },
    summary: counts,
  };
};

const getActiveFlocksPayload = (query = {}) =>
  withPageCache(`flocks:${JSON.stringify(query)}`, () =>
    buildActiveFlocksPayload(query),
  );

const getActiveFlockCardsPayload = (query = {}, user = {}) =>
  withPageCache(
    `cards:${user?.role || "staff"}:${user?.id || 0}:${JSON.stringify(query)}`,
    () => buildActiveFlockCardsPayload(query, user),
  );

module.exports = {
  // payloads
  getActiveFlocksPayload,
  getActiveFlockCardsPayload,
  // cache lifecycle
  getIndex,
  invalidate,
  warm,
  // pure helpers (tests)
  calculateFlockAge,
  calculateCurrentWeek,
  calculateWeekRange,
  calculateStatus,
  computeWeeklyFlags,
};
