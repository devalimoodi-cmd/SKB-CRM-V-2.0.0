-- Bulk-data trend query. Pass -D id_min=... -D id_max=...
-- pgbench -D id_min=1000001 -D id_max=1010000 \
--   -f tools/load-tests/pgbench/weekly-by-bulk-customer.sql
\set customer_id random(:id_min, :id_max)

SELECT id, week_number, week_start_date, weekly_weight, weekly_mortality
FROM weekly_management
WHERE customer_id = :customer_id
ORDER BY week_start_date DESC, id DESC
LIMIT 20;
