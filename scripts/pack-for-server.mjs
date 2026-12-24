// Packs the tracker's data and settings for the Ubuntu server (docs/UBUNTU.md).
//
//   node scripts/pack-for-server.mjs --from <tracker folder> --test
//     a copy to try the server with: no Telegram bot, pushes or auto-check, so
//     it can run while the real tracker works.
//   node scripts/pack-for-server.mjs --from <tracker folder>
//     the final move: refuses while the tracker still answers, otherwise the
//     changes made after packing would be lost.
//
// The archive holds passwords and keys: copy it over SSH only, then delete it.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const { serverEnv, SERVER_DATA } = require('./pack-lib.cjs');

const projectDir = dirname(dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const test = args.includes('--test');
const fromIndex = args.indexOf('--from');
const from = resolve(fromIndex >= 0 && args[fromIndex + 1] ? args[fromIndex + 1] : projectDir);
const dbPath = join(from, 'data', 'local-db.sqlite');
const envPath = join(from, '.env.local');

if (!existsSync(dbPath) || !existsSync(envPath)) {
  console.error(`В папке ${from} нет данных трекера. Укажите её: --from <папка>`);
  process.exit(1);
}
if (!test) {
  const port = process.env.PORT || '3040';
  const alive = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(5000) }).then(() => true, () => false);
  if (alive) {
    console.error('Трекер ещё работает. Сначала остановите его (docs/UBUNTU.md), или добавьте --test для пробной копии.');
    process.exit(1);
  }
}

const outDir = join(projectDir, 'data', 'server-pack');
const stage = join(outDir, 'stage');
rmSync(stage, { recursive: true, force: true });
mkdirSync(join(stage, 'data'), { recursive: true });

const source = new Database(dbPath, { readonly: true });
await source.backup(join(stage, 'data', 'local-db.sqlite'));
source.close();

const copy = new Database(join(stage, 'data', 'local-db.sqlite'));
if (test) {
  copy.prepare("UPDATE settings SET telegram_bot_token = '', telegram_chat_id = '', telegram_commands_chat_id = '', auto_check_enabled = 0").run();
  copy.prepare('DELETE FROM push_devices').run();
}
const count = copy.prepare('SELECT COUNT(*) AS n FROM applications').get().n;
// One file, no -wal next to it.
copy.pragma('journal_mode = DELETE');
copy.close();

for (const name of SERVER_DATA) {
  if (test && name === 'firebase-service-account.json') continue;
  const path = join(from, 'data', name);
  if (existsSync(path)) cpSync(path, join(stage, 'data', name), { recursive: true });
}
writeFileSync(join(stage, 'env.local'), serverEnv(readFileSync(envPath, 'utf8')), 'utf8');

const name = test ? 'tracker-data-test.tar.gz' : 'tracker-data.tar.gz';
rmSync(join(outDir, name), { force: true });
// Relative paths: GNU tar reads «D:\…» as a remote host.
execFileSync('tar', ['-czf', `../${name}`, 'data', 'env.local'], { cwd: stage, stdio: 'inherit' });
rmSync(stage, { recursive: true, force: true });

const file = join(outDir, name);
console.log(`Готово: ${file}`);
console.log(`Заявлений: ${count}, размер ${Math.round(statSync(file).size / 1048576)} МБ${test ? ', пробная копия (без бота, пушей и автопроверки)' : ''}`);
console.log('Внутри пароли и ключи: передавайте только по SSH и удалите после переноса.');
