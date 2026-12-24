export const RENEWAL_ALERT_DAYS = 7;

/** Jours de traitement restants d'après le stock déclaré. Nul si on ne peut pas estimer. */
export function estimateDaysLeft(
  stockQuantity: number | null,
  quantityPerIntake: number,
  dosesPerDay: number | null,
): number | null {
  if (stockQuantity === null || dosesPerDay === null || dosesPerDay <= 0) return null;
  const perDay = quantityPerIntake * dosesPerDay;
  return perDay > 0 ? Math.floor(stockQuantity / perDay) : null;
}

export function needsRenewal(daysLeft: number | null): boolean {
  return daysLeft !== null && daysLeft <= RENEWAL_ALERT_DAYS;
}
