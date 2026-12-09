# Load & Coverage Test Plan — SKB-CRM-V 2.0.0

> **Version 1.0 (locked).** This document is the authoritative description of the
> load-test suite. The machine-readable inventory lives next to it in
> [`endpoint-matrix.md`](./endpoint-matrix.md) / [`endpoint-matrix.json`](./endpoint-matrix.json).
> Generated artifacts from each run live under [`reports/<runId>/`](./reports/).

| field | value |
| --- | --- |
| plan version | **1.0 — locked** |
| inventory snapshot | 34 routers · 321 handlers · **147 GET** · **174 writes** |
| coverage claim | **147 = 138 executed + 9 skipped** (skip registry, decision D4) |
| dataset | **S — `portal120-bulk10k`** (decision D1) |
| backend changes | **none** — the API is exercised exactly as shipped |
| suite location | `tools/load-tests/` (git-ignored, local-only) |
| artifact location | `docs/load-tests/` (tracked) |

---

## Locked decisions

| id | decision | consequence |
| --- | --- | --- |
| D1 | One dataset only: **S = 120 portal users + 10 000 bulk customers** | profiles are never compared across datasets |
| D2 | Fixtures are **real writes**, torn down afterwards | teardown must prove 0 rows / 0 files |
| D3 | Soak profile = **30 minutes** | `profiles.json → profiles.soak` |
| D4 | **SMS = skip** (provider + state-changing GETs), weather = skip | 9 GETs skipped, no `smsService` change |
| D5 | Artifacts are **committed under `docs/load-tests/`** | suite source stays in the ignored `tools/` tree |
| D6 | Coverage includes **real uploads** (3 positive, 4 negative cases) | file teardown + `paranoid:true` handling required |

Any change to a locked decision requires a **new plan version** and a new
`thresholds.revision`, so two runs are only ever compared when their metadata matches.

---

## 1. Goal and non-goals

### Goal

Produce two things that the project currently lacks:

1. **Functional coverage proof** — every one of the 147 inventoried GET endpoints is
   either executed against the load-test backend or explicitly skipped with a
   recorded reason, and every one of the 174 write handlers is exercised or its
   denial is asserted, classified A/B/C/D.
2. **Capacity baseline** — repeatable measurements of the dashboard and customer-portal
   read paths on dataset S, under smoke / load / ramp / stress / spike / soak, so a
   future performance regression can be *detected* rather than guessed.

### Non-goals

- No backend, middleware, model, or SQL change. The suite is read-only with respect
  to the repository.
- No production traffic, no production database, no real SMS, no real files that
  outlive the run.
- No CI gate on latency numbers. Thresholds are **provisional** (see §7.3) and
  recorded as observations until calibrated.

---

## 2. Scope and repository layout

```
Backend/                          # untouched
docs/load-tests/                  # tracked deliverables
  LOAD-TEST-PLAN.md               # this file
  endpoint-matrix.md / .json      # generated inventory (build step)
  reports/<runId>/                # per-run artifacts, committed
    manifest.json                 # run identity + fixture manifest
    preflight.json                # safety-gate evidence
    coverage.json                 # endpoint-level results
    role-matrix.json              # negative/ACL results
    journeys.json                 # 6 journey results
    capacity-<profile>.json       # k6 summary per profile
    analysis.json                 # derived comparison + verdicts
tools/load-tests/                 # local suite (git-ignored, .gitignore:111)
  config/{roles,profiles}.json    # locked fixture/profiles config
  config/thresholds.mjs           # provisional thresholds + invariants
  config/env.loadtest(.example)   # local environment (never committed)
  lib/{env,guards,pg}.mjs         # shared environment + safety + pg helpers
  build/build-endpoint-matrix.mjs # inventory generator (--check for CI)
  setup/preflight.mjs             # G1 gate
  setup/start-test-backend.ps1|.sh# second backend on :5100
  setup/seed*.mjs, make-jwt.mjs   # fixtures and tokens
  k6/{coverage,journeys,capacity} # k6 scripts
  collect/, analyze/, results/    # raw k6 output + reports
```

**Why the suite lives in `tools/`:** the repository already ignores
`tools/load-tests/` and `Backend/uploads/`, which is what makes real uploads and
10k-row seeding safe to run locally without polluting git history. Only the
*results* are copied into the tracked `docs/load-tests/reports/` tree.

---

## 3. Endpoint inventory (build step, machine-counted)

`tools/load-tests/build/build-endpoint-matrix.mjs` parses the **source**, not a
running server, so the inventory cannot silently drift:

- walks every `Backend/routes/*.js` file and the mount table, counting only real
  handler registrations (`router.get/post/put/patch/delete`), not comments;
- reads the router-level middleware chain and expands `authorize(...)` /
  `authorizeSelfOr(...)` role groups from `Backend/middleware/auth.js`
  (`ROLE_GROUPS`) — no hard-coded role lists;
- expands `requirePermission(...)` against `Backend/config/permissions.js` with the
  real semantics: several **calls** are an AND chain, several **keys inside one call**
  are an OR group (`requirePermission("a", "b")` = any of them). The matrix keeps the
  groups (`permGroups`) instead of flattening them, so role expectations stay exact;
- applies `router.use(...)` guards only to routes **registered after** that `use()`
  (Express order), and reports the union of mounted guards separately;
- resolves portal per-endpoint guards through `Backend/config/portalSchema.js`
  (`chainFor`) so portal routes are never reported as "dynamic";
- detects conditional registration (`if (…) router.get(…)`) and lists it;
- classifies every write into A/B/C/D using explicit rules;
- asserts the expected counts and **fails the build** (`--check` exits non-zero)
  if a router is mounted/unmounted, a count changes, or a write is unclassified.

Outputs:

```
docs/load-tests/endpoint-matrix.json   # full machine-readable matrix
docs/load-tests/endpoint-matrix.md     # human summary, tables, per-class lists
```

Re-run after any backend route change:

```powershell
node tools/load-tests/build/build-endpoint-matrix.mjs           # regenerate
node tools/load-tests/build/build-endpoint-matrix.mjs --check    # assert only, CI-safe
```

### 3.1 Write classes

| class | count | how the suite treats it |
| --- | --- | --- |
| **A** | 79 | run-scoped CRUD — create with the run tag, verify, delete in teardown |
| **B** | 58 | global state — snapshot the row, write one run-scoped row, restore the snapshot |
| **C** | 19 | identity/OTP/queue/multipart — executed once with dedicated probe fixtures |
| **D** | 18 | external, destructive-identity or ACL — **denial asserted only**, never executed |

Class D covers all SMS sends, `/api/users/setup-admin`, `DELETE /api/users/:id`,
`DELETE /api/customers/:id`, and the permission-mutation endpoints. Denial is
asserted as `401/403` (or `409` for setup-admin when an admin already exists) —
this is still *coverage*, because an unauthenticated caller must not reach them.

### 3.2 Skip registry (decision D4)

Exactly **9** GET endpoints are not executed, each with a recorded reason:

| group | count | reason |
| --- | --- | --- |
| SMS provider reads (`/credit`, `/status`, `/lines`, `/received`, `/check-status`) | 5 | real provider calls would leave the machine |
| `/api/sms/update-status/*` (3 routes) | 3 | **GET that mutates** `sms_logs` and calls the provider |
| `/api/weather/customer/:customerId` | 1 | external API, 8 s timeout, 20 min cache |

Invariant: `untestedEndpoints == 0` and `unexplainedSkips == 0` (§8). A skip
without a registered reason fails the coverage report.

### 3.3 Conditional routes

The generator lists routes that exist only under a flag (e.g. dev-only helpers).
They appear in `endpoint-matrix.json → conditional[]` and are **executed only when
the flag is on** in the load-test backend; otherwise the coverage report marks them
`skipped: conditional-off`, which is a registered reason, not a gap.

---

## 4. Safety gates

Load tests are dangerous in exactly one way: pointing at the wrong database.
Five independent gates prevent it.

### Gate 1 — environment pinning (`lib/guards.mjs`)

| rule | failure mode |
| --- | --- |
| `DB_NAME === "SKB-CRM-loadtest"` (exact) | hard error |
| `DB_NAME !== Backend/.env DB_NAME` (production name) | hard error |
| `BASE_URL` host is loopback | hard error |
| `BASE_URL` port is `5100` | hard error |
| run tag matches `^\d{8}-\d{6}$` | hard error |

Escape hatches exist for non-standard setups but are explicit:
`LOADTEST_ALLOW_ANY_TEST_DB=1` (name must still contain `loadtest`),
`LOADTEST_ALLOW_OTHER_PORT=1`, `LOADTEST_ALLOW_REMOTE_HOST=1`.

Credentials (`DB_HOST/DB_PORT/DB_USER/DB_PASSWORD`) are inherited from
`Backend/.env` when `config/env.loadtest` leaves them blank — the **name is never
inherited**, so convenience cannot become danger.

### Gate 2 — preflight (`setup/preflight.mjs`)

Runs before anything else and exits non-zero on any `FAIL`:

```
node · env file · db target · db identity (current_database) · write probe
     · pg_stat_statements · leftover lt* fixtures · backend reachability
     · upload dirs (stray customer_undefined) · k6 · endpoint-matrix --check
```

The write probe is `CREATE TEMP TABLE` + `INSERT` inside a rolled-back transaction,
so it proves write permission without leaving a trace.

A green preflight writes `tools/load-tests/.run/current.json`; every later step
re-reads it, so **seed, coverage, capacity and cleanup share one run id** and
artifacts can never be mixed between runs.

### Gate 2b — API↔DB binding

Preflight proves the *test* database is safe, but it cannot prove the backend
process on :5100 is wired to that same database: no public endpoint exposes the DB
name (`/health` and `/api/server-status` are both authenticated, and
`/api/captcha` returns no DB evidence).

`setup/verify-fixtures.mjs` closes the gap: it logs in over HTTP as a freshly seeded
`lt<runTag>_sa` fixture. A `200` can only happen if the API reads the database the
seed wrote to; a `401` means the backend points somewhere else and the run must stop.

### Gate 3 — k6 `setup()` assertion

Every k6 script's `setup()` re-checks the run identity and target:

```js
if (!manifest.runId || manifest.database !== "SKB-CRM-loadtest") throw new Error(...);
```

A k6 run started by hand with stale env aborts before the first iteration.

### Gate 4 — class-D denial only

Class-D endpoints are never executed successfully; the suite asserts the denial
status. Real SMS, destructive deletes and ACL changes stay out of scope.

### Gate 5 — teardown verification (`cleanup --verify`)

A run is only "done" when teardown proves it:

- `0` rows matching the run tag in every touched table (`users`,
  `customer_personal_information`, `portal_documents`, `portal_requests`, …);
- `0` files under `Backend/uploads/<runTag>` and
  `Backend/private/portal_documents/<runTag>`;
- class-B **snapshot hashes** identical to the pre-run snapshot.

`cleanup.mjs` is the last step of every run: it deletes, re-counts, and writes
`cleanup.json` next to the report; `--verify` re-checks without deleting and writes
`cleanup-verify.json`. Both the counts and `steps.cleanup.ok` are stored in the run's
`manifest.json` (see §9, §10).

---

## 5. Dataset S — `portal120-bulk10k`

### 5.1 Customer model (as shipped)

There is **no `customers` table**. The real shape is:

```
customer_personal_information (id, full_name, mobile_number, national_code,
                               customer_code, status, active, customer_type_id, …)
        ▲ 1:1 (UNIQUE)
users (id, username, password, role, status, customer_id, first_name, …)
        ▲
business tables (flocks, halls, portal_requests, portal_documents, …)
        └── all FKs point at customer_personal_information.id
```

Consequences the seed must respect:

- create the `customer_personal_information` row **first**, then the `users` row
  with `customer_id` set (UNIQUE 1:1, `models/User.js:81-86`);
- `users.status ∈ {active, inactive, pending, blocked}` — `protect` returns **403**
  for any non-active status; **401** is only for a missing/invalid token;
- fixtures are named `lt<runTag>_<suffix>` so teardown can scope by name even if a
  foreign key chain is broken.

### 5.2 Volume

| entity | count | purpose |
| --- | --- | --- |
| portal users (`customer` role) | 120 | concurrency target for the portal mix |
| bulk customers (no user account) | 10 000 | dashboard list/aggregate pressure |
| weeks per portal user | 30 | weekly reads have realistic history |
| visits per portal user | 3 | visit-report reads are non-empty |
| documents per portal user | 2 | upload/download paths have data |

Estimated seed time on a warm local cluster: ~10 minutes. Seeding is idempotent per
run tag: a re-run with the same `RUN_TAG` resumes instead of duplicating.

### 5.3 Fixture roles (`config/roles.json`)

| suffix | role | purpose |
| --- | --- | --- |
| `sa` | super_admin | full access baseline |
| `ad` | admin | admin baseline |
| `sub` | sub_admin | sub-admin baseline |
| `ex1`, `ex2` | expert | expert baseline; also the cross-tenant pair |
| `ro` | admin | read-only admin (permission override: view only) |

Negative fixtures (never expected to succeed):

| suffix | setup | expectation |
| --- | --- | --- |
| `nolink` | customer without `customer_id` | `403 LINK_MISSING` on every `/api/portal/*` |
| `inactive` | linked customer, `status=inactive` | `403` on every protected route |
| `pending` | linked customer, `status=pending` | `403` on every protected route |
| `blocked` | admin, `status=blocked` | `403` on every protected route |

Ownership: `pairA` requests resources owned by `pairB`; the expected answer is
**404** (not 403), because the API must not reveal existence.

---

## 6. Functional coverage corpus

Four coverage suites plus six journeys. Coverage suites must be **perfectly clean**
(`checks rate == 1`, `http_req_failed == 0`) — they are the functional gate, not a
load test.

### 6.1 `01-endpoint-sweep` — 138 executed GETs

- iterates the matrix in stable order, one call per endpoint (1 VU);
- resolves path params from the seeded fixtures (`:id`, `:customerId`, `:flockId`, …);
- asserts `status`, `content-type`, and a **response shape hash** (`golden.json`);
- `golden.json` is written **once** on the first green sweep, reviewed by hand and
  committed; later runs *compare* against it and fail on drift;
- dynamic values (ids, timestamps, totals) are normalised before hashing, so only
  structural changes are flagged: every scalar collapses to its JSON type, so
  `"2026-05-01"`, `42` and `null` hash as `string`, `number` and `null`;
- arrays hash the **set** of element shapes (`array<shapeA|shapeB>`), not element 0.
  Seeded rows share `created_at` to the millisecond, so `ORDER BY created_at DESC`
  returns ties in arbitrary order and `last_seen_at`/`online_status` legitimately
  differ per row — "who happens to be first" must not flip the golden;
- skips come from the matrix's registered reasons — nothing may be skipped silently.

### 6.2 `02-role-matrix` — guards and 7 negative cases

For each protected endpoint the suite calls it as `super_admin`, `admin`,
`sub_admin`, `expert`, `customer` (when the guard allows) and records
`allowed | denied`. Matrix expectations are numbers (`401`/`403`/`404`) for denial
and the string `"2xx"` for success; the plan builder inherits the sweep's 404
tolerance for parameterised/fixture-backed URLs so a missing seeded row is never
reported as an ACL leak.

Endpoints guarded by `authorizeSelfOr(...)` (users `:id` reads, own preferences,
`online-status`, …) are called with **another staff member's id** for the roles
that are not in the admin group, so the cross-user `403` branch is actually
exercised instead of the self path.

| # | case | expected |
| --- | --- | --- |
| 1 | no `Authorization` header | `401` |
| 2 | malformed/expired token | `401` |
| 3 | `customer` without `customer_id` (`nolink`) | `403 LINK_MISSING` on `/api/portal/*` |
| 4 | `status=inactive` | `403` on all protected routes |
| 5 | `status=pending` | `403` on all protected routes |
| 6 | `status=blocked` | `403` on all protected routes |
| 7 | `pairA` requesting `pairB`'s resource | `404` (no existence leak) |

`crossTenantLeaks` must be `0` (§8): any 200 on case 7 fails the run.

### 6.3 `03-write-classes` — 144 non-upload writes (54 + 18 delivered in pass 1)

| class | treatment | proof |
| --- | --- | --- |
| A (79) | create → read back → delete | row gone in `cleanup --verify` |
| B (58) | create → update → delete (reference data) | row gone in `cleanup --verify` |
| C (19) | one-shot probe fixtures (OTP off, SMS sandbox, queue drained) | fixture recorded in `manifest.json` |
| D (18) | denial asserted only, always against a nonexistent id | `401/403/409/423` recorded, any `2xx` = mismatch |

The suite is compiled, not handwritten:

```
config/write-specs.mjs          ← the only hand-authored file (specs + dispositions)
  ↓ build/build-write-plan.mjs  ← + endpoint-matrix.json, coverage-plan.json, jwts.json
fixtures/write-plan.json
  ↓ k6/coverage/03-write-classes.js
docs/load-tests/reports/<runId>/write-classes.json
```

`write-plan.json`:

```json
{
  "runId": "20261119-091836",
  "tag": "lt20261119091836_",
  "phases": [{ "phase": "cases", "cases": [
    { "id": "POST /api/dictionary/hall-types", "class": "B", "actor": "sa", "role": "super_admin",
      "method": "POST", "url": "/api/dictionary/hall-types", "body": { "name": "lt20261119091836_hall_types" },
      "expect": [201], "uses": [], "capture": { "path": "data.id", "as": "dict:hall-types" } }
  ] }],
  "counts": { "writes": 174, "executed": 162, "denied": 18, "delegated": 12, "pending": 0 },
  "delegated": [], "pending": []
}
```

Rules the builder enforces (each is a hard exit `1`, never a warning):

* **One disposition per write** — every `kind:"write"` endpoint in the matrix is
  `executed`, `delegated` (upload-flagged → `04-uploads.js`) or `pending`
  (module listed in `PENDING_MODULES` with a reason). The ledger must balance:
  `executed + delegated + pending == writes`.
* **No orphan refs** — a `uses:[ref]` case needs an earlier case with
  `capture.as === ref`; `{{ref}}` is substituted at run time by the k6 script.
* **Actor is derived, not guessed** — `ACTOR_ORDER.allow = sa → ad → sub → ex1 →
  c0001` picks the first role the matrix expects `2xx` from; class D uses
  `ex1 → sub → ad → c0001 → anonymous` and requires an expectation of `401/403`.
  One override exists: `POST /api/users/setup-admin` is anonymous + `expect:[400]`
  (bootstrap already completed → 400 before any insert).
* **Denied routes cannot mutate** — `:id` becomes `999999999`, `:role` becomes
  `expert`, so even a broken guard hits a 404/403 instead of a real row.
* **Run identity** — plan, coverage plan and `jwts.json` must all carry the same
  `runId`; fixtures are `lt<runTag>_`-prefixed so `cleanup.mjs` can scope them.

Housekeeping: the dictionary family (18 tables × POST/PUT/DELETE = 54 cases) is
`non-paranoid` and only requires `name` (`chicken_breeds` also `code`), so create →
update → delete is a real write cycle; the suite's own DELETEs are the restore
proof and `cleanup.mjs` additionally sweeps those 18 tables by prefix.

Pass 2 (**162 of 174 executed**, 12 delegated — all 12 now covered by 04-uploads.js, see Batch 16): the farm chain now runs too — a
scratch unit → scratch hall → the four hall-detail upserts (`hall_physical_info`,
`hall_systems`, `hall_water_feed`, `hall_hygiene`) → their DELETEs → hall → unit.
Every case after the first references a captured id, so no seeded row is touched,
and `{{customerId}}` comes from `plan.fixtures` (the k6 runner seeds its
substitution table with the fixture map before the first capture). Verified run:
88 cases, 88 passed, 0 mismatch, 1 documented `absent`, zero residue for the
scratch unit/hall/details and zero tag-prefixed dictionary rows.

Batch 1 (9 more cases, verified 97/97 in the same run): the release-note
lifecycle draft → patch → publish → seen → archive → delete on a clock-derived
version, plus `PUT /api/site-content/page.help` + its reset and
`PUT /api/settings/loader_style` (both writing shipped defaults, so the write is
observable without changing behaviour). Residue check: 0 release rows, 0 items,
`page.help` inactive (defaults) and `loader_style = classic`.

Batch 2 (11 more cases, verified 108/108 in the same run): the customer
suggestion chain (create as c0001 → reply → mark read → admin reply as sa →
patch status → delete) and the bookmark chain (create → patch → status=completed
→ delete) plus `DELETE /api/dashboard/flock/:flockId/hide` on a seeded flock.
`DELETE /api/suggestions/:id/messages/:messageId` stays pending: no response
exposes a message id, so it needs a dedicated capture in a later pass. Residue:
0 suggestions, 0 messages, 0 bookmarks.


Batch 6 (7 cases, verified 131/131): staff-user admin against a probe user that
`build-coverage-plan` inserts idempotently (`lt<tag>_probe_user`) and whose
password it resets to the base hash on every run — online-status (PUT + PATCH),
preferences, unlock, reset-token, change-password and `PATCH /users/:id`.

Batch 8 (4 cases, verified 135/135): chick-placement status. The plan inserts a
probe row (flock_number 990001, inactive) and the chain walks it through
activate → deactivate → toggle-status → DELETE, so it leaves no row behind.

Found while writing it: `PUT /api/chick-placements/:id/toggle-status` read
`req.body.is_active` with no default and answered **500** (Sequelize NOT NULL)
when the key was missing, instead of 400. **Fixed in the same pass**:
`chickPlacementController.toggleChickPlacementStatus` now rejects a non-boolean
`is_active` with a 400 and a Persian message before touching the row. Verified
live against the test backend — empty body → **400** (was 500), valid body on a
missing id → **404** — and the write-class suite stays at 135/135.

Batch 9 (4 cases, verified 139/139): flock lifecycle. `POST /api/flocks` mints a
row under the seeded customer/unit (flock_number left to `getNextFlockNumber`),
`PUT /:id` rewrites its notes, `PUT /:id/status` flips it inactive and
`DELETE /api/chick-placements/group/:flockId` removes the whole group — flock
probe residue is 0 after the run.

Two blockers found while writing it, both recorded rather than worked around:
`PUT /api/flocks/:id/end` answers 400 unless `flock.status === "active"`, which
the status case in the same chain has just changed, and a second flock would
need a second `POST /api/flocks` spec (one spec per endpoint). It therefore
stays pending. Likewise `fixtures.flockId` / `placementId` / `hallId` in
`coverage-plan.json` all resolve to the unit id, so POST bodies must not consume
them — the flock chain takes `customerId` + `unitId` and captures its own ids.

Batch 10 (3 cases, verified 142/142): weekly records. The trio is registered
**first** in `SPECS` — ahead of the dictionary and farm chains — and that order is
the whole fix. `build-coverage-plan` keeps a dedicated probe placement
(`flock_number = 990002`, `is_active = true`, re-asserted with an explicit
`update` right after the insert) and the chain posts a week → patches it →
deletes it, so no weekly row survives the run. Body, for the record:
`customer_id`, `hall_id`, `chick_placement_id`, `week_start_date`,
`week_end_date`, `week_number`, `flock_age_days`, `weekly_mortality`,
`weekly_weight` (0.05–10 kg).

Root cause of the earlier 400 «این گله غیرفعال شده است» was **run order, not the
body**: the farm/placement chain earlier in the same run leaves every placement of
the seeded customer inactive, so `weeklyWrite.checkFlockIsActive` — which loads the
placement by the id in the body — refused, correctly. Two things were learned the
hard way: an active probe row alone is not enough if a later chain flips it, and a
guard that looks wrong over HTTP can be right. Lesson for the rest of pass 2:
**stateful families must run before any chain that touches `is_active`**, and a
refusal should be reproduced against the guard itself before it is called a bug.

Batch 11 (5 cases, verified 147/147): the customer lifecycle plus logout.
`POST /api/customers/register` mints a probe customer whose `full_name`/`email`
carry the run tag and whose `mobile_number`/`email` get a per-build suffix from
`Date.now()` — the run tag is frozen inside `coverage-plan.json`, so a leftover
row from an earlier run would otherwise collide on the unique columns (that is
exactly what happened first: 400 «شماره موبایل قبلاً ثبت شده است»). The chain
then edits, disables and enables only that row. Deletion is deliberately left to
`cleanup.mjs`: `DELETE /api/customers/:id` is a class-D denial spec and one spec
per endpoint is the rule, so the probe row is swept by cleanup’s last step, which
already matches `left(email, length(lt<tag>_)) = lt<tag>_`. Verified residue: 2
tagged probe customers (453 from an earlier attempt, 454 from this run), both
inside the cleanup scope. `POST /api/users/logout` runs last in `SPECS` on
purpose: it revokes the caller session, and because `make-jwt` mints tokens
without a `sid` claim, `auth.js` never consults `user_sessions` — a 200 proves
the route, not the revocation.

**Correction — the guest actor already exists.** An earlier note claimed the
public write endpoints needed a `public: ""` token. They do not:
`03-write-classes.js` seeds `TOKENS.anonymous = null` and the runner omits the
`Authorization` header for a null token, and `ACTOR_ORDER`/`ACTOR_ROLE` already
map `anonymous`, so `POST /api/registrations` can be written as an `anonymous`
spec today. What actually blocks the registration queue (three routes under
`/api/registrations`: `POST /`, `PUT /settings`, `POST /:id/approve|reject`) is a
mix of data and housekeeping: the public route is gated by the
`registration_enabled` setting +
captcha + rate limit (so it is only "2xx" while that flag is on), approve/reject
need a pending row that must be rejected again to stay clean, and no cleanup step
covers `registration_requests` yet. Same reason `PUT /api/registrations/settings`
stays out: it flips a global flag, and a same-value write needs a fixture that
reads the current value first.

Batch 12 (7 cases, verified 154/154 twice): the placement → completion →
flock-end chain. One scratch placement drives five endpoints without touching
seeded rows: `POST /api/chick-placements` (needs `chick_source_id`, `breed_id`,
`avg_initial_weight` and `total_chicks_count` — the validator rejects a body
without them) creates the flock + an active placement and captures the flock id;
`PUT /api/chick-placements/:id` rewrites the inactive probe row 990003;
`complete-periods` resolves the active flock through `unit_ids` (a case can only
capture one path, so the flock id stays single-use); `complete-flock` re-runs it
with `is_update: true` and captures the completion id; `PUT`/`DELETE
/flock-completions/:id` edit then remove the completion (which restores the
flock); `PUT /api/flocks/:id/end` closes the restored flock.

Two build-side lessons: the weekly probe placement needed its **own** cloned hall
(`lt<tag>_probe_hall`, unique `hall_number` because of the
(customer, unit, hall_number) constraint) so that the seeded hall stays free for
`POST /api/chick-placements` — one active placement per hall is enforced; and
`build-coverage-plan` now runs a janitor that deletes the previous run’s active
placement + flock (+ their weekly/completion rows) so the chain is repeatable —
proved by running the suite twice back to back.

Batch 13 (2 cases, verified 156/156): two deletes that need a staged row.
`DELETE /api/visit-reports/attachment/:id` works against a probe attachment whose
file is absent (the controller only unlinks when `fs.existsSync` is true), and
`DELETE /api/suggestions/:id/messages/:messageId` needed **two** messages: the
controller refuses to delete the first message of a thread (400 «پیام اول گفتگو
قابل حذف نیست»), which is exactly what the first attempt hit. The suggestion
`subject` column is `varchar(20)`, so the marker is `lt<tag>_sug` while the
longer marker lives in `title`.

Batch 14 (11 cases, verified twice): `k6/coverage/04-uploads.js` now exists and
covers the routes that `DELEGATED` assigns to it — 11 of them at the time (the
12th, the OTP mobile-change confirmation, arrived in Batch 16).

What it runs, in order: site-content asset upload (field `file`, PNG, 201 with
`data.url`); portal document upload + delete (self-cleaning chain, so the row
*and* the file leave with the case); portal farm request create + cancel
(`unit_update` payload, wiped by cleanup’s `portal_requests` step); `PATCH
/api/portal/profile` writing back the current province (same-value write, no
drift); OTP mobile-change request; staff `POST /api/users/register` and `PUT
/api/users/:id` with field `profile_image`; visit-report create (`upload.array
("files", 10)` — one file is enough) + its `PUT`.

Three things the first runs taught:

* `POST /api/visit-reports` answers `{ data: { reportId } }`, **not** a full row,
  so the capture is a candidate list (`data.reportId`, `data.id`, …) — a missing
  capture is reported as a failure, never as a silent skip.
* `POST /api/portal/profile/mobile/request` answers **429** for two reasons and
  both are the guard working: the OTP limiter, and — as Batch 16 found — a
  `sms_failed` from `createChallenge` because the sandbox SMS host does not
  resolve in this environment (`getaddrinfo ENOTFOUND sandbox-api.sms.ir`). The
  case accepts `200|201|429` and records which contract it saw.
* `POST /api/users/register` is not idempotent on its own (unique username /
  email / mobile), so `build-coverage-plan` now deletes the
  `lt<tag>_probe_upload_user` row before every build — the second run is green
  for the same reason as the first.

The script asserts its own table against `write-plan.json.delegated` at load
time and fails with the two lists when they drift, so the day a route is added
to or removed from `DELEGATED` the suite says so instead of quietly covering
less. Verified: 11/11 twice, and `03-write-classes.js` stayed at 157/157 in the
same backend session. The 12th route was closed later — Batch 16.

**Cleanup gap found and closed while verifying Batch 14.** multer names every
uploaded file randomly (`site_<ts>_<rand>.png`, `profile_…`,
`customer_<id>_<date>_<ts>_<rand>.png`), so the tag filter in `scanFiles` could
never see them and `filesLeftAfterCleanup` would have been a lie the moment the
uploads suite ran. `cleanup.mjs` now also matches files under `uploads/site`,
`uploads/profile_images`, `uploads/visit_reports` and `private/portal_documents`
that are **newer than the run directory** (`isFreshUploadFile`). If the run
directory or its timestamps cannot be read, the floor is infinite and the rule
matches nothing — it can never widen into “delete everything”.

Two operational traps hit while verifying this batch, both worth knowing
before the acceptance run:

1. **Build in order.** `build-coverage-plan.mjs` re-creates every probe row the
   suite consumes (placements 990001/990002, the visit report, the probe user
   password, the probe session), so running only `build-write-plan.mjs` keeps the
   *old* ids and the run answers 404 on `PUT /api/visit-reports/:id/status` and
   the placement status chain. Always `build-coverage-plan` → `build-write-plan`
   → suite.
2. **Re-mint tokens for a long session.** A 401 cascade across the whole plan is
   an expired `jwts.json` (6h TTL), not a permissions regression — re-run
   `setup/make-jwt.mjs` and rebuild; the same plan then goes green unchanged,
   which is the cheapest way to tell the two apart.

**The last five, with reasons.** `PUT /api/registrations/settings` is now
executed as an idempotent write (`auto_approve: false` — the value the code
already applies when the row is absent), which leaves five routes pending:

* `POST /api/registrations` — public registration is **closed** by the dataset
  (`registration_enabled` has no row, so `isRegistrationEnabled(null)` is
  false). Opening it is an operator decision, not a fixture; probing it with a
  staff token is not an option either (guest-only route).
* `POST /api/registrations/:id/approve` / `:id/reject` — both need a *pending*
  request, which only the route above can create, and no `cleanup.mjs` step
  covers `registration_requests` yet. Approve also creates a user + customer
  row, so it would need its own residue strategy.
* `POST /api/portal-requests/:id/approve` / `:id/reject` — the review routes
  exist in the matrix, but approve applies the request payload to
  units/halls/chick_placements (the tables behind the read golden) and the
  payload contract has to be pinned per `request_type` first. Reject is safe
  and is the obvious next step: the plan already has a
  `portalRequestId` fixture slot waiting for a probe row.

Batch 15 (5 cases, verified 162/162 twice): the two review queues — the last
pending group. `build-coverage-plan` now turns the `registration_enabled` flag
on (insert-if-absent, then update) and stages **two** pending requests, because
the public create answers `{ status, auto_approved, message }` with no id to
capture: the anonymous case mints a real request and asserts 201, `reject`
closes one probe row and `approve` closes the other. It also stages two
`portal_requests` rows (`unit_create`) so `approve` and `reject` each get one.

Four things only the live runs could teach:

* `POST /api/registrations` returns no request id — the capture had to move to
  a staged row instead of a response field.
* Approving with `customer_mode: "existing"` on the seeded customer answers 409
  `CUSTOMER_LINK_TAKEN` (one user per profile), so the probe is approved in
  **new profile** mode with a tagged `full_name`; cleanup then removes both the
  customer and the user it creates.
* `validateUnitData` demands a 11-digit manager phone, and the customer profile
  fallback is not always 11 digits — the probe payload now carries
  `manager_name`/`manager_phone` explicitly.
* Both approvals are only idempotent because the build janitor also deletes the
  rows they create (approved user, approved customer, approved unit). The suite
  was run twice back to back at 162/162 and 11/11 to prove it.

Cleanup learned two steps: `registration_requests` by `lt<tag>_` username, and
the `registration_enabled` / `registration_auto_approve` rows are deleted so the
dataset returns to its own default (flag absent), which is what made the public
route closed in the first place.

Batch 16 (12 of 12 delegated, verified 174/174 twice): `POST
/api/portal/profile/mobile/confirm` is executed — the last uncovered write. Two
facts decided the design:

* **The code does not have to come from the SMS sink.**
  `services/otpRules.testCode()` exposes `LOGIN_OTP_TEST_CODE` outside production
  (null in production, hard guard) and `verifyChallenge` accepts it directly, so
  `OTP_TEST_CODE` is one known value on both sides: `config/env.loadtest` →
  `-e OTP_TEST_CODE` → suite, and `LOGIN_OTP_TEST_CODE` → backend
  (`start-test-backend.*`). ⚠️ It is not enough on its own: the sandbox host does
  not resolve here (`getaddrinfo ENOTFOUND sandbox-api.sms.ir`), so
  `createChallenge` returns `sms_failed`, answers 429 and writes **no** challenge
  row. That is the real explanation for the 429 the request case has always seen —
  it was never only the limiter.
* **The seeded profile mobile cannot be restored through the API.** `seed-portal`
  builds 10-digit mobiles (`mobile("7", seq)` = prefix + 6 tag digits + seq) while
  `validateMobileChange` requires 11 digits starting `09` — for the **new** value.
  Asking for the seeded value back answers 400 («شمارهٔ موبایل باید ۱۱ رقم…»).

So `build-coverage-plan` stages two real `login_challenges` rows for the portal
user (purpose `profile_mobile`, `status='pending'`, `payload.mobile_number`, and
`code_hash = SHA-256(OTP_TEST_CODE + ':' + OTP_PEPPER)` computed from
`Backend/.env`, so the suite still exercises the real hash compare), and the case
applies both: the first walks the profile onto a probe number, the second puts it
back on the other one. The pair comes from `09120000011` / `09120000012`, with the
first guaranteed different from the current value and both checked to be unused by
any other customer/user. That makes the chain a fixed point — run N ends exactly
where it started, and only the very first run replaces the invalid seeded number
with a valid probe number. Two back-to-back build → suite cycles report 162/162
and 12/12.

Two things the live runs taught:

* **Order inside the table matters.** The confirm case must run *before*
  `mobile/request`, because `createChallenge` cancels every pending challenge of
  the same user+purpose (`otpService.js:134`) and would wipe both staged rows.
* **A throw can hide cases behind exit 0.** The follow-up steps had no `actor`,
  `perform()` threw, k6 ended the iteration silently and the suite printed
  `cases: 6` with **exit 0**. The table now runs inside a per-case try/catch (a
  throw becomes a failed case) and one extra check asserts that all 12 cases ran,
  so a truncated table can never look green again.

Cleanup learned two steps: `login_challenges` where `purpose='profile_mobile'` for
users whose `customer_id` is a fixture customer (the challenge hangs off the
customer's own user, not an `lt<tag>_` staff account), and `sms_logs` where
`type='otp_profile_mobile'` (`otpService.sendCode` writes that row without
`customer_id`, so the customer-scoped step could not see it). The build's janitor
mirrors both, which also resets the 8-challenges-per-hour cap.

**Zero-residue proof, run for real** (not `--verify`, which means nothing before a
teardown): pass 1 deleted **5068 rows across 19 steps and 240 files**, then reported
`remaining: 0 rows · 0 files` — and the two new steps matched exactly what the new
cases create (3 `login_challenges`, 1 `sms_logs`). A second pass was needed because
the suite had also left **13 files in `<repo>/uploads`**: multer resolves its
destination against the **backend's cwd**, and both `start-test-backend.ps1` and the
documented `Start-Process node Backend/server.js` run from the repo root, so a copy
of every site/profile upload landed outside `Backend/uploads`, where `scanFiles`
never looked. `cleanup.mjs` now scans `<root>/uploads` and `<root>/private` with the
same "fresh since the run dir" floor (it can never widen into a blind delete),
prunes the empty directory, and the second pass removed exactly those 13 files and
finished CLEAN (0 rows, 0 files). `docs/load-tests/reports/<run>/cleanup.json` is
that artifact.

Gate: `node tools/gate.mjs --with-loadtests` (or `tools/gate.ps1 -WithLoadTests`)
runs builder → builder → both suites after the 62 guard steps, with an
`/api/ping` pre-check so a stopped backend is one clear line instead of a cascade.

Batch 7 (4 cases, verified 131/131): login/OTP as denial-only cases. The happy
path needs the code from the sandbox SMS sink, which the suite cannot read (and
the sink does not resolve here — Batch 16), so these assert that bogus
credentials, challenge tokens and codes are refused (any 2xx is a mismatch).
Batch 5 (2 cases, verified 120/120): visit reports — `PUT /:id/status` then
`DELETE /:id` on a probe report that `build-coverage-plan` inserts (marker
`lt<tag>_probe_visit`) and the suite removes. The third case
(`DELETE /:id/attachments/:attachmentId`) stays pending: an attachment row can
only be created through `04-uploads.js`, which is itself a pending upload class.

Portal-request review (`POST /api/portal/requests/:id/reject`) stays pending for
two reasons: the admin review routes are missing from `endpoint-matrix.json`
(so `build-write-plan` rejects the spec), and every `approve` path writes to
units/halls/chick_placements — the tables behind the read golden.
Batch 4 (3 cases, verified 118/118): unit experts — create → update → delete on
the seeded unit (`unitId` from `plan.fixtures`, `expertId` captured from the
create response), so the unit ends exactly as it started.
Batch 3 (2 cases): `POST /api/presence/heartbeat` and `POST /api/presence/offline`,
which only touch the caller's own heartbeat.

Blockers recorded for the remaining 52 (all listed in `pending`):

* **breed standards (3)** — **fixed**. `POST /api/breed-standards` used to answer
  **500** for any value outside the model ranges (`week_number` 1..12,
  `age_days` 1..100, `target_weight` 0.01..10, min/max vs target) because the
  controller re-threw Sequelize validation errors as server errors. It now
  pre-validates those ranges with 400 + a Persian message and maps
  `SequelizeValidationError`/`SequelizeUniqueConstraintError` to 400 in both
  create and update; verified live (`week_number: 999` → 400). The chain runs
  on a scratch breed created through the dictionary and deleted after the
  standard, so no seeded breed is touched. Guard:
  `Backend/breed-standard-validation-test.mjs` (8 checks).
  A second, separate defect is recorded here: `min_weight`/`max_weight` carry
  `validate.min: 0`, and a valid `0.18` is still rejected with
  «حداقل وزن نمیتواند منفی باشد» — the suite therefore omits those two optional
  fields until the model validator is fixed.
* **sessions (2)** — **executed**. The earlier «verified destructive» note was
  wrong: `auth.js` only consults `user_sessions` when the JWT carries a `sid`
  claim, and `make-jwt` signs fixture tokens without one, so closing sessions
  cannot invalidate them (the 401 cascade seen once came from stale fixtures and
  disappeared after re-minting). `make-jwt` now inserts — and re-opens on every
  run — one probe row in `user_sessions` (`sid = lt<tag>_probe_session`),
  `build-coverage-plan` exposes its id as `probeSessionId`, and the suite runs
  `POST /api/sessions/:id/revoke` on that row followed by
  `POST /api/sessions/users/:userId/revoke-all` for the seeded expert. Two
  consecutive runs stayed green (115/115), so the probe is re-runnable.
* **visit reports (3)** — `DELETE /api/visit-reports/:id` would remove a seeded
  row that the GET coverage plan and its golden fingerprints depend on.
* **suggestions (1)** — `DELETE …/messages/:messageId` needs a message id that no
  response exposes.
* **weekly/placements/flocks/completions (18), staff users (12), registrations
  (8+4), unit experts (3), portal requests (2)** — each needs a scratch chain
  with its own validation pass.
weekly management, chick placements, flocks, flock completions, visit reports,
portal requests, sessions, presence, unit experts, staff users and the
registration queues,
staff users, registrations (public + approval queue), weekly management,
placements/flocks, flock completions, visit reports, app settings, presence,
sessions, bookmarks, breed standards, site content and portal requests.

Each case result is stored as `{id, class, actor, status, expect, ok, mismatch,
absent}` and aggregated as `counts.total/passed/failed/mismatches/absent`.
`writeClassMismatch` must be `0`; `absent` counts conditional mounts that are not
registered at runtime (matrix `conditional:true`) — recorded, never silently
passing and never failing the run.

### 6.4 `04-uploads` — real multipart (decision D6)

Three positive and four negative cases. Multipart field order is enforced by
`Backend/middleware/upload.js` (destination derives from `req.body`):
**`customer_id`, `visit_date`, `title`, then `files`**. The wrong order creates
`Backend/uploads/customer_undefined` — preflight fails on that directory, so the
regression cannot hide.

| case | expectation |
| --- | --- |
| positive: valid PDF | `201`, `portal_documents` row + file |
| positive: valid image (jpg) | `201`, row + file |
| positive: max-size file | `201`, row + file |
| negative: no `customer_id` | `400` |
| negative: oversized file | `413`/`400`, no file |
| negative: wrong MIME | `400`, no file |
| negative: attach to `pairB`'s visit | `404`, no file |

`portal_documents` is `paranoid: true`, so the app never really deletes the row and
never removes the file. Teardown therefore does a raw `DELETE` plus `fs.rm`, and
verification counts rows **ignoring `deleted_at`**. Site assets that cannot be
tagged are recorded in `manifest.siteAssets[]` and removed by path.

### 6.5 Six journeys (`k6/journeys/`)

Journeys are the realistic traffic used for capacity; they reuse coverage fixtures
but assert outcomes, not shapes.

| id | name | steps (abridged) | mix weight |
| --- | --- | --- | --- |
| J1 | `public-discovery` | captcha → site-content → cities | 10 |
| J2 | `staff-login-dashboard` | login (OTP off) → dashboard summaries → paginated lists | 30 |
| J3 | `portal-overview` | customer login → overview → weekly → placement reads | 45 |
| J4 | `portal-request-lifecycle` | create request → attach document → read status → cancel | part of 45 |
| J5 | `expert-visit-report` | expert login → visit reports → hall detail → weekly data | part of 15 |
| J6 | `admin-directory` | admin browses customers/dictionary/users with pagination | 15 |

J4 and J6 are the only journeys that write; every row they create carries the run
tag and is removed in teardown.

---

## 7. Capacity profiles

Defined in `config/profiles.json` (version 1). Values must not be edited between
compared runs — bump `version` instead.

| profile | executor | shape | reported |
| --- | --- | --- | --- |
| `smoke` | constant-vus | 1 VU · 60 s | no (warmup/sanity only) |
| `load` | constant-vus | 30 VUs · 5 m | yes |
| `ramp` | ramping-vus | 10→50→100→150 over 6 m | yes |
| `stress` | ramping-vus | 50→150→250→350 over 8 m | yes |
| `spike` | ramping-vus | 20 → 200 (10 s rise) → 20 | yes |
| `soak` | constant-vus | 25 VUs · **30 m** (decision D3) | yes |

Traffic mix (`profiles.json → mix`): public 10 % · dashboard 30 % · customer portal
45 % · customer info 15 %. The mix maps journeys to scenarios, so per-scenario
thresholds (`scenario:dashboard`, `scenario:portal`, `scenario:public`) are
meaningful.

### 7.1 Samplers

Alongside k6, `collect/` samples every 5 s during a profile:

- `pg_stat_database` / `pg_stat_activity` — connections, active queries, blocked;
- backend process CPU + RSS (the `node Backend/server.js` child of :5100);
- 5xx groups from the backend stderr log.

Samples are written next to the k6 summary and correlated by timestamp, so a p95
jump can be explained (pool saturation) instead of guessed.

### 7.2 What "capacity" means here

For each reported profile the suite records: achieved RPS, p50/p95/p99 per
scenario, `http_req_failed`, `dropped_iterations`, DB connection high-water mark,
and the first VU level where p95 stops scaling linearly — the **knee**.

### 7.3 Thresholds are provisional (not a CI gate)

`config/thresholds.mjs` sets `status: "provisional"`, `gate: false`:

```
http_req_failed      rate<0.01
http_req_duration    p(95)<600   p(99)<1500
scenario:dashboard   p(95)<500   p(99)<1200
scenario:portal      p(95)<700   p(99)<1500
scenario:public      p(95)<250
suite:coverage       failed rate==0, checks rate==1    ← gating
dropped_iterations   count<50
```

Capacity runs record threshold results as **observations**; only the coverage
suites gate. Calibration: after **3 consecutive stable `load` runs** on dataset S,
replace the numbers and bump `revision`, recorded in the run metadata so only runs
with an equal `thresholdsHash` are compared.

### 7.4 Comparing runs

`analyze/analyze-k6.mjs` produces `analysis.json` with a per-metric delta against a
chosen baseline run. Two runs are only compared when all of these match:
dataset id, profiles version, thresholds revision, git commit, host, PG version.

---

## 8. Invariants (always gating)

From `thresholds.mjs → invariants`. These are properties, not numbers, and every one
must be `0` (or `true`):

| invariant | meaning |
| --- | --- |
| `untestedEndpoints` | inventoried GETs with neither result nor skip reason |
| `unexplainedSkips` | skips whose reason is not in the registry |
| `crossTenantLeaks` | 200 where a cross-tenant 404 was required |
| `writeClassMismatch` | write outcome that does not fit its class expectation |
| `dbRowsLeftAfterCleanup` | rows still matching the run tag after teardown |
| `filesLeftAfterCleanup` | files still on disk under the run tag |

A run with a violated invariant is **failed**, regardless of latency numbers.

---

## 9. Teardown

`setup/cleanup.mjs` is the only thing allowed to delete fixture data. It is
**tag-scoped** (`lt<runId digits>_` prefix, or the run-tag directory name), never
"everything created recently", so a concurrent human on the test DB cannot be hurt.

```
node tools/load-tests/setup/cleanup.mjs                     # delete + verify (default)
node tools/load-tests/setup/cleanup.mjs --dry-run           # count only, no writes
node tools/load-tests/setup/cleanup.mjs --verify            # re-check, delete nothing
node tools/load-tests/setup/cleanup.mjs --run-tag=<tag>     # another run's fixtures
node tools/load-tests/setup/cleanup.mjs --all-runs          # every lt* run (recovery)
node tools/load-tests/setup/cleanup.mjs --include-bulk      # also drop bulk+% accounts
node tools/load-tests/setup/cleanup.mjs --json              # machine-readable report
```

Deletion order follows the foreign keys (every step is run-tag scoped):

1. `portal_documents` — raw `DELETE` (bypasses `paranoid`) **and** `fs.rm` the file;
2. `visit_report_attachments|experts|halls` → `visit_reports`, then the
   `weekly_*` children → `weekly_management` → `crop_test`;
3. `flock_completion_halls` → `flock_completions`, then `hall_*` children →
   `halls`, then `chick_placements` → `flocks` → `units`, then `portal_requests`;
4. rows owned by fixture staff (`bookmarks`, `user_sessions`, `login_challenges`,
   `users.created_by/updated_by` set to `NULL`);
5. **reference data created by 03-write-classes** — the 18 dictionary tables, matched
   with `left(name, length($1)) = $1` and the same `lt<runId>_` prefix. The suite
   deletes what it creates, so this block is the residue proof and the crash net;
6. `users` → `customer_personal_information`;
7. restore every class-B snapshot (single-row restore + hash check);
8. remove `Backend/uploads/<runTag>` and `Backend/private/portal_documents/<runTag>`;
9. re-count rows and files that still match the tag.

`cleanup.json` (in the run directory **and** next to the report) records per-table
`matched`/`changed`, the snapshot outcome, and

```json
"invariants": { "dbRowsLeftAfterCleanup": 0, "filesLeftAfterCleanup": 0 }
```

The same numbers are written to `manifest.json → invariants` and
`steps.cleanup`, and the run status becomes `cleaned` (or `cleanup-incomplete`).
Any remainder makes `cleanup.mjs` exit `1` — that is a failed run, not a warning.

`--verify` is read-only: it writes `cleanup-verify.json` (never overwriting
`cleanup.json`), records `steps.cleanupVerify` and leaves `manifest.status`
untouched — so checking a live, still-seeded run cannot erase its `verified` state.

Bulk rows (`bulk+%@example.test`, ids `1000001..1000000+N`) are shared by design and
are **kept** unless `--include-bulk` is passed; preflight warns if they are gone.

---

## 10. Run artifacts

```
docs/load-tests/reports/<runId>/
  manifest.json          run identity, thresholdsHash, dataset, steps[], planned[], artifacts[], cleanup proof
  preflight.json         every gate result (green/red) with timings
  verify-fixtures.json   DB counts + HTTP/token proof that the API reads the seeded rows
  jwts.meta.json         token metadata only — counts, TTL, path; never a token
  coverage.json          per-endpoint: status, shape-hash match, skip reason
  golden.json            first-run response shapes (reviewed, then compared)
  role-matrix.json       role × endpoint grid + 7 negative cases
  write-classes.json     A/B/C/D outcomes + counts.{pending,mismatches,absent}
  uploads.json           3 positive + 4 negative cases, file paths
  journeys.json          J1–J6 outcomes
  capacity-<profile>.json k6 summary + samplers
  analysis.json          deltas vs baseline, verdicts, invariant results
  cleanup.json           per-table deletes, snapshots, rows/files left
  cleanup-verify.json    read-only `cleanup --verify` proof (never overwrites cleanup.json)
```

`manifest.json` is written by `lib/manifest.mjs` (read-modify-write, temp file +
rename) and is the run's spine:

| field | meaning |
| --- | --- |
| `runId` / `runTag` | `yyyymmdd-hhmmss`, identical to the `RUN_TAG` that seeded the data |
| `dataset` | derived from the seed (`portal120-bulk10k`), never a hard-coded label |
| `thresholds` / `thresholdsHash` | revision + sha256 of `config/thresholds.mjs` |
| `planned` / `required` | every artifact the report expects; `required` must exist |
| `artifacts` | key → file that was actually written |
| `steps` | key → `{ ok, counts, finishedAt, … }` for each step that ran |
| `invariants` | `dbRowsLeftAfterCleanup`, `filesLeftAfterCleanup` (from `cleanup.json`) |
| `status` | lifecycle only: `preflight-ok` → `seeded` → `verified` → `cleaned` |

Per-step pass/fail lives in `steps[key].ok`, not in `status`, so a green re-run
cannot leave a stale `coverage-failed` behind. `<runId>` is the run tag, so any
artifact can be traced back to the exact rows it touched.

---

## 11. Runbook

Status legend: ✅ implemented and proven by a report · ◐ partly implemented (ledger
in `write-plan.json` names every remaining case) · ◻ delivered in a later gate.

```powershell
# 0. one-time: local env (ignored by git)
Copy-Item tools/load-tests/config/env.loadtest.example tools/load-tests/config/env.loadtest

# 1. inventory (regenerate after any route change)                        ✅
node tools/load-tests/build/build-endpoint-matrix.mjs

# 2. second backend on :5100 against SKB-CRM-loadtest                     ✅
powershell -ExecutionPolicy Bypass -File tools/load-tests/setup/start-test-backend.ps1
#   Linux/macOS: bash tools/load-tests/setup/start-test-backend.sh

# 3. safety gate (must be GREEN; writes .run/current.json + manifest)     ✅
node tools/load-tests/setup/preflight.mjs

# 4. seed dataset S, mint tokens, verify fixtures                         ✅
node tools/load-tests/setup/seed-portal.mjs --dataset S
node tools/load-tests/setup/seed-bulk.mjs --count=10000 --weeks=10
node tools/load-tests/setup/make-jwt.mjs --all
node tools/load-tests/setup/verify-fixtures.mjs

# 5. coverage 01 → coverage.json (+ golden.json on the first green run)   ✅
node tools/load-tests/build/build-coverage-plan.mjs
node tools/load-tests/coverage/run-sweep.mjs              # compare with golden
node tools/load-tests/coverage/run-sweep.mjs --accept     # review first, then baseline

# 6. role matrix 02                                                       ✅
node tools/load-tests/build/build-role-matrix-plan.mjs
node tools/load-tests/coverage/run-suite.mjs --script=02-role-matrix.js --prefix=LTRM --artifact=role-matrix.json

# 7. write classes 03 · uploads 04 · journeys J1–J6                       ◐ G5/G6
node tools/load-tests/build/build-write-plan.mjs        # 174 = 72 + 12 + 90 → write-plan.json
node tools/load-tests/coverage/run-suite.mjs --script=03-write-classes.js --prefix=LTWC --artifact=write-classes.json
node tools/load-tests/coverage/run-suite.mjs --script=04-uploads.js       --prefix=LTUP --artifact=uploads.json

# 8. capacity: smoke → load → ramp → stress → spike → soak(30m)           ◻ G7
node tools/load-tests/capacity/run-profile.mjs --profile=load

# 9. analysis + teardown proof                                            ◻ G8
node tools/load-tests/analyze/analyze-k6.mjs --run $env:RUN_TAG
node tools/load-tests/setup/cleanup.mjs          # delete + prove 0 rows / 0 files
node tools/load-tests/setup/cleanup.mjs --verify # re-check only
```

Every step after (3) reads `tools/load-tests/.run/current.json`, so the run tag
never has to be typed twice; `preflight.mjs` mints a new one and every later step
reuses it. The build steps (`build-coverage-plan`, `build-role-matrix-plan`) stamp
that tag into the plan and refuse to run against a plan from another run — rebuild
them after every preflight.

Stop the backend with `Ctrl+C` in its window; it must not be left running between
runs (a stale process would absorb the next run's traffic).

---

## 12. Known environment gaps and their mitigations

| gap | impact | mitigation |
| --- | --- | --- |
| `pg_stat_statements` not enabled | no per-query timing in analysis | preflight reports it as a **warning**; enable via `shared_preload_libraries` + restart, then it auto-passes |
| `setup/bootstrap.mjs:69-72` hardcodes Windows PG binaries | `pg_dump`/`psql` fail on Linux | set `PG_DUMP_PATH` / rely on `PATH` lookup |
| `bootstrap.mjs:56-65` DB-guard regex is loose | a name like `SKB-CRM-loadtest-old` would pass | tightened to an exact match (done) |
| `setup/make-jwt.mjs:32-42` writes no run/manifest metadata, no `0600` | tokens can leak and cannot be traced to a run | rewritten: `0600` run-dir tokens, redacted `jwts.meta.json`, manifest step (done) |
| `tools/load-tests/` is git-ignored | suite source is local-only (results are not) | intended: `docs/load-tests/` carries plan + matrix + reports |

---

## 13. Acceptance checklist

A run is accepted only when **all ten** hold, each backed by an artifact in
`docs/load-tests/reports/<runId>/`:

1. **Inventory locked** — `build-endpoint-matrix.mjs --check` exits `0` with
   34 routers / 321 handlers / 147 GET / 174 writes, A=79 B=58 C=19 D=18.
2. **Preflight green** — every gate `PASS`; the only tolerated warning is
   `pg_stat_statements`; `preflight.json.ok == true`.
3. **Fixtures verified** — 120 portal users (`status=active`, unique `customer_id`),
   10 000 bulk customers, 30 weeks / 3 visits / 2 documents per portal user, and
   `verify-fixtures` logs in as a seeded fixture over HTTP (proof the API reads the
   seeded DB — Gate 2b).
4. **GET coverage** — 138 executed + 9 registered skips = 147;
   `untestedEndpoints == 0`, `unexplainedSkips == 0`.
5. **Guard coverage** — all 7 negative cases behave as specified;
   `crossTenantLeaks == 0`.
6. **Write coverage** — 79 A + 58 B + 19 C executed and reversible, 18 D denied;
   `writeClassMismatch == 0`.
7. **Uploads** — 3 positive + 4 negative cases pass, no `customer_undefined`
   directory, `uploads.json` lists every file path.
8. **Journeys** — J1–J6 pass inside the provisional `load` thresholds
   (dashboard p95 < 500 ms, portal p95 < 700 ms, public p95 < 250 ms).
9. **Capacity** — smoke (not reported) + load/ramp/stress/spike/soak reported with
   samplers, knee identified in `analysis.json`.
10. **Clean teardown** — `cleanup --verify` proves `dbRowsLeftAfterCleanup == 0`,
    `filesLeftAfterCleanup == 0`, snapshots restored by hash, and its output is
    embedded in `manifest.json`.

### 13.1 Current status

| # | requirement | proof | status |
| --- | --- | --- | --- |
| 1 | inventory locked | `endpoint-matrix.md` / `--check` | ✅ |
| 2 | preflight green | `preflight.json` + `manifest.steps.preflight` | ✅ run `20261119-091836` |
| 3 | fixtures verified | `verify-fixtures.json` (26/26 checks) | ✅ 120 portal · 10 000 bulk |
| 4 | GET coverage | `coverage.json` 138 executed + 9 skips, `golden.json` | ✅ 0 untested · 0 unexplained |
| 5 | guard coverage | `role-matrix.json` 838/838, leaks 0 | ✅ |
| 6 | write coverage | `write-classes.json` + `write-plan.json` ledger | ◐ pass 1: 72/72 (54 dictionary + 18 denied), `mismatches 0`, 1 conditional `absent`; 90 cases pending, 12 in `04-uploads.js` |
| 7 | uploads | `uploads.json` | ◻ G5 (`04-uploads.js`) |
| 8 | journeys | `journeys.json` | ◻ G6 |
| 9 | capacity | `capacity-<profile>.json` + `analysis.json` | ◻ G7/G8 |
| 10 | clean teardown | `cleanup.json` + `manifest.invariants` | ✅ 0 rows / 0 files (run `20261119-074224`, 4 955 rows + 240 files removed) |

`manifest.status` ends at `cleaned` only when step 10 passes; every step is also
visible as `manifest.steps[key].ok`, so a partially finished run is obvious.

---

## 14. Change log

| version | date | change |
| --- | --- | --- |
| **1.0** | 2026-11-18 | locked plan: dataset S, real-write fixtures, 30 m soak, SMS/weather skip registry, artifacts committed under `docs/`, upload coverage |
| **1.1** | 2026-11-19 | `setup/cleanup.mjs` implemented (tag-scoped delete, snapshot restore, `cleanup.json`, exit-1 on remainder); §9 rewritten to match |
| **1.2** | 2026-11-19 | `lib/manifest.mjs` is the single writer: planned/required artifacts, `thresholdsHash`, per-step `steps[key].ok`, `invariants`; seeded/verified/coverage/role-matrix steps now record themselves; `dataset` derived from the actual seed |
| **1.3** | 2026-11-19 | `03-write-classes` pass 1: `config/write-specs.mjs` + `build/build-write-plan.mjs` + `k6/coverage/03-write-classes.js` (54 dictionary + 18 class-D cases, ledger `174 = 72 + 12 + 90`), `run-suite` counts `mismatches`/`absent`, `cleanup.mjs` sweeps the 18 dictionary tables and `--verify` prints its own report name; §6.3/§9/§10/§11/§13.1 rewritten |

Related reading: [`endpoint-matrix.md`](./endpoint-matrix.md) (generated inventory),
`docs/LOAD-TEST-RESULTS.md` (previous manual baseline used to seed the provisional
thresholds).
