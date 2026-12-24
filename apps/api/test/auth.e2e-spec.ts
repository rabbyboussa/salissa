import type { NestExpressApplication } from '@nestjs/platform-express';
import { Secret, TOTP } from 'otpauth';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HashingService } from '../src/common/security/hashing.service';
import { UsersService } from '../src/modules/users/users.service';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';
import { MockSmsProvider } from '../src/infrastructure/providers/mock.providers';
import { SMS_PROVIDER } from '../src/infrastructure/providers/sms.provider';
import { startTestApp, type TestApp, TestClient } from './support/test-app';

let testApp: TestApp;
let app: NestExpressApplication;
let phoneCounter = 0;

/** Numéro congolais fictif, unique par appel (9 chiffres après +242). */
const newPhone = () => `06${String(1_000_000 + ++phoneCounter * 7919).padStart(7, '0')}`;
const e164 = (local: string) => `+242${local}`;

beforeAll(async () => {
  testApp = await startTestApp();
  app = testApp.app;
});
afterAll(async () => {
  await testApp.close();
});

function lastCode(phone: string): string {
  const sms = app.get<MockSmsProvider>(SMS_PROVIDER);
  const message = [...sms.sent].reverse().find((m) => m.to === e164(phone));
  const code = message?.body.match(/\b(\d{6})\b/)?.[1];
  if (!code) throw new Error(`Aucun SMS pour ${phone}`);
  return code;
}

async function verifiedToken(client: TestClient, phone: string): Promise<string> {
  await client
    .post('/api/v1/auth/phone/request-code', { phone })
    .then((r) => expect(r.status).toBe(202));
  const res = await client.post('/api/v1/auth/phone/verify', { phone, code: lastCode(phone) });
  expect(res.status).toBe(200);
  return res.body.verificationToken as string;
}

const consents = { healthData: true, notifications: true, caregiverSharing: false };

async function registerPatient(
  phone = newPhone(),
  credential: { type: 'PASSWORD' | 'PIN'; value: string } = {
    type: 'PASSWORD',
    value: 'Un-bon-mot-de-passe-9',
  },
) {
  const client = new TestClient(app);
  const verificationToken = await verifiedToken(client, phone);
  const res = await client.post('/api/v1/auth/register', {
    verificationToken,
    firstName: 'Marie',
    roles: ['PATIENT'],
    credential,
    consents,
  });
  return { client, phone, res, credential };
}

describe('inscription', () => {
  it('crée un compte patient : cookies HttpOnly, aucun jeton dans le corps', async () => {
    const { client, res } = await registerPatient();
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      status: 'ok',
      user: { firstName: 'Marie', roles: ['PATIENT'] },
    });
    expect(JSON.stringify(res.body)).not.toMatch(/token|hash|salissa_/i);

    const setCookies = (res.headers['set-cookie'] as unknown as string[]).join('\n');
    expect(setCookies).toMatch(/salissa_at=[^;]+;.*HttpOnly/);
    expect(setCookies).toMatch(
      /salissa_rt=[^;]+;.*Path=\/api\/v1\/auth;.*HttpOnly;.*SameSite=Strict/,
    );
    expect(setCookies).toMatch(/salissa_dev=[^;]+;.*HttpOnly/);

    const me = await client.get('/api/v1/me');
    expect(me.status).toBe(200);
    expect(me.body.user.phoneMasked).toMatch(/^\+242•••\d\d$/);
  });

  it('exige le consentement aux données de santé', async () => {
    const client = new TestClient(app);
    const phone = newPhone();
    const verificationToken = await verifiedToken(client, phone);
    const res = await client.post('/api/v1/auth/register', {
      verificationToken,
      firstName: 'Paul',
      roles: ['PATIENT'],
      credential: { type: 'PASSWORD', value: 'Un-bon-mot-de-passe-9' },
      consents: { healthData: false },
    });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('health_consent_required');
  });

  it('refuse un PIN ou un mot de passe trop simple', async () => {
    for (const [type, value, code] of [
      ['PIN', '123456', 'pin_too_simple'],
      ['PIN', '111111', 'pin_too_simple'],
      ['PIN', '12ab56', 'pin_format'],
      ['PASSWORD', 'court', 'password_too_short'],
      ['PASSWORD', '12345678', 'password_all_digits'],
    ] as const) {
      const client = new TestClient(app);
      const verificationToken = await verifiedToken(client, newPhone());
      const res = await client.post('/api/v1/auth/register', {
        verificationToken,
        firstName: 'Paul',
        roles: ['PATIENT'],
        credential: { type, value },
        consents,
      });
      expect(res.status, `${type} ${value}`).toBe(422);
      expect(res.body.code).toBe(code);
    }
  });

  it('le jeton de vérification ne sert qu’une fois', async () => {
    const client = new TestClient(app);
    const verificationToken = await verifiedToken(client, newPhone());
    const body = {
      verificationToken,
      firstName: 'Paul',
      roles: ['PATIENT'],
      credential: { type: 'PASSWORD', value: 'Un-bon-mot-de-passe-9' },
      consents,
    };
    expect((await client.post('/api/v1/auth/register', body)).status).toBe(201);
    const second = await new TestClient(app).post('/api/v1/auth/register', body);
    expect(second.status).toBe(401);
    expect(second.body.code).toBe('invalid_token');
  });

  it('stocke le numéro chiffré, jamais en clair, et un index aveugle', async () => {
    const { phone } = await registerPatient();
    const prisma = app.get(PrismaService);
    const rows = await prisma.$queryRaw<Array<{ phone_encrypted: string; phone_hash: string }>>`
      SELECT phone_encrypted, phone_hash FROM users ORDER BY created_at DESC LIMIT 1`;
    const row = rows[0]!;
    expect(row.phone_encrypted).not.toContain(phone.slice(2));
    expect(row.phone_encrypted.split('.')).toHaveLength(4);
    expect(row.phone_hash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('codes SMS et énumération', () => {
  it('répond pareil pour un numéro inscrit et pour un numéro inconnu', async () => {
    const { phone: known } = await registerPatient();
    const client = new TestClient(app);
    const a = await client.post('/api/v1/auth/phone/request-code', { phone: known });
    const b = await client.post('/api/v1/auth/phone/request-code', { phone: newPhone() });
    expect(a.status).toBe(202);
    expect(b.status).toBe(202);
    expect(a.body).toEqual(b.body);

    const wrongA = await client.post('/api/v1/auth/phone/verify', { phone: known, code: '000000' });
    const wrongB = await client.post('/api/v1/auth/phone/verify', {
      phone: newPhone(),
      code: '000000',
    });
    expect(wrongA.status).toBe(400);
    expect({ ...wrongA.body, requestId: 0, instance: 0 }).toEqual({
      ...wrongB.body,
      requestId: 0,
      instance: 0,
    });
  });

  it('limite le nombre de codes par numéro', async () => {
    const client = new TestClient(app);
    const phone = newPhone();
    for (let i = 0; i < 3; i++) {
      expect((await client.post('/api/v1/auth/phone/request-code', { phone })).status).toBe(202);
    }
    const res = await client.post('/api/v1/auth/phone/request-code', { phone });
    expect(res.status).toBe(429);
    expect(res.body.code).toBe('too_many_codes');
    expect(res.headers['retry-after']).toBeDefined();
  });

  it('bloque un code après trop d’essais, même avec le bon code ensuite', async () => {
    const client = new TestClient(app);
    const phone = newPhone();
    await client.post('/api/v1/auth/phone/request-code', { phone });
    const good = lastCode(phone);
    const wrong = good === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i++) {
      expect((await client.post('/api/v1/auth/phone/verify', { phone, code: wrong })).status).toBe(
        400,
      );
    }
    const res = await client.post('/api/v1/auth/phone/verify', { phone, code: good });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('invalid_code');
  });

  it('ne dit jamais « code » ou numéro complet dans un SMS de santé : texte neutre', async () => {
    const phone = newPhone();
    await new TestClient(app).post('/api/v1/auth/phone/request-code', { phone });
    const sms = app.get<MockSmsProvider>(SMS_PROVIDER);
    const message = [...sms.sent].reverse().find((m) => m.to === e164(phone))!;
    expect(message.body).toMatch(/^Votre code Salissa : \d{6}\./);
    expect(message.body).not.toMatch(/médicament|traitement|maladie|diab|santé/i);
  });
});

describe('CSRF', () => {
  it('refuse une requête sans jeton CSRF', async () => {
    const res = await new TestClient(app).post(
      '/api/v1/auth/phone/request-code',
      { phone: newPhone() },
      { csrf: false },
    );
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('csrf_invalid');
  });

  it('refuse une origine étrangère même avec un jeton valide', async () => {
    const res = await new TestClient(app).post(
      '/api/v1/auth/phone/request-code',
      { phone: newPhone() },
      { origin: 'https://evil.example' },
    );
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('csrf_invalid');
  });
});

describe('connexion', () => {
  it('connecte avec le mot de passe, et répond pareil pour un mauvais mot de passe et un compte inconnu', async () => {
    const { phone, credential } = await registerPatient();
    const ok = await new TestClient(app).post('/api/v1/auth/login', { phone, credential });
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe('ok');

    const wrong = await new TestClient(app).post('/api/v1/auth/login', {
      phone,
      credential: { type: 'PASSWORD', value: 'Mauvais-mot-de-passe-1' },
    });
    const unknown = await new TestClient(app).post('/api/v1/auth/login', {
      phone: newPhone(),
      credential: { type: 'PASSWORD', value: 'Mauvais-mot-de-passe-1' },
    });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.code).toBe('invalid_credentials');
    expect(unknown.body.code).toBe('invalid_credentials');
    expect(wrong.body.detail).toBe(unknown.body.detail);
  });

  it('verrouille après 5 échecs, même avec le bon mot de passe', async () => {
    const { phone, credential } = await registerPatient();
    const bad = { type: 'PASSWORD' as const, value: 'Mauvais-mot-de-passe-1' };
    for (let i = 0; i < 5; i++) {
      expect(
        (await new TestClient(app).post('/api/v1/auth/login', { phone, credential: bad })).status,
      ).toBe(401);
    }
    const locked = await new TestClient(app).post('/api/v1/auth/login', { phone, credential });
    expect(locked.status).toBe(429);
    expect(locked.body.code).toBe('too_many_attempts');
    expect(locked.body.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('n’accepte le PIN que sur un appareil vérifié par SMS', async () => {
    const pin = { type: 'PIN' as const, value: '483926' };
    const { phone, client: registered } = await registerPatient(newPhone(), pin);

    // Même navigateur que l'inscription (appareil vérifié) : le PIN fonctionne.
    await registered.post('/api/v1/auth/logout');
    const onKnownDevice = await registered.post('/api/v1/auth/login', { phone, credential: pin });
    expect(onKnownDevice.status).toBe(200);

    // Nouveau téléphone : refusé, et la réponse est la même pour un numéro inconnu.
    const fresh = new TestClient(app);
    const refused = await fresh.post('/api/v1/auth/login', { phone, credential: pin });
    const refusedUnknown = await new TestClient(app).post('/api/v1/auth/login', {
      phone: newPhone(),
      credential: pin,
    });
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe('pin_device_not_verified');
    expect(refusedUnknown.status).toBe(403);
    expect(refusedUnknown.body.code).toBe('pin_device_not_verified');

    // Après un code SMS sur ce nouveau téléphone, le PIN est accepté.
    const verificationToken = await verifiedToken(fresh, phone);
    expect((await fresh.post('/api/v1/auth/login/sms', { verificationToken })).status).toBe(200);
    await fresh.post('/api/v1/auth/logout');
    expect((await fresh.post('/api/v1/auth/login', { phone, credential: pin })).status).toBe(200);
  });
});

describe('sessions', () => {
  it('fait tourner le jeton de rafraîchissement et révoque la session si un ancien jeton revient', async () => {
    const { client } = await registerPatient();
    const stolen = client.cookies.get('salissa_rt')!;

    const refreshed = await client.post('/api/v1/auth/refresh');
    expect(refreshed.status).toBe(200);
    expect(client.cookies.get('salissa_rt')).not.toBe(stolen);
    expect((await client.get('/api/v1/me')).status).toBe(200);

    // L'attaquant rejoue l'ancien jeton : refus, et la session entière est coupée.
    const attacker = new TestClient(app);
    attacker.cookies.set('salissa_rt', stolen);
    expect((await attacker.post('/api/v1/auth/refresh')).status).toBe(401);
    expect((await client.get('/api/v1/me')).status).toBe(401);
    expect((await client.post('/api/v1/auth/refresh')).status).toBe(401);
  });

  it('révoque la session à la déconnexion, même si le cookie d’accès est rejoué', async () => {
    const { client } = await registerPatient();
    const oldAccess = client.cookies.get('salissa_at')!;
    expect((await client.post('/api/v1/auth/logout')).status).toBe(204);

    const replay = new TestClient(app);
    replay.cookies.set('salissa_at', oldAccess);
    expect((await replay.get('/api/v1/me')).status).toBe(401);
  });

  it('refuse par défaut une route protégée sans session', async () => {
    const res = await new TestClient(app).get('/api/v1/me');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('unauthenticated');
  });
});

describe('consentements', () => {
  it('se modifient à tout moment, sauf celui des données de santé, et le journal est en ajout seul', async () => {
    const { client } = await registerPatient();
    const before = await client.get('/api/v1/me/consents');
    expect(before.body).toEqual({
      HEALTH_DATA: true,
      NOTIFICATIONS: true,
      CAREGIVER_SHARING: false,
    });

    const updated = await client.put('/api/v1/me/consents', {
      type: 'NOTIFICATIONS',
      granted: false,
    });
    expect(updated.body.NOTIFICATIONS).toBe(false);
    const share = await client.put('/api/v1/me/consents', {
      type: 'CAREGIVER_SHARING',
      granted: true,
    });
    expect(share.body.CAREGIVER_SHARING).toBe(true);

    const refused = await client.put('/api/v1/me/consents', {
      type: 'HEALTH_DATA',
      granted: false,
    });
    expect(refused.status).toBe(400); // hors de la liste autorisée par la validation

    const prisma = app.get(PrismaService);
    await expect(prisma.$executeRaw`UPDATE consents SET granted = NOT granted`).rejects.toThrow(
      /ne peut pas être modifiée/,
    );
  });
});

describe('contraintes en base', () => {
  it('refuse un compte actif sans identifiant de connexion', async () => {
    const prisma = app.get(PrismaService);
    await expect(
      prisma.$executeRaw`INSERT INTO users (phone_encrypted, phone_hash, first_name, status, updated_at)
        VALUES ('x', ${'a'.repeat(64)}, 'Test', 'ACTIVE', now())`,
    ).rejects.toThrow(/users_credential_consistency_chk/);
  });
});

describe('inscription assistée', () => {
  it('un proche prépare le compte, le patient le confirme avec le code reçu sur son téléphone', async () => {
    const caregiverClient = new TestClient(app);
    const caregiverPhone = newPhone();
    const token = await verifiedToken(caregiverClient, caregiverPhone);
    await caregiverClient.post('/api/v1/auth/register', {
      verificationToken: token,
      firstName: 'Paul',
      roles: ['CAREGIVER'],
      credential: { type: 'PASSWORD', value: 'Un-bon-mot-de-passe-9' },
      consents,
    });

    const patientPhone = newPhone();
    const start = await caregiverClient.post('/api/v1/auth/assisted/start', {
      phone: patientPhone,
      firstName: 'Maman',
    });
    expect(start.status).toBe(202);
    const code = lastCode(patientPhone); // reçu sur le téléphone du PATIENT, pas du proche

    // Avant confirmation, le compte ne permet aucune connexion.
    const early = await new TestClient(app).post('/api/v1/auth/login', {
      phone: patientPhone,
      credential: { type: 'PIN', value: '482615' },
    });
    expect(early.status).not.toBe(200);

    const patient = new TestClient(app);
    const bad = await patient.post('/api/v1/auth/assisted/confirm', {
      phone: patientPhone,
      code: code === '000000' ? '000001' : '000000',
      credential: { type: 'PIN', value: '482615' },
      consents,
    });
    expect(bad.status).toBe(400);

    const ok = await patient.post('/api/v1/auth/assisted/confirm', {
      phone: patientPhone,
      code,
      credential: { type: 'PIN', value: '482615' },
      consents,
    });
    expect(ok.status).toBe(201);
    expect(ok.body.user).toMatchObject({
      firstName: 'Maman',
      roles: ['PATIENT'],
      status: 'ACTIVE',
    });
    expect((await patient.get('/api/v1/me')).status).toBe(200);
  });

  it('refuse à un compte sans le rôle proche de préparer un compte', async () => {
    const { client } = await registerPatient();
    const res = await client.post('/api/v1/auth/assisted/start', {
      phone: newPhone(),
      firstName: 'X',
    });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('forbidden');
  });

  it('ne révèle pas qu’un numéro est déjà inscrit', async () => {
    const caregiver = new TestClient(app);
    const token = await verifiedToken(caregiver, newPhone());
    await caregiver.post('/api/v1/auth/register', {
      verificationToken: token,
      firstName: 'Paul',
      roles: ['CAREGIVER'],
      credential: { type: 'PASSWORD', value: 'Un-bon-mot-de-passe-9' },
      consents,
    });
    const { phone: existing } = await registerPatient();
    const a = await caregiver.post('/api/v1/auth/assisted/start', {
      phone: existing,
      firstName: 'X',
    });
    const b = await caregiver.post('/api/v1/auth/assisted/start', {
      phone: newPhone(),
      firstName: 'X',
    });
    expect(a.status).toBe(202);
    expect(b.status).toBe(202);
    expect(a.body).toEqual(b.body);
  });
});

describe('double authentification (administrateur et pharmacien)', () => {
  async function createAdmin() {
    const users = app.get(UsersService);
    const phone = newPhone();
    const password = 'Admin-mot-de-passe-9';
    await users.create({
      phoneE164: e164(phone),
      firstName: 'Admin',
      roles: ['ADMIN'],
      status: 'ACTIVE',
      credential: { type: 'PASSWORD', hash: await app.get(HashingService).hashSecret(password) },
      timezone: 'Africa/Brazzaville',
    });
    return { phone, credential: { type: 'PASSWORD' as const, value: password } };
  }

  it('limite la session tant que la double authentification n’est pas inscrite, puis l’exige à chaque connexion', async () => {
    const { phone, credential } = await createAdmin();
    const client = new TestClient(app);

    const login = await client.post('/api/v1/auth/login', { phone, credential });
    expect(login.body.status).toBe('totp_enrollment_required');

    // Session limitée : on peut se voir et s'inscrire, rien d'autre.
    expect((await client.get('/api/v1/me')).status).toBe(200);
    const blocked = await client.get('/api/v1/me/consents');
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('mfa_required');

    const enroll = await client.post('/api/v1/auth/totp/enroll');
    expect(enroll.status).toBe(201);
    const totp = new TOTP({
      secret: Secret.fromBase32(enroll.body.secret),
      digits: 6,
      period: 30,
      algorithm: 'SHA1',
    });

    expect((await client.post('/api/v1/auth/totp/confirm', { code: '000000' })).status).toBe(400);
    const confirm = await client.post('/api/v1/auth/totp/confirm', { code: totp.generate() });
    expect(confirm.status).toBe(200);
    expect(confirm.body.recoveryCodes).toHaveLength(8);
    expect((await client.get('/api/v1/me/consents')).status).toBe(200);

    // Nouvelle connexion : mot de passe puis code.
    await client.post('/api/v1/auth/logout');
    const again = new TestClient(app);
    const second = await again.post('/api/v1/auth/login', { phone, credential });
    expect(second.body.status).toBe('totp_required');
    expect(second.headers['set-cookie']?.toString() ?? '').not.toContain('salissa_at');

    // Le code déjà utilisé à l'inscription ne peut pas être rejoué.
    const replay = await again.post('/api/v1/auth/totp/verify', {
      challengeToken: second.body.challengeToken,
      code: totp.generate(),
    });
    expect(replay.status).toBe(400);

    const next = totp.generate({ timestamp: Date.now() + 30_000 });
    const ok = await again.post('/api/v1/auth/totp/verify', {
      challengeToken: second.body.challengeToken,
      code: next,
    });
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe('ok');
    expect((await again.get('/api/v1/me/consents')).status).toBe(200);

    // Code de secours : valable une seule fois.
    const recovery = confirm.body.recoveryCodes[0] as string;
    await again.post('/api/v1/auth/logout');
    const third = await new TestClient(app).post('/api/v1/auth/login', { phone, credential });
    const viaRecovery = new TestClient(app);
    const usedOnce = await viaRecovery.post('/api/v1/auth/totp/verify', {
      challengeToken: third.body.challengeToken,
      recoveryCode: recovery,
    });
    expect(usedOnce.status).toBe(200);
    const fourth = await new TestClient(app).post('/api/v1/auth/login', { phone, credential });
    const usedTwice = await new TestClient(app).post('/api/v1/auth/totp/verify', {
      challengeToken: fourth.body.challengeToken,
      recoveryCode: recovery,
    });
    expect(usedTwice.status).toBe(400);
  });

  it('le secret TOTP est chiffré en base', async () => {
    const prisma = app.get(PrismaService);
    const rows = await prisma.$queryRaw<
      Array<{ secret_encrypted: string }>
    >`SELECT secret_encrypted FROM totp_credentials LIMIT 1`;
    expect(rows[0]?.secret_encrypted.split('.')).toHaveLength(4);
  });
});
