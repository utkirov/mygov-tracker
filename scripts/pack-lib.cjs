// What moves to the server (scripts/pack-for-server.mjs).

/** data/ entries besides the database. PID files, locks and local backups stay behind. */
const SERVER_DATA = [
  'pdfs', 'artifacts', 'app-release',
  'firebase-service-account.json', 'google-services.json',
  'push-schedule.json', 'downtime-log.json',
];

/** Settings tied to the Windows PC or to the removed ERP link. */
const LOCAL_ONLY = new Set(['BACKUP_DIR', 'SCREENSHOT_BROWSER', 'LOCAL_APP_ROOT', 'HOST', 'PORT', 'INTEGRATION_KEY', 'ERP_URL']);

/** .env.local for the server: same secrets, without the lines above. */
function serverEnv(contents) {
  const lines = contents.replace(/^\uFEFF/, '').split(/\r?\n/)
    .filter((line) => !LOCAL_ONLY.has((line.match(/^\s*([A-Z0-9_]+)\s*=/) ?? [])[1]));
  return `${lines.join('\n').trimEnd()}\n`;
}

module.exports = { SERVER_DATA, serverEnv };
