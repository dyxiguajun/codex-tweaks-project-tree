import { DatabaseSync } from 'node:sqlite';
import os from 'node:os';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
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

export function readLayout(home, options) {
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
  return workspaceLayout(projects, [...ordered], aliases, os.homedir(), process.platform, options);
}

function preferences(dataDirectory) {
  if (!dataDirectory) return {};
  try {
    const file = path.join(dataDirectory, 'folders.json');
    const info = fs.lstatSync(file);
    if (!info.isFile() || info.size > 65536) return {};
    const { keepFolders, auxiliaryRoots } = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { keepFolders, auxiliaryRoots };
  } catch {
    return {};
  }
}

// Use the Mac folder-open handler, which selects a single-root project. A
// path-only new-thread link can pick a different project with that extra root.
export async function composeInFolder(dir, signal, run = promisify(execFile)) {
  if (
    signal?.aborted ||
    typeof dir !== 'string' ||
    !path.isAbsolute(dir) ||
    dir === path.parse(dir).root
  )
    return false;
  try {
    if (!(await fs.promises.lstat(dir)).isDirectory() || signal?.aborted) return false;
    await run('/usr/bin/open', ['-b', 'com.openai.codex', dir], {
      shell: false,
      timeout: 6000,
      signal,
      maxBuffer: 16384,
    });
    return true;
  } catch {
    return false;
  }
}

export function activate({ rpc, signal, dataDirectory }) {
  const override = process.env.CODEX_HOME;
  const home = override && path.isAbsolute(override) ? override : path.join(os.homedir(), '.codex');
  let targets = new Map(),
    busy = false;
  function snapshot() {
    const current = new Map();
    const rows = readLayout(home, { ...preferences(dataDirectory), targets: current });
    targets = current;
    return rows;
  }
  const off = rpc.handle('layout', () => {
    if (signal?.aborted) return null;
    try {
      return snapshot();
    } catch {
      return null;
    }
  });
  // Only a previously listed folder ID is accepted. Rebuild the map at
  // click time to reject stale targets. The renderer cannot supply paths.
  const offCompose = rpc.handle('compose', async (id) => {
    if (
      process.platform !== 'darwin' ||
      signal?.aborted ||
      busy ||
      typeof id !== 'string' ||
      !targets.has(id)
    )
      return false;
    const dir = targets.get(id);
    busy = true;
    try {
      snapshot();
      return targets.get(id) === dir && (await composeInFolder(dir, signal));
    } catch {
      return false;
    } finally {
      busy = false;
    }
  });
  return () => {
    targets.clear();
    offCompose?.();
    off?.();
  };
}
