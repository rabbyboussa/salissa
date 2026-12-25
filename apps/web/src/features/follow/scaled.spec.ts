import { describe, expect, it } from 'vitest';
import { formatGlucose, formatScaled, parseGlucose, parseScaled } from './scaled';

describe('parseScaled', () => {
  it('lit virgule et point, sans flottant', () => {
    expect(parseScaled('36,8', 1)).toBe(368);
    expect(parseScaled('36.8', 1)).toBe(368);
    expect(parseScaled('37', 1)).toBe(370);
    expect(parseScaled('1,05', 2)).toBe(105);
    expect(parseScaled('0,07', 2)).toBe(7);
    expect(parseScaled(' 70 ', 0)).toBe(70);
  });
  it('refuse trop de décimales, le texte et le vide', () => {
    expect(parseScaled('36,85', 1)).toBeNull();
    expect(parseScaled('1,5', 0)).toBeNull();
    expect(parseScaled('abc', 1)).toBeNull();
    expect(parseScaled('', 1)).toBeNull();
    expect(parseScaled('-3', 0)).toBeNull();
    expect(parseScaled('1,2,3', 2)).toBeNull();
  });
  it('0,1 + 0,2 ne devient jamais 0,30000000000000004', () => {
    expect((parseScaled('0,1', 1) ?? 0) + (parseScaled('0,2', 1) ?? 0)).toBe(3);
  });
});

describe('formatScaled', () => {
  it('remet la virgule', () => {
    expect(formatScaled(368, 1)).toBe('36,8');
    expect(formatScaled(700, 1)).toBe('70,0');
    expect(formatScaled(105, 2)).toBe('1,05');
    expect(formatScaled(7, 2)).toBe('0,07');
    expect(formatScaled(42, 0)).toBe('42');
  });
});

describe('glycémie', () => {
  it('convertit g/L ↔ mg/dL exactement', () => {
    expect(parseGlucose('1,05', 'G_L')).toBe(105);
    expect(parseGlucose('105', 'MG_DL')).toBe(105);
    expect(parseGlucose('1,05', 'MG_DL')).toBeNull();
    expect(formatGlucose(105, 'G_L')).toBe('1,05 g/L');
    expect(formatGlucose(105, 'MG_DL')).toBe('105 mg/dL');
  });
});
