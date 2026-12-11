import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const API = 'https://office.example.test';
/** Words that are only on the dev page and the test bench, and the addresses only they call. */
const DEV_ONLY = [
  'Pick a made-up person',
  '/dev/people',
  '/dev/pass',
  // the test bench
  'Test bench',
  'Put everything back',
  '/bench',
];
const made: string[] = [];

const filesUnder = (folder: string): string[] =>
  readdirSync(folder).flatMap((name) => {
    const full = path.join(folder, name);
    return statSync(full).isDirectory() ? filesUnder(full) : [full];
  });

/**
 * Builds the web app as `npm run build` does, on a machine whose environment holds only what is
 * given here. The test runner's own settings (NODE_ENV=test and the like) are taken out first.
 */
function build(given: Record<string, string>) {
  const out = mkdtempSync(path.join(tmpdir(), 'office-ui-build-'));
  made.push(out);
  const machine = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !/^(NODE_ENV|VITE|MODE|DEV|PROD|SSR|TEST|BASE_URL)/.test(name),
    ),
  );
  const run = spawnSync(
    process.execPath,
    [path.join(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', out, '--emptyOutDir'],
    { cwd: root, encoding: 'utf8', env: { ...machine, ...given } },
  );
  const shipped =
    run.status === 0
      ? filesUnder(out)
          .map((file) => readFileSync(file, 'utf8'))
          .join('\n')
      : '';

  return {
    page: run.status === 0 ? readFileSync(path.join(out, 'index.html'), 'utf8') : '',
    status: run.status,
    said: `${run.stdout}${run.stderr}`,
    devOnlyFound: DEV_ONLY.filter((words) => shipped.includes(words)),
    has: (words: string) => shipped.includes(words),
  };
}

afterAll(() => {
  for (const folder of made) rmSync(folder, { recursive: true, force: true });
});

describe('what ships', { timeout: 120_000 }, () => {
  it('a build holds the app and the API address it was given, and nothing of the dev page', () => {
    const built = build({ VITE_API_URL: API });

    expect(built.status, built.said).toBe(0);
    expect(built.has('No email address on your record? Ask the admin to reset your login.')).toBe(
      true,
    );
    expect(built.has(API)).toBe(true);
    expect(built.devOnlyFound).toEqual([]);
  });

  it.each(['development', 'test'])(
    'a build made on a machine where NODE_ENV is "%s" still holds nothing of the dev page',
    (nodeEnv) => {
      const built = build({ VITE_API_URL: API, NODE_ENV: nodeEnv });

      expect(built.status, built.said).toBe(0);
      expect(built.has(API)).toBe(true);
      expect(built.devOnlyFound).toEqual([]);
    },
  );

  it('the page has no script of its own inline, so the browser may refuse any script not ours (Batch 21)', () => {
    const built = build({ VITE_API_URL: API });
    expect(built.status, built.said).toBe(0);
    expect(built.page).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
    expect(built.page).toContain('<script src="/theme-first.js"></script>');
    // Light only since 6 December: the file clears an old night choice and sets light.
    expect(built.has("dataset.theme = 'light'")).toBe(true);
  });

  it('a build with no API address is refused, and says what is missing', () => {
    // An empty value here also overrules an address in a .env file on the laptop.
    const built = build({ VITE_API_URL: '' });

    expect(built.status).not.toBe(0);
    expect(built.said).toContain('VITE_API_URL is missing. A build needs the address of the API.');
  });
});
