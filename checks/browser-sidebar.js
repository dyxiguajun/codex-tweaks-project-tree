async (page) => {
  if (new URL(page.url()).hostname !== '127.0.0.1') throw Error('local fixture only');
  await page.goto(new URL('/sidebar.html', page.url()).href);
  const assert = (v, k) => {
    if (!v) throw Error(k);
  };
  const q = (s) => page.locator(s);
  const header = (id) => q('#' + id + ' [data-app-action-sidebar-project-row]');
  const idle = () =>
    page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        ),
    );
  const click = async (id) => {
    await header(id).locator('.label').click();
    await idle();
  };
  const assertClosed = async (id, closed) => {
    assert((await header(id).getAttribute('aria-expanded')) === String(!closed), 'aria ' + id);
    assert(
      ((await header(id).getAttribute('data-codex-tweaks-project-tree-row')) === 'closed') ===
        closed,
      'icon ' + id,
    );
  };
  await page.evaluate(() => localStorage.removeItem('ct-project-tree:revealed:1'));
  await page.reload();
  await q('#type .empty').waitFor({ state: 'attached' });
  await idle();
  assert((await q('.empty:visible').count()) === 0, 'empty status');
  assert((await q('#old:visible,#copy:visible').count()) === 0, 'duplicate folders');
  assert(
    (await q('.slot:visible').count()) ===
      (await q('[data-app-action-sidebar-project-row]:visible').count()),
    'archive spacer',
  );
  await assertClosed('type', true);
  assert(!(await header('model').isVisible()), 'nesting');
  for (const label of ['菜单', '新建聊天']) {
    await header('type').hover();
    await header('type').getByLabel(label).click();
    await idle();
    assert((await q('#mount').getAttribute('data-action')) === label, 'native action');
    await assertClosed('type', true);
  }
  await click('type');
  await assertClosed('type', false);
  assert((await q('#type [data-ct-filed-chat]:visible').count()) === 2, 'both filed chats');
  const first = q('#type [data-ct-filed-chat]').first();
  assert(
    await first.evaluate(
      (el) =>
        getComputedStyle(el, '::after').content === 'none' &&
        el.offsetHeight <= 31 &&
        parseFloat(getComputedStyle(el).fontSize) <= 14,
    ),
    'native density',
  );
  await first.press('Enter');
  assert((await q('#mount').getAttribute('data-opened')) === 'one', 'route');
  await click('type');
  await assertClosed('type', true);
  assert(!(await first.isVisible()), 'fold');
  await click('type');
  await header('edit').press('Enter');
  await idle();
  await assertClosed('edit', false);
  await assertClosed('model', true);
  await click('model');
  const more = q('#model [data-ct-filed-more]');
  await more.press('Enter');
  await idle();
  assert((await q('#model [data-ct-filed-chat]:visible').count()) === 12, 'show more');
  assert(
    await q('#model [data-ct-filed-chat]')
      .nth(5)
      .evaluate((e) => e === document.activeElement),
    'focus',
  );
  await more.click();
  await idle();
  assert((await q('#model [data-ct-filed-chat]:visible').count()) === 5, 'less');
  await click('edit');
  assert(!(await header('model').isVisible()), 'subtree');
  await click('edit');
  assert(await more.isVisible(), 'restore subtree');
  await click('tools');
  assert((await q('#tools [data-ct-filed-more]').count()) === 0, 'shared disclosure');
  await q('#tools .pages').click();
  await idle();
  assert((await q('#tools [data-ct-filed-chat]:visible').count()) === 1, 'show filed via native');
  await q('#tools .pages').click();
  await idle();
  assert(!(await q('#tools [data-ct-filed-chat]').isVisible()), 'less via native');
  await q('aside').evaluate((el) => (el.style.width = '212px'));
  assert(
    await q('nav').evaluate(
      (el) => el.scrollWidth <= el.clientWidth && el.scrollHeight > el.clientHeight,
    ),
    'narrow scrolling',
  );
  await header('default').scrollIntoViewIfNeeded();
  await click('default');
  await idle();
  assert(await q('#default [data-ct-filed-chat]').isVisible(), 'bottom');
  await page.reload();
  await q('#type .empty').waitFor({ state: 'attached' });
  await idle();
  await assertClosed('type', false);
  await assertClosed('event', true);
  await q('#old [data-app-action-sidebar-thread-id]').evaluate((el) =>
    el.setAttribute('data-app-action-sidebar-thread-active', 'true'),
  );
  await idle();
  assert((await q('#type [data-ct-filed-chat][aria-current=page]').count()) === 1, 'current chat');
  await q('#copy [data-app-action-sidebar-thread-id]').evaluate((el) =>
    el.setAttribute('data-app-action-sidebar-thread-id', 'local:new'),
  );
  await idle();
  assert(await header('copy').isVisible(), 'new chat preserved');
  await q('#stop').click();
  await idle();
  assert(
    (await q('.slot:visible').count()) === 19 && (await q('[data-ct-filed]').count()) === 0,
    'restore',
  );
  return {
    widths: [260, 212],
    aliases: true,
    actions: true,
    nativePager: true,
    keyboard: true,
    reload: true,
    restore: true,
  };
}
