import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { hierarchy } from '../src/hierarchy.js';
import { activate, readLayout, composeInFolder } from '../src/node.js';

const project = (...rootPaths) => ({ rootPaths });
const parents = (rows) => Object.fromEntries(rows.map((r) => [r.ids[0], r.parent]));

test('nearest strict Windows ancestor across skipped directories', () => {
  const projects = {
    top: project('D:\\Studio\\'),
    mid: project('d:/STUDIO/design'),
    leaf: project('\\\\?\\D:\\Studio\\design\\src\\icons'),
    other: project('d:/Studio-old/design'),
  };
  assert.deepEqual(parents(hierarchy(projects, [], {}, 'win32')), {
    top: null,
    mid: 'top',
    leaf: 'mid',
    other: null,
  });
});

test('UNC shares never become siblings of the same named local directory', () => {
  const result = hierarchy(
    {
      root: project('\\\\host\\share\\app'),
      child: project('\\\\?\\UNC\\HOST\\SHARE\\App\\package'),
      local: project('C:\\app\\package'),
    },
    [],
    {},
    'win32',
  );
  assert.deepEqual(parents(result), { root: null, child: 'root', local: null });
});

test('same-path projects remain separate, with a deterministic parent for children', () => {
  const rows = hierarchy(
    {
      first: project('/app'),
      second: project('/app/'),
      child: project('/app/lib'),
    },
    ['second', 'first'],
    {},
    'darwin',
  );
  assert.deepEqual(parents(rows), { first: null, second: null, child: 'second' });
});

test('multiple roots, invalid roots and case-sensitive POSIX paths stay distinct', () => {
  const rows = hierarchy(
    {
      top: project('/app'),
      multiple: project('/app/f', '/app/g'),
      invalid: project('relative'),
      different: project('/App/x'),
      empty: project(),
    },
    [],
    {},
    'darwin',
  );
  assert.ok(rows.every((r) => r.parent === null));
});

test('aliases cannot shadow project IDs or expose paths', () => {
  const rows = hierarchy(
    {
      a: project('/a'),
      b: project('/a/b'),
      c: project('/c'),
      '/not/an/id': project('/d'),
    },
    [],
    { a: 'b', b: 'alias', c: '/secret/path' },
    'darwin',
  );
  assert.deepEqual(rows, [
    { ids: ['a'], parent: null },
    { ids: ['b', 'alias'], parent: 'a' },
    { ids: ['c'], parent: null },
  ]);
});

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-project-tree-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('read-only SQLite query, project aliases and dynamic refresh', (t) => {
  const home = fixture(t);
  const file = path.join(home, '.codex-global-state.sqlite');
  const db = new DatabaseSync(file);
  try {
    db.exec('CREATE TABLE settings(scope TEXT, key TEXT, value TEXT)');
    const put = db.prepare("INSERT INTO settings VALUES ('global', ?, ?)");
    const root = path.join(home, 'example');
    const projects = { a: project(root), b: project(path.join(root, 'lib', 'code')) };
    put.run('local-projects', JSON.stringify(projects));
    put.run('project-order', JSON.stringify(['b', 'a']));
    put.run(
      'app-server-project-id-by-legacy-project-id-by-host',
      JSON.stringify({
        [`local:${home}`]: { a: 'alpha' },
        'remote:other': { b: 'wrong' },
      }),
    );
    put.run('unrelated', 'intentionally invalid JSON');
    const before = fs.readFileSync(file);
    const rows = readLayout(home);
    assert.deepEqual(rows, [
      { ids: ['a', 'alpha'], parent: null },
      { ids: ['b'], parent: 'a' },
    ]);
    assert.deepEqual(fs.readFileSync(file), before);
    projects.c = project(path.join(root, 'lib'));
    db.prepare("UPDATE settings SET value=? WHERE key='local-projects'").run(
      JSON.stringify(projects),
    );
    assert.equal(parents(readLayout(home)).b, 'c');
  } finally {
    db.close();
  }
});

test('RPC ignores caller-supplied paths and cleans up without creating databases', async (t) => {
  const home = fixture(t);
  const old = process.env.CODEX_HOME;
  process.env.CODEX_HOME = home;
  const handlers = new Map();
  try {
    const close = activate({
      rpc: {
        handle(name, cb) {
          handlers.set(name, cb);
          return () => handlers.delete(name);
        },
      },
    });
    assert.equal(handlers.get('layout')({ path: 'ignored' }), null);
    assert.equal(await handlers.get('compose')({ path: home }), false);
    assert.equal(await handlers.get('compose')(home), false);
    assert.deepEqual(fs.readdirSync(home), []);
    close();
    assert.equal(handlers.size, 0);
  } finally {
    if (old === undefined) delete process.env.CODEX_HOME;
    else process.env.CODEX_HOME = old;
  }
});

import { workspaceLayout } from '../src/workspace.js';

const group = (rows, title) => rows.find((r) => r.title === title)?.ids[0];

test('sibling projects form stable compact folders without registered parents', () => {
  const projects = {
    ui: project('/work/Team/Design/UI'),
    icons: project('/work/Team/Design/Icons'),
    web: project('/work/Team/Products/Web'),
    again: project('/work/Team/Products/Web'),
    lone: project('/other/a/b/c'),
  };
  const make = (order) => workspaceLayout(projects, order, { ui: 'newUi' }, '/home/demo', 'linux');
  const rows = make([]),
    team = group(rows, 'Team'),
    design = group(rows, 'Design');
  assert.match(team, /^group\/[a-f0-9]{24}$/);
  assert.equal(group(make(['web', 'icons']), 'Team'), team);
  assert.deepEqual(parents(rows), {
    ui: design,
    icons: design,
    web: team,
    again: team,
    lone: null,
    [team]: null,
    [design]: team,
  });
  assert.equal(rows.find((r) => r.ids[0] === 'ui').ids[1], 'newUi');
  assert(!JSON.stringify(rows).includes('/work'));
});

test('registered folders keep their own row and conversations without a duplicate heading', () => {
  const rows = workspaceLayout(
    {
      root: project('/code'),
      second: project('/code'),
      media: project('/code/media'),
      one: project('/code/media/a'),
      two: project('/code/media/b'),
      other: project('/code/other'),
    },
    ['second'],
    {},
    '/home/demo',
    'darwin',
  );
  assert.deepEqual(parents(rows), {
    root: null,
    second: null,
    media: 'second',
    one: 'media',
    two: 'media',
    other: 'second',
  });
});

test('multi-root projects use only a shared ancestor and never become false parents', () => {
  const rows = workspaceLayout(
    {
      parent: project('/work'),
      mixed: project('/work/a', '/other/b'),
      shared: project('/work/Team/a', '/work/Team/b'),
      nested: project('/work/Team/a/c'),
      ancestor: project('/work/Team', '/work/Team/b'),
      sibling: project('/work/Team/b'),
      invalid: project('/work/a', 'relative'),
    },
    [],
    {},
    '/home/demo',
    'linux',
  );
  const id = group(rows, 'Team');
  assert.deepEqual(parents(rows), {
    parent: null,
    mixed: null,
    shared: id,
    nested: id,
    ancestor: id,
    sibling: id,
    invalid: null,
    [id]: 'parent',
  });
});

test('home, generic containers, hidden directories and volume roots are not headings', () => {
  const rows = workspaceLayout(
    Object.fromEntries(
      [
        '/home/demo/Desktop/a',
        '/home/demo/Desktop/b',
        '/home/demo/Documents/c',
        '/home/demo/Documents/d',
        '/home/demo/.cache/Team/a',
        '/home/demo/.cache/Team/b',
        '/home/other',
        '/elsewhere',
      ].map((dir, i) => ['p' + i, project(dir)]),
    ),
    [],
    {},
    '/home/demo',
    'darwin',
  );
  assert(!rows.some((r) => r.title || r.parent));
});

test('Windows paths preserve label case and isolate drives and UNC shares', () => {
  const rows = workspaceLayout(
    {
      a: project('D:/MyTeam/a'),
      b: project('d:/myteam/b'),
      c: project('E:/MyTeam/c'),
      d: project('E:/MyTeam/d'),
      e: project('//host/shared/Design/one'),
      f: project('//host/shared/design/two'),
      g: project('//host/shared/other'),
      h: project('D:/MyTeam', 'E:/MyTeam'),
      invalid: project('D:relative'),
      remote: project('ssh://server/path'),
    },
    [],
    {},
    'C:/Users/demo',
    'win32',
  );
  const r = parents(rows);
  assert.equal(r.a, r.b);
  assert.equal(r.c, r.d);
  assert.notEqual(r.a, r.c);
  assert.equal(r.e, r.f);
  assert.deepEqual(
    rows
      .filter((row) => row.title)
      .map((row) => row.title)
      .sort(),
    ['Design', 'MyTeam', 'MyTeam'],
  );
  assert.deepEqual([r.g, r.h, r.invalid, r.remote], [null, null, null, null]);
  assert(!JSON.stringify(rows).toLowerCase().includes('host'));
});

test(
  'one local symlink hop, no directory walk or out-of-home target',
  { skip: process.platform === 'win32' },
  (t) => {
    const home = fixture(t);
    const real = path.join(home, 'Team');
    fs.symlinkSync('Team/Icons', path.join(home, 'Icons'));
    fs.symlinkSync('Icons', path.join(home, 'Alias'));
    fs.symlinkSync('/external/child', path.join(home, 'Outside'));
    const rows = workspaceLayout(
      {
        design: project(real),
        icons: project(path.join(home, 'Icons')),
        alias: project(path.join(home, 'Alias')),
        pinned: project(path.join(home, 'Icons'), path.join(real, 'Icons')),
        outside: project(path.join(home, 'Outside')),
        external: project('/external'),
      },
      [],
      {},
      home,
    );
    assert.deepEqual(parents(rows), {
      design: null,
      icons: 'design',
      alias: null,
      pinned: 'design',
      outside: null,
      external: null,
    });
  },
);

test('native-only folders, mixed indexes and legacy aliases do not double count', (t) => {
  const home = fixture(t);
  const parent = path.join(home, 'Work');
  const db = new DatabaseSync(path.join(home, 'state_5.sqlite'));
  db.exec(
    'CREATE TABLE projects(id TEXT, position INTEGER); CREATE TABLE project_roots(project_id TEXT, position INTEGER, path TEXT)',
  );
  for (const [i, id] of ['root', 'A', 'B'].entries()) {
    db.prepare('INSERT INTO projects VALUES(?,?)').run(id, i);
    db.prepare('INSERT INTO project_roots VALUES(?,0,?)').run(
      id,
      i ? path.join(parent, id) : parent,
    );
  }
  db.close();
  const native = readLayout(home);
  assert.deepEqual(parents(native), { root: null, A: 'root', B: 'root' });
  assert.equal(native.find((r) => r.ids[0] === 'root').fallbackTitle, 'Work');
  const global = new DatabaseSync(path.join(home, '.codex-global-state.sqlite'));
  global.exec('CREATE TABLE settings(scope TEXT,key TEXT,value TEXT)');
  const put = global.prepare("INSERT INTO settings VALUES ('global',?,?)");
  put.run(
    'local-projects',
    JSON.stringify({
      oldA: project(path.join(parent, 'A')),
      B: project(path.join(parent, 'Stale')),
      C: project(path.join(parent, 'C')),
    }),
  );
  put.run(
    'app-server-project-id-by-legacy-project-id-by-host',
    JSON.stringify({ ['local:' + home]: { oldA: 'A' } }),
  );
  put.run('project-order', 'bad optional JSON');
  global.close();
  const both = readLayout(home);
  assert.deepEqual(parents(both), { root: null, oldA: 'root', B: 'root', C: 'root' });
  assert.deepEqual(both.find((r) => r.ids[0] === 'oldA').ids, ['oldA', 'A']);
  assert(!JSON.stringify(both).includes(home));
});

test('Mac compose targets stay bound to exact parent folders, including an auxiliary root and a single child', () => {
  const work = '/example/Workspace',
    targets = new Map();
  const rows = workspaceLayout(
    {
      top: project(work),
      team: project(work + '/Team'),
      multi: project(work + '/Team/Code', work, work + '/Shared'),
      a: project(work + '/Assets/A'),
      b: project(work + '/Assets/B'),
      single: project(work + '/Research/Tools/Sample'),
    },
    [],
    {},
    '/example',
    'darwin',
    { keepFolders: [work + '/Research'], auxiliaryRoots: [work, work + '/Shared'], targets },
  );
  assert.equal(targets.get('top'), work);
  assert.equal(targets.get(group(rows, 'Research')), work + '/Research');
  assert.equal(targets.get(group(rows, 'Assets')), work + '/Assets');
  assert(!targets.has('multi'));
  assert.equal(parents(rows).multi, 'team');
  assert.equal(parents(rows).single, group(rows, 'Research'));
  assert(rows.filter((r) => r.canCompose).every((r) => targets.has(r.ids[0])));
  assert(!JSON.stringify(rows).includes('/example'));
});

test('Mac folder handoff uses an exact directory argument without a shell or message', async (t) => {
  const home = fixture(t),
    dir = path.join(home, 'Icons & samples $(demo)');
  fs.mkdirSync(dir);
  const calls = [];
  const run = async (...a) => calls.push(a);
  const abort = new AbortController();
  assert(await composeInFolder(dir, abort.signal, run));
  assert.deepEqual(calls[0].slice(0, 2), ['/usr/bin/open', ['-b', 'com.openai.codex', dir]]);
  assert.equal(calls[0][2].shell, false);
  const file = path.join(home, 'file');
  fs.writeFileSync(file, '');
  for (const invalid of [
    file,
    './relative',
    path.parse(home).root,
    undefined,
    path.join(home, 'removed'),
  ]) {
    assert.equal(await composeInFolder(invalid, abort.signal, run), false);
  }
  if (process.platform !== 'win32') {
    const link = path.join(home, 'link');
    fs.symlinkSync(dir, link);
    assert.equal(await composeInFolder(link, abort.signal, run), false);
  }
  abort.abort();
  assert.equal(await composeInFolder(dir, abort.signal, run), false);
  assert.equal(calls.length, 1);
});

import { decorate } from '../src/library.js';
test('registered-only uses the actual root and ordinary nested projects, without placeholders', () => {
  const folders = {
    root: project('/a/Work'),
    media: project('/a/Work/Edit'),
    ref: project('/a/Work/Reference'),
    art: project('/a/Work/Edit/Art'),
    repo: project('/a/Work/Reference/Repo'),
    other: project('/a/Side'),
  };
  const rows = workspaceLayout(folders, [], {}, '/a', 'darwin', {
    registeredOnly: true,
    targets: new Map(),
  });
  assert.deepEqual(parents(rows), {
    root: null,
    media: 'root',
    ref: 'root',
    art: 'media',
    repo: 'ref',
    other: null,
  });
  assert(rows.every((r) => !r.title && !r.fallbackTitle && !r.canCompose));
});
test('filing respects native moves, archive, new assignments and unrecognized IDs', () => {
  const [dst, old, tid, next] = [1, 2, 3, 4].map((n) => '00000000-0000-4000-8000-00000000000' + n);
  const map = {
    version: 1,
    folders: [dst],
    aliases: { [old]: dst },
    chats: [
      { id: tid, title: 'Old', to: dst, from: old },
      { id: '../unsafe', to: dst, title: 'bad' },
    ],
  };
  const rows = () => [{ ids: [dst] }, { ids: [old] }];
  const meta = new Map([[tid, { name: 'Current', archived: 0 }]]);
  const show = decorate(rows(), map, meta, { [tid]: { projectId: old } });
  assert.equal(show[1].mergedInto, dst);
  assert.deepEqual(show[0].shortcuts, [{ id: tid, title: 'Current', from: old }]);
  assert(!decorate(rows(), map, meta, { [tid]: { projectId: dst } })[0].shortcuts);
  assert(!decorate(rows(), map, meta, { [next]: { projectId: old } })[1].mergedInto);
  assert(!decorate(rows(), map, new Map([[tid, { archived: 1 }]]))[0].shortcuts);
  assert(!decorate(rows(), map, new Map())[0].shortcuts);
});
