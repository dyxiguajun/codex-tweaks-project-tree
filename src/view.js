// Project filing is a view over native rows. Never move a React node or
// forward a prompt. A shortcut opens the original thread in its own workspace.
export function folderView(records, open, invalidate) {
  const defs = new Map(records.map((r) => [r.ids[0], r]));
  const threadAttr = 'data-app-action-sidebar-thread-id';
  const threadSel = '[' + threadAttr + ']';
  const listSel = '[data-app-action-sidebar-project-list-id]';
  const nativeFold = 'data-app-action-sidebar-project-collapsed';
  const cards = new Map();
  const hidden = 'data-codex-tweaks-project-tree-hidden';
  const prefix = 'data-ct-filed';
  const zh = (document.documentElement.lang || navigator.language || '')
    .toLowerCase()
    .startsWith('zh');
  const expanded = new Set();
  let used = new Set();
  const interactive =
    'button, a, input, textarea, select, [role="button"], [role="menu"], [contenteditable], [tabindex], [data-sidebar-preview-action]';
  // Desktop uses local:<id> for a thread key. Only strip a known local prefix.
  // Remote tasks with an identical suffix must never hide a source project.
  function threadId(el) {
    const key = el?.getAttribute(threadAttr);
    if (!key || el.getAttribute('data-app-action-sidebar-thread-kind') === 'remote') return null;
    return key.startsWith('local:') ? key.slice(6) : key;
  }

  // Hide the content branch, including any animation spacer, but never a
  // shared wrapper, project header or native compose/menu action.
  function branch(row, node) {
    let parent;
    while (
      (parent = node.parentElement) &&
      parent !== row.container &&
      parent.children.length === 1 &&
      !parent.contains(row.header) &&
      !parent.matches(interactive)
    )
      node = parent;
    return node;
  }
  const emptyText = /^(?:暂无聊天|暂无对话|暫無聊天|暫無對話|No chats(?: yet)?)$/i;
  function hideEmpty(row, mark) {
    const list = row.list || row.container;
    if (row.cells.length) return;
    for (const hint of list.querySelectorAll('div,span,p')) {
      if (
        hint.children.length ||
        row.header.contains(hint) ||
        list.contains(
          hint.closest(interactive + ',[data-ct-filed],[role="alert"],[role="status"]'),
        ) ||
        !emptyText.test(hint.textContent.trim())
      )
        continue;
      mark(branch(row, hint), hidden, '');
    }
  }

  // Only the initial overview is compact. Respect Codex's own collapsed
  // state and resume native toggling as soon as a folder is opened.
  const storage = 'ct-project-tree:revealed:1';
  let revealed = new Set();
  try {
    const value = JSON.parse(localStorage.getItem(storage) || '[]');
    if (Array.isArray(value)) revealed = new Set(value.filter((id) => defs.has(id)));
  } catch {}
  const soft = new Map();
  const originalAria = new WeakMap();
  const wasClosed = new Set();
  const keep = new Set();
  function reveal(id) {
    if (revealed.has(id)) return;
    revealed.add(id);
    try {
      localStorage.setItem(storage, JSON.stringify([...revealed]));
    } catch {}
  }
  function activateHeader(e) {
    if (
      e.defaultPrevented ||
      e.isComposing ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      e.shiftKey ||
      (e.type === 'click' ? e.button !== 0 : !['Enter', ' ', 'ArrowRight'].includes(e.key))
    )
      return;
    const header = e.target.closest?.('[' + nativeFold + ']');
    const id = soft.get(header);
    if (!id || header.getAttribute(nativeFold) !== 'false' || header.closest('[' + hidden + ']'))
      return;
    const control = e.target.closest(interactive);
    if (
      (control && control !== header && header.contains(control)) ||
      e.target.closest('[data-sidebar-preview-action],[data-app-action-sidebar-project-create]')
    )
      return;
    e.preventDefault();
    e.stopPropagation();
    reveal(id);
    invalidate();
  }
  document.addEventListener('click', activateHeader, true);
  document.addEventListener('keydown', activateHeader, true);
  function forget(header) {
    if (
      header.getAttribute(nativeFold) === 'false' &&
      header.getAttribute('aria-expanded') === 'false'
    ) {
      const value = originalAria.get(header);
      if (value == null) header.removeAttribute('aria-expanded');
      else header.setAttribute('aria-expanded', value);
    }
    originalAria.delete(header);
    soft.delete(header);
  }

  function syncList(id, row, items, current) {
    if (!items.length || row.closed !== false) return;
    const host = row.container;
    // If the host paginates, use its disclosure instead of stacking a second
    // "more" button. Never guess from an unrelated action inside a chat.
    const pager =
      row.list &&
      [...row.list.querySelectorAll('button,[role=button]')].find(
        (el) =>
          !el.closest(threadSel) &&
          /^(?:显示更多|展开更多|查看更多|收起|显示更少|Show more|Show less)$/i.test(
            el.textContent.trim(),
          ),
      );
    const limit = row.list ? Math.max(0, 5 - row.nativeCount) : 5;
    const all = pager
      ? row.list.getAttribute('data-app-action-sidebar-project-show-all') === 'true' ||
        pager.getAttribute('aria-expanded') === 'true'
      : expanded.has(id);
    const visible = all ? items : items.slice(0, limit);
    const active = items.find((c) => c.id === current);
    if (!all && active && !visible.includes(active)) {
      if (visible.length) visible.pop();
      visible.push(active);
    }
    const remaining = items.length - Math.max(limit, active ? 1 : 0);
    const more = !pager && remaining > 0;
    if (!visible.length && !more) return;
    const key = JSON.stringify([id, all, more, remaining, visible.map((c) => [c.id, c.title])]);
    let panel = cards.get(host);
    if (!panel || panel.key !== key || panel.el.parentNode !== host) {
      const el = document.createElement('div');
      el.setAttribute(prefix, '');
      const buttons = new Map();
      for (const item of visible) {
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute(prefix + '-chat', '');
        const desc = zh
          ? '打开原会话，保留原工作目录'
          : 'Open original chat in its existing workspace';
        button.title = item.title + ' · ' + desc;
        button.setAttribute('aria-label', button.title);
        const name = document.createElement('span');
        name.textContent = item.title;
        button.append(name);
        button.onclick = async (e) => {
          e.stopPropagation();
          if (button.disabled) return;
          button.disabled = true;
          try {
            const ok = await open(item.id);
            if (!ok) throw Error();
            button.removeAttribute('data-failed');
            button.title = item.title + ' · ' + desc;
          } catch {
            button.setAttribute('data-failed', '');
            button.title = zh ? '无法打开，请重试' : 'Unable to open. Try again.';
          } finally {
            button.disabled = false;
          }
        };
        buttons.set(item.id, button);
        el.append(button);
      }
      if (more) {
        const moreBtn = document.createElement('button');
        moreBtn.type = 'button';
        moreBtn.setAttribute(prefix + '-more', '');
        moreBtn.setAttribute('aria-expanded', String(all));
        moreBtn.textContent = all
          ? zh
            ? '收起'
            : 'Show less'
          : zh
            ? '再显示 ' + remaining + ' 条'
            : 'Show ' + remaining + ' more';
        moreBtn.onclick = (e) => {
          e.stopPropagation();
          if (all) expanded.delete(id);
          else expanded.add(id);
          invalidate();
          if (e.detail === 0)
            requestAnimationFrame(() => {
              const panel = cards.get(host)?.el;
              const target = !all && panel?.querySelectorAll('[' + prefix + '-chat]')[limit];
              (target || panel?.querySelector('[' + prefix + '-more]'))?.focus();
            });
        };
        el.append(moreBtn);
      }
      panel?.el.remove();
      host.append(el);
      panel = { el, key, buttons };
      cards.set(host, panel);
    }
    for (const [tid, b] of panel.buttons) {
      if (tid === current) {
        b.setAttribute('data-current', '');
        if (b.getAttribute('aria-current') !== 'page') b.setAttribute('aria-current', 'page');
      } else {
        b.removeAttribute('data-current');
        b.removeAttribute('aria-current');
      }
    }
    used.add(host);
  }

  function prepare(rows, mark, nav, hide) {
    const current = threadId(
      nav.querySelector(
        threadSel +
          '[data-app-action-sidebar-thread-active="true"],' +
          threadSel +
          '[aria-current="page"]',
      ),
    );
    const placed = new Map();
    const waiting = new Set();
    for (const [id, row] of rows) {
      const def = defs.get(id);
      if (!def || row.virtual) continue;
      row.list = row.container.querySelector(listSel);
      row.cells = [...row.container.querySelectorAll(threadSel)].filter(
        (el) => !el.closest('[data-pin-row]'),
      );
      if (row.closed === null || !def.shortcuts?.length) continue;
      const native = new Set(row.cells.map(threadId));
      row.items = def.shortcuts.filter((chat) => !native.has(chat.id));
      for (const item of def.shortcuts) placed.set(item.id, id);
    }
    for (const def of defs.values())
      for (const chat of def.shortcuts || [])
        if (chat.from && !placed.has(chat.id)) waiting.add(chat.from);
    // Filter fully represented aliases before building sibling and drag lists.
    // A missing destination or unknown row always leaves a native escape hatch.
    for (const [id, row] of rows) {
      if (!row.cells) continue;
      const target = defs.get(id).mergedInto;
      const covered = (el) => placed.has(threadId(el)) && placed.get(threadId(el)) !== id;
      if (
        target &&
        rows.get(target)?.closed != null &&
        !rows.get(target).virtual &&
        !waiting.has(id) &&
        row.cells.every(covered)
      ) {
        hide(row);
        rows.delete(id);
        continue;
      }
      row.nativeCount = 0;
      for (const cell of row.cells) {
        if (covered(cell)) mark(cell, hidden, '');
        else row.nativeCount++;
      }
    }
    return { current, selected: rows.get(placed.get(current))?.header };
  }
  function paint(rows, mark, parents, selected, current) {
    const path = new Set();
    const branches = new Set(parents.values());
    for (const [id, row] of rows)
      if (row.header === selected) {
        for (let p = id; p; p = parents.get(p)) path.add(p);
      }
    for (const [id, row] of rows) {
      if (!row.cells) continue;
      const { header, list } = row;
      const name = defs.get(id).folderName;
      if (name) {
        const label = header.getAttribute('data-app-action-sidebar-project-label');
        const el = [...header.querySelectorAll('span,div')].find(
          (n) =>
            !n.children.length &&
            (n.matches('[data-sidebar-project-name],.label') ||
              (label && n.textContent.trim() === label)) &&
            !n.closest('input,[contenteditable=true],[data-sidebar-preview-action]'),
        );
        if (el && el.textContent !== name) mark(el, prefix + '-name', name);
      }
      if (row.closed === true) wasClosed.add(id);
      if (row.closed !== false) continue;
      if (wasClosed.delete(id)) reveal(id);
      if (
        list &&
        header.getAttribute(nativeFold) === 'false' &&
        (parents.has(id) || !branches.has(id)) &&
        !path.has(id) &&
        !revealed.has(id) &&
        !list.contains(document.activeElement) &&
        (header.getAttribute('aria-expanded') !== 'false' || soft.has(header))
      ) {
        keep.add(header);
        if (!soft.has(header)) originalAria.set(header, header.getAttribute('aria-expanded'));
        soft.set(header, id);
        if (header.getAttribute('aria-expanded') !== 'false')
          header.setAttribute('aria-expanded', 'false');
        mark(branch(row, list), hidden, '');
        row.closed = true;
        continue;
      }
      if (branches.has(id) || row.items?.length) hideEmpty(row, mark);
      if (row.items) syncList(id, row, row.items, current);
    }
  }
  function prune() {
    for (const header of soft.keys()) if (!keep.has(header)) forget(header);
    keep.clear();
    for (const [host, card] of cards)
      if (!used.has(host)) {
        card.el.remove();
        cards.delete(host);
      }
    used = new Set();
  }
  return {
    prepare,
    paint,
    prune,
    dispose() {
      document.removeEventListener('click', activateHeader, true);
      document.removeEventListener('keydown', activateHeader, true);
      keep.clear();
      used.clear();
      prune();
    },
  };
}
