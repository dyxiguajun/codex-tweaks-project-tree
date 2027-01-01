// Optional, local-only sidebar view. It cannot grant a project access to
// another working directory. It never writes to either Codex database.
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
export const isID = (id) => typeof id === 'string' && uuid.test(id);
const label = (value) =>
  typeof value === 'string' &&
  value.trim() &&
  value.length <= 256 &&
  !/[\u0000-\u001f]/.test(value);

export function decorate(rows, library, metadata, assignments = {}) {
  if (library?.version !== 1 || !Array.isArray(library.folders) || !Array.isArray(library.chats))
    return rows;
  const byId = new Map(rows.map((r) => [r.ids[0], r]));
  const folders = new Set(library.folders.filter((id) => isID(id) && byId.has(id)));
  const alias = new Map();
  for (const [id, to] of Object.entries(library.aliases || {})) {
    if (!folders.has(id) && folders.has(to) && isID(id) && byId.has(id)) alias.set(id, to);
  }
  for (const id of folders) {
    const name = library.labels?.[id];
    if (label(name)) byId.get(id).folderName = name;
  }
  const used = new Set();
  for (const chat of library.chats) {
    if (!chat || !isID(chat.id) || used.has(chat.id) || !folders.has(chat.to)) continue;
    const { id, from, to } = chat;
    const info = metadata.get(id);
    if (!info || info.archived || (from != null && !isID(from)) || from === to) continue;
    // A subsequent native move wins over an old display preference.
    const assigned = assignments?.[id]?.projectId;
    if (assigned && assigned !== from) continue;
    const title = label(info.name) ? info.name : chat.title;
    if (!label(title)) continue;
    used.add(id);
    (byId.get(to).shortcuts ||= []).push({ id, title, from: from || null });
  }
  // Preserve new tasks, even when their old project is currently collapsed.
  for (const [tid, item] of Object.entries(assignments || {})) {
    if (item && !used.has(tid) && alias.has(item.projectId) && !metadata.get(tid)?.archived)
      alias.delete(item.projectId);
  }
  for (const [id, target] of alias) byId.get(id).mergedInto = target;
  return rows;
}
