// Project ranks are scoped to one folder, including the root. Never rewrite a
// Codex database, a conversation assignment or a filesystem path.
const STORE = 'ct-project-tree:order:1';
const zh = (document.documentElement.lang || navigator.language || '')
  .toLowerCase()
  .startsWith('zh');
const samePlace = zh ? '原位置' : 'Current position';
function destination(title, after) {
  if (zh) return `放在「${title}」${after ? '后面' : '前面'}`;
  return `${after ? 'After' : 'Before'} “${title}”`;
}
const HIDDEN = 'data-codex-tweaks-project-tree-hidden';
const SOURCE = 'data-ct-pt-moving';
const HEADER = '[data-codex-tweaks-project-tree-row]';
const skip =
  'input,textarea,select,a,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="combobox"],[role="searchbox"],[role="menuitem"],[role="menu"],[data-sidebar-preview-action],[data-app-action-sidebar-thread-id]';
const treeRowVisible = (r) => r?.container.isConnected && !r.container.hasAttribute(HIDDEN);
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const groupKey = (id) => (id == null ? 'root' : `folder:${id}`);
function load() {
  try {
    const entries = JSON.parse(localStorage.getItem(STORE) || '[]');
    return new Map(
      entries.filter(
        ([key, ids]) =>
          typeof key === 'string' &&
          Array.isArray(ids) &&
          ids.length <= 5000 &&
          ids.every((id) => typeof id === 'string') &&
          new Set(ids).size === ids.length,
      ),
    );
  } catch {
    return new Map();
  }
}
// Only exchange the slots shared by both sequences. This preserves hidden
// members during a filtered drag, and leaves new projects in their own slots.
function merge(base, preference) {
  const allowed = new Set(base);
  const known = preference.filter((id) => allowed.has(id)),
    members = new Set(known);
  let index = 0;
  return base.map((id) => (members.has(id) ? known[index++] : id));
}
function nameOf(row) {
  if (row.virtual) return row.header.querySelector('span').textContent;
  const label = row.header.querySelector(
    '[data-sidebar-project-name],[data-app-action-sidebar-project-name],.label',
  );
  const copy = row.header.cloneNode(true);
  for (const extra of copy.querySelectorAll(
    'button,svg,[aria-hidden="true"],[data-sidebar-project-drop-zone="project-icon"]',
  ))
    extra.remove();
  return (
    label?.textContent ||
    copy.textContent ||
    row.header.getAttribute('aria-label') ||
    (zh ? '项目' : 'Project')
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
}
function scrollParent(node) {
  for (let el = node; el && el !== document.body; el = el.parentElement) {
    if (
      el.scrollHeight > el.clientHeight + 2 &&
      /(auto|scroll|overlay)/.test(getComputedStyle(el).overflowY)
    )
      return el;
  }
  return null;
}
function branch(view, id) {
  const result = [];
  function add(key) {
    const row = view.rows.get(key);
    if (!treeRowVisible(row)) return;
    result.push(row);
    for (const child of view.children.get(key) || []) add(child);
  }
  add(id);
  return result;
}
function make(tag, cls) {
  const el = document.createElement(tag);
  el.className = cls;
  return el;
}
export function createReorder(getViews, paint, flushStructure) {
  let saved = load(),
    drag = null,
    frame = 0,
    blockClick = null;
  const order = (parent, ids) => merge(ids, saved.get(groupKey(parent)) || []);
  const listeners = [],
    animations = new Set();
  function listen(node, type, fn, passive = false) {
    node.addEventListener(type, fn, { capture: true, passive });
    listeners.push(() => node.removeEventListener(type, fn, true));
  }
  function find(el) {
    const header = el?.closest?.(HEADER);
    if (
      !header ||
      header.hasAttribute('data-ct-pt-group') ||
      el.isContentEditable ||
      el.closest(skip)
    )
      return;
    const action = el.closest('button,[role="button"],[role="checkbox"],[role="switch"]');
    if (
      action &&
      action !== header &&
      header.contains(action) &&
      !action.closest('[data-sidebar-project-drop-zone="project-icon"]')
    )
      return;
    for (const view of getViews()) {
      if (!view.children || !view.nav.contains(header)) continue;
      for (const [id, row] of view.rows) {
        if (header !== row.header || !treeRowVisible(row)) continue;
        const parent = view.parents.get(id) || null;
        return { id, header, parent, nav: view.nav, siblings: view.children.get(parent) };
      }
    }
  }
  function current(d) {
    const v = getViews().find((view) => view.nav === d.nav);
    if (
      !v?.children ||
      !d.header.isConnected ||
      v.rows.get(d.id)?.header !== d.header ||
      !treeRowVisible(v.rows.get(d.id)) ||
      (v.parents.get(d.id) || null) !== d.parent
    )
      return;
    // Reordering is based on the visible sibling slots at pointer-down. If
    // React replaces the source or filters the list, discard the old drop plan.
    const siblings = v.children.get(d.parent);
    if (
      !siblings ||
      siblings.length !== d.siblings.length ||
      siblings.some((id, i) => id !== d.siblings[i] || !treeRowVisible(v.rows.get(id)))
    )
      return;
    return v;
  }
  function animate(el, keys, options) {
    if (reduced() || typeof el.animate !== 'function') return;
    const a = el.animate(keys, options);
    animations.add(a);
    a.finished.then(
      () => animations.delete(a),
      () => animations.delete(a),
    );
  }
  function commit(d, ids, reset = false) {
    const view = current(d);
    if (!view) return;
    const key = groupKey(d.parent);
    const before = new Map();
    for (const { container } of view.rows.values()) {
      if (!container.hasAttribute(HIDDEN))
        before.set(container, container.getBoundingClientRect().top);
    }
    if (reset) saved.delete(key);
    else {
      const previous = saved.get(key) || [];
      const base = previous.concat(ids.filter((id) => !previous.includes(id)));
      saved.set(key, merge(base, ids));
    }
    try {
      localStorage.setItem(STORE, JSON.stringify([...saved]));
    } catch {}
    paint();
    // FLIP only project containers that actually changed position. Individual
    // translate leaves the host's transform, drag handles and click areas intact.
    const moves = [];
    for (const [el, top] of before) {
      const rect = el.getBoundingClientRect(),
        dy = top - rect.top;
      if (Math.abs(dy) > 0.5 && rect.bottom > 0 && rect.top < innerHeight) moves.push([el, dy]);
    }
    for (const [el, dy] of moves)
      animate(el, [{ translate: `0 ${dy}px` }, { translate: '0 0' }], {
        duration: 180,
        easing: 'cubic-bezier(.2,.8,.2,1)',
      });
    animate(
      d.header,
      [{ backgroundColor: 'rgba(68,149,255,.26)' }, { backgroundColor: 'rgba(68,149,255,0)' }],
      { duration: 380 },
    );
  }
  function down(e) {
    // The next physical press ends any suppression from the previous gesture.
    // A fixed timeout would let a slow release after Escape toggle a folder.
    if (drag && drag.pointer === e.pointerId) finish(false);
    blockClick = null;
    if (
      e.defaultPrevented ||
      e.pointerType === 'touch' ||
      e.isPrimary === false ||
      e.button !== 0 ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.shiftKey
    )
      return;
    if (drag) finish(false);
    const data = find(e.target);
    if (!data) return;
    drag = {
      ...data,
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      x0: e.clientX,
      y0: e.clientY,
      active: false,
    };
    // Hold off the native flat-list sensor. Click is delivered normally if the
    // pointer never reaches the movement threshold. Thread drags are untouched.
    e.stopPropagation();
  }
  function begin(d) {
    const v = current(d);
    if (!v) return finish(false);
    d.active = true;
    for (const a of animations) a.cancel();
    d.scroller = scrollParent(d.header);
    d.source = branch(v, d.id);
    d.names = new Map(v.children.get(d.parent).map((id) => [id, nameOf(v.rows.get(id))]));
    for (const { container } of d.source) container.setAttribute(SOURCE, '');
    d.ui = make('div', 'ct-pt-drag-ui');
    d.ui.setAttribute('aria-hidden', 'true');
    d.line = make('div', 'ct-pt-insert');
    d.line.hidden = true;
    d.ghost = make('div', 'ct-pt-ghost');
    d.caption = make('span', 'ct-pt-caption');
    d.tip = make('span', 'ct-pt-tip');
    d.caption.textContent = d.names.get(d.id);
    d.ghost.append(d.caption, d.tip);
    d.ui.append(d.line, d.ghost);
    document.body.append(d.ui);
    document.documentElement.setAttribute('data-ct-pt-drag', '');
    try {
      d.header.setPointerCapture(d.pointer);
    } catch {}
  }
  function schedule() {
    if (drag?.active && !frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (drag?.active) preview(drag, true);
      });
  }
  function preview(d, scroll) {
    const v = current(d);
    if (!v) {
      finish(false);
      return;
    }
    const area = d.nav.getBoundingClientRect();
    const clip = d.scroller?.getBoundingClientRect() || area;
    const top = Math.max(0, clip.top),
      bottom = Math.min(innerHeight, clip.bottom);
    const inside =
      d.x >= area.left - 3 && d.x <= area.right + 3 && d.y >= top - 4 && d.y <= bottom + 4;
    const ids = v.children.get(d.parent) || [];
    let winner = null,
      min = Infinity;
    const source = v.rows.get(d.id).header.getBoundingClientRect();
    const positions = [];
    for (const id of ids) {
      const group = branch(v, id);
      if (!group.length) continue;
      const header = group[0].header.getBoundingClientRect();
      if (header.height <= 0) continue;
      const end = Math.max(
        header.bottom,
        ...group.map((r) => r.container.getBoundingClientRect().bottom),
      );
      positions.push({ id, top: header.top, bottom: end });
    }
    const first = positions[0],
      last = positions.at(-1),
      from = positions.findIndex((row) => row.id === d.id);
    if (inside && first && d.y >= first.top - 9 && d.y <= last.bottom + 9) {
      // Each legal slot spans a whole sibling subtree. A parent can never
      // land between a folder's child rows or inside its conversation list.
      for (let i = 0; i <= positions.length; i++) {
        const prev = positions[i - 1],
          next = positions[i];
        const y = prev && next ? (prev.bottom + next.top) / 2 : prev ? prev.bottom : next.top;
        const distance = Math.abs(d.y - y);
        if (distance >= min) continue;
        min = distance;
        const sourceSlot = prev?.id === d.id || next?.id === d.id;
        const to = ids.filter((id) => id !== d.id);
        const at = next ? to.indexOf(next.id) : to.length;
        if (at >= 0) to.splice(at, 0, d.id);
        const after = !next || (prev && i > from);
        const anchor = after ? prev : next;
        const title = d.names.get(anchor.id) || nameOf(v.rows.get(anchor.id));
        winner = {
          y,
          to,
          sourceSlot,
          tip: sourceSlot ? samePlace : destination(title, after),
        };
      }
    }
    if (inside && scroll && d.scroller) {
      const speed = Math.max(
        -16,
        Math.min(
          16,
          d.y < top + 36
            ? -Math.ceil((top + 36 - d.y) / 2)
            : d.y > bottom - 36
              ? Math.ceil((d.y - bottom + 36) / 2)
              : 0,
        ),
      );
      if (speed) {
        const old = d.scroller.scrollTop;
        d.scroller.scrollTop += speed;
        if (d.scroller.scrollTop !== old) schedule();
      }
    }
    const allowed = winner && !winner.sourceSlot && winner.y >= top - 3 && winner.y <= bottom + 3;
    d.plan = allowed ? winner.to : null;
    const tip = allowed
      ? winner.tip
      : !inside
        ? zh
          ? '松开取消'
          : 'Release to cancel'
        : winner?.sourceSlot
          ? samePlace
          : winner
            ? zh
              ? '继续滚动查看落点'
              : 'Scroll to see the target'
            : zh
              ? '仅限同级排序'
              : 'Same folder only';
    if (d.tip.textContent !== tip) d.tip.textContent = tip;
    d.ui.dataset.allowed = allowed ? 'yes' : 'no';
    d.line.hidden = !allowed;
    if (allowed) {
      const left = Math.max(area.left + 8, source.left + 7);
      d.line.style.width = `${Math.max(12, Math.min(area.right - 10, source.right - 4) - left)}px`;
      d.line.style.transform = `translate3d(${Math.round(left)}px,${Math.round(winner.y) - 1}px,0)`;
    }
    const ghostWidth = Math.ceil(d.ghost.getBoundingClientRect().width);
    const gx = Math.max(
      6,
      Math.min(Math.max(area.right - ghostWidth - 6, d.x + 14), innerWidth - ghostWidth - 8),
    );
    const cover = allowed && winner.y > d.y + 10 && winner.y < d.y + 79;
    const gy = Math.max(
      6,
      Math.min(
        innerHeight - 68,
        (cover && d.y > 74) || d.y + 72 > innerHeight ? d.y - 69 : d.y + 17,
      ),
    );
    d.ghost.style.transform = `translate3d(${gx}px,${gy}px,0)`;
  }
  function move(e) {
    const d = drag;
    if (!d || e.pointerId !== d.pointer) return;
    if (e.buttons === 0) {
      finish(false);
      return;
    }
    d.x = e.clientX;
    d.y = e.clientY;
    if (!d.active) {
      if (Math.hypot(d.x - d.x0, d.y - d.y0) < 6) return;
      begin(d);
      if (!drag) return;
    }
    e.preventDefault();
    e.stopPropagation();
    schedule();
  }
  function finish(apply) {
    const d = drag;
    if (!d) return;
    drag = null;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (d.active || !apply) blockClick = d.pointer;
    if (!d.active) return;
    d.ui.remove();
    for (const { container } of d.source) container.removeAttribute(SOURCE);
    document.documentElement.removeAttribute('data-ct-pt-drag');
    try {
      if (d.header.hasPointerCapture(d.pointer)) d.header.releasePointerCapture(d.pointer);
    } catch {}
    if (apply && d.plan) commit(d, d.plan);
  }
  function up(e) {
    const d = drag;
    if (!d || d.pointer !== e.pointerId) return;
    if (d.active) {
      e.preventDefault();
      e.stopPropagation();
      flushStructure();
      if (drag !== d) return;
      d.x = e.clientX;
      d.y = e.clientY;
      preview(d, false);
    }
    finish(true);
  }
  function keyboard(e) {
    if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
    if (e.key === 'Escape' && drag) {
      e.preventDefault();
      e.stopPropagation();
      finish(false);
      return;
    }
    if (
      drag ||
      !e.altKey ||
      !e.shiftKey ||
      e.ctrlKey ||
      e.metaKey ||
      !['ArrowUp', 'ArrowDown', 'Home'].includes(e.key)
    )
      return;
    flushStructure();
    const d = find(e.target);
    if (!d) return;
    const v = current(d);
    if (!v) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Home') {
      commit(d, [], true);
      return;
    }
    const ids = [...v.children.get(d.parent)],
      i = ids.indexOf(d.id),
      to = i + (e.key === 'ArrowUp' ? -1 : 1);
    if (to >= 0 && to < ids.length) {
      ids.splice(i, 1);
      ids.splice(to, 0, d.id);
      commit(d, ids);
    }
  }
  listen(window, 'pointerdown', down);
  listen(window, 'mousedown', (e) => {
    if (drag && e.button === 0 && drag.header.contains(e.target)) e.stopPropagation();
  });
  listen(window, 'dragstart', (e) => {
    if (drag && drag.header.contains(e.target)) {
      e.preventDefault();
      e.stopPropagation();
    }
  });
  listen(window, 'pointermove', move);
  listen(window, 'pointerup', up);
  for (const name of ['pointercancel', 'lostpointercapture'])
    listen(window, name, (e) => {
      if (drag?.pointer === e.pointerId) finish(false);
    });
  listen(window, 'blur', (e) => {
    if (e.target === window) finish(false);
  });
  listen(document, 'visibilitychange', () => {
    if (document.hidden) finish(false);
  });
  listen(window, 'keydown', keyboard);
  listen(window, 'click', (e) => {
    if (
      blockClick != null &&
      e.detail !== 0 &&
      (e.pointerId === blockClick || (e.pointerId == null && e.target.closest?.(HEADER)))
    ) {
      e.stopImmediatePropagation();
      e.preventDefault();
      blockClick = null;
    }
  });
  for (const name of ['resize', 'scroll']) listen(window, name, schedule, true);
  listen(window, 'storage', (e) => {
    if (e.key === STORE || (e.key === null && e.storageArea === localStorage)) {
      finish(false);
      saved = load();
      paint();
    }
  });
  return {
    order,
    reconcile() {
      if (!drag) return;
      if (!current(drag)) finish(false);
      else schedule();
    },
    dispose() {
      finish(false);
      blockClick = null;
      for (const remove of listeners) remove();
      for (const a of animations) a.cancel();
    },
  };
}
