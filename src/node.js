import { DatabaseSync } from 'node:sqlite';
import os from 'node:os';
import path from 'node:path';
import { normalizeRoot } from './hierarchy.js';
import { workspaceLayout } from './workspace.js';

const isMap = (x) => x && typeof x === 'object' && !Array.isArray(x);
const sql = `SELECT key, value FROM settings
  WHERE scope = 'global' AND key IN (
    'local-projects', 'project-order', 'app-server-project-id-by-legacy-project-id-by-host'
  )`;

function query(home, file, statement) {
  const db = new DatabaseSync(path.join(home, file), {
    readOnly: true,
    allowExtension: false,
  });
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=150');
    return db.prepare(statement).all();
  } finally {
    db.close();
  }
}

function legacyIndex(home) {
  const rows = query(home, '.codex-global-state.sqlite', sql);
  const settings = new Map();
  for (const { key, value } of rows) {
    try {
      settings.set(key, JSON.parse(value));
    } catch {
      /* An invalid optional setting is ignored. */
    }
  }
  const projects = settings.get('local-projects');
  if (!isMap(projects)) throw Error('Project index is unavailable');
  const hosts = settings.get('app-server-project-id-by-legacy-project-id-by-host');
  const order = settings.get('project-order');
  const root = normalizeRoot(home);
  const match = Object.entries(isMap(hosts) ? hosts : {}).find(
    ([k]) => k.startsWith('local:') && normalizeRoot(k.slice(6)) === root,
  );
  const ids = Array.isArray(order) ? order : [];
  const aliases = isMap(match?.[1]) ? match[1] : {};
  return { projects, ids, aliases };
}

// Some builds publish new projects here before updating the desktop settings.
// Select only project IDs and root paths. No thread tables or message columns.
function nativeIndex(home) {
  const rows = query(
    home,
    'state_5.sqlite',
    `SELECT p.id, r.path FROM projects p
    JOIN project_roots r ON p.id = r.project_id ORDER BY p.position, r.position`,
  );
  const projects = new Map();
  for (const { id, path } of rows) {
    if (!projects.has(id)) projects.set(id, { rootPaths: [] });
    projects.get(id).rootPaths.push(path);
  }
  return projects;
}

export function readLayout(home) {
  let legacy, native;
  try {
    legacy = legacyIndex(home);
  } catch (error) {
    if (error.errcode === 5 || error.errcode === 6) throw error;
  }
  try {
    native = nativeIndex(home);
  } catch (error) {
    if (error.errcode === 5 || error.errcode === 6) throw error;
  }
  if (!legacy && !native) throw Error('Project index is unavailable');
  const { projects, ids, aliases } = legacy || {
    projects: Object.create(null),
    ids: [],
    aliases: {},
  };
  // Reuse known ID aliases instead of displaying a migration twice. Different
  // projects pointing to the same path remain separate.
  const mapped = new Map();
  for (const [id, target] of Object.entries(aliases)) {
    if (Object.hasOwn(projects, id) && !mapped.has(target)) mapped.set(target, id);
  }
  const ordered = new Set(ids);
  for (const [id, project] of native || []) {
    const key = Object.hasOwn(projects, id) ? id : mapped.get(id) || id;
    Object.defineProperty(projects, key, { value: project, enumerable: true, configurable: true });
    ordered.add(key);
  }
  return workspaceLayout(projects, [...ordered], aliases, os.homedir());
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
