# Endpoint Matrix — SKB-CRM-V 2.0.0

> **Generated file — do not edit by hand.** Regenerate with
> `node tools/load-tests/build/build-endpoint-matrix.mjs` (add `--check` for CI).

- generated: `2026-11-18T19:53:20.315Z` · git: `bb45004`
- inventory: **34** routers · **321** handlers · **147** GET · **174** writes
- writes: A=79 · B=58 · C=19 · D=18
- coverage claim: 147 inventoried = 138 executed + 9 skipped

## Modules

| module | mount | GET | writes | router-level guards |
| --- | --- | --- | --- | --- |
| `captchaRoutes.js` | `/api/captcha` | 1 | 0 | — |
| `publicRoutes.js` | `/api/public` | 3 | 0 | — |
| `siteContentRoutes.js` | `/api/site-content` | 1 | 3 | protect |
| `suggestionRoutes.js` | `/api/suggestions` | 5 | 7 | protect |
| `releaseNoteRoutes.js` | `/api/releases` | 5 | 6 | protect |
| `customerRegistrationRoutes.js` | `/api/customers` | 2 | 5 | — |
| `registrationRoutes.js` | `/api/registrations` | 5 | 4 | — |
| `cityRoutes.js` | `/api/cities` | 4 | 0 | — |
| `userRoutes.js` | `/api/users` | 5 | 16 | protect |
| `presenceRoutes.js` | `/api/presence` | 1 | 2 | protect |
| `sessionRoutes.js` | `/api/sessions` | 3 | 2 | protect |
| `activityRoutes.js` | `/api/activity` | 3 | 0 | protect |
| `settingsRoutes.js` | `/api/settings` | 1 | 1 | protect |
| `dictionaryRoutes.js` | `/api/dictionary` | 19 | 54 | protect |
| `permissionRoutes.js` | `/api/permissions` | 6 | 4 | protect |
| `unitRoutes.js` | `/api/units` | 4 | 7 | — |
| `hallRoutes.js` | `/api/halls` | 4 | 4 | — |
| `hallPhysicalInfoRoutes.js` | `/api/hall-physical-info` | 1 | 2 | protect |
| `hallSystemRoutes.js` | `/api/hall-systems` | 1 | 2 | protect |
| `hallWaterFeedRoutes.js` | `/api/hall-water-feed` | 1 | 2 | protect |
| `hallHygieneRoutes.js` | `/api/hall-hygiene` | 1 | 2 | protect |
| `chickPlacementRoutes.js` | `/api/chick-placements` | 4 | 7 | protect |
| `flockRoutes.js` | `/api/flocks` | 2 | 4 | — |
| `weeklyRoutes.js` | `/api/weekly` | 3 | 3 | protect |
| `breedStandardRoutes.js` | `/api/breed-standards` | 2 | 3 | — |
| `visitReportRoutes.js` | `/api/visit-reports` | 3 | 5 | — |
| `weatherRoutes.js` | `/api/weather` | 1 | 0 | — |
| `smsRoutes.js` | `/api/sms` | 10 | 10 | protect |
| `dashboardRoutes.js` | `/api/dashboard` | 10 | 2 | protect · authorize(expert,admin,sub_admin,super_admin) |
| `bookmarkRoutes.js` | `/api/bookmarks` | 3 | 4 | protect |
| `customerHeaderRoutes.js` | `/api/customer-header` | 1 | 0 | protect |
| `flockCompletionRoutes.js` | `/api/flock-completions` | 5 | 4 | — |
| `portalRoutes.js` | `/api/portal` | 23 | 7 | protect |
| `portalRequestRoutes.js` | `/api/portal-requests` | 4 | 2 | protect |

## Skipped GET endpoints (decision D4 — SMS = skip)

| endpoint | reason | note |
| --- | --- | --- |
| `GET /api/weather/customer/:customerId` | external_weather_api | api.open-meteo.com (8s timeout, 20m cache) |
| `GET /api/sms/credit` | external_sms_provider | sms.ir /credit |
| `GET /api/sms/status/:messageId` | external_sms_provider | sms.ir /send/:id |
| `GET /api/sms/lines` | external_sms_provider | sms.ir /line |
| `GET /api/sms/received` | external_sms_provider | sms.ir /receive/latest |
| `GET /api/sms/check-status/:messageId` | external_sms_provider | sms.ir lookup |
| `GET /api/sms/update-status/:messageId` | state_changing_get | GET mutates sms_logs + calls provider |
| `GET /api/sms/update-status/flock/:customerId/:flockId` | state_changing_get | GET mutates delivery state |
| `GET /api/sms/update-status/customer/:customerId` | state_changing_get | GET mutates delivery state |

## Write classes

| class | count | meaning |
| --- | --- | --- |
| A | 79 | run-scoped CRUD, created and deleted by the suite |
| B | 58 | global state: snapshot → write one run-scoped row → restore |
| C | 19 | identity / OTP / queue / multipart: executed once with probe fixtures |
| D | 18 | external, destructive-identity or ACL: **denial asserted only** |

<details><summary>class D — 18 endpoints</summary>

- `DELETE /api/customers/:id`
- `POST /api/users/setup-admin`
- `DELETE /api/users/:id`
- `PUT /api/permissions/roles/:role`
- `POST /api/permissions/roles/:role/reset`
- `PUT /api/permissions/users/:id`
- `DELETE /api/permissions/users/:id`
- `POST /api/sms/verify`
- `POST /api/sms/test`
- `POST /api/sms/send`
- `POST /api/sms/week-register`
- `POST /api/sms/week-reminder`
- `POST /api/sms/flock-reminder`
- `POST /api/sms/send-recipient`
- `POST /api/sms/send-to-customer`
- `POST /api/sms/send-bulk-to-customers`
- `POST /api/sms/log`
- `POST /api/dashboard/send-bulk-sms`

</details>

<details><summary>class C — 19 endpoints</summary>

- `POST /api/registrations`
- `PUT /api/registrations/settings`
- `POST /api/registrations/:id/approve`
- `POST /api/registrations/:id/reject`
- `POST /api/users/login`
- `POST /api/users/login/verify`
- `POST /api/users/login/resend`
- `POST /api/users/login/cancel`
- `PUT /api/users/:id/online-status`
- `PATCH /api/users/:id/online-status`
- `POST /api/users/register`
- `POST /api/users/:id/reset-token`
- `POST /api/users/:id/unlock`
- `PUT /api/users/:id/change-password`
- `PUT /api/users/:id/preferences`
- `POST /api/users/logout`
- `POST /api/portal/profile/mobile/request`
- `POST /api/portal/profile/mobile/confirm`
- `POST /api/portal/documents`

</details>

<details><summary>class B — 58 endpoints</summary>

- `POST /api/site-content/upload`
- `POST /api/site-content/:key/reset`
- `PUT /api/site-content/:key`
- `PUT /api/settings/:key`
- `POST /api/dictionary/hall-types`
- `PUT /api/dictionary/hall-types/:id`
- `DELETE /api/dictionary/hall-types/:id`
- `POST /api/dictionary/chick-sources`
- `PUT /api/dictionary/chick-sources/:id`
- `DELETE /api/dictionary/chick-sources/:id`
- `POST /api/dictionary/chicken-breeds`
- `PUT /api/dictionary/chicken-breeds/:id`
- `DELETE /api/dictionary/chicken-breeds/:id`
- `POST /api/dictionary/cooling-systems`
- `PUT /api/dictionary/cooling-systems/:id`
- `DELETE /api/dictionary/cooling-systems/:id`
- `POST /api/dictionary/diseases`
- `PUT /api/dictionary/diseases/:id`
- `DELETE /api/dictionary/diseases/:id`
- `POST /api/dictionary/feed-types`
- `PUT /api/dictionary/feed-types/:id`
- `DELETE /api/dictionary/feed-types/:id`
- `POST /api/dictionary/feeder-types`
- `PUT /api/dictionary/feeder-types/:id`
- `DELETE /api/dictionary/feeder-types/:id`
- `POST /api/dictionary/floor-types`
- `PUT /api/dictionary/floor-types/:id`
- `DELETE /api/dictionary/floor-types/:id`
- `POST /api/dictionary/heating-systems`
- `PUT /api/dictionary/heating-systems/:id`
- `DELETE /api/dictionary/heating-systems/:id`
- `POST /api/dictionary/lighting-systems`
- `PUT /api/dictionary/lighting-systems/:id`
- `DELETE /api/dictionary/lighting-systems/:id`
- `POST /api/dictionary/medicines`
- `PUT /api/dictionary/medicines/:id`
- `DELETE /api/dictionary/medicines/:id`
- `POST /api/dictionary/suggestion-types`
- `PUT /api/dictionary/suggestion-types/:id`
- `DELETE /api/dictionary/suggestion-types/:id`
- `POST /api/dictionary/vaccines`
- `PUT /api/dictionary/vaccines/:id`
- `DELETE /api/dictionary/vaccines/:id`
- `POST /api/dictionary/ventilation-types`
- `PUT /api/dictionary/ventilation-types/:id`
- `DELETE /api/dictionary/ventilation-types/:id`
- `POST /api/dictionary/water-inlet-types`
- `PUT /api/dictionary/water-inlet-types/:id`
- `DELETE /api/dictionary/water-inlet-types/:id`
- `POST /api/dictionary/waterer-types`
- `PUT /api/dictionary/waterer-types/:id`
- `DELETE /api/dictionary/waterer-types/:id`
- `POST /api/dictionary/unit-statuses`
- `PUT /api/dictionary/unit-statuses/:id`
- `DELETE /api/dictionary/unit-statuses/:id`
- `POST /api/dictionary/customer-types`
- `PUT /api/dictionary/customer-types/:id`
- `DELETE /api/dictionary/customer-types/:id`

</details>

<details><summary>class A — 79 endpoints</summary>

- `POST /api/suggestions`
- `POST /api/suggestions/:id/reply`
- `POST /api/suggestions/:id/read`
- `POST /api/suggestions/:id/admin-reply`
- `PATCH /api/suggestions/:id`
- `DELETE /api/suggestions/:id/messages/:messageId`
- `DELETE /api/suggestions/:id`
- `POST /api/releases/:id/seen`
- `POST /api/releases`
- `PATCH /api/releases/:id`
- `POST /api/releases/:id/publish`
- `POST /api/releases/:id/archive`
- `DELETE /api/releases/:id`
- `POST /api/customers/register`
- `PUT /api/customers/:id/disable`
- `PUT /api/customers/:id/enable`
- `PUT /api/customers/:id`
- `PUT /api/users/:id`
- `PATCH /api/users/:id`
- `POST /api/presence/heartbeat`
- `POST /api/presence/offline`
- `POST /api/sessions/users/:userId/revoke-all`
- `POST /api/sessions/:id/revoke`
- `POST /api/units/:unitId/experts`
- `PUT /api/units/:unitId/experts/:expertId`
- `DELETE /api/units/:unitId/experts/:expertId`
- `POST /api/units`
- `PUT /api/units/:id`
- `DELETE /api/units/:id`
- `PUT /api/units/toggle-status/:id`
- `POST /api/halls`
- `PUT /api/halls/:id`
- `DELETE /api/halls/:id`
- `PUT /api/halls/toggle-status/:id`
- `POST /api/hall-physical-info`
- `DELETE /api/hall-physical-info/:id`
- `POST /api/hall-systems`
- `DELETE /api/hall-systems/:id`
- `POST /api/hall-water-feed`
- `DELETE /api/hall-water-feed/:id`
- `POST /api/hall-hygiene`
- `DELETE /api/hall-hygiene/:id`
- `PUT /api/chick-placements/activate/:id`
- `PUT /api/chick-placements/deactivate/:id`
- `DELETE /api/chick-placements/group/:flockId`
- `PUT /api/chick-placements/:id`
- `DELETE /api/chick-placements/:id`
- `POST /api/chick-placements`
- `PUT /api/chick-placements/:id/toggle-status`
- `POST /api/flocks`
- `PUT /api/flocks/:id/end`
- `PUT /api/flocks/:id/status`
- `PUT /api/flocks/:id`
- `POST /api/weekly`
- `PUT /api/weekly/:id`
- `DELETE /api/weekly/:id`
- `POST /api/breed-standards`
- `PUT /api/breed-standards/:id`
- `DELETE /api/breed-standards/:id`
- `POST /api/visit-reports`
- `PUT /api/visit-reports/:id`
- `PUT /api/visit-reports/:id/status`
- `DELETE /api/visit-reports/attachment/:id`
- `DELETE /api/visit-reports/:id`
- `DELETE /api/dashboard/flock/:flockId/hide`
- `POST /api/bookmarks`
- `PUT /api/bookmarks/:id`
- `PATCH /api/bookmarks/:id/status`
- `DELETE /api/bookmarks/:id`
- `POST /api/flock-completions/complete-periods`
- `POST /api/flock-completions/complete-flock`
- `PUT /api/flock-completions/:id`
- `DELETE /api/flock-completions/:id`
- `PATCH /api/portal/profile`
- `DELETE /api/portal/documents/:id`
- `POST /api/portal/farm/requests`
- `POST /api/portal/farm/requests/:id/cancel`
- `POST /api/portal-requests/:id/approve`
- `POST /api/portal-requests/:id/reject`

</details>

## Conditional routes (`if (typeof controller.x === "function")`)

| endpoint | condition | file:line |
| --- | --- | --- |
| `GET /api/dashboard/bookmarks` | `typeof dashboardController.getBookmarks === "function"` | dashboardRoutes.js:78 |
| `GET /api/dashboard/messages` | `typeof dashboardController.getMessages === "function"` | dashboardRoutes.js:87 |
| `GET /api/dashboard/calendar` | `typeof dashboardController.getCalendarEvents === "function"` | dashboardRoutes.js:96 |
| `POST /api/dashboard/send-bulk-sms` | `typeof dashboardController.sendBulkSms === "function"` | dashboardRoutes.js:105 |
| `DELETE /api/dashboard/flock/:flockId/hide` | `typeof dashboardController.hideFlockFromDashboard === "function"` | dashboardRoutes.js:114 |

> These handlers exist only when the controller exports the function.
> The coverage suite must fail loudly when a conditional route is missing,
> otherwise a rename would silently shrink coverage.

## Full inventory

### `/api/captcha` → `captchaRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/` | GET | public | ok | ok | ok | ok | ok | ok |  |

### `/api/public` → `publicRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/ui-settings` | GET | public | ok | ok | ok | ok | ok | ok |  |
| 2 | GET | `/site-content` | GET | public | ok | ok | ok | ok | ok | ok |  |
| 3 | GET | `/site-content/:page` | GET | public | ok | ok | ok | ok | ok | ok |  |

### `/api/site-content` → `siteContentRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | POST | `/upload` | B | admin,super_admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 2 | POST | `/:key/reset` | B | admin,super_admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 3 | PUT | `/:key` | B | admin,super_admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 4 | GET | `/` | GET | admin,super_admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |

### `/api/suggestions` → `suggestionRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | POST | `/` | A | any-authenticated | 401 | ok | ok | ok | ok | ok |  |
| 2 | GET | `/mine` | GET | any-authenticated | 401 | ok | ok | ok | ok | ok |  |
| 3 | GET | `/unread-count` | GET | any-authenticated | 401 | ok | ok | ok | ok | ok |  |
| 4 | GET | `/` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 5 | GET | `/:id` | GET | any-authenticated | 401 | ok | ok | ok | ok | ok |  |
| 6 | POST | `/:id/reply` | A | any-authenticated | 401 | ok | ok | ok | ok | ok |  |
| 7 | POST | `/:id/read` | A | any-authenticated | 401 | ok | ok | ok | ok | ok |  |
| 8 | GET | `/:id/admin` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 9 | POST | `/:id/admin-reply` | A | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 10 | PATCH | `/:id` | A | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 11 | DELETE | `/:id/messages/:messageId` | A | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 12 | DELETE | `/:id` | A | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |

### `/api/releases` → `releaseNoteRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/unseen` | GET | any-authenticated | 401 | ok | ok | ok | ok | ok |  |
| 2 | GET | `/history` | GET | any-authenticated | 401 | ok | ok | ok | ok | ok |  |
| 3 | GET | `/` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 4 | POST | `/:id/seen` | A | any-authenticated | 401 | ok | ok | ok | ok | ok |  |
| 5 | GET | `/:id/stats` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 6 | GET | `/:id` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 7 | POST | `/` | A | super_admin | 401 | ok | 403 | 403 | 403 | 403 |  |
| 8 | PATCH | `/:id` | A | super_admin | 401 | ok | 403 | 403 | 403 | 403 |  |
| 9 | POST | `/:id/publish` | A | super_admin | 401 | ok | 403 | 403 | 403 | 403 |  |
| 10 | POST | `/:id/archive` | A | super_admin | 401 | ok | 403 | 403 | 403 | 403 |  |
| 11 | DELETE | `/:id` | A | super_admin | 401 | ok | 403 | 403 | 403 | 403 |  |

### `/api/customers` → `customerRegistrationRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | POST | `/register` | A | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 2 | GET | `/` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 3 | DELETE | `/:id` | D | super_admin | 401 | ok | 403 | 403 | 403 | 403 |  |
| 4 | PUT | `/:id/disable` | A | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 5 | PUT | `/:id/enable` | A | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 6 | GET | `/:id` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 7 | PUT | `/:id` | A | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |

### `/api/registrations` → `registrationRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/config` | GET | public | ok | ok | ok | ok | ok | ok |  |
| 2 | GET | `/customer-types` | GET | public | ok | ok | ok | ok | ok | ok |  |
| 3 | POST | `/` | C | any-authenticated | ok | ok | ok | ok | ok | ok |  |
| 4 | GET | `/settings` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 5 | PUT | `/settings` | C | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 6 | GET | `/pending-count` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 7 | GET | `/` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 8 | POST | `/:id/approve` | C | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 9 | POST | `/:id/reject` | C | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |

### `/api/cities` → `cityRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/provinces` | GET | public | ok | ok | ok | ok | ok | ok |  |
| 2 | GET | `/cities-by-province/:stateName` | GET | public | ok | ok | ok | ok | ok | ok |  |
| 3 | GET | `/education-levels` | GET | public | ok | ok | ok | ok | ok | ok |  |
| 4 | GET | `/departments` | GET | public | ok | ok | ok | ok | ok | ok |  |

### `/api/users` → `userRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/check-admin` | GET | public | ok | ok | ok | ok | ok | ok |  |
| 2 | POST | `/setup-admin` | D | any-authenticated | ok | ok | ok | ok | ok | ok |  |
| 3 | POST | `/login` | C | any-authenticated | ok | ok | ok | ok | ok | ok |  |
| 4 | POST | `/login/verify` | C | any-authenticated | ok | ok | ok | ok | ok | ok |  |
| 5 | POST | `/login/resend` | C | any-authenticated | ok | ok | ok | ok | ok | ok |  |
| 6 | POST | `/login/cancel` | C | any-authenticated | ok | ok | ok | ok | ok | ok |  |
| 7 | PUT | `/:id/online-status` | C | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 8 | PATCH | `/:id/online-status` | C | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 9 | GET | `/by-role/:role` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 10 | GET | `/` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 11 | POST | `/register` | C | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 12 | POST | `/:id/reset-token` | C | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 13 | POST | `/:id/unlock` | C | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 14 | PUT | `/:id/change-password` | C | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 15 | GET | `/:id/preferences` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 16 | PUT | `/:id/preferences` | C | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 17 | GET | `/:id` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 18 | PUT | `/:id` | A | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 19 | PATCH | `/:id` | A | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 20 | POST | `/logout` | C | any-authenticated | 401 | ok | ok | ok | ok | ok |  |
| 21 | DELETE | `/:id` | D | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |

### `/api/presence` → `presenceRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | POST | `/heartbeat` | A | any-authenticated | 401 | ok | ok | ok | ok | ok |  |
| 2 | POST | `/offline` | A | any-authenticated | 401 | ok | ok | ok | ok | ok |  |
| 3 | GET | `/summary` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |

### `/api/sessions` → `sessionRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/mine` | GET | any-authenticated | 401 | ok | ok | ok | ok | ok |  |
| 2 | GET | `/summary` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 3 | GET | `/` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 4 | POST | `/users/:userId/revoke-all` | A | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 5 | POST | `/:id/revoke` | A | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |

### `/api/activity` → `activityRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/summary` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 2 | GET | `/` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 3 | GET | `/:id` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |

### `/api/settings` → `settingsRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 2 | PUT | `/:key` | B | sub_admin,admin,super_admin | 401 | ok | ok | ok | 403 | 403 |  |

### `/api/dictionary` → `dictionaryRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/hall-types` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 2 | POST | `/hall-types` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 3 | PUT | `/hall-types/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 4 | DELETE | `/hall-types/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 5 | GET | `/chick-sources` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 6 | POST | `/chick-sources` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 7 | PUT | `/chick-sources/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 8 | DELETE | `/chick-sources/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 9 | GET | `/chicken-breeds` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 10 | POST | `/chicken-breeds` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 11 | PUT | `/chicken-breeds/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 12 | DELETE | `/chicken-breeds/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 13 | GET | `/cooling-systems` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 14 | POST | `/cooling-systems` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 15 | PUT | `/cooling-systems/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 16 | DELETE | `/cooling-systems/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 17 | GET | `/diseases` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 18 | POST | `/diseases` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 19 | PUT | `/diseases/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 20 | DELETE | `/diseases/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 21 | GET | `/feed-types` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 22 | POST | `/feed-types` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 23 | PUT | `/feed-types/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 24 | DELETE | `/feed-types/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 25 | GET | `/feeder-types` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 26 | POST | `/feeder-types` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 27 | PUT | `/feeder-types/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 28 | DELETE | `/feeder-types/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 29 | GET | `/floor-types` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 30 | POST | `/floor-types` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 31 | PUT | `/floor-types/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 32 | DELETE | `/floor-types/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 33 | GET | `/heating-systems` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 34 | POST | `/heating-systems` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 35 | PUT | `/heating-systems/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 36 | DELETE | `/heating-systems/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 37 | GET | `/lighting-systems` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 38 | POST | `/lighting-systems` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 39 | PUT | `/lighting-systems/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 40 | DELETE | `/lighting-systems/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 41 | GET | `/medicines` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 42 | POST | `/medicines` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 43 | PUT | `/medicines/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 44 | DELETE | `/medicines/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 45 | GET | `/suggestion-types` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 46 | POST | `/suggestion-types` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 47 | PUT | `/suggestion-types/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 48 | DELETE | `/suggestion-types/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 49 | GET | `/vaccines` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 50 | POST | `/vaccines` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 51 | PUT | `/vaccines/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 52 | DELETE | `/vaccines/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 53 | GET | `/ventilation-types` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 54 | POST | `/ventilation-types` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 55 | PUT | `/ventilation-types/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 56 | DELETE | `/ventilation-types/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 57 | GET | `/water-inlet-types` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 58 | POST | `/water-inlet-types` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 59 | PUT | `/water-inlet-types/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 60 | DELETE | `/water-inlet-types/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 61 | GET | `/waterer-types` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 62 | POST | `/waterer-types` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 63 | PUT | `/waterer-types/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 64 | DELETE | `/waterer-types/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 65 | GET | `/experts` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 66 | GET | `/unit-statuses` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 67 | POST | `/unit-statuses` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 68 | PUT | `/unit-statuses/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 69 | DELETE | `/unit-statuses/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 70 | GET | `/customer-types` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 71 | POST | `/customer-types` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 72 | PUT | `/customer-types/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 73 | DELETE | `/customer-types/:id` | B | super_admin,admin | 401 | ok | ok | 403 | 403 | 403 |  |

### `/api/permissions` → `permissionRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/me` | GET | any-authenticated | 401 | ok | ok | ok | ok | ok |  |
| 2 | GET | `/version` | GET | any-authenticated | 401 | ok | ok | ok | ok | ok |  |
| 3 | GET | `/catalog` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 4 | GET | `/roles` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 5 | GET | `/audit` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 6 | PUT | `/roles/:role` | D | super_admin | 401 | ok | 403 | 403 | 403 | 403 |  |
| 7 | POST | `/roles/:role/reset` | D | super_admin | 401 | ok | 403 | 403 | 403 | 403 |  |
| 8 | GET | `/users/:id` | GET | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 9 | PUT | `/users/:id` | D | super_admin | 401 | ok | 403 | 403 | 403 | 403 |  |
| 10 | DELETE | `/users/:id` | D | super_admin | 401 | ok | 403 | 403 | 403 | 403 |  |

### `/api/units` → `unitRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 2 | GET | `/statuses` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 3 | GET | `/:id` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 4 | GET | `/:unitId/experts` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 5 | POST | `/:unitId/experts` | A | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 6 | PUT | `/:unitId/experts/:expertId` | A | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 7 | DELETE | `/:unitId/experts/:expertId` | A | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 8 | POST | `/` | A | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 9 | PUT | `/:id` | A | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 10 | DELETE | `/:id` | A | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 11 | PUT | `/toggle-status/:id` | A | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |

### `/api/halls` → `hallRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | POST | `/` | A | admin,super_admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 2 | GET | `/` | GET | admin,super_admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 3 | GET | `/capacity-summary/:customerId` | GET | admin,super_admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 4 | GET | `/:id` | GET | admin,super_admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 5 | PUT | `/:id` | A | admin,super_admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 6 | DELETE | `/:id` | A | admin,super_admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 7 | PUT | `/toggle-status/:id` | A | admin,super_admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 8 | GET | `/full-info/:id` | GET | admin,super_admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |

### `/api/hall-physical-info` → `hallPhysicalInfoRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/:hall_id` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 2 | POST | `/` | A | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 3 | DELETE | `/:id` | A | admin,super_admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |

### `/api/hall-systems` → `hallSystemRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/:hall_id` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 2 | POST | `/` | A | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 3 | DELETE | `/:id` | A | admin,super_admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |

### `/api/hall-water-feed` → `hallWaterFeedRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/:hall_id` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 2 | POST | `/` | A | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 3 | DELETE | `/:id` | A | admin,super_admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |

### `/api/hall-hygiene` → `hallHygieneRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/:hall_id` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 2 | POST | `/` | A | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 3 | DELETE | `/:id` | A | admin,super_admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |

### `/api/chick-placements` → `chickPlacementRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 2 | GET | `/by-hall/:hall_id` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 3 | GET | `/active/by-hall/:hall_id` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 4 | PUT | `/activate/:id` | A | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 5 | PUT | `/deactivate/:id` | A | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 6 | DELETE | `/group/:flockId` | A | admin,super_admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 7 | GET | `/:id` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 8 | PUT | `/:id` | A | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 9 | DELETE | `/:id` | A | admin,super_admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 10 | POST | `/` | A | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 11 | PUT | `/:id/toggle-status` | A | admin,super_admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |

### `/api/flocks` → `flockRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 2 | GET | `/:id` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 3 | POST | `/` | A | expert,admin,super_admin,sub_admin | 401 | ok | ok | ok | ok | 403 |  |
| 4 | PUT | `/:id/end` | A | expert,admin,super_admin,sub_admin | 401 | ok | ok | ok | ok | 403 |  |
| 5 | PUT | `/:id/status` | A | expert,admin,super_admin,sub_admin | 401 | ok | ok | ok | ok | 403 |  |
| 6 | PUT | `/:id` | A | expert,admin,super_admin,sub_admin | 401 | ok | ok | ok | ok | 403 |  |

### `/api/weekly` → `weeklyRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 2 | GET | `/flock/:chick_placement_id` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 3 | GET | `/:id` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 4 | POST | `/` | A | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 5 | PUT | `/:id` | A | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 6 | DELETE | `/:id` | A | admin,super_admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |

### `/api/breed-standards` → `breedStandardRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 2 | GET | `/:id` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 3 | POST | `/` | A | admin,super_admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 4 | PUT | `/:id` | A | admin,super_admin | 401 | ok | ok | 403 | 403 | 403 |  |
| 5 | DELETE | `/:id` | A | admin,super_admin | 401 | ok | ok | 403 | 403 | 403 |  |

### `/api/visit-reports` → `visitReportRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | POST | `/` | A | admin,expert,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 2 | PUT | `/:id` | A | admin,expert,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 3 | GET | `/:id` | GET | admin,expert,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 4 | GET | `/customer/:customerId` | GET | admin,expert,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 5 | PUT | `/:id/status` | A | admin,expert,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 6 | GET | `/download/:id` | GET | admin,expert,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 7 | DELETE | `/attachment/:id` | A | admin,super_admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 8 | DELETE | `/:id` | A | admin,super_admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |

### `/api/weather` → `weatherRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/customer/:customerId` | skip:external_weather_api | admin,super_admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |

### `/api/sms` → `smsRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/credit` | skip:external_sms_provider | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 2 | GET | `/status/:messageId` | skip:external_sms_provider | any-authenticated | 401 | ok | ok | ok | ok | ok |  |
| 3 | GET | `/lines` | skip:external_sms_provider | admin,super_admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 4 | POST | `/verify` | D | admin,super_admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 5 | GET | `/received` | skip:external_sms_provider | admin,super_admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 6 | POST | `/test` | D | admin,super_admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 7 | POST | `/send` | D | admin,super_admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 8 | POST | `/week-register` | D | admin,super_admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 9 | POST | `/week-reminder` | D | admin,super_admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 10 | POST | `/flock-reminder` | D | admin,super_admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 11 | POST | `/send-recipient` | D | admin,super_admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 12 | POST | `/send-to-customer` | D | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 13 | POST | `/send-bulk-to-customers` | D | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 14 | POST | `/log` | D | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 15 | GET | `/recent` | GET | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 16 | GET | `/log/:customerId` | GET | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 17 | GET | `/check-status/:messageId` | skip:external_sms_provider | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 18 | GET | `/update-status/:messageId` | skip:state_changing_get | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 19 | GET | `/update-status/flock/:customerId/:flockId` | skip:state_changing_get | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 20 | GET | `/update-status/customer/:customerId` | skip:state_changing_get | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |

### `/api/dashboard` → `dashboardRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/flocks` | GET | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 2 | GET | `/flock-cards` | GET | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 3 | GET | `/customer/:id/details` | GET | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 4 | GET | `/customer/:id/performance` | GET | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 5 | GET | `/summary` | GET | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 6 | GET | `/charts` | GET | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 7 | GET | `/analysis` | GET | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 8 | GET | `/bookmarks` | GET | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 | yes |
| 9 | GET | `/messages` | GET | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 | yes |
| 10 | GET | `/calendar` | GET | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 | yes |
| 11 | POST | `/send-bulk-sms` | D | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | 403 | 403 | yes |
| 12 | DELETE | `/flock/:flockId/hide` | A | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 | yes |

### `/api/bookmarks` → `bookmarkRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 2 | GET | `/stats` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 3 | GET | `/:id` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 4 | POST | `/` | A | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 5 | PUT | `/:id` | A | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 6 | PATCH | `/:id/status` | A | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 7 | DELETE | `/:id` | A | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |

### `/api/customer-header` → `customerHeaderRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/:id/header` | GET | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |

### `/api/flock-completions` → `flockCompletionRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | POST | `/complete-periods` | A | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 2 | POST | `/complete-flock` | A | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 3 | GET | `/` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 4 | GET | `/preview/:flockId` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 5 | GET | `/unit/:unitId` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 6 | GET | `/flock/:flockId` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 7 | GET | `/:id` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 8 | PUT | `/:id` | A | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |
| 9 | DELETE | `/:id` | A | expert,admin,sub_admin,super_admin | 401 | ok | ok | ok | ok | 403 |  |

### `/api/portal` → `portalRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/me` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 2 | GET | `/halls` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 3 | GET | `/flocks` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 4 | GET | `/weeks` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 5 | GET | `/visits` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 6 | GET | `/weeks/:id` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 7 | GET | `/visits/:id` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 8 | GET | `/visits/:id/attachments/:attachmentId` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 9 | GET | `/profile` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 10 | PATCH | `/profile` | A | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 11 | POST | `/profile/mobile/request` | C | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 12 | POST | `/profile/mobile/confirm` | C | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 13 | GET | `/dashboard/options` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 14 | GET | `/dashboard/summary` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 15 | GET | `/dashboard/charts` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 16 | GET | `/dashboard/analysis` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 17 | GET | `/documents` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 18 | POST | `/documents` | C | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 19 | GET | `/documents/:id/file` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 20 | DELETE | `/documents/:id` | A | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 21 | GET | `/farm/options` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 22 | GET | `/farm/halls/:id` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 23 | GET | `/farm/placements/:id` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 24 | GET | `/farm/weeklies/:id` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 25 | GET | `/farm/requests` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 26 | POST | `/farm/requests` | A | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 27 | POST | `/farm/requests/:id/cancel` | A | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 28 | GET | `/completions` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 29 | GET | `/completions/preview` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |
| 30 | GET | `/completions/:id` | GET | customer | 401 | 403 | 403 | 403 | 403 | ok |  |

### `/api/portal-requests` → `portalRequestRoutes.js`

| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/pending-count` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 2 | GET | `/dictionaries` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 3 | GET | `/` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 4 | GET | `/:id` | GET | super_admin,admin,sub_admin,expert | 401 | ok | ok | ok | ok | 403 |  |
| 5 | POST | `/:id/approve` | A | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |
| 6 | POST | `/:id/reject` | A | super_admin,admin,sub_admin | 401 | ok | ok | ok | 403 | 403 |  |

