import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import fr from './fr';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(vue|ts)$/.test(name) && !/\.spec\.ts$/.test(name) ? [path] : [];
  });
}

function has(key: string): boolean {
  let node: unknown = fr;
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null || !(part in node)) return false;
    node = (node as Record<string, unknown>)[part];
  }
  return true;
}

describe('clés de traduction', () => {
  it('toute clé littérale utilisée existe dans fr.ts', () => {
    const missing: string[] = [];
    for (const file of files(join(__dirname, '..'))) {
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'/g)) {
        const key = match[1] ?? '';
        if (key.includes('.') && !has(key)) missing.push(`${file.split('src')[1]} → ${key}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
