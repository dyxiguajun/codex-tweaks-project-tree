import './style.css';
import { createReorder } from './reorder.js';

const CONTAINER = 'div[data-sidebar-project-container-id^="project:"]';
const NAV = '[data-sidebar-navigation-root]';
const ROW =
  '[data-sidebar-project-mode="codex"], [data-app-action-sidebar-project-row]:not([data-sidebar-project-mode="chatgpt"])';
const PROJECT = 'data-app-action-sidebar-project-id';
const FOLD = 'data-app-action-sidebar-project-collapsed';
const PREFIX = 'data-codex-tweaks-project-tree-';
const MARK = PREFIX + 'row';
const INDENT = PREFIX + 'depth';
const HIDDEN = PREFIX + 'hidden';
const FOLDER = PREFIX + 'folder';
const THREAD_ACTIVE = 'data-app-action-sidebar-thread-active';
const ACTIVE_ROW = `[${THREAD_ACTIVE}="true"], [data-sidebar-active-conversation]:not([data-sidebar-active-conversation="false"]), [data-app-action-sidebar-thread-id][aria-current="page"]`;
const WATCH = [
  PROJECT,
  FOLD,
  THREAD_ACTIVE,
  'aria-current',
  'data-sidebar-active-conversation',
  'data-sidebar-project-drop-zone',
  'aria-expanded',
  'data-sidebar-project-mode',
  'data-sidebar-project-container-id',
  'data-sidebar-project-kind',
  'hidden',
  'inert',
];

function links(records) {
  const refs = new Map(),
    parents = new Map();
  for (const { ids, parent } of records) {
    if (!ids?.[0]) continue;
    for (const id of ids) refs.set(id, ids[0]);
    if (parent && parent !== ids[0]) parents.set(ids[0], parent);
  }
  // Drop all edges of a cycle together. Otherwise two closed projects
  // can make each other disappear, leaving no accessible way to reopen them.
  const done = new Set();
  for (const start of parents.keys()) {
    const path = new Map();
    let id = start;
    while (id && !done.has(id) && !path.has(id)) {
      path.set(id, path.size);
      id = parents.get(id);
    }
    for (const [node, index] of path) {
      if (path.has(id) && index >= path.get(id)) parents.delete(node);
      done.add(node);
    }
  }
  return { refs, parents };
}

// Filters and pagination can remove an intermediate folder while its children
// are still rendered. Order, depth, hiding and diagnostics must share one map.
function visibleParents(rows, parents) {
  const out = new Map(),
    skips = new Map();
  for (const id of rows.keys()) {
    let up = parents.get(id);
    const skipped = [];
    while (up && !rows.has(up)) {
      if (skips.has(up)) {
        up = skips.get(up);
        break;
      }
      skipped.push(up);
      up = parents.get(up);
    }
    for (const node of skipped) skips.set(node, up);
    if (up) out.set(id, up);
  }
  return out;
}

function selectedHeader(rows) {
  let current;
  for (const { container, header } of rows.values()) {
    const thread = container.querySelector(ACTIVE_ROW);
    if (thread && thread.closest(CONTAINER) === container) return header;
    if (!current && header.matches('[aria-current="page"], [aria-current="true"]'))
      current = header;
  }
  return current;
}

// Only rank project slots. Conversations and non-project controls stay native.
function arrange(rows, parents, mark, rank, reorder) {
  if (rows.size < 2) return;
  const ordered = [],
    children = new Map(),
    seen = new Set();
  for (const [id] of rows) {
    const up = parents.get(id),
      parent = rows.has(up) ? up : null;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(id);
  }
  for (const [parent, ids] of children) children.set(parent, reorder.order(parent, ids));
  function visit(id) {
    if (seen.has(id)) return;
    seen.add(id);
    ordered.push(id);
    for (const child of children.get(id) || []) visit(child);
  }
  for (const id of children.get(null) || []) visit(id);
  if (ordered.length !== rows.size) return;
  const containers = [...rows.values()].map((r) => r.container);
  let parent = containers[0].parentElement;
  while (parent && !containers.every((n) => parent.contains(n))) parent = parent.parentElement;
  if (!parent || (parent.matches(NAV) && parent.children.length > rows.size + 2)) return;
  const slots = containers.map((n) => {
    while (n.parentElement && n.parentElement !== parent) n = n.parentElement;
    return n;
  });
  if (new Set(slots).size !== rows.size) return;
  if ([...rows.keys()].every((id, i) => ordered[i] === id)) return { children, ordered };
  const display = getComputedStyle(parent).display;
  if (
    (display === 'block' || parent.hasAttribute(PREFIX + 'layout')) &&
    parent.children.length <= slots.length + 2
  )
    mark(parent, PREFIX + 'layout', 'stack');
  else if (!display.includes('flex') && !display.includes('grid')) return;
  const seq = Array.from(parent.children),
    slotSet = new Set(slots),
    indices = seq.map((n, i) => (slotSet.has(n) ? i : -1)).filter((i) => i >= 0);
  const byId = new Map([...rows.keys()].map((id, i) => [id, slots[i]]));
  ordered.forEach((id, i) => rank(byId.get(id), indices[i]));
  seq.forEach((n, i) => {
    if (!slotSet.has(n)) rank(n, i);
  });
  return { children, ordered };
}

function state(row) {
  const collapsed = row.getAttribute(FOLD);
  if (collapsed === 'true' || collapsed === 'false') return collapsed === 'true';
  const expanded = row.getAttribute('aria-expanded');
  return expanded === 'true' || expanded === 'false' ? expanded === 'false' : null;
}

// Restrict matching to a project header. The icon and drag targets carry duplicate
// container IDs, so they must never be treated as their own project groups.
function collect(refs) {
  const roots = new Map();
  for (const header of document.querySelectorAll(ROW)) {
    const container = header.closest(CONTAINER);
    if (
      !container ||
      container.closest('[inert], [hidden], [data-sidebar-thread-drag-overlay], [data-pin-row]')
    )
      continue;
    if (container.getAttribute('data-sidebar-project-kind') === 'remote') continue;
    const root =
      container.closest(NAV) || container.closest('[data-app-action-sidebar-scroll], nav, aside');
    if (!root) continue;
    const headingId = header.getAttribute(PROJECT);
    const rawId = container.getAttribute('data-sidebar-project-container-id').slice(8);
    const known = refs.get(headingId) || refs.get(rawId);
    if (!known && container.getAttribute('data-sidebar-project-kind') !== 'local') continue;
    const id = known || rawId;
    if (!id) continue;
    if (!roots.has(root)) roots.set(root, new Map());
    const rows = roots.get(root);
    // Prefer the first actual header, ignoring duplicated drag previews.
    if (!rows.has(id)) rows.set(id, { header, container, closed: state(header) });
  }
  return roots;
}

function mount(root, records) {
  const { refs, parents: registry } = links(records);
  const ranked = new Map();
  function clearRank(node, old) {
    if (old) node.style.setProperty('--ct-pt-rank', old);
    else node.style.removeProperty('--ct-pt-rank');
    ranked.delete(node);
  }
  let active = true;
  let frame = 0,
    measureFrame = 0,
    dirty = 0;
  let views = [];
  const reorder = createReorder(
    () => views,
    () => {
      if (frame) cancelAnimationFrame(frame);
      dirty = 2;
      paint();
    },
  );
  function updateSelection() {
    for (const { rows } of views) {
      const selected = selectedHeader(rows);
      for (const { header, closed } of rows.values()) {
        if (closed !== false) continue;
        const state = header === selected ? 'selected' : 'open';
        if (header.getAttribute(MARK) !== state) header.setAttribute(MARK, state);
      }
    }
  }
  let applied = new Map();
  function paint() {
    frame = 0;
    if (!active) return;
    const reason = dirty;
    dirty = 0;
    if (reason === 1 && views.length) {
      updateSelection();
      return;
    }
    if (measureFrame) {
      cancelAnimationFrame(measureFrame);
      measureFrame = 0;
    }
    const next = new Map();
    const mark = (node, key, value) => {
      if (!next.has(node)) next.set(node, new Map());
      next.get(node).set(key, value);
      if (node.getAttribute(key) !== value) node.setAttribute(key, value);
    };
    const needed = new Set();
    function rank(node, i) {
      needed.add(node);
      if (!ranked.has(node))
        ranked.set(
          node,
          node.hasAttribute(PREFIX + 'ordered') ? '' : node.style.getPropertyValue('--ct-pt-rank'),
        );
      if (node.style.getPropertyValue('--ct-pt-rank') !== String(i))
        node.style.setProperty('--ct-pt-rank', String(i));
      mark(node, PREFIX + 'ordered', '');
    }
    const lists = collect(refs);
    views = [];
    for (const [nav, rows] of lists) {
      const parents = visibleParents(rows, registry);
      const arrangement = arrange(rows, parents, mark, rank, reorder);
      views.push({ nav, rows, parents, ...arrangement });
      const selected = selectedHeader(rows);
      for (const [id, { header, container, closed }] of rows) {
        let depth = 0,
          hidden = false;
        let ancestor = parents.get(id);
        while (ancestor) {
          const up = rows.get(ancestor);
          if (up.closed === true) hidden = true;
          depth++;
          ancestor = parents.get(ancestor);
        }
        if (closed !== null)
          mark(header, MARK, closed ? 'closed' : selected === header ? 'selected' : 'open');
        if (depth) mark(container, INDENT, String(Math.min(depth, 5)));
        if (hidden) mark(container, HIDDEN, '');
        const icon = header.querySelector('span[data-sidebar-project-drop-zone="project-icon"]');
        if (icon && closed !== null) mark(icon, FOLDER, '');
      }
    }
    for (const [node, attrs] of applied) {
      for (const name of attrs.keys()) if (!next.get(node)?.has(name)) node.removeAttribute(name);
    }
    for (const [node, old] of ranked) if (!needed.has(node)) clearRank(node, old);
    applied = next;
    root.dataset.projectTreeOrdered = String(ranked.size);
    // Do not force layout after each attribute write. One read pass after
    // structural changes is sufficient; selection and title edits need none.
    measureFrame = requestAnimationFrame(() => {
      measureFrame = 0;
      if (!active) return;
      let misplaced = 0;
      for (const { rows, parents } of views) {
        const tops = new Map();
        const top = (el) => {
          if (!tops.has(el)) tops.set(el, el.getBoundingClientRect().top);
          return tops.get(el);
        };
        for (const [id, r] of rows) {
          const parent = rows.get(parents.get(id));
          if (parent && !r.container.hasAttribute(HIDDEN) && top(r.header) < top(parent.header))
            misplaced++;
        }
      }
      root.dataset.projectTreeMisplaced = String(misplaced);
    });
  }
  const queue = (priority) => {
    dirty = Math.max(priority, dirty);
    if (active && !frame) frame = requestAnimationFrame(paint);
  };
  const structural = `${NAV}, ${CONTAINER}, ${ROW}, [data-sidebar-project-drop-zone="project-icon"]`;
  const selection = new Set([THREAD_ACTIVE, 'data-sidebar-active-conversation', 'aria-current']);
  function subtree(node, sel) {
    return node.nodeType === 1 && (node.matches(sel) || node.querySelector(sel));
  }
  const observer = new MutationObserver((records) => {
    for (const m of records) {
      const el = m.target;
      const sidebar =
        el.nodeType === 1 && el.closest(`${NAV}, ${CONTAINER}, [data-app-action-sidebar-scroll]`);
      if (m.type === 'attributes') {
        if (!sidebar) continue;
        if (selection.has(m.attributeName)) {
          queue(1);
          continue;
        }
        if (m.attributeName === 'aria-expanded' && !el.matches(ROW)) continue;
        queue(2);
        return;
      }
      // Ignore text refreshes, unread badges and unrelated chat streaming.
      for (const nodes of [m.addedNodes, m.removedNodes])
        for (const n of nodes) {
          if (n.nodeType !== 1) continue;
          if (!sidebar) {
            if (subtree(n, `${NAV}, ${CONTAINER}`)) {
              queue(2);
              return;
            }
            continue;
          }
          if (subtree(n, structural)) {
            queue(2);
            return;
          }
          if (subtree(n, ACTIVE_ROW)) queue(1);
        }
    }
  });
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: WATCH,
  });
  const dispose = () => {
    if (!active) return;
    active = false;
    reorder.dispose();
    observer.disconnect();
    if (frame) cancelAnimationFrame(frame);
    if (measureFrame) cancelAnimationFrame(measureFrame);
    views = [];
    for (const [node, attrs] of applied)
      for (const name of attrs.keys()) node.removeAttribute(name);
    for (const [node, old] of ranked) clearRank(node, old);
    delete root.dataset.projectTreeMisplaced;
    delete root.dataset.projectTreeOrdered;
    applied.clear();
  };
  paint();
  return dispose;
}

export function activate({ root, node, onCleanup }) {
  if (!node?.invoke) throw Error('Project Tree needs the Codex Tweaks Node permission.');
  let disposed = false,
    pending = false,
    timer,
    unmount,
    previous;
  async function refresh() {
    if (disposed || pending || document.hidden) return;
    clearTimeout(timer);
    pending = true;
    try {
      const records = await node.invoke('layout', null);
      if (disposed || !Array.isArray(records)) return;
      const fingerprint = JSON.stringify(records);
      if (fingerprint === previous) return;
      unmount?.();
      unmount = mount(root, records);
      previous = fingerprint;
    } catch {
      // The host may be restarting. Retry without exposing database errors.
    } finally {
      pending = false;
      if (!disposed && !document.hidden) timer = setTimeout(refresh, 4000);
    }
  }
  function visibility() {
    clearTimeout(timer);
    if (!document.hidden) void refresh();
  }
  document.addEventListener('visibilitychange', visibility);
  onCleanup(() => {
    disposed = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', visibility);
    unmount?.();
  });
  return refresh();
}
