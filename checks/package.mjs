// Export a clean, installable source package from one Git revision.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const ref = process.argv[2] || 'HEAD';
const commit = git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}');
const manifest = JSON.parse(git('show', commit + ':package.json'));
if (manifest.name !== 'ct-project-tree' || manifest.codexTweaks.apiVersion !== 3)
  throw Error('Unexpected package');
if (ref.startsWith('v') && ref !== 'v' + manifest.version)
  throw Error('Tag and package version differ');
const out = join(root, 'dist', 'release');
mkdirSync(out, { recursive: true });
const file = 'ct-project-tree.zip';
const archive = join(out, file);
git(
  'archive',
  '--format=zip',
  '--output=' + archive,
  commit,
  '--',
  'package.json',
  'src',
  'README.md',
  'LICENSE',
  'docs',
);
const hash = createHash('sha256').update(readFileSync(archive)).digest('hex');
writeFileSync(join(out, 'SHA256SUMS.txt'), hash + '  ' + file + '\n');
console.log(manifest.name, manifest.version, commit, hash);
