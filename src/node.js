import { DatabaseSync } from 'node:sqlite';
import os from 'node:os';
import path from 'node:path';
import { hierarchy, normalizeRoot } from './hierarchy.js';

const isMap = (x) => x && typeof x === 'object' && !Array.isArray(x);
const sql = `SELECT key, value FROM settings
  WHERE scope = 'global' AND key IN (
    'local-projects', 'project-order', 'app-server-project-id-by-legacy-project-id-by-host'
  )`;

export function readLayout(home) {
  const db = new DatabaseSync(path.join(home, '.codex-global-state.sqlite'), {
    readOnly: true,
    allowExtension: false,
  });
  let rows;
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=150');
    rows = db.prepare(sql).all();
  } finally {
    db.close();
  }
  const settings = new Map(rows.map((r) => [r.key, JSON.parse(r.value)]));
  const projects = settings.get('local-projects');
  if (!isMap(projects)) throw Error('Project index is unavailable');
  const hosts = settings.get('app-server-project-id-by-legacy-project-id-by-host');
  const order = settings.get('project-order');
  const root = normalizeRoot(home);
  const match = Object.entries(isMap(hosts) ? hosts : {}).find(
    ([k]) => k.startsWith('local:') && normalizeRoot(k.slice(6)) === root,
  );
  return hierarchy(projects, Array.isArray(order) ? order : [], isMap(match?.[1]) ? match[1] : {});
}

export function activate({ rpc, signal }) {
  const override = process.env.CODEX_HOME;
  const home = override && path.isAbsolute(override) ? override : path.join(os.homedir(), '.codex');
  // The only RPC has no arguments. Neither paths nor SQL come from the page.
  const off = rpc.handle('layout', () => {
    if (signal?.aborted) return null;
    try {
      return readLayout(home);
    } catch {
      return null;
    } // Keep the previous tree while SQLite is busy or unavailable.
  });
  return () => off?.();
}
