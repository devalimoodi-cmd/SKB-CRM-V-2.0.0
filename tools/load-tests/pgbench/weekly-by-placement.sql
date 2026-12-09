-- Portal week path: one placement + one week (unique index target).
-- pgbench -f tools/load-tests/pgbench/weekly-by-placement.sql
\set placement_id random(1, 40)
\set week_number random(1, 10)

SELECT id, week_number, weekly_weight, weekly_mortality
FROM weekly_management
WHERE chick_placement_id = :placement_id
  AND week_number = :week_number;
