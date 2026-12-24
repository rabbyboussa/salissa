import { describe, expect, it } from 'vitest';
import { zodSchema } from '@/shared/forms/zod-schema';
import { safeRedirect } from './use-auth-flow';
import { consentSchema, phoneSchema, secretSchema } from './schemas';

const t = (key: string) => key;

describe('schémas de saisie', () => {
  it('accepte un numéro avec espaces et refuse un numéro incomplet', async () => {
    const schema = zodSchema(phoneSchema(t));
    expect((await schema.parse({ phone: '06 123 45 67' })).errors).toEqual([]);
    expect((await schema.parse({ phone: '12' })).errors[0]?.path).toBe('phone');
    expect((await schema.parse({ phone: 'abc' })).errors).not.toEqual([]);
  });

  it('exige 6 chiffres pour un PIN et deux saisies identiques', async () => {
    const schema = zodSchema(secretSchema(t, 'PIN'));
    expect((await schema.parse({ value: '482915', confirm: '482915' })).errors).toEqual([]);
    const short = await schema.parse({ value: '4829', confirm: '4829' });
    expect(short.errors[0]?.errors).toEqual(['validation.pinFormat']);
    const other = await schema.parse({ value: '482915', confirm: '482916' });
    expect(other.errors[0]).toMatchObject({ path: 'confirm' });
  });

  it('exige 8 caractères pour un mot de passe', async () => {
    const schema = zodSchema(secretSchema(t, 'PASSWORD'));
    expect((await schema.parse({ value: 'court', confirm: 'court' })).errors[0]?.path).toBe(
      'value',
    );
    expect(
      (await schema.parse({ value: 'longuemotdepasse', confirm: 'longuemotdepasse' })).errors,
    ).toEqual([]);
  });

  it('refuse l’inscription sans accord sur les données de santé', async () => {
    const schema = zodSchema(consentSchema(t));
    const refused = await schema.parse({
      healthData: false,
      notifications: true,
      caregiverSharing: false,
    });
    expect(refused.errors[0]).toMatchObject({ path: 'healthData' });
    const accepted = await schema.parse({
      healthData: true,
      notifications: false,
      caregiverSharing: false,
    });
    expect(accepted.errors).toEqual([]);
  });
});

describe('redirection après connexion', () => {
  it('n’accepte que des chemins internes', () => {
    expect(safeRedirect('/compte')).toBe('/compte');
    expect(safeRedirect('//evil.example')).toBeNull();
    expect(safeRedirect('https://evil.example')).toBeNull();
    expect(safeRedirect('/\\evil.example')).toBeNull();
    expect(safeRedirect(undefined)).toBeNull();
  });
});
