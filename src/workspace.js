import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { projectRecords, normalizeRoot } from './hierarchy.js';

// A group is presentation only. Its ID is stable across refreshes and cannot
// collide with a project ID. Only the final directory name goes to the UI.
function groupId(dir) {
  return 'group/' + createHash('sha256').update(dir).digest('hex').slice(0, 24);
}

export function workspaceLayout(
  projects,
  order = [],
  aliases = {},
  home,
  platform = process.platform,
  { keepFolders = [], auxiliaryRoots = [], targets, registeredOnly = false } = {},
) {
  const windows = platform === 'win32';
  const api = windows ? path.win32 : path.posix;
  const user = normalizeRoot(home, platform);
  const inside = (dir, child) =>
    child === dir || child.startsWith(dir.endsWith(api.sep) ? dir : dir + api.sep);
  const broad = new Set(
    ['Desktop', 'Documents', 'Downloads'].map((name) => (windows ? name.toLowerCase() : name)),
  );
  const preferences = (items) =>
    new Set(
      (Array.isArray(items) ? items : [])
        .map((item) => normalizeRoot(item, platform))
        .filter(Boolean),
    );
  const keep = preferences(keepFolders),
    auxiliary = preferences(auxiliaryRoots);
  const names = new Map();
  const resolved = new Map();
  function localPath(raw) {
    const dir = normalizeRoot(raw, platform);
    if (!dir || resolved.has(dir)) return resolved.get(dir) || null;
    let target = dir;
    // Read one link at an indexed root only. Never probe UNC paths, walk
    // directories or resolve a link chain. Keep the original path on failure.
    if (!windows && platform === process.platform && user && dir !== user && inside(user, dir)) {
      try {
        const link = api.resolve(api.dirname(dir), fs.readlinkSync(dir));
        if (inside(user, link)) target = link;
      } catch {
        /* Most registered roots are ordinary directories. */
      }
    }
    if (windows) {
      let display = normalizeRoot(raw, platform, true);
      for (let p = dir; p !== api.dirname(p); p = api.dirname(p)) {
        if (!names.has(p)) names.set(p, api.basename(display));
        display = api.dirname(display);
      }
    }
    resolved.set(dir, target);
    return target;
  }

  // A multi-root project can belong to a common folder, but must never
  // become the parent of other projects or be split into multiple rows.
  const records = projectRecords(projects, order, aliases);
  const roots = new Map(),
    folders = new Map(),
    branches = new Map();
  const ids = new Set(records.map((r) => r.ids[0]));
  for (const id of new Set([...order.filter((id) => ids.has(id)), ...ids])) {
    const raw = projects[id]?.rootPaths;
    if (!Array.isArray(raw) || !raw.length) continue;
    const all = raw.map(localPath);
    if (all.some((p) => !p)) continue;
    // Additional read roots can be ignored for placement only. A multi-root
    // record never takes ownership of a directory just because one remains.
    const primary = all.filter((p) => !auxiliary.has(p));
    const paths = primary.length ? primary : all;
    let dir = paths[0];
    for (const other of paths) {
      while (!inside(dir, other) && api.dirname(dir) !== dir) dir = api.dirname(dir);
      if (!inside(dir, other)) {
        dir = null;
        break;
      }
    }
    if (!dir) continue;
    const multiple = all.some((p) => p !== all[0]);
    roots.set(id, { dir, multiple });
    if (!multiple && !folders.has(dir)) folders.set(dir, id);
    for (let child = dir; api.dirname(child) !== child; child = api.dirname(child)) {
      const up = api.dirname(child);
      if (!branches.has(up)) branches.set(up, new Set());
      branches.get(up).add(child);
    }
  }

  // Suppress single-branch chains, volume/share roots, the user's home and
  // generic system containers. Registered projects always win at their path.
  const virtual = new Map(),
    fallback = new Map();
  for (const [dir, children] of registeredOnly ? [] : branches) {
    if ((children.size < 2 && !keep.has(dir)) || dir === api.dirname(dir)) continue;
    if (user && (inside(dir, user) || (api.dirname(dir) === user && broad.has(api.basename(dir)))))
      continue;
    if (dir.split(api.sep).some((part) => part.startsWith('.'))) continue;
    const target = folders.get(dir) || groupId(dir);
    if (targets && platform === 'darwin') targets.set(target, dir);
    if (folders.has(dir)) {
      fallback.set(folders.get(dir), names.get(dir) || api.basename(dir));
      continue;
    }
    folders.set(dir, target);
    virtual.set(target, dir);
  }
  function nearest(dir, includeSelf = false) {
    if (includeSelf && folders.has(dir)) return folders.get(dir);
    while (dir !== api.dirname(dir)) {
      dir = api.dirname(dir);
      if (folders.has(dir)) return folders.get(dir);
    }
    return null;
  }
  for (const row of records) {
    const root = roots.get(row.ids[0]);
    if (root) row.parent = nearest(root.dir, root.multiple);
    if (fallback.has(row.ids[0])) row.fallbackTitle = fallback.get(row.ids[0]);
  }
  for (const [id, dir] of virtual) {
    records.push({ ids: [id], title: names.get(dir) || api.basename(dir), parent: nearest(dir) });
  }
  if (targets)
    for (const row of records) {
      if (targets.has(row.ids[0])) row.canCompose = true;
    }
  return records;
}
