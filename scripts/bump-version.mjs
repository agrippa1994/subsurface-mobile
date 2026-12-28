// AI-generated (Claude)
// Raises the version of the app, in package.json and app.config.ts alike.
//
//   node scripts/bump-version.mjs          show the version and what each bump makes of it
//   node scripts/bump-version.mjs patch    or minor, or major
//
// Android's versionCode goes up every time: a phone refuses to install a lower one over a
// higher one. iOS compares the version first, so its buildNumber can stay.
//
// Releases are also built from other worktrees and branches, so those are read too: the new
// versionCode is above all of them, and `elsewhere` shows the highest version they have.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const PACKAGE = join(ROOT, 'package.json');
const CONFIG = join(ROOT, 'app.config.ts');
const VERSION = /^( {2}version: ')(\d+\.\d+\.\d+)(',)$/m;
const CODE = /^( {4}versionCode: )(\d+)(,)$/m;

const git = (...args) =>
  execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

function compare(a, b) {
  const [x, y] = [a, b].map((version) => version.split('.').map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

/** The configs of all worktrees (uncommitted bumps included) and all branches. */
function* otherConfigs() {
  for (const [, path] of git('worktree', 'list', '--porcelain').matchAll(/^worktree (.+)$/gm)) {
    const file = join(path, 'app.config.ts');
    if (existsSync(file)) yield [path, readFileSync(file, 'utf8')];
  }
  const refs = git('for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes');
  for (const ref of refs.split('\n').filter(Boolean)) {
    try {
      yield [ref, git('show', `${ref}:app.config.ts`)];
    } catch {
      // A branch from before app.config.ts.
    }
  }
}

const packageText = readFileSync(PACKAGE, 'utf8');
const configText = readFileSync(CONFIG, 'utf8');
const current = JSON.parse(packageText).version;
const configured = VERSION.exec(configText)?.[2];
const code = Number(CODE.exec(configText)?.[2]);
if (configured !== current || !code) {
  throw new Error(
    `package.json has ${current}, app.config.ts ${configured} (${code}): fix that first`,
  );
}

const elsewhere = { version: current, where: 'here' };
let highestCode = code;
for (const [where, text] of otherConfigs()) {
  const version = VERSION.exec(text)?.[2];
  if (version && compare(version, elsewhere.version) > 0)
    Object.assign(elsewhere, { version, where });
  highestCode = Math.max(highestCode, Number(CODE.exec(text)?.[2] ?? 0));
}

const [major, minor, patch] = current.split('.').map(Number);
const next = {
  patch: `${major}.${minor}.${patch + 1}`,
  minor: `${major}.${minor + 1}.0`,
  major: `${major + 1}.0.0`,
};
const nextCode = highestCode + 1;

const [bump] = process.argv.slice(2);
if (bump === undefined) {
  console.log(
    JSON.stringify(
      { current, versionCode: code, ...next, nextVersionCode: nextCode, elsewhere },
      null,
      2,
    ),
  );
} else if (!Object.hasOwn(next, bump)) {
  throw new Error(`Unknown bump "${bump}": patch, minor or major`);
} else {
  writeFileSync(
    PACKAGE,
    packageText.replace(`"version": "${current}"`, `"version": "${next[bump]}"`),
  );
  writeFileSync(
    CONFIG,
    configText
      .replace(VERSION, (_, before, _old, after) => before + next[bump] + after)
      .replace(CODE, (_, before, _old, after) => before + nextCode + after),
  );
  console.log(`${current} (${code}) -> ${next[bump]} (${nextCode})`);
}
