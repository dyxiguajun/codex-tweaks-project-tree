async (page) => {
  const assert = (v, k) => {
    if (!v) throw Error(k);
  };
  assert(
    (await page.title()) === '项目树 · 本机隔离验证' &&
      new URL(page.url()).hostname === '127.0.0.1',
    'expected local demo',
  );
  await page.goto(new URL('/?folders', page.url()).href);
  await page.evaluate(() => {
    for (const part of ['order', 'folders', 'automatic'])
      localStorage.removeItem('ct-project-tree:' + part + ':1');
  });
  await page.reload();
  const group = (name) => page.locator('[data-ct-pt-group]').filter({ hasText: name });
  const top = group('Workspace'),
    apps = group('Apps'),
    web = page.locator('#Website');
  const toggle = page.locator('[role=switch]');
  await top.waitFor();
  const newChat = page.getByRole('button', { name: '在「Workspace」中新建会话' });
  const glyph = async (locator) =>
    locator.evaluate((el) => getComputedStyle(el, '::after').clipPath);
  const folder = top.locator('i');
  const openIcon = await glyph(folder);
  assert(
    openIcon.startsWith('path(') &&
      openIcon === (await glyph(page.locator('#Docs [data-sidebar-project-drop-zone]'))),
    'same folder glyph',
  );
  await newChat.click();
  assert(
    (await page.locator('#mount').getAttribute('data-compose')) ===
      (await top.getAttribute('data-ct-pt-group')),
    'new chat in exact parent',
  );
  assert(await web.isVisible(), 'compose leaves disclosure open');
  assert((await top.locator('span').last().textContent()) === '6', 'project count');
  assert(
    (await page.locator('[role=status]').textContent()).includes('6 个已嵌套'),
    'settings stats',
  );
  await apps.click();
  await web.waitFor({ state: 'hidden' });
  assert(await page.locator('#Docs').isVisible(), 'unrelated project');
  await page.reload();
  await apps.waitFor();
  assert(!(await web.isVisible()), 'persisted collapse');
  await apps.press('ArrowRight');
  await web.waitFor({ state: 'visible' });
  await top.press('Space');
  await web.waitFor({ state: 'hidden' });
  assert(await page.locator('#Remote').isVisible(), 'remote row');
  assert((await glyph(folder)) !== openIcon, 'closed folder glyph');
  await newChat.press('Enter');
  assert(!(await web.isVisible()), 'compose leaves disclosure closed');
  const addApp = page.getByRole('button', { name: '在「Apps」中新建会话' });
  assert(!(await addApp.isVisible()), 'child composer hidden');
  await top.press('Enter');
  await addApp.click();
  assert(
    (await page.locator('#mount').getAttribute('data-compose')) ===
      (await apps.getAttribute('data-ct-pt-group')),
    'nested chat destination',
  );
  await web.waitFor({ state: 'visible' });
  await toggle.click();
  assert(
    !(await top.count()) &&
      (await page.locator('#Icons').getAttribute('data-codex-tweaks-project-tree-depth')) === '2',
    'strict nesting',
  );
  await page.reload();
  await toggle.waitFor();
  assert(!(await toggle.isChecked()) && !(await top.count()), 'saved preference');
  await toggle.click();
  await top.waitFor();
  await page.mouse.move(1, 1);
  const geometry = await page.locator('#preview').evaluate((el) => {
    const rect = el.getBoundingClientRect();
    const rows = [...el.querySelectorAll('section > *')]
      .map((n) => n.getBoundingClientRect())
      .sort((a, b) => a.top - b.top);
    return {
      overflow: rows.some((r) => r.left < rect.left || r.right > rect.right),
      overlap: rows.some((r, i) => i && rows[i - 1].bottom > r.top + 0.5),
    };
  });
  assert(!geometry.overflow && !geometry.overlap, 'sidebar geometry');
  await page.locator('#preview').screenshot({ path: 'dist/interaction-review/preview.png' });
  await page.locator('#stop').click();
  assert(!(await toggle.count()) && !(await top.count()), 'cleanup');
  return { fold: true, keyboard: true, settings: true, compose: true, icons: true, geometry };
}
