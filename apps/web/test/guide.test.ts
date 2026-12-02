import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('..', import.meta.url);

// These pages are served at addresses with no closing slash, where a relative address points elsewhere.
for (const page of ['guide', 'privacy', 'terms']) {
  test(`the ${page} page asks for its script and styles by full address`, () => {
    const html = readFileSync(new URL(`${page}/index.html`, root), 'utf8');
    const assets = (pattern: RegExp) => [...html.matchAll(pattern)].map((match) => match[1] as string);
    const styles = assets(/<link rel="stylesheet" href="([^"]+)"/g);
    const scripts = assets(/<script[^>]* src="([^"]+)"/g);
    assert.ok(styles.length >= 2, 'the styles must not depend on the script loading');
    assert.ok(scripts.length >= 1);
    for (const path of [...styles, ...scripts]) {
      assert.match(path, /^\//, `${path} is relative`);
      assert.ok(existsSync(new URL(`.${path}`, root)), `${path} does not exist`);
    }
  });
}
