/**
 * Circuit de publication d'une fiche de conseils :
 * BROUILLON → EN RELECTURE → VALIDÉ → PUBLIÉ → ARCHIVÉ.
 * Aucune fiche n'est validée ni publiée sans professionnel identifié, source et date de révision.
 */
export const ADVICE_STATUSES = [
  'DRAFT',
  'IN_REVIEW',
  'VALIDATED',
  'PUBLISHED',
  'ARCHIVED',
] as const;
export type AdviceStatusName = (typeof ADVICE_STATUSES)[number];

export const ADVICE_CATEGORIES = ['FOOD', 'ACTIVITY', 'CARE', 'WARNING_SIGNS'] as const;
export type AdviceCategoryName = (typeof ADVICE_CATEGORIES)[number];

const NEXT: Record<AdviceStatusName, readonly AdviceStatusName[]> = {
  DRAFT: ['IN_REVIEW'],
  IN_REVIEW: ['DRAFT', 'VALIDATED'],
  VALIDATED: ['PUBLISHED', 'DRAFT'],
  PUBLISHED: ['ARCHIVED'],
  ARCHIVED: ['DRAFT'],
};

export function canTransition(from: AdviceStatusName, to: AdviceStatusName): boolean {
  return NEXT[from].includes(to);
}

export interface Reviewable {
  title: string;
  summary: string;
  paragraphs: readonly string[];
  reviewerName: string | null;
  reviewerTitle: string | null;
  source: string | null;
  reviewedOn: Date | string | null;
  isSample: boolean;
}

/** Ce qui manque avant de passer à l'état demandé (liste de codes stables ; vide = rien ne manque). */
export function missingFor(to: AdviceStatusName, article: Reviewable): string[] {
  const missing: string[] = [];
  const filled = (value: string | null) => value !== null && value.trim() !== '';
  if (to === 'IN_REVIEW' || to === 'VALIDATED' || to === 'PUBLISHED') {
    if (!filled(article.title)) missing.push('title');
    if (!filled(article.summary)) missing.push('summary');
    if (article.paragraphs.length === 0 || article.paragraphs.some((p) => p.trim() === '')) {
      missing.push('paragraphs');
    }
  }
  if (to === 'VALIDATED' || to === 'PUBLISHED') {
    if (!filled(article.reviewerName)) missing.push('reviewerName');
    if (!filled(article.reviewerTitle)) missing.push('reviewerTitle');
    if (!filled(article.source)) missing.push('source');
    if (article.reviewedOn === null) missing.push('reviewedOn');
  }
  return missing;
}

/** Un contenu d'exemple n'est jamais publiable en production. */
export function publishBlockedBySample(
  article: { isSample: boolean },
  production: boolean,
): boolean {
  return production && article.isSample;
}

/** Identifiant lisible dans l'adresse : sans accents, en minuscules, séparé par des tirets. */
export function slugify(title: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70)
    .replace(/-+$/g, '');
  return slug === '' ? 'fiche' : slug;
}
