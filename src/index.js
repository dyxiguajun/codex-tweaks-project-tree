import './style.css';
import { folderView } from './view.js';
import { settingsPage } from './settings.js';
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
  'data-app-action-sidebar-thread-id',
  'data-app-action-sidebar-project-list-id',
  'data-app-action-sidebar-project-show-all',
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
  const slotsById = new Map([...rows.keys()].map((id, i) => [id, slots[i]]));
  if (
    ![...rows.values()].some((r) => r.virtual) &&
    [...rows.keys()].every((id, i) => ordered[i] === id)
  )
    return { children, ordered, slotsById };
  const display = getComputedStyle(parent).display;
  if (
    (display === 'block' || parent.hasAttribute(PREFIX + 'layout')) &&
    parent.children.length <= slots.length + 2
  )
    mark(parent, PREFIX + 'layout', 'stack');
  else if (!display.includes('flex') && !display.includes('grid')) return;
  mark(parent, PREFIX + 'flow', display.includes('grid') ? 'grid' : 'flex');
  const seq = Array.from(parent.children),
    slotSet = new Set(slots),
    indices = seq.map((n, i) => (slotSet.has(n) ? i : -1)).filter((i) => i >= 0);
  ordered.forEach((id, i) => rank(slotsById.get(id), indices[i]));
  seq.forEach((n, i) => {
    if (!slotSet.has(n)) rank(n, i);
  });
  return { children, ordered, slotsById };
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

// The folder disclosure and compose action are siblings. Native project rows
// and conversation controls stay under React's own wrappers on refresh.
function folderControls(records, registry, refresh, compose) {
  const labels = new Map(
    records
      .filter((r) => r.fallbackTitle || (r.title && r.ids?.[0]?.startsWith('group/')))
      .map((r) => [r.ids[0], r.fallbackTitle || r.title]),
  );
  const composable = new Set(records.filter((r) => r.canCompose).map((r) => r.ids[0]));
  const zh = (document.documentElement.lang || navigator.language || '')
    .toLowerCase()
    .startsWith('zh');
  const storage = 'ct-project-tree:folders:1';
  const buttons = new Map();
  let closed = new Set();
  function load() {
    try {
      const value = JSON.parse(localStorage.getItem(storage) || '[]');
      if (Array.isArray(value)) closed = new Set(value.filter((k) => labels.has(k)));
    } catch {}
  }
  load();
  function sync(e) {
    if (e.key !== storage && e.key !== null) return;
    load();
    refresh();
  }
  window.addEventListener('storage', sync);
  function toggle(id) {
    if (closed.has(id)) closed.delete(id);
    else closed.add(id);
    try {
      localStorage.setItem(storage, JSON.stringify([...closed]));
    } catch {}
    refresh();
  }
  function control(list, id, count, firstSlot) {
    if (!buttons.has(list)) buttons.set(list, new Map());
    const map = buttons.get(list);
    let wrapper = map.get(id);
    if (
      wrapper &&
      (!wrapper.firstElementChild?.hasAttribute('data-ct-pt-group') ||
        (composable.has(id) && !wrapper.querySelector('[data-ct-pt-compose]')))
    ) {
      wrapper.remove();
      wrapper = null;
    }
    if (!wrapper) {
      wrapper = document.createElement('div');
      wrapper.setAttribute('data-ct-pt-folder-row', '');
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('data-ct-pt-group', id);
      const name = document.createElement('span'),
        badge = document.createElement('span');
      name.textContent = labels.get(id);
      badge.setAttribute('aria-hidden', 'true');
      const glyph = document.createElement('i');
      glyph.setAttribute(FOLDER, '');
      glyph.setAttribute('aria-hidden', 'true');
      button.append(glyph, name, badge);
      wrapper.append(button);
      if (composable.has(id)) {
        const add = document.createElement('button');
        add.type = 'button';
        add.setAttribute('data-ct-pt-compose', '');
        const title = zh ? `在「${labels.get(id)}」中新建会话` : `New chat in ${labels.get(id)}`;
        add.title = title;
        add.setAttribute('aria-label', title);
        add.textContent = '+';
        add.addEventListener('click', async (event) => {
          event.stopPropagation();
          if (add.disabled || !wrapper.isConnected || event.detail > 1) return;
          add.disabled = true;
          add.setAttribute('aria-busy', 'true');
          wrapper.querySelector('[role=alert]')?.remove();
          let ok = false;
          try {
            ok = await compose(id);
          } catch {}
          if (!wrapper.isConnected) return;
          add.disabled = false;
          add.removeAttribute('aria-busy');
          if (!ok) {
            const note = document.createElement('span');
            note.setAttribute('role', 'alert');
            note.textContent = zh
              ? '无法打开目录，请检查路径后重试。'
              : 'Could not open this folder. Check its location and retry.';
            wrapper.append(note);
          }
        });
        wrapper.append(add);
      }
      button.addEventListener('click', (e) => {
        e.stopPropagation();
        toggle(id);
      });
      button.addEventListener('keydown', (e) => {
        if (e.altKey || e.shiftKey || e.ctrlKey || e.metaKey || e.isComposing) return;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          e.stopPropagation();
          if ((e.key === 'ArrowLeft') !== closed.has(id)) toggle(id);
        }
      });
      map.set(id, wrapper);
    }
    const button = wrapper.firstElementChild;
    const expanded = String(!closed.has(id));
    if (button.getAttribute('aria-expanded') !== expanded)
      button.setAttribute('aria-expanded', expanded);
    if (button.lastElementChild.textContent !== String(count))
      button.lastElementChild.textContent = String(count);
    // Reserve the project's visual slots before adjacent "show more" or
    // remote rows. Never move a host-owned element.
    if (wrapper.parentElement !== list) list.insertBefore(wrapper, firstSlot);
    return { header: button, container: wrapper, closed: closed.has(id), virtual: true };
  }
  function insert(rows, used) {
    if (!labels.size || !rows.size) return rows;
    const all = [...rows.values()].map((r) => r.container);
    let list = all[0].closest('[data-sidebar-archive-list]') || all[0].parentElement;
    while (list && !all.every((el) => list.contains(el))) list = list.parentElement;
    if (!list || list.matches(NAV) || !list.closest(NAV)) return rows;
    const slots = new Set(
      all.map((el) => {
        while (el.parentElement && el.parentElement !== list) el = el.parentElement;
        return el;
      }),
    );
    const display = getComputedStyle(list).display;
    if (slots.size !== rows.size || !(display.includes('flex') || display.includes('grid')))
      return rows;
    const counts = new Map(),
      chains = new Map();
    for (const id of rows.keys()) {
      const ancestors = [];
      for (let p = registry.get(id); p; p = registry.get(p)) {
        if (rows.has(p) || !labels.has(p)) continue;
        counts.set(p, (counts.get(p) || 0) + 1);
        ancestors.unshift(p);
      }
      chains.set(id, ancestors);
    }
    const result = new Map();
    for (const [id, row] of rows) {
      for (const p of chains.get(id)) {
        if (result.has(p)) continue;
        const folder = control(list, p, counts.get(p), slots.values().next().value);
        used.add(folder.container);
        result.set(p, folder);
      }
      result.set(id, row);
    }
    return result;
  }
  function prune(used) {
    for (const [parent, map] of buttons) {
      for (const [id, el] of map)
        if (!used.has(el) || !el.firstElementChild) {
          el.remove();
          map.delete(id);
        }
      if (!map.size) buttons.delete(parent);
    }
  }
  return {
    insert,
    prune,
    dispose() {
      window.removeEventListener('storage', sync);
      prune(new Set());
    },
  };
}

function mount(root, records, settings, compose, openChat) {
  const filing =
    settings.automatic && records.some((r) => r.mergedInto || r.shortcuts || r.folderName)
      ? folderView(records, openChat, () => queue(2))
      : null;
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
    flushStructure,
  );
  const controls = folderControls(
    settings.automatic ? records : [],
    registry,
    () => queue(2),
    compose,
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
    if (reason === 1 && views.length && !filing) {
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
    const usedButtons = new Set(),
      matched = new Set(),
      indented = new Set();
    for (const [nav, nativeRows] of lists) {
      const rows = controls.insert(nativeRows, usedButtons);
      const filed = filing?.prepare(rows, mark, nav, ({ container }) => {
        mark(container, HIDDEN, '');
        const list = container.closest('[data-sidebar-archive-list]');
        if (!list) return;
        let slot = container;
        while (slot.parentElement && slot.parentElement !== list) slot = slot.parentElement;
        if (slot !== container && slot.querySelectorAll(CONTAINER).length === 1)
          mark(slot, HIDDEN, '');
      });
      const parents = visibleParents(rows, registry);
      const selected = filed?.selected || selectedHeader(rows);
      filing?.paint(rows, mark, parents, selected, filed?.current);
      const arrangement = arrange(rows, parents, mark, rank, reorder);
      views.push({ nav, rows, parents, ...arrangement });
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
        if (nativeRows.has(id) && refs.has(id)) {
          matched.add(id);
          if (depth) indented.add(id);
        }
        if (closed !== null)
          mark(header, MARK, closed ? 'closed' : selected === header ? 'selected' : 'open');
        if (depth) mark(container, INDENT, String(Math.min(depth, 5)));
        if (hidden) {
          mark(container, HIDDEN, '');
          const slot = arrangement?.slotsById.get(id);
          if (slot && slot !== container && slot.querySelectorAll(CONTAINER).length === 1)
            mark(slot, HIDDEN, '');
        }
        const icon = header.querySelector('span[data-sidebar-project-drop-zone="project-icon"]');
        if (icon && closed !== null) mark(icon, FOLDER, '');
      }
    }
    controls.prune(usedButtons);
    filing?.prune();
    settings.view(matched.size, indented.size);
    for (const [node, attrs] of applied) {
      for (const name of attrs.keys()) if (!next.get(node)?.has(name)) node.removeAttribute(name);
    }
    for (const [node, old] of ranked) if (!needed.has(node)) clearRank(node, old);
    applied = next;
    reorder.reconcile();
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
  function observeChanges(records) {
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
        if (
          m.attributeName === 'aria-expanded' &&
          !el.matches(ROW) &&
          !(filing && el.closest('[data-app-action-sidebar-project-list-id]'))
        )
          continue;
        queue(2);
        return;
      }
      // The desktop can mount a loader, then replace it with just a text
      // node. Watch the native list only, excluding streaming and our panel.
      if (
        filing &&
        sidebar &&
        el.closest('[data-app-action-sidebar-project-list-id]') &&
        !el.closest('[data-app-action-sidebar-thread-id],[data-ct-filed]')
      ) {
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
          if (
            (nodes === m.removedNodes &&
              (n.hasAttribute('data-ct-pt-group') ||
                n.hasAttribute('data-ct-pt-folder-row') ||
                n.hasAttribute('data-ct-pt-compose'))) ||
            (filing &&
              (subtree(
                n,
                '[data-app-action-sidebar-thread-id],[data-app-action-sidebar-project-list-id]',
              ) ||
                (nodes === m.removedNodes &&
                  n.hasAttribute('data-ct-filed') &&
                  !n.parentElement))) ||
            subtree(n, structural)
          ) {
            queue(2);
            return;
          }
          if (subtree(n, ACTIVE_ROW)) queue(1);
        }
    }
  }
  const observer = new MutationObserver(observeChanges);
  // A pointer-up or keyboard event can arrive after a host update but before
  // either the mutation callback or the next animation frame. Validate against
  // the latest structure only at these commit points, never on every move.
  function flushStructure() {
    observeChanges(observer.takeRecords());
    if (dirty !== 2) return;
    if (frame) cancelAnimationFrame(frame);
    paint();
  }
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
    controls.dispose();
    filing?.dispose();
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

export function activate({ root, node, ui, onCleanup }) {
  if (!node?.invoke) throw Error('Project Tree needs the Codex Tweaks Node permission.');
  let disposed = false,
    pending = false,
    timer,
    unmount,
    previous,
    snapshot;
  function redraw() {
    if (disposed || !snapshot) return;
    unmount?.();
    unmount = mount(
      root,
      snapshot,
      settings,
      async (id) => {
        const ok = await node.invoke('compose', id);
        if (ok && !disposed) void refresh();
        return ok === true;
      },
      (id) => node.invoke('openChat', id),
    );
  }
  const settings = settingsPage(ui, redraw);
  async function refresh() {
    if (disposed || pending || document.hidden) return;
    clearTimeout(timer);
    pending = true;
    try {
      const records = await node.invoke('layout', null);
      if (disposed) return;
      if (!Array.isArray(records)) return settings.index(null);
      settings.index(records.filter((r) => !r.title).length);
      const fingerprint = JSON.stringify(records);
      if (fingerprint === previous) return;
      snapshot = records;
      redraw();
      previous = fingerprint;
    } catch {
      if (!disposed) settings.index(null);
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
    settings.dispose();
  });
  return refresh();
}
