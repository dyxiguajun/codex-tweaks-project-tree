import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

// Run the browser modules in an isolated synthetic DOM. No client, network,
// credentials, real project paths or production localStorage are involved.
const code = ['reorder.js', 'index.js', 'settings.js', 'view.js'].map((name) =>
  readFileSync(new URL('../src/' + name, import.meta.url), 'utf8')
    .replace(/^import .*;$/gm, '')
    .replace(/^export function /gm, 'function '),
);
const compiled = process.env.TREE_CHECK_BUNDLE
  ? readFileSync(process.env.TREE_CHECK_BUNDLE, 'utf8')
  : null;
const orderKey = 'ct-project-tree:order:1';
const prefix = 'data-codex-tweaks-project-tree-';
async function setup(t, grouped = false, options = {}) {
  const dom = new JSDOM(
    '<!doctype html><html lang="zh"><body><nav data-sidebar-navigation-root><section style="display:flex;flex-direction:column"></section></nav><div id="root"></div></body></html>',
    { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://fixture.invalid/' },
  );
  const w = dom.window,
    doc = w.document;
  const q = (s) => doc.querySelector(s),
    nav = q('nav'),
    list = q('section');
  const ids = ['P', 'A', 'B', 'C', 'Q', 'Remote'];
  const records = ids
    .slice(0, -1)
    .map((id) => ({ ids: [id], parent: 'ABC'.includes(id) ? 'P' : null }));
  const box = (id) => doc.getElementById(id),
    header = (id) => box(id).firstElementChild;
  list.innerHTML = ids
    .map(
      (id) =>
        `<div id="${id}" data-sidebar-project-kind="${id === 'Remote' ? 'remote' : 'local'}" data-sidebar-project-container-id="project:${id}"><div role="button" tabindex="0" data-sidebar-project-mode="codex" data-app-action-sidebar-project-id="${id}" data-app-action-sidebar-project-collapsed="false"><span data-sidebar-project-drop-zone="project-icon"></span><span class="label">${id}</span><div data-sidebar-preview-action=""><button class="add">新建聊天</button><button aria-haspopup="menu" class="menu">菜单</button></div></div><div data-app-action-sidebar-thread-id="t-${id}">聊天</div></div>`,
    )
    .join('');
  if (grouped) {
    records[0].parent = 'group/studio';
    records[4].parent = 'group/edit';
    records.push(
      { ids: ['group/studio'], title: 'Studio', parent: null },
      { ids: ['group/edit'], title: 'Edit', parent: 'group/studio' },
      { ids: ['group/reference'], title: 'Reference', parent: 'group/studio' },
    );
    list.setAttribute('data-sidebar-archive-list', '');
    for (const el of [...list.children]) {
      const slot = doc.createElement('div'),
        inner = doc.createElement('div');
      inner.setAttribute('data-sidebar-archive-motion', '');
      el.replaceWith(slot);
      slot.append(inner);
      inner.append(el);
    }
  }
  const frames = new Map();
  let serial = 0;
  w.requestAnimationFrame = (cb) => {
    frames.set(++serial, cb);
    return serial;
  };
  w.cancelAnimationFrame = (n) => frames.delete(n);
  async function tick() {
    for (let i = 0; i < 4; i++) {
      await Promise.resolve();
      const batch = [...frames.values()];
      frames.clear();
      for (const cb of batch) cb(0);
    }
  }
  const rectangle = (top, height = 32) => ({
    top,
    bottom: top + height,
    height,
    left: 0,
    right: 260,
    width: 260,
  });
  nav.getBoundingClientRect = () => rectangle(0, 240);
  for (const [i, id] of ids.entries()) {
    box(id).getBoundingClientRect = () => rectangle(i * 40, 40);
    header(id).getBoundingClientRect = () => rectangle(i * 40);
  }
  const activate = compiled
    ? w.eval(`(()=>{const module={exports:{}};\n${compiled}\nreturn module.exports.activate})()`)
    : w.eval(
        `(()=>{const createReorder=(()=>{\n${code[0]}\nreturn createReorder})();\n${code[2]}\n${code[3]}\n${code[1]}\nreturn activate})()`,
      );
  let stop;
  await activate({
    root: q('#root'),
    node: { invoke: options.invoke || (async () => records) },
    ui: options.ui,
    onCleanup: (fn) => (stop = fn),
  });
  t.after(() => {
    stop?.();
    w.close();
  });
  await tick();
  assert.equal(header('A').getAttribute(prefix + 'row'), 'open');
  const send = (el, type, fields = {}) => {
    const ev = new w.Event(type, { bubbles: true, cancelable: true });
    Object.assign(ev, fields);
    el.dispatchEvent(ev);
    return ev;
  };
  const pointer = (el, type, y = 50, more = {}) =>
    send(el, type, {
      pointerType: 'mouse',
      pointerId: 7,
      clientX: 50,
      clientY: y,
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1,
      isPrimary: true,
      ...more,
    });
  const key = (el, name = 'ArrowDown', more = {}) =>
    send(el, 'keydown', { key: name, altKey: true, shiftKey: true, ...more });
  const start = async (el = header('A')) => {
    pointer(el, 'pointerdown');
    pointer(el, 'pointermove', 158);
    await tick();
  };
  const ranks = () => JSON.parse(w.localStorage.getItem(orderKey) || '[]');
  const ghost = () => !!q('.ct-pt-drag-ui');
  const clear = () => {
    assert(!ghost(), 'drag overlay still visible');
    assert(!q('[data-ct-pt-moving]'));
    assert(!q('[data-ct-pt-drag]'));
  };
  return {
    w,
    doc,
    q,
    list,
    nav,
    box,
    header,
    tick,
    key,
    send,
    pointer,
    start,
    ranks,
    ghost,
    clear,
    stop,
  };
}
test('父级开合只隐藏后代，不碰远程项目', async (t) => {
  const { header, box, tick } = await setup(t);
  header('P').setAttribute('data-app-action-sidebar-project-collapsed', 'true');
  await tick();
  for (const id of 'ABC') assert(box(id).hasAttribute(prefix + 'hidden'));
  assert(!box('Q').hasAttribute(prefix + 'hidden'));
  assert(!header('Remote').hasAttribute(prefix + 'row'));
  header('P').setAttribute('data-app-action-sidebar-project-collapsed', 'false');
  await tick();
  assert(!box('A').hasAttribute(prefix + 'hidden'));
});
test('当前会话切换后只高亮对应项目', async (t) => {
  const { q, header, tick } = await setup(t);
  for (const id of ['A', 'B']) {
    q('#' + id + ' [data-app-action-sidebar-thread-id]').setAttribute(
      'data-app-action-sidebar-thread-active',
      'true',
    );
    await tick();
    assert.equal(header(id).getAttribute(prefix + 'row'), 'selected');
    q('#' + id + ' [data-app-action-sidebar-thread-id]').removeAttribute(
      'data-app-action-sidebar-thread-active',
    );
    await tick();
    assert.equal(header(id).getAttribute(prefix + 'row'), 'open');
  }
});
test('按钮、菜单、聊天行、右击、Ctrl 点击、触摸保留原事件', async (t) => {
  const { q, header, pointer, ghost } = await setup(t);
  for (const [el, opts] of [
    [q('#A .add'), {}],
    [q('#A .menu'), {}],
    [q('#A [data-app-action-sidebar-thread-id]'), {}],
    [header('A'), { button: 2 }],
    [header('A'), { ctrlKey: true }],
    [header('A'), { pointerType: 'touch' }],
  ]) {
    let native = 0;
    el.addEventListener('pointerdown', () => native++, { once: true });
    pointer(el, 'pointerdown', 50, opts);
    pointer(el, 'pointermove', 158, opts);
    assert.equal(native, 1);
    assert(!ghost());
    pointer(el, 'pointerup', 158, opts);
  }
});
test('轻微移动仍保留普通单击', async (t) => {
  const { header, pointer, send, ranks, clear } = await setup(t);
  const el = header('A');
  let clicks = 0;
  el.onclick = () => clicks++;
  pointer(el, 'pointerdown');
  pointer(el, 'pointermove', 54);
  pointer(el, 'pointerup', 54);
  send(el, 'click', { detail: 1, pointerId: 7 });
  assert.equal(clicks, 1);
  assert.deepEqual(ranks(), []);
  clear();
});
test('同级拖动落盘，抑制随后的合成点击，下一次真点击可用', async (t) => {
  const { header, start, pointer, send, ranks, clear } = await setup(t);
  const el = header('A');
  let clicks = 0;
  el.onclick = () => clicks++;
  await start();
  pointer(el, 'pointerup', 158);
  send(el, 'click', { detail: 1, pointerId: 7 });
  assert.deepEqual(ranks(), [['folder:P', ['B', 'C', 'A']]]);
  assert.equal(clicks, 0);
  clear();
  pointer(el, 'pointerdown');
  pointer(el, 'pointerup');
  send(el, 'click', { detail: 1, pointerId: 7 });
  assert.equal(clicks, 1);
});
for (const cancel of [
  'Escape',
  'blur',
  'pointercancel',
  'lostpointercapture',
  'outside',
  'cross-parent',
  'dispose',
])
  test('拖动取消 ' + cancel, async (t) => {
    const { w, header, send, pointer, start, clear, stop, ranks, ghost } = await setup(t);
    const el = header('A');
    await start();
    assert(ghost());
    if (cancel === 'Escape') send(el, 'keydown', { key: 'Escape' });
    else if (cancel === 'blur') send(w, 'blur');
    else if (cancel === 'dispose') stop();
    else if (cancel === 'outside') pointer(el, 'pointerup', 158, { clientX: 350 });
    else if (cancel === 'cross-parent') pointer(el, 'pointerup', 196);
    else pointer(el, cancel);
    pointer(el, 'pointerup', 158);
    clear();
    assert.deepEqual(ranks(), []);
  });
test('方向键只调整同级，Home 恢复，Meta 组合键放行', async (t) => {
  const { header, key, ranks } = await setup(t);
  const el = header('A');
  assert(!key(el, 'ArrowDown', { metaKey: true }).defaultPrevented);
  assert.deepEqual(ranks(), []);
  key(el);
  assert.deepEqual(ranks(), [['folder:P', ['B', 'A', 'C']]]);
  key(el, 'Home');
  assert.deepEqual(ranks(), []);
});
test('按下后尚未超过阈值时 Esc 也能撤销手势', async (t) => {
  const { header, send, pointer, clear, ranks } = await setup(t);
  const el = header('A');
  pointer(el, 'pointerdown');
  pointer(el, 'pointermove', 52);
  send(el, 'keydown', { key: 'Escape' });
  pointer(el, 'pointermove', 158);
  pointer(el, 'pointerup', 158);
  clear();
  assert.deepEqual(ranks(), []);
});
test('拖动期间源项目被刷新移除应立即清除浮层', async (t) => {
  const { box, start, tick, clear, ranks } = await setup(t);
  await start();
  box('A').remove();
  await tick();
  clear();
  assert.deepEqual(ranks(), []);
});
test('拖动期间父级折叠应立即清除浮层', async (t) => {
  const { header, start, tick, clear, ranks } = await setup(t);
  await start();
  header('P').setAttribute('data-app-action-sidebar-project-collapsed', 'true');
  await tick();
  clear();
  assert.deepEqual(ranks(), []);
});
test('拖动期间同级集合变化不能按过期落点提交', async (t) => {
  const { header, box, pointer, start, tick, clear, ranks } = await setup(t);
  await start();
  box('B').remove();
  await tick();
  pointer(header('A'), 'pointerup', 158);
  clear();
  assert.deepEqual(ranks(), []);
});
for (const attr of [
  'contenteditable=""',
  'contenteditable="plaintext-only"',
  'role="textbox"',
  'role="combobox"',
  'contenteditable="true"',
])
  test('重命名控件保留输入 ' + attr, async (t) => {
    const { header, key, pointer, ghost, ranks } = await setup(t);
    const el = header('A');
    el.insertAdjacentHTML('beforeend', '<span ' + attr + '>rename</span>');
    const editor = el.lastElementChild;
    const e = key(editor);
    pointer(editor, 'pointerdown');
    pointer(editor, 'pointermove', 158);
    assert.deepEqual([e.defaultPrevented, ghost(), ranks()], [false, false, []]);
  });
test('输入法组合期间放行方向键', async (t) => {
  const { key, header, ranks } = await setup(t);
  const e = key(header('A'), 'ArrowDown', { isComposing: true });
  assert(!e.defaultPrevented);
  assert.deepEqual(ranks(), []);
});
test('停用后快捷键、折叠标记和排序样式均清理', async (t) => {
  const { header, key, stop, q } = await setup(t);
  key(header('A'));
  stop();
  assert(!key(header('A')).defaultPrevented);
  for (const k of ['row', 'folder', 'ordered', 'hidden', 'depth', 'layout', 'flow'])
    assert(!q('[' + prefix + k + ']'));
  assert(!q('[style*="--ct-pt-rank"]'));
});
test('按下就取消后松开不能误触折叠', async (t) => {
  const { header, send, pointer } = await setup(t);
  const el = header('A');
  let clicks = 0;
  el.onclick = () => clicks++;
  pointer(el, 'pointerdown');
  send(el, 'keydown', { key: 'Escape' });
  pointer(el, 'pointerup');
  send(el, 'click', { detail: 1, pointerId: 7 });
  assert.equal(clicks, 0);
});
test('拖动取消后慢松手不应误触普通点击', async (t) => {
  const { header, send, pointer, start } = await setup(t);
  const el = header('A');
  let clicks = 0;
  el.onclick = () => clicks++;
  await start();
  send(el, 'keydown', { key: 'Escape' });
  await new Promise((done) => setTimeout(done, 280));
  pointer(el, 'pointerup');
  send(el, 'click', { detail: 1, pointerId: 7 });
  assert.equal(clicks, 0);
});
test('无关聊天文字更新不打断拖动', async (t) => {
  const { q, header, start, tick, ghost, pointer, ranks } = await setup(t);
  await start();
  q('#B [data-app-action-sidebar-thread-id]').textContent = '新标题';
  await tick();
  assert(ghost());
  pointer(header('A'), 'pointerup', 158);
  assert.deepEqual(ranks(), [['folder:P', ['B', 'C', 'A']]]);
});
test('拖动时的方向键不能额外写一份排序', async (t) => {
  const { header, start, send, key, ranks } = await setup(t);
  await start();
  key(header('A'));
  send(header('A'), 'keydown', { key: 'Escape' });
  assert.deepEqual(ranks(), []);
});
test('菜单操作区的空白位置不能触发排序', async (t) => {
  const { q, start, ghost } = await setup(t);
  await start(q('#A [data-sidebar-preview-action]'));
  assert(!ghost());
});
test('保护已由其余快捷键处理器消费的按键', async (t) => {
  const { w, header, ranks } = await setup(t);
  const e = new w.KeyboardEvent('keydown', {
    key: 'ArrowDown',
    altKey: true,
    shiftKey: true,
    cancelable: true,
    bubbles: true,
  });
  e.preventDefault();
  header('A').dispatchEvent(e);
  assert.deepEqual(ranks(), []);
});

for (const change of ['collapse', 'remote', 'hide'])
  test('侧栏变化后同一帧松开，不能写入旧顺序 ' + change, async (t) => {
    const { header, box, pointer, start, clear, ranks } = await setup(t);
    await start();
    if (change === 'collapse')
      header('P').setAttribute('data-app-action-sidebar-project-collapsed', 'true');
    else if (change === 'remote') box('B').setAttribute('data-sidebar-project-kind', 'remote');
    else box('C').hidden = true;
    pointer(header('A'), 'pointerup', 158);
    clear();
    assert.deepEqual(ranks(), []);
  });
test('跨窗口清空本地排序时中止拖动并恢复默认顺序', async (t) => {
  const { w, key, header, start, clear, q } = await setup(t);
  key(header('A'));
  assert(q('[' + prefix + 'ordered]'));
  await start();
  w.localStorage.clear();
  w.dispatchEvent(new w.StorageEvent('storage', { key: null, storageArea: w.localStorage }));
  clear();
  assert(!q('[' + prefix + 'ordered]'));
});
test('同一帧新增根项目后放弃旧的根级落点', async (t) => {
  const { box, header, list, pointer, tick, ghost, clear, ranks } = await setup(t);
  const el = header('Q');
  const other = box('Q').cloneNode(true);
  pointer(el, 'pointerdown', 173);
  pointer(el, 'pointermove', 2);
  await tick();
  assert(ghost());
  other.id = 'X';
  other.setAttribute('data-sidebar-project-container-id', 'project:X');
  other.firstElementChild.setAttribute('data-app-action-sidebar-project-id', 'X');
  list.insertBefore(other, box('Q'));
  pointer(el, 'pointerup', 2);
  clear();
  assert.deepEqual(ranks(), []);
});
test('父级已折叠但还没重绘时不响应隐藏项目的快捷键', async (t) => {
  const { header, key, ranks } = await setup(t);
  header('P').setAttribute('data-app-action-sidebar-project-collapsed', 'true');
  await Promise.resolve();
  const e = key(header('A'));
  assert(!e.defaultPrevented);
  assert.deepEqual(ranks(), []);
});

test('Mac 侧栏真实包装层内生成分组，折叠后不留空位且可停用', async (t) => {
  const { q, box, tick, stop, header, doc } = await setup(t, true);
  const pp = q('[data-ct-pt-group="group/studio"]'),
    edit = q('[data-ct-pt-group="group/edit"]');
  assert(pp && edit);
  assert.equal(doc.querySelectorAll('[data-ct-pt-group]').length, 2);
  assert.equal(pp.lastElementChild.textContent, '5');
  assert.equal(pp.parentElement.style.getPropertyValue('--ct-pt-rank'), '0');
  assert.equal(
    box('Remote').parentElement.parentElement.style.getPropertyValue('--ct-pt-rank'),
    '7',
  );
  assert.equal(box('Q').getAttribute(prefix + 'depth'), '2');
  assert.equal(box('A').getAttribute(prefix + 'depth'), '2');
  edit.click();
  await tick();
  assert(box('Q').parentElement.parentElement.hasAttribute(prefix + 'hidden'));
  assert(!box('P').hasAttribute(prefix + 'hidden'));
  pp.click();
  await tick();
  assert(edit.parentElement.hasAttribute(prefix + 'hidden'));
  assert(!box('Remote').hasAttribute(prefix + 'hidden'));
  pp.click();
  await tick();
  assert(!edit.parentElement.hasAttribute(prefix + 'hidden'));
  assert(box('Q').hasAttribute(prefix + 'hidden'));
  edit.click();
  await tick();
  assert(!box('Q').hasAttribute(prefix + 'hidden'));
  assert.equal(header('P').getAttribute('data-app-action-sidebar-project-collapsed'), 'false');
  stop();
  assert(!q('[data-ct-pt-group]'));
  assert(!q('[' + prefix + 'ordered]'));
});
test('分组支持方向键和宿主局部重绘，消失的项目不留空分组', async (t) => {
  const { send, box, q, tick, doc } = await setup(t, true);
  const get = () => q('[data-ct-pt-group="group/edit"]');
  const edit = get();
  send(edit, 'keydown', { key: 'ArrowLeft' });
  await tick();
  assert.equal(edit.getAttribute('aria-expanded'), 'false');
  send(edit, 'keydown', { key: 'ArrowRight' });
  await tick();
  assert.equal(edit.getAttribute('aria-expanded'), 'true');
  edit.remove();
  await tick();
  assert(get());
  box('Q').parentElement.parentElement.remove();
  await tick();
  assert(!get());
  assert.equal(doc.querySelectorAll('[data-ct-pt-group]').length, 1);
});

test('设置即时切换分组，保留真实父项目和原生会话，支持重复挂载与清理', async (t) => {
  let route,
    unregistered = 0;
  const ui = {
    settingsSections: {
      register(spec) {
        route = spec;
        return { unregister: () => unregistered++ };
      },
    },
  };
  const { q, box, doc, w, stop } = await setup(t, true, { ui });
  assert.equal(route.id, 'project-tree');
  const remove = route.mount(doc.body);
  const input = q('[data-ct-pt-settings] input');
  const chat = q('#P [data-app-action-sidebar-thread-id]');
  assert(input.checked);
  assert.match(q('[role=status]').textContent, /已识别 5 .*已匹配 5 .*5 个已嵌套/);
  input.click();
  assert.equal(w.localStorage.getItem('ct-project-tree:automatic:1'), 'off');
  assert(!q('[data-ct-pt-group]'));
  assert.equal(box('A').getAttribute(prefix + 'depth'), '1');
  assert(!box('P').hasAttribute(prefix + 'depth'));
  assert.equal(q('#P [data-app-action-sidebar-thread-id]'), chat);
  remove();
  remove();
  assert(!q('[data-ct-pt-settings]'));
  route.mount(doc.body);
  assert(!q('[data-ct-pt-settings] input').checked);
  w.localStorage.removeItem('ct-project-tree:automatic:1');
  w.dispatchEvent(new w.StorageEvent('storage', { key: 'ct-project-tree:automatic:1' }));
  assert(q('[data-ct-pt-group]'));
  assert(q('[data-ct-pt-settings] input').checked);
  stop();
  assert(!q('[data-ct-pt-settings]'));
  assert.equal(unregistered, 1);
});

test('设置适配器不可用时仍能操作侧栏', async (t) => {
  const { q, box, tick } = await setup(t, true, {
    ui: {
      settingsSections: {
        register() {
          throw Error('unsupported');
        },
      },
    },
  });
  q('[data-ct-pt-group]').click();
  await tick();
  assert(box('P').hasAttribute(prefix + 'hidden'));
});

test('设置区分索引暂时不可用、没有项目、路径平铺和重新连接', async (t) => {
  let route;
  const ui = {
    settingsSections: {
      register(s) {
        route = s;
        return { unregister() {} };
      },
    },
  };
  let result = [
    { ids: ['P'], parent: null },
    { ids: ['A'], parent: 'P' },
  ];
  const { doc, q, w, tick, box } = await setup(t, false, { ui, invoke: async () => result });
  route.mount(doc.body);
  const message = () => q('[role=status]').textContent;
  const refresh = async (data) => {
    result = data;
    doc.dispatchEvent(new w.Event('visibilitychange'));
    await tick();
  };
  await refresh(null);
  assert.match(message(), /自动重试/);
  assert.equal(box('A').getAttribute(prefix + 'depth'), '1');
  await refresh([]);
  assert.match(message(), /没有已登记/);
  await refresh([{ ids: ['A'], parent: null }]);
  assert.match(message(), /没有可显示的层级/);
  q('[data-ct-pt-settings] input').click();
  assert.match(message(), /自动分组已关闭/);
  await refresh([{ ids: ['X'], parent: null }]);
  assert.match(message(), /侧栏已匹配 0/);
});

test('未加载的真实父项目暂用分组，项目出现后只保留原生新建聊天入口', async (t) => {
  const records = [
    { ids: ['P'], parent: null, fallbackTitle: 'Studio' },
    ...['A', 'B', 'C'].map((id) => ({ ids: [id], parent: 'P' })),
  ];
  const { q, box, tick, list, header } = await setup(t, false, { invoke: async () => records });
  const parent = box('P'),
    create = header('P').querySelector('.add');
  assert(!q('[data-ct-pt-group]'));
  parent.remove();
  await tick();
  assert.equal(q('[data-ct-pt-group] span').textContent, 'Studio');
  assert.equal(box('A').getAttribute(prefix + 'depth'), '1');
  list.append(parent);
  await tick();
  assert(!q('[data-ct-pt-group]'));
  assert.equal(header('P').querySelector('.add'), create);
  assert.equal(box('A').getAttribute(prefix + 'depth'), '1');
});

test('文件夹图标与独立新建按钮可同时使用，失败可重试，不触发折叠、拖动或重复请求', async (t) => {
  const rows = [
    { ids: ['P'], parent: null, fallbackTitle: 'Root', canCompose: true },
    { ids: ['A'], parent: 'P' },
    { ids: ['B'], parent: 'P' },
  ];
  let resolve;
  const calls = [];
  const { q, box, tick, header, start, clear, doc, stop } = await setup(t, false, {
    invoke: async (method, id) => {
      if (method === 'layout') return rows;
      calls.push([method, id]);
      return new Promise((done) => {
        resolve = done;
      });
    },
  });
  const native = box('P');
  native.remove();
  await tick();
  const open = q('[data-ct-pt-group]'),
    add = q('[data-ct-pt-compose]');
  assert(open.querySelector('i[' + prefix + 'folder]'));
  assert.equal(add.parentElement, open.parentElement);
  assert(!open.contains(add));
  assert.match(add.getAttribute('aria-label'), /Root/);
  await start(add);
  clear();
  open.click();
  await tick();
  assert.equal(open.getAttribute('aria-expanded'), 'false');
  add.click();
  add.click();
  assert.equal(add.disabled, true);
  assert.deepEqual(calls, [['compose', 'P']]);
  resolve(false);
  await tick();
  assert(q('[role=alert]'));
  assert(!add.disabled);
  add.click();
  assert(!q('[role=alert]'));
  resolve(true);
  await tick();
  assert.equal(open.getAttribute('aria-expanded'), 'false');
  assert.equal(calls.length, 2);
  doc.querySelector('section').append(native);
  await tick();
  assert(!q('[data-ct-pt-compose]'));
  assert(!q('[data-ct-pt-folder-row]'));
  assert(header('P').querySelector('.add'));
  stop();
  add.click();
  assert.equal(calls.length, 2);
});

test('真实目录合并会话入口，保留来源权限和新任务，折叠与卸载可逆', async (t) => {
  const opened = [];
  const data = [
    { ids: ['P'], parent: null },
    {
      ids: ['A'],
      parent: 'P',
      folderName: 'Archive',
      shortcuts: [{ id: 't-B', from: 'B', title: 'Older chat' }],
    },
    { ids: ['B'], parent: 'P', mergedInto: 'A' },
    { ids: ['C'], parent: 'P' },
    { ids: ['Q'], parent: null },
  ];
  const { q, box, header, tick, doc, stop } = await setup(t, false, {
    invoke: async (k, id) => {
      if (k === 'layout') return data;
      opened.push([k, id]);
      return true;
    },
  });
  assert.equal(q('#A [data-ct-filed-name]').getAttribute('data-ct-filed-name'), 'Archive');
  assert.equal(q('#A [data-ct-filed-chat]').textContent, 'Older chat');
  assert(box('B').hasAttribute(prefix + 'hidden'));
  q('#A [data-ct-filed-chat]').click();
  await tick();
  assert.deepEqual(opened, [['openChat', 't-B']]);
  header('A').setAttribute('data-app-action-sidebar-project-collapsed', 'true');
  await tick();
  assert(!q('[data-ct-filed-chat]'));
  assert(box('B').hasAttribute(prefix + 'hidden'));
  header('A').setAttribute('data-app-action-sidebar-project-collapsed', 'false');
  const extra = doc.createElement('span');
  extra.setAttribute('data-app-action-sidebar-thread-id', 'outside');
  box('B').append(extra);
  await tick();
  assert(!box('B').hasAttribute(prefix + 'hidden'));
  assert(!extra.hasAttribute(prefix + 'hidden'));
  assert.equal(doc.querySelectorAll('[data-ct-filed-chat]').length, 1);
  stop();
  assert(!q('[data-ct-filed]'));
  assert(!q('[data-ct-filed-name]'));
  assert(!q('#B [' + prefix + 'hidden]'));
});
test('目标被过滤时保留原生入口，显示更多和重挂载不重复', async (t) => {
  const data = [
    { ids: ['P'] },
    {
      ids: ['A'],
      parent: 'P',
      shortcuts: Array.from({ length: 8 }, (_, i) => ({
        id: i ? 'other-' + i : 't-B',
        from: 'B',
        title: 'Chat ' + i,
      })),
    },
    { ids: ['B'], mergedInto: 'A' },
  ];
  const { q, doc, box, tick, list } = await setup(t, false, { invoke: async () => data });
  assert.equal(doc.querySelectorAll('[data-ct-filed-chat]').length, 5);
  q('[data-ct-filed-more]').click();
  await tick();
  assert.equal(doc.querySelectorAll('[data-ct-filed-chat]').length, 8);
  const el = box('A');
  el.remove();
  await tick();
  assert(!box('B').hasAttribute(prefix + 'hidden'));
  assert(!q('#B [' + prefix + 'hidden]'));
  list.append(el);
  await tick();
  assert.equal(doc.querySelectorAll('[data-ct-filed]').length, 1);
});

test('本机会话键去重，来源被复用为远程或未知会话后立即恢复', async (t) => {
  const data = [
    { ids: ['P'] },
    { ids: ['A'], parent: 'P', shortcuts: [{ id: 't-B', from: 'B', title: 'Link' }] },
    { ids: ['B'], parent: 'A', mergedInto: 'A' },
  ];
  const { q, box, header, tick, doc, stop } = await setup(t, false, { invoke: async () => data });
  const attr = 'data-app-action-sidebar-thread-id';
  const b = q('#B [' + attr + ']');
  b.setAttribute(attr, 'local:t-B');
  b.setAttribute('data-app-action-sidebar-thread-active', 'true');
  await tick();
  assert.equal(header('A').getAttribute(prefix + 'row'), 'selected');
  assert(q('#A [data-ct-filed-chat][aria-current=page]'));
  assert(box('B').hasAttribute(prefix + 'hidden'));
  b.setAttribute(attr, 'remote:t-B');
  await tick();
  assert(!box('B').hasAttribute(prefix + 'hidden'));
  b.setAttribute(attr, 'local:t-B');
  const copy = doc.createElement('div');
  copy.setAttribute(attr, 'local:t-B');
  box('A').append(copy);
  await tick();
  assert(!q('[data-ct-filed-chat]'));
  assert(!copy.hasAttribute(prefix + 'hidden'));
  assert(box('B').hasAttribute(prefix + 'hidden'));
  stop();
  assert(!box('B').hasAttribute(prefix + 'hidden'));
});

test('延迟空提示仅在有子项时隐藏，保护菜单、同名聊天与真正的空文件夹', async (t) => {
  const data = [
    { ids: ['P'] },
    { ids: ['A'], parent: 'P', shortcuts: [{ id: 't-B', from: 'B', title: '暂无聊天' }] },
    { ids: ['B'], mergedInto: 'A' },
    { ids: ['C'] },
  ];
  const { box, doc, q, tick, stop } = await setup(t, false, { invoke: async () => data });
  q('nav').tabIndex = -1;
  for (const id of ['A', 'P', 'C']) {
    const list = doc.createElement('div');
    list.setAttribute('data-app-action-sidebar-project-list-id', id);
    box(id).querySelector('[data-app-action-sidebar-thread-id]').replaceWith(list);
    box(id).firstElementChild.setAttribute('aria-current', 'page');
    if (id === 'C')
      box(id).firstElementChild.setAttribute('data-app-action-sidebar-project-collapsed', 'true');
  }
  await tick();
  const list = q('#A [data-app-action-sidebar-project-list-id]');
  box('P').firstElementChild.removeAttribute('aria-current');
  list.innerHTML = '<div class="hint">暂无聊天</div><button><span>暂无聊天</span></button>';
  q('#P [data-app-action-sidebar-project-list-id]').innerHTML = '<div class="hint">No chats</div>';
  await tick();
  const h = '[' + prefix + 'hidden]';
  assert(q('#A .hint').closest(h));
  assert(q('#P .hint').closest(h));
  assert(!list.querySelector('button span').closest(h));
  assert(!q('#A [data-ct-filed-chat]').closest(h));
  list.innerHTML =
    '<div data-app-action-sidebar-thread-id="local:real"><span>暂无聊天</span></div>';
  q('#C [data-app-action-sidebar-project-list-id]').innerHTML = '<div class="hint">暂无聊天</div>';
  box('C').firstElementChild.setAttribute('data-app-action-sidebar-project-collapsed', 'false');
  await tick();
  assert(!list.querySelector('span').closest(h));
  assert(!q('#C .hint').closest(h));
  stop();
  assert(!doc.querySelector(h));
});

test('收起概览不影响新建、菜单、修饰键，首次打开和停用均还原原生状态', async (t) => {
  const data = [
    { ids: ['P'] },
    { ids: ['A'], parent: 'P', shortcuts: [{ id: 'one', title: 'Chat' }] },
    { ids: ['B'], parent: 'P' },
  ];
  const { doc, box, q, header, tick, stop, w } = await setup(t, false, {
    invoke: async () => data,
  });
  for (const id of ['A', 'B']) {
    const list = doc.createElement('div');
    list.setAttribute('data-app-action-sidebar-project-list-id', id);
    box(id).append(list);
    if (id === 'A') header(id).setAttribute('aria-expanded', 'true');
  }
  await tick();
  let native = 0;
  header('A').onclick = () => native++;
  assert.equal(header('A').getAttribute('aria-expanded'), 'false');
  q('#A .add').click();
  q('#A .menu').click();
  header('A').dispatchEvent(new w.MouseEvent('click', { bubbles: true, metaKey: true }));
  await tick();
  assert.equal(native, 3);
  assert(!q('#A [data-ct-filed-chat]'));
  header('A').dispatchEvent(
    new w.KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter' }),
  );
  await tick();
  assert(q('#A [data-ct-filed-chat]'));
  assert.equal(header('A').getAttribute('aria-expanded'), 'true');
  assert.equal(native, 3);
  header('A').click();
  assert.equal(native, 4);
  stop();
  assert(!header('B').hasAttribute('aria-expanded'));
  assert.equal(header('A').getAttribute('aria-expanded'), 'true');
});
