// Project filing is a view over native rows. Never move a React node or
// forward a prompt. A shortcut opens the original thread in its own workspace.
export function folderView(records, open, invalidate) {
  const defs = new Map(records.map((r) => [r.ids[0], r]));
  const threadAttr = 'data-app-action-sidebar-thread-id';
  const threadSel = '[' + threadAttr + ']';
  const cards = new Map();
  const hidden = 'data-codex-tweaks-project-tree-hidden';
  const prefix = 'data-ct-filed';
  const zh = (document.documentElement.lang || navigator.language || '')
    .toLowerCase()
    .startsWith('zh');
  const expanded = new Set();
  let used = new Set();
  function syncList(id, row, items, current) {
    if (!items.length || row.closed !== false) return;
    const more = items.length > 5;
    const all = expanded.has(id);
    const key = JSON.stringify([id, all, items.map((c) => c.id)]);
    const host = row.container;
    let panel = cards.get(host);
    if (!panel || panel.key !== key || panel.el.parentNode !== host) {
      const el = document.createElement('div');
      el.setAttribute(prefix, '');
      const buttons = new Map();
      for (const item of all ? items : items.slice(0, 5)) {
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
            ? '再显示 ' + (items.length - 5) + ' 条'
            : 'Show ' + (items.length - 5) + ' more';
        moreBtn.onclick = (e) => {
          e.stopPropagation();
          if (all) expanded.delete(id);
          else expanded.add(id);
          invalidate();
          requestAnimationFrame(() =>
            cards
              .get(host)
              ?.el.querySelector('[' + prefix + '-more]')
              ?.focus({ preventScroll: true }),
          );
        };
        el.append(moreBtn);
      }
      panel?.el.remove();
      host.append(el);
      panel = { el, key, buttons };
      cards.set(host, panel);
    }
    for (const [tid, b] of panel.buttons) {
      if (tid === current && !b.hasAttribute('data-current')) b.setAttribute('data-current', '');
      if (tid !== current) b.removeAttribute('data-current');
    }
    used.add(host);
  }
  function paint(rows, mark, arrangement, nav) {
    const current = nav
      .querySelector(
        '[' +
          threadAttr +
          '][data-app-action-sidebar-thread-active="true"],[' +
          threadAttr +
          '][aria-current="page"]',
      )
      ?.getAttribute(threadAttr);
    const placed = new Map();
    const ownThreads = new Map();
    for (const [id, row] of rows) {
      const def = defs.get(id);
      if (!def || row.virtual) continue;
      const cells = [...row.container.querySelectorAll(threadSel)].filter(
        (el) => !el.closest('[data-pin-row]'),
      );
      ownThreads.set(id, cells);
      const name = def.folderName;
      if (name) {
        const label = row.header.getAttribute('data-app-action-sidebar-project-label');
        const el = Array.from(row.header.querySelectorAll('span,div')).find(
          (n) =>
            !n.children.length &&
            (n.matches('[data-sidebar-project-name],.label') ||
              (label && n.textContent.trim() === label)) &&
            !n.closest('button,input,[contenteditable=true],[data-sidebar-preview-action]'),
        );
        if (el && el.textContent !== name) mark(el, prefix + '-name', name);
      }
      if (row.closed === null || !def.shortcuts?.length) continue;
      const native = new Set(cells.map((n) => n.getAttribute(threadAttr)));
      const items = def.shortcuts.filter((chat) => !native.has(chat.id));
      for (const item of items) placed.set(item.id, id);
      syncList(id, row, items, current);
    }
    for (const [id, row] of rows) {
      const def = defs.get(id);
      if (!def || row.virtual) continue;
      const cells = ownThreads.get(id) || [];
      const target = def.mergedInto;
      // Pagination and newly received chats must not make a source disappear.
      if (
        target &&
        rows.has(target) &&
        !rows.get(target).virtual &&
        cells.every((el) => placed.has(el.getAttribute(threadAttr))) &&
        records.every((r) => !r.shortcuts?.some((c) => c.from === id && !placed.has(c.id)))
      ) {
        mark(row.container, hidden, '');
        const slot = arrangement?.slotsById?.get(id);
        if (
          slot &&
          slot !== row.container &&
          slot.querySelectorAll('div[data-sidebar-project-container-id^="project:"]').length === 1
        )
          mark(slot, hidden, '');
      }
      for (const el of cells) {
        const tid = el.getAttribute(threadAttr);
        if (placed.has(tid) && placed.get(tid) !== id) mark(el, hidden, '');
      }
    }
    if (current && placed.has(current)) return rows.get(placed.get(current)).header;
    return null;
  }
  function prune() {
    for (const [host, card] of cards)
      if (!used.has(host)) {
        card.el.remove();
        cards.delete(host);
      }
    used = new Set();
  }
  return {
    paint,
    prune,
    dispose() {
      used.clear();
      prune();
    },
  };
}
