const preference = 'ct-project-tree:automatic:1';

export function settingsPage(ui, redraw) {
  const zh = (document.documentElement.lang || navigator.language || '')
    .toLowerCase()
    .startsWith('zh');
  const text = (cn, en) => (zh ? cn : en);
  function loadPreference() {
    try {
      return localStorage.getItem(preference) !== 'off';
    } catch {
      return true;
    }
  }
  let automatic = loadPreference(),
    available,
    total = 0,
    visible = 0,
    nested = 0;
  const pages = new Set();
  function status() {
    if (available === undefined) return text('正在读取本地项目…', 'Reading local projects…');
    if (!available)
      return text(
        '暂时读不到项目索引。请检查 Node 授权和 CODEX_HOME，插件会自动重试。',
        'Index unavailable. Check Node access and CODEX_HOME. Retrying automatically.',
      );
    if (!total)
      return text(
        '没有已登记的本地项目。请先在 Codex 中添加项目。',
        'Add a local project in Codex to get started.',
      );
    const counts = text(
      `已识别 ${total} 个本地项目，侧栏已匹配 ${visible} 个。`,
      `Indexed ${total} local projects. Matched ${visible} in the sidebar. `,
    );
    if (!visible)
      return (
        counts +
        text(
          '请切到按项目分组的侧栏并展开项目列表。',
          'Show the project list and group the sidebar by project.',
        )
      );
    if (nested) return counts + text(`其中 ${nested} 个已嵌套。`, `${nested} are nested.`);
    return (
      counts +
      (automatic
        ? text(
            '当前列表没有可显示的层级。请展开“显示更多”，或检查项目是否有共同目录。',
            'No nesting in this view. Show more projects or check for a shared folder.',
          )
        : text(
            '自动分组已关闭，仅显示已登记的父项目。',
            'Automatic folders are off. Only registered parent projects are shown.',
          ))
    );
  }
  function update() {
    for (const { input, message } of pages) {
      input.checked = automatic;
      const next = status();
      if (message.textContent !== next) message.textContent = next;
    }
  }
  function change(next) {
    if (next === automatic) return;
    automatic = next;
    redraw();
    update();
  }
  function sync(e) {
    if (e.key === preference || e.key === null) change(loadPreference());
  }
  window.addEventListener('storage', sync);
  let registration;
  try {
    registration = ui?.settingsSections?.register({
      id: 'project-tree',
      mount(container) {
        const page = document.createElement('section');
        page.setAttribute('data-ct-pt-settings', '');
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.setAttribute('role', 'switch');
        label.append(text('自动按共同目录分组', 'Group projects by shared folder'), input);
        const hint = document.createElement('p');
        hint.textContent = text(
          '没有添加父目录也能折叠同组项目。分组只整理侧栏，不导入对话或移动文件。',
          'Collapse related projects without adding their parent folder. Groups only change the sidebar. They never import chats or move files.',
        );
        const message = document.createElement('p');
        message.setAttribute('role', 'status');
        page.append(label, hint, message);
        const entry = { input, message };
        pages.add(entry);
        update();
        function toggle() {
          try {
            localStorage.setItem(preference, input.checked ? 'on' : 'off');
          } catch {}
          change(input.checked);
        }
        input.addEventListener('change', toggle);
        container.append(page);
        entry.dispose = () => {
          pages.delete(entry);
          input.removeEventListener('change', toggle);
          page.remove();
        };
        return entry.dispose;
      },
    });
  } catch {
    /* Optional adapter. Keep the tree working without the route. */
  }
  return {
    get automatic() {
      return automatic;
    },
    index(count) {
      available = count !== null;
      if (available) total = count;
      update();
    },
    view(matched, indented) {
      visible = matched;
      nested = indented;
      update();
    },
    dispose() {
      window.removeEventListener('storage', sync);
      for (const entry of pages) entry.dispose();
      registration?.unregister();
    },
  };
}
