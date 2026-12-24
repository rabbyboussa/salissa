// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from './contrast';

const css = readFileSync(new URL('../../styles/tokens.css', import.meta.url), 'utf8');

function readTheme(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  const block = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  return Object.fromEntries(
    [...block.matchAll(/--c-([a-z-]+):\s*(#[0-9a-f]{6});/g)].map((match) => [match[1], match[2]]),
  ) as Record<string, string>;
}

const themes = {
  clair: readTheme(":root[data-theme='light']"),
  sombre: readTheme(":root[data-theme='dark']"),
};

/** [texte ou élément, fond, rapport minimal, description] */
const pairs: Array<[string, string, number, string]> = [
  ['ink', 'paper', 7, 'texte principal sur le fond'],
  ['ink', 'surface', 7, 'texte principal sur une carte'],
  ['muted', 'paper', 7, 'texte secondaire sur le fond'],
  ['muted', 'surface', 4.5, 'texte secondaire sur une carte'],
  ['primary', 'paper', 4.5, 'texte et liens de couleur principale'],
  ['primary', 'surface', 4.5, 'texte de couleur principale sur une carte'],
  ['on-primary', 'primary', 7, 'texte du bouton principal'],
  ['accent', 'paper', 4.5, 'texte d’accent'],
  ['danger', 'paper', 4.5, 'texte d’erreur sur le fond'],
  ['danger', 'danger-bg', 4.5, 'texte d’erreur sur son bandeau'],
  ['success', 'success-bg', 4.5, 'texte de succès sur son bandeau'],
  ['warn', 'warn-bg', 4.5, 'texte d’avertissement sur son bandeau'],
  ['ink', 'info-bg', 7, 'texte sur bandeau d’information'],
  ['ink', 'danger-bg', 7, 'texte sur bandeau d’erreur'],
  ['ink', 'success-bg', 7, 'texte sur bandeau de succès'],
  ['ink', 'warn-bg', 7, 'texte sur bandeau d’avertissement'],
  ['border', 'paper', 3, 'bordure de champ sur le fond'],
  ['border', 'surface', 3, 'bordure de champ sur une carte'],
  ['focus', 'paper', 3, 'anneau de focus sur le fond'],
  ['focus', 'surface', 3, 'anneau de focus sur une carte'],
];

describe.each(Object.entries(themes))('contrastes du thème %s', (_name, theme) => {
  it.each(pairs)('%s sur %s ≥ %s:1 (%s)', (foreground, background, minimum) => {
    const fg = theme[foreground];
    const bg = theme[background];
    expect(fg, `couleur ${foreground} manquante`).toBeDefined();
    expect(bg, `couleur ${background} manquante`).toBeDefined();
    expect(contrastRatio(fg!, bg!)).toBeGreaterThanOrEqual(minimum);
  });
});
