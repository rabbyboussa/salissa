export type CredentialProblem =
  | 'pin_format'
  | 'pin_too_simple'
  | 'password_too_short'
  | 'password_too_common'
  | 'password_all_digits';

const COMMON_PASSWORDS = new Set([
  'password',
  'motdepasse',
  'azerty123',
  'azertyuiop',
  'qwerty123',
  '12345678',
  '123456789',
  '1234567890',
  'salissa123',
  'abcd1234',
  'iloveyou',
  'bonjour123',
  'congo242',
  'brazzaville',
]);

/** PIN : exactement 6 chiffres, ni suite évidente, ni chiffres répétés, ni motif répété. */
export function checkPin(pin: string): CredentialProblem | null {
  if (!/^\d{6}$/.test(pin)) return 'pin_format';
  const digits = [...pin].map(Number);
  if (digits.every((d) => d === digits[0])) return 'pin_too_simple';
  const steps = digits.slice(1).map((d, i) => d - digits[i]!);
  if (steps.every((s) => s === 1) || steps.every((s) => s === -1)) return 'pin_too_simple';
  if (
    pin.slice(0, 3) === pin.slice(3) ||
    (pin.slice(0, 2) === pin.slice(2, 4) && pin.slice(2, 4) === pin.slice(4))
  ) {
    return 'pin_too_simple';
  }
  if (['123123', '121212', '112233', '654321', '123321'].includes(pin)) return 'pin_too_simple';
  return null;
}

/** Mot de passe : au moins 8 caractères, pas uniquement des chiffres, pas un mot de passe courant. */
export function checkPassword(password: string): CredentialProblem | null {
  if (password.length < 8) return 'password_too_short';
  if (/^\d+$/.test(password)) return 'password_all_digits';
  if (COMMON_PASSWORDS.has(password.toLowerCase())) return 'password_too_common';
  return null;
}
