import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { hierarchy } from '../src/hierarchy.js';
import { activate, readLayout } from '../src/node.js';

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

test('RPC ignores caller-supplied paths and cleans up without creating databases', (t) => {
  const home = fixture(t);
  const old = process.env.CODEX_HOME;
  process.env.CODEX_HOME = home;
  let handler;
  try {
    const close = activate({
      rpc: {
        handle(name, cb) {
          assert.equal(name, 'layout');
          handler = cb;
          return () => {
            handler = null;
          };
        },
      },
    });
    assert.equal(handler({ path: 'ignored' }), null);
    assert.deepEqual(fs.readdirSync(home), []);
    close();
    assert.equal(handler, null);
  } finally {
    if (old === undefined) delete process.env.CODEX_HOME;
    else process.env.CODEX_HOME = old;
  }
});
