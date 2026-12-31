import path from 'node:path';

const validId = (value) => typeof value === 'string' && /^[a-zA-Z0-9_.:-]{1,200}$/.test(value);

export function normalizeRoot(value, platform = process.platform) {
  if (typeof value !== 'string' || value.includes('\0') || !value) return null;
  const windows = platform === 'win32';
  const api = windows ? path.win32 : path.posix;
  if (windows) {
    value = value
      .replaceAll('/', '\\')
      .replace(/^\\\\\?\\UNC\\/i, '\\\\')
      .replace(/^\\\\\?\\/, '');
    if (!/^(?:[A-Za-z]:\\|\\\\[^\\]+\\[^\\]+)/.test(value)) return null;
    value = value.toLowerCase();
  }
  if (!api.isAbsolute(value)) return null;
  const normalized = api.normalize(value);
  const root = api.parse(normalized).root;
  return normalized.length > root.length && normalized.endsWith(api.sep)
    ? normalized.slice(0, -1)
    : normalized;
}

// Paths stay inside the backend. Never inspect a workspace's files or resolve
// symlinks. A project may only have a strict directory ancestor as a parent.
export function hierarchy(projects, order = [], aliases = {}, platform = process.platform) {
  const folders = new Map();
  const roots = new Map();
  const api = platform === 'win32' ? path.win32 : path.posix;
  const canonical = new Set(Object.keys(projects).filter(validId));
  const ids = new Set([...order.filter((id) => canonical.has(id)), ...[...canonical].sort()]);
  for (const id of ids) {
    const paths = projects[id]?.rootPaths;
    if (!Array.isArray(paths) || paths.length !== 1) continue;
    const dir = normalizeRoot(paths[0], platform);
    if (!dir) continue;
    roots.set(id, dir);
    if (!folders.has(dir)) folders.set(dir, id);
  }
  const result = [];
  const used = new Set(canonical);
  for (const id of [...ids].sort()) {
    const dir = roots.get(id);
    let parent = null;
    if (dir) {
      for (let up = api.dirname(dir); up !== dir; up = api.dirname(up)) {
        if (folders.has(up)) {
          parent = folders.get(up);
          break;
        }
        if (api.dirname(up) === up) break;
      }
    }
    const keys = [id];
    const alias = aliases[id];
    if (validId(alias) && !used.has(alias)) {
      keys.push(alias);
      used.add(alias);
    }
    result.push({ ids: keys, parent });
  }
  return result;
}
