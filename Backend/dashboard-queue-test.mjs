// ============================================================
// dashboard-queue-test.mjs
// تست خالص منطق ایندکس/وضعیت داشبورد (بدون دیتابیس)
// اجرا: node dashboard-queue-test.mjs
// ============================================================
import assert from "node:assert/strict";
import service from "./services/dashboardQueueService.js";

let checks = 0;
const check = (name, fn) => {
  try {
    fn();
    checks += 1;
    console.log(`PASS - ${name}`);
  } catch (error) {
    console.error(`FAIL - ${name}: ${error.message}`);
    process.exitCode = 1;
  }
};

const pad = (value) => String(value).padStart(2, "0");
const localDate = (daysAgo = 0) => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - daysAgo);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
const addDays = (value, days) => {
  const date = new Date(value);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const rowsFor = (placementDate, weeks, incomplete = new Set()) =>
  Array.from({ length: weeks }, (_, index) => {
    const week = index + 1;
    return {
      weekNumber: week,
      weekStartDate: addDays(placementDate, (week - 1) * 7),
      weekEndDate: addDays(placementDate, week * 7 - 1),
      complete: !incomplete.has(week),
    };
  });

check("calculateStatus: امروز = danger", () => {
  assert.equal(service.calculateStatus(localDate(0)), "danger");
});

check("calculateStatus: فردا = success", () => {
  assert.equal(service.calculateStatus(localDate(-1)), "success");
});

check("calculateStatus: سه روز بعد = normal", () => {
  assert.equal(service.calculateStatus(localDate(-3)), "normal");
});

check("calculateCurrentWeek: آینده = 1", () => {
  assert.equal(service.calculateCurrentWeek(localDate(-5)), 1);
});

check("calculateCurrentWeek: ۱۰ روز پیش = 2", () => {
  assert.equal(service.calculateCurrentWeek(localDate(10)), 2);
});

check("computeWeeklyFlags: ۱۰ هفتهٔ کامل + هفتهٔ جاریِ آینده = normal", () => {
  const placement = localDate(70);
  const flags = service.computeWeeklyFlags(
    placement,
    rowsFor(placement, 10),
  );
  assert.equal(flags.status, "normal");
  assert.deepEqual(flags.overdueWeeks, []);
});

check("computeWeeklyFlags: هفتهٔ ۱۰ ناقص و گذشته = danger", () => {
  const placement = localDate(70);
  const flags = service.computeWeeklyFlags(
    placement,
    rowsFor(placement, 10, new Set([10])),
  );
  assert.equal(flags.status, "danger");
  assert.ok(flags.overdueWeeks.includes(10));
});

check("computeWeeklyFlags: هفتهٔ ۱۱ غایب با مهلت ۲ روز آینده = success", () => {
  const placement = localDate(74);
  const flags = service.computeWeeklyFlags(
    placement,
    rowsFor(placement, 10),
  );
  assert.equal(flags.status, "success");
  assert.equal(flags.nearDeadline, true);
});

check("computeWeeklyFlags: هفتهٔ ۱۱ غایب با مهلت گذشته = danger", () => {
  const placement = localDate(77);
  const flags = service.computeWeeklyFlags(
    placement,
    rowsFor(placement, 10),
  );
  assert.equal(flags.status, "danger");
  assert.ok(flags.overdueWeeks.includes(11));
});

check("invalidate: بدون خطا و قابل فراخوانی", () => {
  assert.doesNotThrow(() => service.invalidate());
});

console.log(`\n${checks} checks passed`);
if (process.exitCode) process.exit(process.exitCode);
