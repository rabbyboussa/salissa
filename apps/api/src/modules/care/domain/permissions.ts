/** Les six droits que le patient accorde, un par un. Seuls les trois premiers sont utilisés dès cette phase. */
export const CARE_PERMISSIONS = [
  'VIEW_INTAKES',
  'RECEIVE_ALERTS',
  'VIEW_MEASURES',
  'VIEW_APPOINTMENTS',
  'MANAGE_TREATMENTS',
  'PAY',
] as const;
export type CarePermissionName = (typeof CARE_PERMISSIONS)[number];

/** Normalise une liste de droits : sans doublon, dans l'ordre canonique. */
export function normalizePermissions(input: readonly CarePermissionName[]): CarePermissionName[] {
  const wanted = new Set(input);
  return CARE_PERMISSIONS.filter((permission) => wanted.has(permission));
}

/** Droits nécessaires pour recevoir une alerte de prise non confirmée : savoir de quoi il s'agit et être prévenu. */
export function canReceiveIntakeAlert(granted: ReadonlySet<CarePermissionName>): boolean {
  return granted.has('RECEIVE_ALERTS') && granted.has('VIEW_INTAKES');
}

/** Pour une demande d'aide, être prévenu suffit : la demande vient du patient lui-même. */
export function canReceiveHelpAlert(granted: ReadonlySet<CarePermissionName>): boolean {
  return granted.has('RECEIVE_ALERTS');
}
