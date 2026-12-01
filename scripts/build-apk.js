const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const mode = (process.argv[2] || '').toLowerCase();
if (mode !== 'demo' && mode !== 'live') {
  console.error('Usage: node scripts/build-apk.js <demo|live>');
  process.exit(1);
}

const projectRoot = path.resolve(__dirname, '..');
const androidDir = path.join(projectRoot, 'android');
const outDir = path.resolve(projectRoot, '..');

function findJdk17() {
  if (process.env.JAVA_HOME && fs.existsSync(path.join(process.env.JAVA_HOME, 'bin', 'java.exe'))) {
    return process.env.JAVA_HOME;
  }
  const msRoot = 'C:\\Program Files\\Microsoft';
  if (fs.existsSync(msRoot)) {
    const match = fs.readdirSync(msRoot).find((d) => d.startsWith('jdk-17'));
    if (match) return path.join(msRoot, match);
  }
  return '';
}

function findAndroidSdk() {
  if (process.env.ANDROID_HOME && fs.existsSync(process.env.ANDROID_HOME)) {
    return process.env.ANDROID_HOME;
  }
  const candidate = path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');
  if (fs.existsSync(candidate)) return candidate;
  return '';
}

const javaHome = findJdk17();
const androidHome = findAndroidSdk();
if (!javaHome) {
  console.error('JDK 17 not found. Please set JAVA_HOME.');
  process.exit(1);
}
if (!androidHome) {
  console.error('Android SDK not found. Please set ANDROID_HOME.');
  process.exit(1);
}

const flavorTask = mode === 'demo' ? 'assembleSalesDemoRelease' : 'assembleLiveRelease';
const apkRelPath =
  mode === 'demo'
    ? path.join('app', 'build', 'outputs', 'apk', 'salesDemo', 'release', 'app-salesDemo-release.apk')
    : path.join('app', 'build', 'outputs', 'apk', 'live', 'release', 'app-live-release.apk');
const destFileName =
  mode === 'demo'
    ? 'MindSpace-SmartBanking-Demo-v1.0.1.apk'
    : 'MindSpace-SmartBanking-Live-v1.0.1.apk';

const srcConfigPath = path.join(projectRoot, 'src', 'config', 'index.ts');
if (fs.existsSync(srcConfigPath)) {
  const now = new Date();
  fs.utimesSync(srcConfigPath, now, now);
}

console.log(`\n==> Building ${mode.toUpperCase()} APK (${flavorTask}) with EXPO_PUBLIC_APP_VARIANT=${mode}...\n`);

const res = spawnSync(
  process.platform === 'win32' ? 'gradlew.bat' : './gradlew',
  [flavorTask],
  {
    cwd: androidDir,
    stdio: 'inherit',
    shell: true,
    env: {
      ...process.env,
      JAVA_HOME: javaHome,
      ANDROID_HOME: androidHome,
      EXPO_PUBLIC_APP_VARIANT: mode,
    },
  }
);

if (res.status !== 0) {
  process.exit(res.status || 1);
}

const srcApk = path.join(androidDir, apkRelPath);
const dstApk = path.join(outDir, destFileName);
fs.copyFileSync(srcApk, dstApk);
const sizeMb = (fs.statSync(dstApk).size / (1024 * 1024)).toFixed(2);
console.log(`\nAPK_READY: ${dstApk} (${sizeMb} MB)\n`);
