import type { NestExpressApplication } from '@nestjs/platform-express';
import { expect } from 'vitest';
import { MockSmsProvider } from '../../src/infrastructure/providers/mock.providers';
import { SMS_PROVIDER } from '../../src/infrastructure/providers/sms.provider';
import { TestClient } from './test-app';

const used = new Set<string>();

/**
 * Numéro congolais fictif (9 chiffres après +242), unique dans toute la série : les fichiers
 * partagent la même base, un compteur par fichier ferait donc des doublons. Hors numéros de démo.
 */
export const newPhone = (): string => {
  for (;;) {
    const phone = `06${String(1_000_000 + Math.floor(Math.random() * 9_000_000))}`;
    if (!used.has(phone)) {
      used.add(phone);
      return phone;
    }
  }
};

export function lastCode(app: NestExpressApplication, phone: string): string {
  const sms = app.get<MockSmsProvider>(SMS_PROVIDER);
  const message = [...sms.sent].reverse().find((m) => m.to === `+242${phone}`);
  const code = message?.body.match(/\b(\d{6})\b/)?.[1];
  if (!code) throw new Error(`Aucun SMS pour ${phone}`);
  return code;
}

export interface RegisteredUser {
  client: TestClient;
  phone: string;
  userId: string;
}

/** Crée un compte (patient ou aidant) par le vrai parcours : SMS simulé, inscription, cookies. */
export async function registerUser(
  app: NestExpressApplication,
  options: {
    role?: 'PATIENT' | 'CAREGIVER';
    notifications?: boolean;
    firstName?: string;
  } = {},
): Promise<RegisteredUser> {
  const phone = newPhone();
  const client = new TestClient(app);
  await client.post('/api/v1/auth/phone/request-code', { phone });
  const verified = await client.post('/api/v1/auth/phone/verify', {
    phone,
    code: lastCode(app, phone),
  });
  expect(verified.status).toBe(200);
  const res = await client.post('/api/v1/auth/register', {
    verificationToken: verified.body.verificationToken,
    firstName: options.firstName ?? 'Marie',
    roles: [options.role ?? 'PATIENT'],
    credential: { type: 'PASSWORD', value: 'Un-bon-mot-de-passe-9' },
    consents: {
      healthData: true,
      notifications: options.notifications ?? true,
      caregiverSharing: false,
    },
  });
  expect(res.status).toBe(201);
  return { client, phone, userId: res.body.user.id as string };
}
