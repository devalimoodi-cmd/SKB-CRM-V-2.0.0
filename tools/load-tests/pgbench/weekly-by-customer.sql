-- Portal trend query: latest weeks for one customer.
-- pgbench -f tools/load-tests/pgbench/weekly-by-customer.sql
\set customer_id random(1, 40)

SELECT id, week_number, week_start_date, weekly_weight, weekly_mortality
FROM weekly_management
WHERE customer_id = :customer_id
ORDER BY week_start_date DESC, id DESC
LIMIT 20;
