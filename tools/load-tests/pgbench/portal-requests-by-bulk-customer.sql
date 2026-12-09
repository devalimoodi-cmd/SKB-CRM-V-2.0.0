-- Bulk portal queue query. Pass -D id_min=... -D id_max=...
\set customer_id random(:id_min, :id_max)

SELECT id, request_type, status, created_at
FROM portal_requests
WHERE customer_id = :customer_id
ORDER BY created_at DESC
LIMIT 20;
