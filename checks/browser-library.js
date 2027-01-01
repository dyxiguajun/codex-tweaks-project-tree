async (page) => {
  if (new URL(page.url()).hostname !== '127.0.0.1') throw Error('local fixture only');
  await page.goto(new URL('/?library', page.url()).href);
  const q = (s) => page.locator(s);
  const row = q('#mappedDesign');
  const show = q('#mappedDesign [data-ct-filed-more]');
  await show.waitFor({ timeout: 5000 });
  if (await q('#Website').isVisible()) throw Error('duplicate');
  if ((await q('[data-ct-filed-chat]').count()) !== 5) throw Error('limit');
  await show.press('Enter');
  await q('[data-ct-filed-chat]').nth(5).waitFor();
  await q('[data-ct-filed-chat]').first().click();
  if ((await q('#mount').getAttribute('data-opened')) !== 'demo') throw Error('wrong thread');
  await row.locator('[role=button]').click();
  await q('[data-ct-filed-chat]').first().waitFor({ state: 'hidden' });
  if (await q('#Website').isVisible()) throw Error('closed parent');
  await row.locator('[role=button]').click();
  await q('[data-ct-filed-chat]').first().waitFor();
  await q('#stop').click();
  await q('#Website').waitFor();
  if (await q('[data-ct-filed]').count()) throw Error('cleanup');
  return { native: true, fold: true, restore: true, links: true };
}
