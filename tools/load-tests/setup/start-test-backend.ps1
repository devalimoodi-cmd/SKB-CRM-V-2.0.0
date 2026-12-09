# ============================================================
# start-test-backend.ps1
# Runs a SECOND backend process against SKB-CRM-loadtest on port 5100.
# The main backend on :5000 and the main DB are not touched.
# ============================================================
$ErrorActionPreference = "Stop"

$root = Resolve-Path (Join-Path $PSScriptRoot "..\..\..")
Set-Location $root

$testDb = if ($env:LOAD_TEST_DB) { $env:LOAD_TEST_DB } else { "SKB-CRM-loadtest" }
if ($testDb -notmatch "loadtest") {
  throw "Refusing to start: LOAD_TEST_DB must contain 'loadtest' (got '$testDb')."
}

$env:NODE_ENV = "development"
$env:PORT = "5100"
$env:DB_NAME = $testDb

# Measure API capacity, not the rate limiter.
$env:RATE_LIMIT_DISABLED = "true"

# Keep read-only load tests from generating activity-log write amplification.
$env:ACTIVITY_LOG_ENABLED = "false"

# No login/OTP/captcha side effects during baseline tests.
$env:CAPTCHA_ENABLED = "false"
$env:LOGIN_OTP_ENFORCE = "false"
$env:ENFORCE_SINGLE_SESSION = "false"

# OTP codes become KNOWN instead of random, so 04-uploads.js can drive
# POST /api/portal/profile/mobile/confirm without reading the SMS sandbox.
# Safe by construction: otpRules.testCode() returns null in production, and the
# login route itself stays closed because LOGIN_OTP_ENFORCE is false above.
$env:LOGIN_OTP_TEST_CODE = "111111"

# Never send real SMS from the test process.
$env:SMS_MODE = "sandbox"
$env:SMS_API_KEY_SANDBOX = "disabled"

# Keep production-like permission checks.
$env:PERMISSIONS_ENFORCE = "true"

Write-Host ""
Write-Host "Load-test backend" -ForegroundColor Cyan
Write-Host "  URL:      http://127.0.0.1:$($env:PORT)"
Write-Host "  Database: $($env:DB_NAME)"
Write-Host "  OTP:      off (e2e code 111111 for the portal mobile chain)"
Write-Host "  Captcha:  off"
Write-Host "  SMS:      sandbox/disabled"
Write-Host "  Activity: off"
Write-Host "  RateLimit: off"
Write-Host ""
Write-Host "Press Ctrl+C to stop." -ForegroundColor Yellow
Write-Host ""

node Backend/server.js
