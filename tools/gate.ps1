# =============================================================
#  Full gate runner (single versioned source of truth for the gate)
#
#  Usage (from anywhere):
#     powershell -ExecutionPolicy Bypass -File tools\gate.ps1
#     powershell -ExecutionPolicy Bypass -File tools\gate.ps1 -Skip lint
#     powershell -ExecutionPolicy Bypass -File tools\gate.ps1 -WithLoadTests
#       (-WithLoadTests also runs the load-test write suites; it needs the :5100
#        test backend, the loadtest DB and k6, and it rebuilds the plans first)
#     powershell -ExecutionPolicy Bypass -File tools\gate.ps1 -Root C:\path\to\repo
#       (-Root lets a copy of this runner gate ANY checkout, e.g. a merge
#        checkpoint whose tree does not contain tools/ yet)
#
#  Behaviour:
#   - Runs the ordered step list below, restricted to the steps that
#     actually exist in Frontend/package.json of the CURRENT tree, so the
#     same runner works on every merge checkpoint (older trees simply have
#     fewer steps).
#   - Logs each step to .gate-logs/<step>.txt, summary to .gate-logs/summary.txt
#   - Exit code 0 = every executed step green, 1 = at least one failure, 2 = abort.
#   - ASCII only on purpose: avoids PowerShell 5.1 encoding pitfalls for a
#     versioned file (see .gitattributes / docs/REVIEW-WAVE-3.md).
# =============================================================
param(
  [string[]]$Skip = @(),
  [string]$Root = '',
  # Opt-in: run the load-test write suites too (needs the :5100 test backend,
  # the loadtest DB, k6, and FRESH plans -> builder, builder, suites).
  [switch]$WithLoadTests
)

$ErrorActionPreference = 'Continue'

if ($Root) { $root = (Resolve-Path $Root).Path } else { $root = Split-Path -Parent $PSScriptRoot }
$fe = Join-Path $root 'Frontend'
$logs = Join-Path $root '.gate-logs'
New-Item -ItemType Directory -Force -Path $logs | Out-Null

$pkgPath = Join-Path $fe 'package.json'
if (-not (Test-Path $pkgPath)) {
  Write-Output "GATE-ABORT: package.json not found at $pkgPath"
  exit 2
}
$scripts = (Get-Content -Raw $pkgPath | ConvertFrom-Json).scripts.PSObject.Properties.Name

# Ordered gate steps. New waves append their guard at the end.
$steps = @(
  'lint',
  'test:cache', 'test:denied', 'test:toast', 'test:theme', 'test:dictionary', 'test:avatar',
  'test:weekly', 'test:weekly:report', 'test:weekly:groups', 'test:weekly:history',
  'test:weekly:history:body', 'test:weekly:cards:body',
  'test:weekly:surface', 'test:weekly:body',
  'test:halls:surface', 'test:halls:body', 'test:hatchery:body',
  'test:customer-fields', 'test:customer-detail',
  'test:hatchery-utils', 'test:hatchery-surface', 'test:dashboard-surface',
  'test:dashboard:bookmarks:body',
  'test:hatchery:sms-body',
  'test:chart-dashboard:body',
  'test:weekly:flock-report:body',
  'test:dashboard:sms-status:body',
  'test:chart-dashboard:all:body',
  'test:dashboard:setup-charts:body',
  'test:presence',
  'test:sessions',
  'test:activity',
  'test:activity:panel',
  'test:activity:history',
  'test:login-otp',
  'test:user-customer',
  'test:customer-portal',
  'test:portal-requests',
  'test:portal-menu',
  'test:farm-write',
  'test:portal-completion',
  'test:portal-schema', 'test:portal-schema-guard',
  'test:portal-tree',
  'test:portal-inline',
  'test:portal-charts',
  'test:portal-css',
  'test:portal-polish',
  'test:portal-ui',
  'test:portal-app',
  'test:portal-tickets',
  'test:registration',
  'test:api-base',
  'test:pwa',
  'test:cors-config',
  'test:site-content',
  'audit:size', 'audit:dead-exports', 'audit:surface', 'audit:big-methods'
)

$run = @()
foreach ($s in $steps) {
  if ($Skip -contains $s) { Write-Output "GATE-SKIP (requested)      :: $s"; continue }
  if ($scripts -notcontains $s) { Write-Output "GATE-SKIP (not in tree)    :: $s"; continue }
  $run += $s
}

Write-Output "GATE-START root=$root steps=$($run.Count) of $($steps.Count)"

Set-Location $fe
$summary = @()
$anyFail = $false

foreach ($step in $run) {
  $safe = ($step -replace '[:]', '_')
  $out = Join-Path $logs "$safe.txt"
  cmd /c "npm run $step > `"$out`" 2>&1"
  $code = $LASTEXITCODE
  $text = ''
  if (Test-Path $out) { $text = Get-Content -Raw $out }
  $pass = ([regex]::Matches($text, '(?m)^PASS - ')).Count
  $fail = ([regex]::Matches($text, '(?m)^FAIL - ')).Count
  if ($code -ne 0 -or $fail -ne 0) {
    $line = "**$step :: exit=$code pass=$pass fail=$fail**"
    $anyFail = $true
  } else {
    $line = "  $step :: exit=$code pass=$pass fail=$fail"
  }
  $summary += $line
  Write-Output $line
}

# ---- optional write-mode gate (opt-in, -WithLoadTests) ----------------------
# The coverage suites need the disposable backend (:5100), the loadtest DB and
# FRESH plans, so they never run by default. Order is the documented one:
# builder -> builder -> suites.
if ($WithLoadTests) {
  $baseUrl = if ($env:BASE_URL) { $env:BASE_URL.TrimEnd('/') } else { 'http://127.0.0.1:5100' }
  $reachable = $false
  try {
    $ping = Invoke-WebRequest -Uri "$baseUrl/api/ping" -TimeoutSec 3 -UseBasicParsing
    $reachable = ($ping.StatusCode -eq 200)
  } catch {
    $reachable = $false
  }

  if (-not $reachable) {
    $line = "**loadtests :: $baseUrl/api/ping unreachable (start tools/load-tests/setup/start-test-backend.ps1)**"
    $anyFail = $true
    $summary += $line
    Write-Output $line
  } else {
    $loadSteps = @(
      @('build:coverage-plan', @('tools/load-tests/build/build-coverage-plan.mjs')),
      @('build:write-plan', @('tools/load-tests/build/build-write-plan.mjs')),
      @('suite:write-classes', @('tools/load-tests/coverage/run-suite.mjs', '--script=03-write-classes.js', '--prefix=LTWC', '--artifact=write-classes.json')),
      @('suite:uploads', @('tools/load-tests/coverage/run-suite.mjs', '--script=04-uploads.js', '--prefix=LTUP', '--artifact=uploads.json'))
    )
    $codes = @()
    $index = 0
    foreach ($loadStep in $loadSteps) {
      $index++
      $safeName = $loadStep[0] -replace '[:]', '_'
      $out = Join-Path $logs "loadtests-$index-$safeName.txt"
      Push-Location $root
      cmd /c "node $($loadStep[1] -join ' ') > `"$out`" 2>&1"
      $codes += $LASTEXITCODE
      Pop-Location
    }
    $failed = @($codes | Where-Object { $_ -ne 0 }).Count
    $line = "  loadtests :: exit=$($codes -join ',')"
    if ($failed -gt 0) {
      $line = "**loadtests :: exit=$($codes -join ',')**"
      $anyFail = $true
    }
    $summary += $line
    Write-Output $line
  }
}

$summary | Set-Content -Encoding UTF8 (Join-Path $logs 'summary.txt')

if ($anyFail) {
  Write-Output 'GATE-FAIL'
  exit 1
}
Write-Output 'GATE-PASS'
exit 0
