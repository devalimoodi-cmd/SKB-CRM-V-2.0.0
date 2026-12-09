-- Portal queue query: newest requests for one customer.
-- pgbench -f tools/load-tests/pgbench/portal-requests-by-customer.sql
\set customer_id random(1, 40)

SELECT id, request_type, status, created_at
FROM portal_requests
WHERE customer_id = :customer_id
ORDER BY created_at DESC
LIMIT 20;
