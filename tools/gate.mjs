#!/usr/bin/env node
// =============================================================
//  Cross-platform gate runner (same ordered step list as tools/gate.ps1).
//
//  Usage:
//     node tools/gate.mjs
//     node tools/gate.mjs --skip=lint,test:cache
//     node tools/gate.mjs --list        (show the resolved step list only)
//     node tools/gate.mjs --with-loadtests
//       (opt-in: also runs the load-test write suites — needs the :5100 test
//        backend, the loadtest DB and k6; it rebuilds the plans first)
//     node tools/gate.mjs --root=C:\path\to\repo
//       (--root lets a copy of this runner gate ANY checkout, e.g. a merge
//        checkpoint whose tree does not contain tools/ yet)
//
//  Behaviour matches tools/gate.ps1:
//   - steps are restricted to the ones present in Frontend/package.json of the
//     CURRENT tree, so one runner serves every merge checkpoint,
//   - per-step log in .gate-logs/<step>.txt, summary in .gate-logs/summary.txt,
//   - exit 0 = all green, 1 = at least one failure, 2 = abort.
// =============================================================
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

const argv = process.argv.slice(2);
const rootArg = argv.find((a) => a.startsWith('--root='));
const rootIdx = argv.indexOf('--root');
const rootValue = rootArg ? rootArg.slice('--root='.length) : (rootIdx >= 0 ? argv[rootIdx + 1] : '');
// --root / --root= lets a copy of this runner gate ANY checkout (e.g. a merge
// checkpoint whose tree does not contain tools/ yet). Default: the repo this file lives in.
const root = rootValue ? path.resolve(rootValue) : path.resolve(here, '..');
const fe = path.join(root, 'Frontend');
const logs = path.join(root, '.gate-logs');

// Ordered gate steps. New waves append their guard at the end.
const STEPS = [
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
  // behavioral smoke test over Chrome/CDP; self-skips when Chrome is absent
  'test:portal-smoke',
  'test:portal-tickets',
  // ✅ ۱۴.۲ — ثبت بی‌درنگ + تقویم گله + لاگ ثبت مشتریان
  'test:portal:wave142',
  // ✅ ۱۴.۳ — سقف ۱۰ هفته + نمودار وزن به‌تفکیک گله
  'test:portal:weeks-limit',
  'test:portal:week-trend',
  // ✅ ۱۴.۶ — ویرایش/حذف گله و دوره (اکشن‌های ردیف + cascade امن)
  'test:portal:flock-actions',
  // ✅ ۱۴.۷ — پوستهٔ موبایل: شکاف زیر نوبار، هدر خودپنهان‌شو، آکشن‌چیپ‌ها
  'test:portal:mobile',
  // ✅ ۱۴.۸ — ویزارد سه‌مرحله‌ای: واحد ← سالن‌ها ← گله
  'test:portal:flow',
  // ✅ ۱۴.۹ — فرم هفتگی گرافیکی: بخش‌بندی + چیپ‌های جست‌وجوشدنی
  'test:portal:weekly',
  // ✅ ۱۴.۱۰ — نمای هفتگی موبایل: چیپ سالن + کارت هفته + جزئیات ثبت‌شده
  'test:portal:week-view',
  // ✅ ۱۴.۱۱ — بهداشت CSS پورتال (کلاس‌های مرده، بودجه، توازن)
  'test:portal:css-hygiene',
  // ✅ ۱۴.۱۲ — باز شدن فرم فارم: کش/force، رندر ویزارد، بنر تلاش دوباره
  'test:portal:farm-boot',
  // ✅ ۱۴.۱۳ — نگهبان بوت پورتال: صفحهٔ سفید نشود + همهٔ ماژول‌ها/importها موجود
  'test:portal:boot',
  // ✅ ۱۴.۱۴ — رندر فرم فارم با meta خالی: فرم خالی/«types of null» رخ ندهد
  'test:portal:farm-render',
  // ✅ ۱۴.۱۸ — کاشی‌های «جوجه‌ریزی»: گلهٔ جدید + سابقه + برگشت
  'test:portal:hatchery-tiles',
  // ✅ ۱۴.۱۹ — کاشی سالن‌ها + شناسنامهٔ سالن (۴ بخش) + برگشت
  'test:portal:hall-tiles',
  'test:registration',
  'test:api-base',
  'test:pwa',
  'test:cors-config',
  'test:site-content',
  'audit:size', 'audit:dead-exports', 'audit:surface', 'audit:big-methods',
];

const pkgPath = path.join(fe, 'package.json');
if (!fs.existsSync(pkgPath)) {
  console.log(`GATE-ABORT: package.json not found at ${pkgPath}`);
  process.exit(2);
}
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const declared = Object.keys(pkg.scripts || {});

const skipArg = argv.find((a) => a.startsWith('--skip='));
const skip = skipArg ? skipArg.slice('--skip='.length).split(',').map((s) => s.trim()).filter(Boolean) : [];
const listOnly = argv.includes('--list');

fs.mkdirSync(logs, { recursive: true });

const run = [];
for (const step of STEPS) {
  if (skip.includes(step)) { console.log(`GATE-SKIP (requested)   :: ${step}`); continue; }
  if (!declared.includes(step)) { console.log(`GATE-SKIP (not in tree) :: ${step}`); continue; }
  run.push(step);
}

console.log(`GATE-START root=${root} steps=${run.length} of ${STEPS.length}`);
if (listOnly) {
  for (const step of run) console.log(`  ${step}`);
  console.log('GATE-LIST');
  process.exit(0);
}

const summary = [];
let anyFail = false;

for (const step of run) {
  const out = path.join(logs, `${step.replace(/[:]/g, '_')}.txt`);
  const res = spawnSync('npm', ['run', step], {
    cwd: fe,
    shell: true,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const text = `${res.stdout || ''}${res.stderr || ''}`;
  fs.writeFileSync(out, text);

  const pass = (text.match(/^PASS - /gm) || []).length;
  const fail = (text.match(/^FAIL - /gm) || []).length;
  const code = typeof res.status === 'number' ? res.status : 1;
  const green = code === 0 && fail === 0;

  const line = `${step} :: exit=${code} pass=${pass} fail=${fail}`;
  if (!green) { anyFail = true; summary.push(`**${line}**`); } else { summary.push(`  ${line}`); }
  console.log(green ? `  ${line}` : `**${line}**`);
}

// ---- optional write-mode gate (opt-in, --with-loadtests) -------------------
// The coverage suites need the disposable backend (:5100), the loadtest DB and
// FRESH plans, so they never run by default. Order is the documented one:
// builder -> builder -> suites (stale ids answer 404 and a consumed OTP
// challenge fails the mobile chain).
if (argv.includes('--with-loadtests')) {
  const baseUrl = (process.env.BASE_URL || `http://127.0.0.1:${process.env.PORT || 5100}`).replace(/\/$/, '');
  let reachable = false;
  try {
    const ping = await fetch(`${baseUrl}/api/ping`, { signal: AbortSignal.timeout(3000) });
    reachable = ping.ok;
  } catch {
    reachable = false;
  }

  if (!reachable) {
    const line = `loadtests :: ${baseUrl}/api/ping unreachable (start tools/load-tests/setup/start-test-backend.ps1)`;
    anyFail = true;
    summary.push(`**${line}**`);
    console.log(`**${line}**`);
  } else {
    const loadSteps = [
      ['build:coverage-plan', ['tools/load-tests/build/build-coverage-plan.mjs']],
      ['build:write-plan', ['tools/load-tests/build/build-write-plan.mjs']],
      [
        'suite:write-classes',
        ['tools/load-tests/coverage/run-suite.mjs', '--script=03-write-classes.js', '--prefix=LTWC', '--artifact=write-classes.json'],
      ],
      [
        'suite:uploads',
        ['tools/load-tests/coverage/run-suite.mjs', '--script=04-uploads.js', '--prefix=LTUP', '--artifact=uploads.json'],
      ],
    ];
    const codes = [];
    loadSteps.forEach(([name, args], index) => {
      const out = path.join(logs, `loadtests-${index + 1}-${name.replace(/[:]/g, '_')}.txt`);
      const res = spawnSync('node', args, { cwd: root, shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      fs.writeFileSync(out, `${res.stdout || ''}${res.stderr || ''}`);
      codes.push(typeof res.status === 'number' ? res.status : 1);
    });
    const green = codes.every((code) => code === 0);
    const line = `loadtests :: exit=${codes.join(',')}`;
    if (!green) anyFail = true;
    summary.push(green ? `  ${line}` : `**${line}**`);
    console.log(green ? `  ${line}` : `**${line}**`);
  }
}

fs.writeFileSync(path.join(logs, 'summary.txt'), `${summary.join('\n')}\n`);

if (anyFail) {
  console.log('GATE-FAIL');
  process.exit(1);
}
console.log('GATE-PASS');
process.exit(0);
