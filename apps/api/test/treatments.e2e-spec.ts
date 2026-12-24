import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';
import {
  MockSmsProvider,
  MockStorageProvider,
} from '../src/infrastructure/providers/mock.providers';
import { PUSH_PROVIDER, type PushProvider } from '../src/infrastructure/providers/push.provider';
import { SMS_PROVIDER } from '../src/infrastructure/providers/sms.provider';
import { STORAGE_PROVIDER } from '../src/infrastructure/providers/storage.provider';
import { PlanningService } from '../src/modules/intakes/planning.service';
import { RemindersService } from '../src/modules/intakes/reminders.service';
import { NEUTRAL_REMINDER } from '../src/modules/notifications/notifications.service';
import { registerUser, type RegisteredUser } from './support/auth-helpers';
import { startTestApp, TestClient, type TestApp } from './support/test-app';

let testApp: TestApp;
let app: NestExpressApplication;
let prisma: PrismaService;

beforeAll(async () => {
  testApp = await startTestApp();
  app = testApp.app;
  prisma = app.get(PrismaService);
});
afterAll(async () => {
  await testApp.close();
});

const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

const daily = (extra: Record<string, unknown> = {}) => ({
  name: 'Médicament A',
  form: 'comprimé',
  dosageText: '500 mg',
  quantityPerIntake: 1,
  meal: 'DURING',
  startsOn: yesterday,
  stockQuantity: 30,
  schedule: { kind: 'DAILY', localTimes: ['08:00', '20:00'] },
  ...extra,
});

async function newTreatment(patient: RegisteredUser, extra: Record<string, unknown> = {}) {
  const res = await patient.client.post('/api/v1/treatments', daily(extra));
  expect(res.status).toBe(201);
  return res.body as { id: string; schedule: { kind: string } };
}

const openIntakes = (treatmentId: string) =>
  prisma.intake.findMany({ where: { treatmentId }, orderBy: { scheduledAt: 'asc' } });

const event = (intakeId: string, type: string, extra: Record<string, unknown> = {}) => ({
  eventId: randomUUID(),
  intakeId,
  type,
  occurredAt: new Date().toISOString(),
  ...extra,
});

describe('traitements et génération des prises', () => {
  it('crée un traitement et génère les prises sur 14 jours, sans doublon', async () => {
    const patient = await registerUser(app);
    const treatment = await newTreatment(patient);

    const intakes = await openIntakes(treatment.id);
    // 2 prises par jour sur 14 jours : 28, moins celles déjà passées aujourd'hui.
    expect(intakes.length).toBeGreaterThanOrEqual(26);
    expect(intakes.length).toBeLessThanOrEqual(28);
    expect(new Set(intakes.map((i) => i.scheduledAt!.toISOString())).size).toBe(intakes.length);
    expect(intakes[0]).toMatchObject({ treatmentName: 'Médicament A', status: 'PLANNED' });

    // Rejouer la génération ne crée rien de plus.
    const planning = app.get(PlanningService);
    const before = intakes.length;
    await planning.generateAll();
    expect((await openIntakes(treatment.id)).length).toBe(before);
  });

  it('refuse un horaire incohérent, par l’API et par la base', async () => {
    const patient = await registerUser(app);
    const res = await patient.client.post(
      '/api/v1/treatments',
      daily({ schedule: { kind: 'EVERY_X_DAYS', localTimes: ['08:00'] } }),
    );
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('schedule_invalid');

    await expect(
      prisma.$executeRaw`INSERT INTO treatment_schedules (treatment_id, kind, local_times, weekdays, valid_from, updated_at)
        SELECT id, 'DAILY', ARRAY['25:99'], ARRAY[]::int[], now(), now() FROM treatments LIMIT 1`,
    ).rejects.toThrow();
  });

  it('modifier l’horaire ne change jamais l’historique', async () => {
    const patient = await registerUser(app);
    const treatment = await newTreatment(patient);
    const [first] = await openIntakes(treatment.id);
    const taken = await patient.client.post('/api/v1/intakes/events', {
      events: [event(first!.id, 'TAKE')],
    });
    expect(taken.body.results[0].outcome).toBe('applied');

    const updated = await patient.client.patch(`/api/v1/treatments/${treatment.id}`, {
      name: 'Médicament renommé',
      schedule: { kind: 'DAILY', localTimes: ['10:15'] },
    });
    expect(updated.status).toBe(200);

    const after = await openIntakes(treatment.id);
    const history = after.find((i) => i.id === first!.id)!;
    expect(history).toMatchObject({ status: 'TAKEN', treatmentName: 'Médicament A' });
    expect(history.scheduledAt!.toISOString()).toBe(first!.scheduledAt!.toISOString());

    // Les prises futures suivent le nouvel horaire et le nouveau nom.
    const future = after.filter((i) => i.status === 'PLANNED');
    expect(future.length).toBeGreaterThan(10);
    expect(future.every((i) => i.treatmentName === 'Médicament renommé')).toBe(true);
    expect(future.every((i) => i.scheduledAt!.toISOString().slice(11, 16) === '09:15')).toBe(true);

    const versions = await prisma.treatmentSchedule.findMany({
      where: { treatmentId: treatment.id },
    });
    expect(versions).toHaveLength(2);
    expect(versions.filter((v) => v.validTo === null)).toHaveLength(1);
  });

  it('une pause retire les prises futures non commencées', async () => {
    const patient = await registerUser(app);
    const treatment = await newTreatment(patient);
    await patient.client.patch(`/api/v1/treatments/${treatment.id}`, { status: 'PAUSED' });
    expect((await openIntakes(treatment.id)).filter((i) => i.status === 'PLANNED')).toHaveLength(0);
    await patient.client.patch(`/api/v1/treatments/${treatment.id}`, { status: 'ACTIVE' });
    expect((await openIntakes(treatment.id)).length).toBeGreaterThan(20);
  });

  it('« si besoin » ne programme rien et se note à la demande, une seule fois', async () => {
    const patient = await registerUser(app);
    const treatment = await newTreatment(patient, {
      schedule: { kind: 'AS_NEEDED', localTimes: [] },
      instructions: 'Selon la consigne de mon médecin',
    });
    expect(await openIntakes(treatment.id)).toHaveLength(0);

    const intakeId = randomUUID();
    const body = {
      events: [
        {
          eventId: randomUUID(),
          intakeId,
          type: 'TAKE_AS_NEEDED',
          treatmentId: treatment.id,
          occurredAt: new Date().toISOString(),
        },
      ],
    };
    const first = await patient.client.post('/api/v1/intakes/events', body);
    const again = await patient.client.post('/api/v1/intakes/events', body);
    expect(first.body.results[0].outcome).toBe('applied');
    expect(again.body.results[0].outcome).toBe('duplicate');
    expect(await openIntakes(treatment.id)).toHaveLength(1);
    const stock = await prisma.treatment.findUniqueOrThrow({ where: { id: treatment.id } });
    expect(Number(stock.stockQuantity)).toBe(29);
  });
});

describe('scénario 1 : une prise confirmée hors connexion se synchronise une seule fois', () => {
  it('rejouer le même événement, même en parallèle, ne compte qu’une prise', async () => {
    const patient = await registerUser(app);
    const treatment = await newTreatment(patient);
    const [first] = await openIntakes(treatment.id);
    const offlineEvent = event(first!.id, 'TAKE', {
      occurredAt: new Date(Date.now() - 20 * 60_000).toISOString(),
    });

    // Le téléphone renvoie le lot plusieurs fois (réseau instable), parfois en même temps.
    const replies = await Promise.all([
      patient.client.post('/api/v1/intakes/events', { events: [offlineEvent] }),
      patient.client.post('/api/v1/intakes/events', { events: [offlineEvent] }),
      patient.client.post('/api/v1/intakes/events', { events: [offlineEvent] }),
    ]);
    const outcomes = replies.map((r) => r.body.results[0].outcome as string);
    expect(outcomes.filter((o) => o === 'applied')).toHaveLength(1);
    expect(outcomes.filter((o) => o === 'duplicate' || o === 'unchanged')).toHaveLength(2);

    const events = await prisma.intakeEvent.findMany({ where: { intakeId: first!.id } });
    expect(events).toHaveLength(1);
    const intake = await prisma.intake.findUniqueOrThrow({ where: { id: first!.id } });
    expect(intake.status).toBe('TAKEN');
    // L'heure déclarée par le téléphone est conservée (≠ heure de réception).
    expect(Date.now() - intake.takenAt!.getTime()).toBeGreaterThan(19 * 60_000);
    const stock = await prisma.treatment.findUniqueOrThrow({ where: { id: treatment.id } });
    expect(Number(stock.stockQuantity)).toBe(29);
  });

  it('un lot partiellement invalide n’empêche pas les autres événements', async () => {
    const patient = await registerUser(app);
    const treatment = await newTreatment(patient);
    const [a, b] = await openIntakes(treatment.id);
    const res = await patient.client.post('/api/v1/intakes/events', {
      events: [
        event(a!.id, 'TAKE'),
        event(randomUUID(), 'TAKE'),
        event(b!.id, 'SKIP', { reason: 'Nausées' }),
      ],
    });
    expect(res.body.results.map((r: { outcome: string }) => r.outcome)).toEqual([
      'applied',
      'rejected',
      'applied',
    ]);
    expect(res.body.results[1].code).toBe('not_found');
  });

  it('annule une erreur dans les 10 minutes et rend la prise au stock', async () => {
    const patient = await registerUser(app);
    const treatment = await newTreatment(patient);
    const [first] = await openIntakes(treatment.id);
    const now = Date.now();
    await patient.client.post('/api/v1/intakes/events', {
      events: [event(first!.id, 'TAKE', { occurredAt: new Date(now - 30 * 60_000).toISOString() })],
    });
    // 25 minutes plus tard, soit 5 minutes après la prise : annulation permise.
    const ok = await patient.client.post('/api/v1/intakes/events', {
      events: [event(first!.id, 'UNDO', { occurredAt: new Date(now - 25 * 60_000).toISOString() })],
    });
    expect(ok.body.results[0]).toMatchObject({ outcome: 'applied', intake: { status: 'PLANNED' } });
    expect(
      Number(
        (await prisma.treatment.findUniqueOrThrow({ where: { id: treatment.id } })).stockQuantity,
      ),
    ).toBe(30);

    await patient.client.post('/api/v1/intakes/events', {
      events: [event(first!.id, 'TAKE', { occurredAt: new Date(now - 20 * 60_000).toISOString() })],
    });
    // 15 minutes après la prise : trop tard.
    const late = await patient.client.post('/api/v1/intakes/events', {
      events: [event(first!.id, 'UNDO', { occurredAt: new Date(now - 5 * 60_000).toISOString() })],
    });
    expect(late.body.results[0]).toMatchObject({
      outcome: 'rejected',
      code: 'undo_window_expired',
    });
  });

  it('refuse les événements du futur lointain : l’heure est ramenée à maintenant', async () => {
    const patient = await registerUser(app);
    const treatment = await newTreatment(patient);
    const [first] = await openIntakes(treatment.id);
    await patient.client.post('/api/v1/intakes/events', {
      events: [
        event(first!.id, 'TAKE', {
          occurredAt: new Date(Date.now() + 3 * 86_400_000).toISOString(),
        }),
      ],
    });
    const intake = await prisma.intake.findUniqueOrThrow({ where: { id: first!.id } });
    expect(intake.takenAt!.getTime()).toBeLessThanOrEqual(Date.now());
  });
});

describe('rappels progressifs', () => {
  async function dueIntake(patient: RegisteredUser) {
    const treatment = await newTreatment(patient);
    const [first] = await openIntakes(treatment.id);
    return { treatment, intakeId: first!.id };
  }
  const at = (intakeId: string, minutesAgo: number) =>
    prisma.intake.update({
      where: { id: intakeId },
      data: { scheduledAt: new Date(Date.now() - minutesAgo * 60_000) },
    });

  it('notifie à l’heure et à +15 min, envoie un SMS neutre à +30, marque « manquée » à +60', async () => {
    const patient = await registerUser(app, { notifications: true });
    await patient.client.post('/api/v1/push/subscriptions', {
      endpoint: `https://push.example/${randomUUID()}`,
      keys: { p256dh: 'p256dh-test', auth: 'auth-test' },
    });
    const push = app.get<PushProvider>(PUSH_PROVIDER);
    const pushSpy = vi.spyOn(push, 'send');
    const sms = app.get<MockSmsProvider>(SMS_PROVIDER);
    const smsBefore = sms.sent.length;
    const reminders = app.get(RemindersService);
    const { intakeId } = await dueIntake(patient);
    const stage = async () => await prisma.intake.findUniqueOrThrow({ where: { id: intakeId } });

    await at(intakeId, 1);
    await reminders.processDue();
    expect((await stage()).reminderStage).toBe(1);

    await at(intakeId, 16);
    await reminders.processDue();
    expect((await stage()).reminderStage).toBe(2);
    expect(pushSpy).toHaveBeenCalledTimes(2);
    // Texte neutre par défaut : ni nom de médicament, ni dosage.
    for (const [input] of pushSpy.mock.calls) {
      expect(input.body).toBe(NEUTRAL_REMINDER);
      expect(JSON.stringify(input)).not.toMatch(/Médicament|500 mg/);
    }

    await at(intakeId, 31);
    await reminders.processDue();
    expect((await stage()).reminderStage).toBe(3);
    const sent = sms.sent.slice(smsBefore);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toBe(NEUTRAL_REMINDER);

    // Relancer sans rien changer n'envoie rien de plus.
    await reminders.processDue();
    expect(sms.sent.length - smsBefore).toBe(1);

    await at(intakeId, 61);
    await reminders.processDue();
    const missed = await stage();
    expect(missed).toMatchObject({ status: 'MISSED', reminderStage: 4, actor: 'SYSTEM' });

    // Alerte aux proches (phase 3) : événement d'outbox, avec identifiants seulement.
    const outbox = await prisma.outboxEvent.findMany({ where: { aggregateId: intakeId } });
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ type: 'intake.missed', processedAt: null });
    expect(JSON.stringify(outbox[0]!.payload)).not.toMatch(/Médicament|mg/);

    const traces = await prisma.notification.findMany({ where: { intakeId } });
    expect(traces.map((t) => `${t.kind}/${t.channel}/${t.status}`).sort()).toEqual([
      'INTAKE_REMINDER/PUSH/SENT',
      'INTAKE_REMINDER_2/PUSH/SENT',
      'INTAKE_SMS/SMS/SENT',
    ]);
    pushSpy.mockRestore();
  });

  it('une prise confirmée après « manquée » est marquée en retard, jusqu’à 24 h', async () => {
    const patient = await registerUser(app);
    const { intakeId } = await dueIntake(patient);
    await at(intakeId, 61);
    await app.get(RemindersService).processDue();
    expect((await prisma.intake.findUniqueOrThrow({ where: { id: intakeId } })).status).toBe(
      'MISSED',
    );

    const res = await patient.client.post('/api/v1/intakes/events', {
      events: [event(intakeId, 'TAKE')],
    });
    expect(res.body.results[0]).toMatchObject({
      outcome: 'applied',
      intake: { status: 'TAKEN', late: true },
    });
    // La trace de l'état « manquée » reste dans le journal.
    const types = (
      await prisma.intakeEvent.findMany({ where: { intakeId }, orderBy: { receivedAt: 'asc' } })
    ).map((e) => e.type);
    expect(types).toEqual(['MISSED', 'TAKEN']);
  });

  it('au-delà de 24 h, la confirmation tardive est refusée', async () => {
    const patient = await registerUser(app);
    const { intakeId } = await dueIntake(patient);
    await at(intakeId, 25 * 60);
    await app.get(RemindersService).processDue();
    const res = await patient.client.post('/api/v1/intakes/events', {
      events: [event(intakeId, 'TAKE')],
    });
    expect(res.body.results[0]).toMatchObject({ outcome: 'rejected', code: 'intake_too_old' });
  });

  it('sans consentement aux notifications, rien n’est envoyé (et c’est consigné)', async () => {
    const patient = await registerUser(app, { notifications: false });
    const sms = app.get<MockSmsProvider>(SMS_PROVIDER);
    const before = sms.sent.length;
    const { intakeId } = await dueIntake(patient);
    await at(intakeId, 31);
    await app.get(RemindersService).processDue();
    expect(sms.sent.length).toBe(before);
    const traces = await prisma.notification.findMany({ where: { intakeId } });
    expect(traces.every((t) => t.status === 'SKIPPED')).toBe(true);
  });

  it('un report décale les rappels depuis la nouvelle heure', async () => {
    const patient = await registerUser(app);
    const { intakeId } = await dueIntake(patient);
    await at(intakeId, 10);
    const res = await patient.client.post('/api/v1/intakes/events', {
      events: [event(intakeId, 'POSTPONE', { postponeMinutes: 30 })],
    });
    expect(res.body.results[0].intake.status).toBe('POSTPONED');
    await app.get(RemindersService).processDue();
    expect((await prisma.intake.findUniqueOrThrow({ where: { id: intakeId } })).reminderStage).toBe(
      0,
    );
  });
});

describe('stock et renouvellement', () => {
  it('alerte une seule fois quand il reste moins de 7 jours', async () => {
    const patient = await registerUser(app);
    // 13 unités à 2 par jour : 6 jours.
    const treatment = await newTreatment(patient, { stockQuantity: 13 });
    const view = await patient.client.get(`/api/v1/treatments/${treatment.id}`);
    expect(view.body).toMatchObject({ daysLeft: 6, renewalSuggested: true });

    const reminders = app.get(RemindersService);
    await reminders.checkRenewals();
    await reminders.checkRenewals();
    const traces = await prisma.notification.findMany({
      where: { treatmentId: treatment.id, kind: 'RENEWAL' },
    });
    expect(traces).toHaveLength(1);
  });

  it('ne passe jamais sous zéro', async () => {
    const patient = await registerUser(app);
    const treatment = await newTreatment(patient, { stockQuantity: 1 });
    const [a, b] = await openIntakes(treatment.id);
    await patient.client.post('/api/v1/intakes/events', {
      events: [event(a!.id, 'TAKE'), event(b!.id, 'TAKE')],
    });
    const row = await prisma.treatment.findUniqueOrThrow({ where: { id: treatment.id } });
    expect(Number(row.stockQuantity)).toBe(0);
  });
});

describe('autorisations (scénario 4 pour la part « traitements »)', () => {
  it('un patient ne voit, ne modifie ni ne confirme rien chez un autre en changeant un identifiant', async () => {
    const alice = await registerUser(app, { firstName: 'Alice' });
    const bob = await registerUser(app, { firstName: 'Bob' });
    const treatment = await newTreatment(alice);
    const [intake] = await openIntakes(treatment.id);

    expect((await bob.client.get(`/api/v1/treatments/${treatment.id}`)).status).toBe(404);
    expect(
      (await bob.client.patch(`/api/v1/treatments/${treatment.id}`, { name: 'Piraté' })).status,
    ).toBe(404);
    expect((await bob.client.get(`/api/v1/treatments/${treatment.id}/photo`)).status).toBe(404);
    const confirm = await bob.client.post('/api/v1/intakes/events', {
      events: [event(intake!.id, 'TAKE')],
    });
    expect(confirm.body.results[0]).toMatchObject({ outcome: 'rejected', code: 'not_found' });
    const asNeeded = await bob.client.post('/api/v1/intakes/events', {
      events: [{ ...event(randomUUID(), 'TAKE_AS_NEEDED'), treatmentId: treatment.id }],
    });
    expect(asNeeded.body.results[0].outcome).toBe('rejected');

    expect((await bob.client.get('/api/v1/treatments')).body.items).toHaveLength(0);
    const untouched = await prisma.intake.findUniqueOrThrow({ where: { id: intake!.id } });
    expect(untouched.status).toBe('PLANNED');
    expect((await prisma.treatment.findUniqueOrThrow({ where: { id: treatment.id } })).name).toBe(
      'Médicament A',
    );
  });

  it('un rejeu d’événement d’un autre patient ne révèle rien', async () => {
    const alice = await registerUser(app);
    const bob = await registerUser(app);
    const treatment = await newTreatment(alice);
    const [intake] = await openIntakes(treatment.id);
    const shared = event(intake!.id, 'TAKE');
    await alice.client.post('/api/v1/intakes/events', { events: [shared] });
    const spy = await bob.client.post('/api/v1/intakes/events', { events: [shared] });
    expect(spy.body.results[0]).toMatchObject({ outcome: 'rejected', code: 'not_found' });
    expect(spy.body.results[0].intake).toBeUndefined();
  });

  it('un aidant (sans rôle patient) est refusé, et sans session rien ne répond', async () => {
    const caregiver = await registerUser(app, { role: 'CAREGIVER' });
    expect((await caregiver.client.get('/api/v1/treatments')).status).toBe(403);
    expect((await caregiver.client.get('/api/v1/intakes/today')).status).toBe(403);
    const anonymous = new TestClient(app);
    expect((await anonymous.get('/api/v1/treatments')).status).toBe(401);
  });

  it('le journal des prises est en ajout seul', async () => {
    const patient = await registerUser(app);
    const treatment = await newTreatment(patient);
    const [first] = await openIntakes(treatment.id);
    await patient.client.post('/api/v1/intakes/events', { events: [event(first!.id, 'TAKE')] });
    await expect(
      prisma.$executeRaw`UPDATE intake_events SET reason = 'x' WHERE intake_id = ${first!.id}::uuid`,
    ).rejects.toThrow(/ajout seul/);
  });
});

describe('écran du jour, calendrier et observance', () => {
  it('renvoie aujourd’hui et demain dans le fuseau du patient, avec la durée d’annulation', async () => {
    const patient = await registerUser(app);
    const treatment = await newTreatment(patient);
    const [first] = await openIntakes(treatment.id);
    await patient.client.post('/api/v1/intakes/events', { events: [event(first!.id, 'TAKE')] });

    const today = await patient.client.get('/api/v1/intakes/today');
    expect(today.status).toBe(200);
    expect(today.body.timezone).toBe('Africa/Brazzaville');
    const taken = today.body.items.find((i: { id: string }) => i.id === first!.id);
    if (taken) expect(new Date(taken.undoableUntil).getTime()).toBeGreaterThan(Date.now());
    expect(JSON.stringify(today.body)).not.toMatch(/patientId|patient_id/);
  });

  it('calcule l’observance sans compter les prises à venir', async () => {
    const patient = await registerUser(app);
    const treatment = await newTreatment(patient, { startsOn: yesterday });
    const rows = await openIntakes(treatment.id);
    // On simule des prises passées : 3 confirmées, 1 non confirmée.
    const past = rows.slice(0, 4);
    await Promise.all(
      past.map((row, index) =>
        prisma.intake.update({
          where: { id: row.id },
          data: {
            scheduledAt: new Date(Date.now() - (index + 1) * 3_600_000),
            status: index < 3 ? 'TAKEN' : 'MISSED',
            takenAt: index < 3 ? new Date() : null,
          },
        }),
      ),
    );
    const res = await patient.client.get('/api/v1/intakes/adherence');
    expect(res.body.d7).toMatchObject({ taken: 3, unconfirmed: 1, total: 4, percent: 75 });
  });

  it('refuse une période trop longue', async () => {
    const patient = await registerUser(app);
    const res = await patient.client.get(
      `/api/v1/intakes?from=${encodeURIComponent('2027-01-01T00:00:00Z')}&to=${encodeURIComponent('2027-12-01T00:00:00Z')}`,
    );
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('range_invalid');
  });
});

describe('photo de la boîte', () => {
  async function png(): Promise<Buffer> {
    return sharp({ create: { width: 40, height: 30, channels: 3, background: '#336699' } })
      .png()
      .toBuffer();
  }

  it('accepte une vraie image, la réencode en WebP et retire les métadonnées', async () => {
    const patient = await registerUser(app);
    const treatment = await newTreatment(patient);
    const storage = app.get<MockStorageProvider>(STORAGE_PROVIDER);
    const put = vi.spyOn(storage, 'put');
    const withExif = await sharp({
      create: { width: 64, height: 48, channels: 3, background: '#aa5500' },
    })
      .jpeg()
      .withExif({ IFD0: { Copyright: 'Position-GPS-secrète' } })
      .toBuffer();
    expect((await sharp(withExif).metadata()).exif).toBeDefined();

    const res = await patient.client.putRaw(
      `/api/v1/treatments/${treatment.id}/photo`,
      withExif,
      'image/jpeg',
    );
    expect(res.status).toBe(204);
    const stored = put.mock.calls[0]![0];
    expect(stored.contentType).toBe('image/webp');
    expect(stored.key).toContain(`treatments/${patient.userId}/${treatment.id}/`);
    const meta = await sharp(stored.body).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.exif).toBeUndefined();
    expect(stored.body.toString('latin1')).not.toContain('Position-GPS-secrète');

    const url = await patient.client.get(`/api/v1/treatments/${treatment.id}/photo`);
    expect(url.status).toBe(200);
    expect(url.body.expiresInSeconds).toBeLessThanOrEqual(300);
    put.mockRestore();
  });

  it('refuse un faux fichier déclaré comme image, et un autre type', async () => {
    const patient = await registerUser(app);
    const treatment = await newTreatment(patient);
    const fake = await patient.client.putRaw(
      `/api/v1/treatments/${treatment.id}/photo`,
      Buffer.from('<?php echo 1; ?>'),
      'image/png',
    );
    expect(fake.status).toBe(422);
    expect(fake.body.code).toBe('image_invalid');
    const pdf = await patient.client.putRaw(
      `/api/v1/treatments/${treatment.id}/photo`,
      await png(),
      'application/pdf',
    );
    expect(pdf.status).toBeGreaterThanOrEqual(400);
  });

  it('un autre patient ne peut pas poser de photo sur ce traitement', async () => {
    const alice = await registerUser(app);
    const bob = await registerUser(app);
    const treatment = await newTreatment(alice);
    const res = await bob.client.putRaw(
      `/api/v1/treatments/${treatment.id}/photo`,
      await png(),
      'image/png',
    );
    expect(res.status).toBe(404);
  });
});

describe('réglages de rappel', () => {
  it('impose des délais croissants, et le nom du médicament reste masqué par défaut', async () => {
    const patient = await registerUser(app);
    const current = await patient.client.get('/api/v1/me/reminder-settings');
    expect(current.body).toMatchObject({
      secondReminderAfterMin: 15,
      smsAfterMin: 30,
      missedAfterMin: 60,
      showNameInNotifications: false,
    });
    const bad = await patient.client.put('/api/v1/me/reminder-settings', { smsAfterMin: 10 });
    expect(bad.status).toBe(422);
    expect(bad.body.code).toBe('reminder_delays_invalid');
    const ok = await patient.client.put('/api/v1/me/reminder-settings', {
      secondReminderAfterMin: 10,
      smsAfterMin: 20,
      missedAfterMin: 45,
    });
    expect(ok.body).toMatchObject({
      secondReminderAfterMin: 10,
      smsAfterMin: 20,
      missedAfterMin: 45,
    });
  });
});
