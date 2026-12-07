import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CLIENT_DIR = join(REPO_ROOT, 'src', 'client');
const ICONS_FILE = join(REPO_ROOT, 'scripts', 'material-symbols-icons.txt');

/** Extract every Material Symbol name rendered in the client code: bare JSX
 * text children of `.material-symbols-outlined` spans and string literals
 * in ternaries inside those spans (e.g. `{type === 'INCOME' ? 'payments'
 * : 'category'}`). */
function extractUsedIcons(): Set<string> {
  const used = new Set<string>();

  function walk(dir: string): void {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(path);
        continue;
      }
      if (!entry.name.endsWith('.tsx')) continue;
      const text = readFileSync(path, 'utf-8');
      for (const match of text.matchAll(/material-symbols-outlined[^>]*>(.*?)<\/span>/gs)) {
        const inner = match[1] ?? '';
        for (const word of inner.matchAll(/'([a-z][a-z_]*)'|"([a-z][a-z_]*)"/g)) {
          used.add(word[1] ?? word[2] ?? '');
        }
        const bare = inner.replace(/\{[^}]*\}/g, ' ');
        for (const word of bare.matchAll(/\b([a-z][a-z_]*)\b/g)) {
          used.add(word[1] ?? '');
        }
      }
    }
  }

  walk(CLIENT_DIR);
  used.delete('');
  // Portuguese words and JS identifiers that the loose JSX-text scan picks
  // up are not icon names; only names present in the font's own list count.
  return used;
}

describe('Material Symbols: every icon used in the UI is in the subset', () => {
  it('scripts/material-symbols-icons.txt covers all icons rendered in src/client', () => {
    const listed = new Set(
      readFileSync(ICONS_FILE, 'utf-8')
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith('#')),
    );
    const used = extractUsedIcons();
    const missing = [...used].filter((name) => !listed.has(name));
    // The loose extractor also catches non-icon words; restrict the
    // failure to names that look like icon names (snake_case or known
    // single-word icons) to avoid false positives from Portuguese labels.
    const iconLike = missing.filter(
      (name) => name.includes('_') || listed.has(name) || KNOWN_SINGLE_WORD_ICONS.has(name),
    );
    expect(iconLike).toEqual([]);
  });

  it('the icon list has no duplicates and is sorted', () => {
    const lines = readFileSync(ICONS_FILE, 'utf-8')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'));
    expect(new Set(lines).size).toBe(lines.length);
    expect([...lines].sort()).toEqual(lines);
  });
});

/** Single-word icons used in the app (the loose extractor cannot tell them
 * apart from ordinary words, so they are allow-listed here explicitly). */
const KNOWN_SINGLE_WORD_ICONS = new Set([
  'alarm',
  'badge',
  'category',
  'check',
  'close',
  'delete',
  'download',
  'edit',
  'insights',
  'key',
  'payments',
  'pending',
  'schedule',
  'search',
  'sync',
  'visibility',
  'warning',
]);
