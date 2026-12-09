#!/usr/bin/env bash
# ============================================================
# start-test-backend.sh  (Linux / macOS twin of start-test-backend.ps1)
# Runs a SECOND backend process against SKB-CRM-loadtest on port 5100.
# The main backend on :5000 and the main database are never touched.
# Usage: bash tools/load-tests/setup/start-test-backend.sh
# ============================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"
cd "${ROOT}"

# Optional env file: tools/load-tests/config/env.loadtest
ENV_FILE="${ROOT}/tools/load-tests/config/env.loadtest"
if [[ -f "${ENV_FILE}" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "${ENV_FILE}"
  set +a
fi

TEST_DB="${DB_NAME:-SKB-CRM-loadtest}"
if [[ "${TEST_DB}" != "SKB-CRM-loadtest" ]]; then
  echo "Refusing to start: DB_NAME must be exactly 'SKB-CRM-loadtest' (got '${TEST_DB}')." >&2
  exit 1
fi

export NODE_ENV="development"
export PORT="${PORT:-5100}"
export DB_NAME="${TEST_DB}"

# Measure API capacity, not the rate limiter.
export RATE_LIMIT_DISABLED="true"

# Keep read-only load tests from generating activity-log write amplification.
export ACTIVITY_LOG_ENABLED="false"

# No login/OTP/captcha side effects during tests.
export CAPTCHA_ENABLED="false"
export LOGIN_OTP_ENFORCE="false"
export ENFORCE_SINGLE_SESSION="false"

# OTP codes become KNOWN instead of random, so 04-uploads.js can drive
# POST /api/portal/profile/mobile/confirm without reading the SMS sandbox.
# Safe by construction: otpRules.testCode() returns null in production, and the
# login route itself stays closed because LOGIN_OTP_ENFORCE is false above.
export LOGIN_OTP_TEST_CODE="${LOGIN_OTP_TEST_CODE:-111111}"

# Never send real SMS from the test process.
export SMS_MODE="sandbox"
export SMS_API_KEY_SANDBOX="disabled"

# Keep production-like permission checks.
export PERMISSIONS_ENFORCE="true"

cat <<EOF

Load-test backend
  URL:       http://127.0.0.1:${PORT}
  Database:  ${DB_NAME}
  OTP:       off (e2e code 111111 for the portal mobile chain)
  Captcha:   off
  SMS:       sandbox/disabled
  Activity:  off
  RateLimit: off

Press Ctrl+C to stop.

EOF

exec node Backend/server.js
