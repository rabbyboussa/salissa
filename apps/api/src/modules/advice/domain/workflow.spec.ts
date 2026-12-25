import { describe, expect, it } from 'vitest';
import { canTransition, missingFor, publishBlockedBySample, slugify } from './workflow';

const full = {
  title: 'Bien manger',
  summary: 'Résumé',
  paragraphs: ['Un paragraphe.'],
  reviewerName: 'Dr Exemple',
  reviewerTitle: 'Médecin',
  source: 'Guide officiel',
  reviewedOn: '2026-12-01',
  isSample: false,
};

describe('canTransition', () => {
  it('suit le circuit, sans raccourci', () => {
    expect(canTransition('DRAFT', 'IN_REVIEW')).toBe(true);
    expect(canTransition('IN_REVIEW', 'VALIDATED')).toBe(true);
    expect(canTransition('VALIDATED', 'PUBLISHED')).toBe(true);
    expect(canTransition('PUBLISHED', 'ARCHIVED')).toBe(true);
    expect(canTransition('DRAFT', 'PUBLISHED')).toBe(false);
    expect(canTransition('DRAFT', 'VALIDATED')).toBe(false);
    expect(canTransition('IN_REVIEW', 'PUBLISHED')).toBe(false);
    expect(canTransition('PUBLISHED', 'DRAFT')).toBe(false);
  });
});

describe('missingFor', () => {
  it('ne demande que le contenu pour la relecture', () => {
    expect(missingFor('IN_REVIEW', { ...full, reviewerName: null, source: null })).toEqual([]);
    expect(missingFor('IN_REVIEW', { ...full, paragraphs: [] })).toEqual(['paragraphs']);
  });
  it('exige professionnel, source et date de révision pour valider', () => {
    expect(
      missingFor('VALIDATED', {
        ...full,
        reviewerName: null,
        reviewerTitle: ' ',
        source: null,
        reviewedOn: null,
      }),
    ).toEqual(['reviewerName', 'reviewerTitle', 'source', 'reviewedOn']);
    expect(missingFor('PUBLISHED', full)).toEqual([]);
  });
});

describe('publishBlockedBySample', () => {
  it('bloque un contenu d’exemple en production seulement', () => {
    expect(publishBlockedBySample({ isSample: true }, true)).toBe(true);
    expect(publishBlockedBySample({ isSample: true }, false)).toBe(false);
    expect(publishBlockedBySample({ isSample: false }, true)).toBe(false);
  });
});

describe('slugify', () => {
  it('enlève les accents et les signes', () => {
    expect(slugify('Bien manger : les bases !')).toBe('bien-manger-les-bases');
    expect(slugify('Été à la plage')).toBe('ete-a-la-plage');
  });
  it('ne rend jamais une adresse vide', () => {
    expect(slugify('???')).toBe('fiche');
  });
});
