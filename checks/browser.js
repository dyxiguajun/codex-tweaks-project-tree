async (page) => {
  const assert = (v, k) => {
    if (!v) throw Error(k);
  };
  const stats = () =>
    page.evaluate(() => {
      const nav = document.querySelector('nav');
      return {
        order: [...nav.querySelectorAll('section > div')]
          .filter((el) => el.offsetHeight > 0)
          .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
          .map((el) => el.id)
          .join(),
        indent: getComputedStyle(document.querySelector('#Icons')).marginInlineStart,
        selected: document.querySelector('[data-codex-tweaks-project-tree-row=selected]')
          ?.parentElement.id,
        remote: document.querySelector('#Remote [data-codex-tweaks-project-tree-row]') != null,
        mistakes: document.querySelector('#mount').dataset.projectTreeMisplaced,
        highlight: getComputedStyle(
          document.querySelector('#Website [data-sidebar-project-drop-zone]'),
          '::after',
        ).backgroundColor,
      };
    });
  const row = (id) => page.locator('#' + id + ' [role=button]');

  const local = await page.evaluate(() => location.hostname === '127.0.0.1');
  assert(
    local && (await page.title()) === '项目树 · 本机隔离验证',
    'expected isolated local fixture',
  );
  const reset = async () => {
    await page.evaluate(() => localStorage.removeItem('ct-project-tree:order:1'));
    await page.reload();
    await page.locator('#mount[data-project-tree-misplaced]').waitFor({ state: 'attached' });
  };
  const tabOrder = async (count) => {
    const ids = [];
    for (let i = 0; i < count; i++) {
      await page.keyboard.press('Tab');
      ids.push(await page.evaluate(() => document.activeElement.parentElement.id));
    }
    return ids.join();
  };
  await reset();
  const initial = await stats();
  const tabs = await tabOrder(7);
  assert(tabs === initial.order, 'Tab order ' + tabs);
  await page.keyboard.press('Shift+Tab');
  assert(await row('Mobile').evaluate((el) => el === document.activeElement), 'reverse tab');

  assert(
    initial.order === 'Docs,Studio,mappedDesign,Icons,Website,Mobile,Remote' &&
      initial.indent === '36px' &&
      initial.selected === 'Website' &&
      initial.highlight === 'rgb(80, 157, 255)' &&
      !initial.remote &&
      initial.mistakes === '0',
    'initial: ' + JSON.stringify(initial),
  );
  await row('Studio').click();
  await page.locator('#Icons').waitFor({ state: 'hidden', timeout: 2000 });
  const folded = await stats();
  assert(folded.order === 'Docs,Studio,Remote', 'fold ' + folded.order);
  await row('Studio').click();
  await page.locator('#Icons').waitFor({ state: 'visible', timeout: 2000 });
  await row('Mobile').press('Alt+Shift+ArrowUp');
  await page.waitForTimeout(260);
  const moved = await stats();
  assert(moved.order.endsWith('Icons,Mobile,Website,Remote'), 'shortcut ' + moved.order);
  await page.reload();
  await page.waitForTimeout(200);
  assert((await stats()).order === moved.order, 'persistence');
  assert((await tabOrder(7)) === moved.order, 'Tab after reorder');
  await row('Mobile').press('Alt+Shift+Home');
  await page.waitForTimeout(270);
  assert((await stats()).order === initial.order, 'reset');
  const from = await row('Mobile').boundingBox(),
    to = await row('Website').boundingBox();
  const drag = async () => {
    await page.mouse.move(from.x + 50, from.y + 15);
    await page.mouse.down();
    await page.mouse.move(to.x + 50, to.y + 2, { steps: 9 });
    await page.waitForTimeout(100);
    assert(await page.locator('.ct-pt-insert').isVisible(), 'drop line');
  };
  await drag();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(320);
  await page.mouse.up();
  assert(
    (await stats()).order === initial.order &&
      (await row('Mobile').getAttribute('aria-expanded')) === 'true',
    'slow release toggled the project',
  );
  await page.mouse.move(from.x + 50, from.y + 15);
  await page.mouse.down();
  await page.keyboard.press('Escape');
  await page.mouse.move(to.x + 50, to.y + 2, { steps: 6 });
  await page.mouse.up();
  assert(
    (await page.locator('.ct-pt-drag-ui').count()) === 0 && (await stats()).order === initial.order,
    'pre-threshold escape',
  );
  await row('Mobile').click();
  assert((await row('Mobile').getAttribute('aria-expanded')) === 'false', 'fresh click lost');
  await row('Mobile').click();
  await drag();
  await page.mouse.up();
  await page.waitForTimeout(370);
  const dragged = await stats();
  assert(dragged.order === moved.order, 'drag ' + dragged.order);
  await reset();
  await row('Mobile').evaluate((el) =>
    el.insertAdjacentHTML(
      'beforeend',
      '<div data-sidebar-preview-action><button id="menu">菜单</button></div><div contenteditable="plaintext-only" id="rename">编辑</div>',
    ),
  );
  await page.locator('#menu').evaluate(
    (el) =>
      (el.onclick = () => {
        el.dataset.clicked = 'yes';
      }),
  );
  await page.locator('#menu').click();
  assert((await page.locator('#menu').getAttribute('data-clicked')) === 'yes', 'menu');
  await page.locator('#rename').press('Alt+Shift+ArrowUp');
  assert(
    await page.evaluate(() => localStorage.getItem('ct-project-tree:order:1') === null),
    'editing moved a row',
  );
  await reset();
  await page.locator('nav').evaluate((el) => {
    el.style.height = '181px';
    el.style.overflowY = 'auto';
  });
  const navRect = await page.locator('nav').boundingBox();
  const source = await row('mappedDesign').boundingBox();
  await page.mouse.move(source.x + 55, source.y + 13);
  await page.mouse.down();
  await page.mouse.move(source.x + 55, navRect.y + navRect.height - 4, { steps: 8 });
  await page.waitForFunction(() => document.querySelector('nav').scrollTop > 35, undefined, {
    timeout: 2500,
  });
  const scroll = await page.locator('nav').evaluate((el) => el.scrollTop);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert(
    (await page.locator('.ct-pt-drag-ui').count()) === 0 && (await stats()).order === initial.order,
    'cancel after scrolling',
  );
  await reset();
  await page.locator('section').evaluate((el) => (el.style.display = 'grid'));
  await row('Studio').click();
  await page.locator('#Icons').waitFor({ state: 'hidden' });
  await row('Studio').click();
  await page.locator('#Icons').waitFor({ state: 'visible' });
  await row('Docs').focus();
  assert((await tabOrder(3)) === 'Studio,mappedDesign,Icons', 'grid Tab order');
  await page.locator('#stop').click();
  assert(
    (await page
      .locator(
        '[data-codex-tweaks-project-tree-row],[data-codex-tweaks-project-tree-depth],[data-codex-tweaks-project-tree-ordered],[data-codex-tweaks-project-tree-hidden],[data-codex-tweaks-project-tree-flow],.ct-pt-drag-ui',
      )
      .count()) === 0,
    'cleanup',
  );
  await row('Docs').focus();
  assert((await tabOrder(2)) === 'Icons,Studio', 'restore native tab order');
  return {
    initial,
    tabs,
    scroll,
    menu: true,
    edit: true,
    grid: true,
    folded: folded.order,
    dragged: dragged.order,
    keyboard: true,
    reload: true,
    esc: true,
    cleanup: true,
  };
}
