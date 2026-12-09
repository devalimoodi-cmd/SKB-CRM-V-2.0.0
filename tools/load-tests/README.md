# SKB-CRM load tests (local only)

This folder is **git-ignored**. It builds an isolated PostgreSQL database,
seeds synthetic data, runs k6 against a second backend process on `:5100`,
and runs pgbench against the test DB only.

> The main database `SKB-CRM` is only read once, by `pg_dump --schema-only`.
> No data is copied from it and no write is ever sent to it.

## Safety rules

- Test DB name must contain `loadtest` (`SKB-CRM-loadtest`).
- `bootstrap.mjs` refuses the main DB name.
- `--recreate` is explicit; the default never drops an existing DB.
- `start-test-backend.ps1` forces `DB_NAME` to the test DB.
- SMS is forced to sandbox/disabled; OTP and captcha are off.
- No production code is changed by these scripts.

## Prerequisites

- Node.js (the backend already has `pg`, `bcryptjs`, `jsonwebtoken`, `dotenv`).
- PostgreSQL 18 tools at `C:\Program Files\PostgreSQL\18\bin`.
- k6 installed at `C:\Program Files\k6\k6.exe` (winget: `GrafanaLabs.k6`).

## 1. Build and seed the test DB

From the repo root:

```powershell
node tools/load-tests/setup/bootstrap.mjs --recreate
```

This does:

1. create `SKB-CRM-loadtest`
2. `pg_dump --schema-only` from `SKB-CRM`
3. restore the schema into the test DB
4. create 40 customers + 42 users + 40 units + 40 halls + 40 flocks + 40 placements + 400 weekly rows
5. seed the four default `customer_types` and disable `auto_welcome_sms`
6. mark migration files as applied in `SequelizeMeta`

Re-run without rebuilding the schema:

```powershell
node tools/load-tests/setup/bootstrap.mjs --reuse
```

Synthetic logins:

- customers: `loadcust1` … `loadcust40` / `LoadTest!123`
- staff: `loadadmin`, `loadexpert` / `LoadTest!123`

## 2. Generate JWT fixtures

```powershell
node tools/load-tests/setup/make-jwt.mjs
```

Writes `fixtures/jwts.json` (ignored). Tokens have no `sid`; the test backend
must run with `ENFORCE_SINGLE_SESSION=false` (the production default).

## 3. Start the isolated backend

```powershell
powershell -ExecutionPolicy Bypass -File tools/load-tests/setup/start-test-backend.ps1
```

The script sets:

```text
PORT=5100
DB_NAME=SKB-CRM-loadtest
NODE_ENV=development
RATE_LIMIT_DISABLED=true
ACTIVITY_LOG_ENABLED=false
CAPTCHA_ENABLED=false
LOGIN_OTP_ENFORCE=false
ENFORCE_SINGLE_SESSION=false
SMS_MODE=sandbox
SMS_API_KEY_SANDBOX=disabled
PERMISSIONS_ENFORCE=true
LOGIN_OTP_TEST_CODE=111111
```

`LOGIN_OTP_TEST_CODE` is the e2e OTP hook (`services/otpRules.testCode()`: honoured
**only** outside production, null in production). It must equal `OTP_TEST_CODE` in
`config/env.loadtest`; together they let `04-uploads.js` complete the portal
mobile-change confirmation without reading the SMS sandbox.

`/health` is **not** public: it requires a staff token. Use `/api/ping` for the
public probe.

## 4. k6 profiles

```powershell
$env:BASE_URL = "http://127.0.0.1:5100"
$env:PROFILE   = "public"   # public | protected | load | ramp | stress | all
& 'C:\Program Files\k6\k6.exe' run --quiet `
  --summary-export=tools/load-tests/results/run-summary.json `
  --out json=tools/load-tests/results/run.json `
  tools/load-tests/k6/public-and-protected.js
```

Profiles:

| PROFILE | What it does |
|---|---|
| `public` | `/api/ping`, `/api/public/site-content`; 20 VUs, 1m |
| `protected` | customer portal reads; 20 VUs, 1m |
| `load` | public + protected; 40 VUs total, 1m |
| `ramp` | mixed public/customer/staff; 0→10→50→100 VUs |
| `stress` | mixed; 0→50→150→250 VUs |
| `all` | sequential public → protected → ramp → stress |

Thresholds: `http_req_failed < 1%`, overall `p95 < 500ms`, `p99 < 1500ms`,
plus endpoint-specific p95 limits.

### Dashboard-only stress (after the N+1 fix)

```powershell
$env:BASE_URL = "http://127.0.0.1:5100"
$env:VUS = "50"
$env:DURATION = "30s"
& 'C:\Program Files\k6\k6.exe' run --quiet `
  --summary-export=tools/load-tests/results/dashboard-summary.json `
  --out json=tools/load-tests/results/dashboard.json `
  tools/load-tests/k6/dashboard-only.js
```

It calls `summary`, `flocks`, and the three card queues
(`danger/success/normal`) without mixing in the heavy `/api/weekly` page.

### Per-endpoint aggregation

The k6 summary only shows thresholded endpoints. To see every endpoint:

```powershell
node tools/load-tests/analyze/analyze-k6.mjs `
  tools/load-tests/results/run.json `
  tools/load-tests/results/run-endpoints.json
```

## 5. pgbench

Base seed (40 customers):

```powershell
$env:PGPASSWORD = "123"  # from Backend/.env in real use
& 'C:\Program Files\PostgreSQL\18\bin\pgbench.exe' `
  -h localhost -p 5432 -U postgres -d SKB-CRM-loadtest `
  -n -c 10 -j 2 -T 30 -P 10 `
  -f tools/load-tests/pgbench/weekly-by-customer.sql
```

Bulk seed:

```powershell
node tools/load-tests/setup/seed-bulk.mjs --count=100000 --weeks=10   # --count = --customers
```

The bulk seed records `manifest.bulk` (customers, weeks, id range, row counts)
so `verify-fixtures.mjs` and the analysis step can prove the dataset size.

Bulk pgbench:

```powershell
& 'C:\Program Files\PostgreSQL\18\bin\pgbench.exe' `
  -h localhost -p 5432 -U postgres -d SKB-CRM-loadtest `
  -n -c 10 -j 2 -T 30 -P 10 `
  -D id_min=1000001 -D id_max=1100000 `
  -f tools/load-tests/pgbench/weekly-by-bulk-customer.sql
```

Bulk customer IDs are contiguous: `1000001 .. 1000000+N`.
The bulk seed also creates 1 portal request per bulk customer.

## 6. Report

Results are recorded in [`docs/LOAD-TEST-RESULTS.md`](../../docs/LOAD-TEST-RESULTS.md).

Every run owns `docs/load-tests/reports/<runId>/`, and `manifest.json` is the
single index of what happened (write it only through `lib/manifest.mjs`):

| field | meaning |
| --- | --- |
| `dataset` | derived from the real seed: `portal120-bulk10k`, never a hard-coded label |
| `thresholdsHash` | sha256 of `config/thresholds.mjs`; two runs are comparable only when it matches |
| `planned` / `required` | every artifact the report expects; `required` must exist for acceptance |
| `artifacts` | key → file actually written (`preflight`, `verifyFixtures`, `coverage`, `roleMatrix`, `cleanup`, …) |
| `steps` | key → `{ ok, counts, finishedAt }` for each step that ran |
| `invariants` | `dbRowsLeftAfterCleanup`, `filesLeftAfterCleanup` from `cleanup.json` |
| `status` | lifecycle only: `preflight-ok` → `seeded` → `verified` → `cleaned` |

Per-step pass/fail is `steps[key].ok`; a green re-run therefore cannot leave a
stale failure behind in `status`.

### 6.1 Coverage suites

```powershell
# 147 GETs → 138 executed + 9 registered skips (plan §6.1)
node tools/load-tests/build/build-coverage-plan.mjs
node tools/load-tests/coverage/run-sweep.mjs            # compares coverage.json with golden.json
node tools/load-tests/coverage/run-sweep.mjs --accept   # review the diff, then re-baseline

# role × endpoint grid + 7 negative cases (plan §6.2)
node tools/load-tests/build/build-role-matrix-plan.mjs
node tools/load-tests/coverage/run-suite.mjs --script=02-role-matrix.js --prefix=LTRM --artifact=role-matrix.json

# write classes (plan §6.3) — 162 executed (18 denied) + 12 delegated
node tools/load-tests/build/build-write-plan.mjs
node tools/load-tests/coverage/run-suite.mjs --script=03-write-classes.js --prefix=LTWC --artifact=write-classes.json
node tools/load-tests/coverage/run-suite.mjs --script=04-uploads.js      --prefix=LTUP --artifact=uploads.json
```

All builders stamp `runId` into the plan and refuse to run against a plan from
another run, so rebuild them after every `preflight.mjs`.

`build-write-plan.mjs` is the write-suite ledger: it prints
`174 = 162 executed (18 denied) + 12 delegated + 0 pending` and refuses to run
when a matrix write has no disposition, a spec is not in the matrix, or a `uses`
reference has no producer. The 12 upload-flagged routes belong to
`04-uploads.js` (`--prefix=LTUP`) and **all 12 are executed**. Expected result:
`162/162` with 2 documented `absent` (`POST /api/dashboard/send-bulk-sms`,
`PUT /api/users/:id/preferences` conditional mounts) and `12/12`, `mismatches 0`,
exit `0` — twice in a row.

⚠️ **Build in order.** `build-coverage-plan` creates every probe row the suites
consume — including the two staged `login_challenges` for the portal mobile chain
and the probe user — so running only `build-write-plan` keeps stale ids (404s) and
a consumed OTP challenge. `build → build → suites` is the only supported order.

⚠️ **OTP constants must match.** `OTP_TEST_CODE` (`config/env.loadtest`) has to
equal the test backend's `LOGIN_OTP_TEST_CODE`. When it does not, the confirmation
case fails with `PORTAL_OTP_INVALID — the test backend must run with
LOGIN_OTP_TEST_CODE=…`. The sandbox SMS host does not resolve here, so
`mobile/request` answers 429 `PORTAL_OTP_FAILED` (its case accepts `200|201|429`)
and the build stages the challenges itself.

## 7. Stop / cleanup

Stop the isolated backend with **Ctrl+C** in the terminal where
`start-test-backend.ps1` is running. If you launched it with `Start-Process`,
stop it by its process id instead.

Tear down the fixtures of the current run (rows **and** files), then prove it:

```powershell
node tools/load-tests/setup/cleanup.mjs             # delete + restore + verify
node tools/load-tests/setup/cleanup.mjs --verify    # re-check only, deletes nothing
node tools/load-tests/setup/cleanup.mjs --dry-run   # print counts, roll back
node tools/load-tests/setup/cleanup.mjs --all-runs  # every lt<tag>_ fixture left behind
node tools/load-tests/setup/cleanup.mjs --include-bulk  # also drop bulk+*@example.test
```

`cleanup.mjs` selects fixtures by the run tag in their names only (never by
"created recently"), deletes in foreign-key order, restores class-B rows from
`tools/load-tests/.run/<runTag>/snapshots.json` when it exists, removes
`Backend/uploads/<runTag>` and `Backend/private/portal_documents/<runTag>` plus
any tag-named file, and writes `cleanup.json` into the report directory and the
run's `manifest.json`. Exit code `1` means `dbRowsLeftAfterCleanup > 0`,
`filesLeftAfterCleanup > 0` or a snapshot hash did not converge — never ignore it.

Bulk data (`bulk+%@example.test`, ids `1000001 .. 1000000+N`) is shared by every
run and is **not** removed unless you pass `--include-bulk`.

## 8. Gate (write mode is opt-in)

```powershell
node tools/gate.mjs --with-loadtests          # or: tools\gate.ps1 -WithLoadTests
```

Runs the 62 guard steps as usual, then `build-coverage-plan` → `build-write-plan`
→ `03-write-classes.js` → `04-uploads.js`, each with its own log under
`.gate-logs/loadtests-*.txt`. It starts with a `GET /api/ping` probe, so a stopped
backend is one clear line (`/api/ping unreachable`) instead of a failure cascade.
Without the flag nothing changes: the gate stays offline and fast.

Dropping the test DB is optional and must be explicit:

```sql
DROP DATABASE "SKB-CRM-loadtest";
```

Do **not** run that against `SKB-CRM`.
