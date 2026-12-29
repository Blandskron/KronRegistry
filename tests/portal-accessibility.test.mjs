import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

test('Web Catalog Explorer HTML satisfies WCAG structural accessibility and progressive fallback invariants', async () => {
  const html = await fs.readFile(path.join(repoRoot, 'index.html'), 'utf8');

  // Document language, viewport, landmarks, single H1, skip link
  assert.match(html, /<html\s+lang="en">/i);
  assert.match(html, /<meta\s+name="viewport"\s+content="width=device-width,\s*initial-scale=1">/i);
  assert.match(html, /class="skip-link"\s+href="#main-content"/);
  assert.match(html, /<header\b/);
  assert.match(html, /<nav\b[^>]*aria-label=/);
  assert.match(html, /<main\s+id="main-content"/);
  assert.match(html, /<footer\b/);
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1, 'Expected exactly one <h1> landmark');

  // Accessible tabs, live region, dialog inspector, noscript fallback
  assert.match(html, /role="tablist"/);
  assert.match(html, /role="tab"[^>]*aria-selected="true"/);
  assert.match(html, /role="tabpanel"/);
  assert.match(html, /aria-live="polite"/);
  assert.match(html, /<dialog\s+id="detail-dialog"[^>]*aria-labelledby="dialog-title"/);
  assert.match(html, /<noscript>/);

  // Every form input/select id must have a matching <label for="...">
  const controlIds = [...html.matchAll(/<(?:input|select)\b[^>]*\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(controlIds.length >= 10, `Expected expanded Web Explorer v2 filter controls, got ${controlIds.length}`);
  for (const id of controlIds) {
    assert.ok(
      new RegExp(`<label\\b[^>]*\\bfor="${id}"`).test(html),
      `Form control #${id} is missing an explicit <label for="${id}">`,
    );
  }

  // Zero external third-party scripts, fonts, or CDNs (strict CSP 'self')
  assert.equal(/https?:\/\//i.test(html), false, 'index.html must not depend on external HTTP/HTTPS assets');
});

test('Web Catalog Explorer CSS and JS enforce reduced motion, focus visibility, dark mode, lazy loading, playground, and XSS safety', async () => {
  const [css, js] = await Promise.all([
    fs.readFile(path.join(repoRoot, 'portal', 'styles.css'), 'utf8'),
    fs.readFile(path.join(repoRoot, 'portal', 'app.js'), 'utf8'),
  ]);

  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-color-scheme:\s*dark/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.equal(/https?:\/\//i.test(css), false, 'styles.css must not load external CDNs or fonts');

  // Zero dangerous DOM sinks in client JS
  assert.equal(/\.innerHTML\b|\.outerHTML\b|insertAdjacentHTML|document\.write|\beval\s*\(/.test(js), false);
  // Keyboard arrow navigation for ARIA tabs & focus restoration on dialog close
  assert.match(js, /ArrowRight/);
  assert.match(js, /ArrowLeft/);
  assert.match(js, /lastFocusedTrigger/);
  // Web Explorer v2 lazy-loaded tabs + interactive Blueprint Playground & Lockfile download
  assert.match(js, /ensureCompatibilityLoaded/);
  assert.match(js, /ensureGraphLoaded/);
  assert.match(js, /kronregistry-lock\.json/);
  assert.match(js, /Interactive Slot Substitution Playground/);
});
