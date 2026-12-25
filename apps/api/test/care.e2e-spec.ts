import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi, type MockInstance } from 'vitest';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';
import { MockSmsProvider } from '../src/infrastructure/providers/mock.providers';
import { OutboxRelay } from '../src/common/outbox/outbox-relay.service';
import { PUSH_PROVIDER, type PushProvider } from '../src/infrastructure/providers/push.provider';
import { SMS_PROVIDER } from '../src/infrastructure/providers/sms.provider';
import { CareAlertsService } from '../src/modules/care/care-alerts.service';
import { RemindersService } from '../src/modules/intakes/reminders.service';
import { registerUser, type RegisteredUser } from './support/auth-helpers';
import { startTestApp, type TestApp } from './support/test-app';

let testApp: TestApp;
let app: NestExpressApplication;
let prisma: PrismaService;
let push: PushProvider;
let pushSpy: MockInstance<PushProvider['send']>;

beforeAll(async () => {
  testApp = await startTestApp();
  app = testApp.app;
  prisma = app.get(PrismaService);
  push = app.get<PushProvider>(PUSH_PROVIDER);
  pushSpy = vi.spyOn(push, 'send');
});
afterAll(async () => {
  await testApp.close();
});

const ALL = ['VIEW_INTAKES', 'RECEIVE_ALERTS'];
const minutesFromNow = (m: number) => new Date(Date.now() + m * 60_000);

/**
 * « Aujourd'hui » est le jour civil du patient et une prise n'est « manquée » qu'après 60 min :
 * entre 00:00 et 01:00 (heure du patient), aucune prise manquée n'existe dans la journée.
 * Les tests qui lisent la vue du jour sont alors sans objet.
 */
const patientHour = Number(
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Brazzaville',
    hour: '2-digit',
    hour12: false,
  }).format(new Date()),
);
const dayViewHasMissed = patientHour >= 2;

async function subscribe(user: RegisteredUser) {
  await user.client.post('/api/v1/push/subscriptions', {
    endpoint: `https://push.example/${randomUUID()}`,
    keys: { p256dh: 'p256dh-test', auth: 'auth-test' },
  });
}

const newPatient = (firstName = 'Marie') => registerUser(app, { role: 'PATIENT', firstName });
const newCaregiver = async (firstName: string, withPush = true) => {
  const user = await registerUser(app, { role: 'CAREGIVER', firstName });
  if (withPush) await subscribe(user);
  return user;
};

/** Lien actif par QR code : le parcours complet, côté patient puis côté proche. */
async function link(patient: RegisteredUser, caregiver: RegisteredUser, permissions = ALL) {
  const qr = await patient.client.post('/api/v1/care/invitations/qr', { permissions });
  expect(qr.status).toBe(201);
  const redeemed = await caregiver.client.post('/api/v1/care/invitations/redeem', {
    token: qr.body.token,
  });
  expect(redeemed.status).toBe(201);
}

async function relationshipId(patient: RegisteredUser, caregiver: RegisteredUser) {
  const row = await prisma.careRelationship.findFirstOrThrow({
    where: { patientId: patient.userId, caregiverId: caregiver.userId, status: 'ACTIVE' },
  });
  return row.id;
}

/** Une prise de ce patient, devenue « non confirmée » par le vrai passage des rappels. */
async function missedIntake(patient: RegisteredUser): Promise<string> {
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const res = await patient.client.post('/api/v1/treatments', {
    name: 'Médicament A',
    form: 'comprimé',
    dosageText: '500 mg',
    quantityPerIntake: 1,
    meal: 'NONE',
    startsOn: yesterday,
    stockQuantity: 30,
    schedule: { kind: 'DAILY', localTimes: ['08:00'] },
  });
  expect(res.status).toBe(201);
  const intake = await prisma.intake.findFirstOrThrow({
    where: { treatmentId: res.body.id, status: 'PLANNED' },
    orderBy: { scheduledAt: 'asc' },
  });
  await prisma.intake.update({
    where: { id: intake.id },
    data: { scheduledAt: new Date(Date.now() - 61 * 60_000) },
  });
  await app.get(RemindersService).processDue();
  expect((await prisma.intake.findUniqueOrThrow({ where: { id: intake.id } })).status).toBe(
    'MISSED',
  );
  return intake.id;
}

const dispatch = () => app.get(OutboxRelay).dispatchDue(200);
const alertsSvc = () => app.get(CareAlertsService);
const alertFor = (intakeId: string) => prisma.careAlert.findFirst({ where: { intakeId } });
const deliveries = (alertId: string) =>
  prisma.careAlertDelivery.findMany({ where: { alertId }, orderBy: { rank: 'asc' } });

describe('invitations et droits', () => {
  it('le patient invite par numéro ; le proche accepte ; le patient garde la main sur les droits', async () => {
    const patient = await newPatient();
    const paul = await newCaregiver('Paul');
    const invited = await patient.client.post('/api/v1/care/caregivers/invite', {
      phone: paul.phone,
      permissions: ['VIEW_INTAKES'],
    });
    expect(invited.status).toBe(204);

    const incoming = await paul.client.get('/api/v1/care/invitations');
    expect(incoming.body.items).toHaveLength(1);
    expect(incoming.body.items[0]).toMatchObject({ firstName: 'Marie', status: 'INVITED' });

    // Invité mais pas encore accepté : aucun accès.
    expect(
      (await paul.client.get(`/api/v1/care/patients/${patient.userId}/dashboard`)).status,
    ).toBe(404);

    const accepted = await paul.client.post(
      `/api/v1/care/invitations/${incoming.body.items[0].id}/accept`,
      {},
    );
    expect(accepted.status).toBe(204);
    expect(
      (await paul.client.get(`/api/v1/care/patients/${patient.userId}/dashboard`)).status,
    ).toBe(200);

    // Le droit « recevoir les alertes » n'a pas été accordé.
    expect((await paul.client.get(`/api/v1/care/patients/${patient.userId}/alerts`)).status).toBe(
      403,
    );
  });

  it('répond pareil pour un numéro inconnu : on ne révèle pas qui est inscrit', async () => {
    const patient = await newPatient();
    const stranger = await patient.client.post('/api/v1/care/caregivers/invite', {
      phone: '06 999 99 99',
      permissions: ['VIEW_INTAKES'],
    });
    expect(stranger.status).toBe(204);
    const list = await patient.client.get('/api/v1/care/caregivers');
    expect(list.body.items).toHaveLength(0);
  });

  it('le proche demande, c’est le patient qui accepte et qui choisit les droits', async () => {
    const patient = await newPatient();
    const paul = await newCaregiver('Paul');
    expect(
      (await paul.client.post('/api/v1/care/patients/request', { phone: patient.phone })).status,
    ).toBe(204);
    const incoming = await patient.client.get('/api/v1/care/invitations');
    const id = incoming.body.items[0].id as string;

    // Le demandeur ne peut pas s'accepter lui-même.
    expect((await paul.client.post(`/api/v1/care/invitations/${id}/accept`, {})).status).toBe(404);
    // Le patient doit choisir les droits (même une liste vide).
    const without = await patient.client.post(`/api/v1/care/invitations/${id}/accept`, {});
    expect(without.status).toBe(422);
    expect(without.body.code).toBe('permissions_required');

    const ok = await patient.client.post(`/api/v1/care/invitations/${id}/accept`, {
      permissions: ['VIEW_INTAKES'],
    });
    expect(ok.status).toBe(204);
    const list = await patient.client.get('/api/v1/care/caregivers');
    expect(list.body.items[0]).toMatchObject({ firstName: 'Paul', permissions: ['VIEW_INTAKES'] });
  });

  it('un QR code ne sert qu’une fois et expire', async () => {
    const patient = await newPatient();
    const paul = await newCaregiver('Paul');
    const luc = await newCaregiver('Luc');
    const first = await patient.client.post('/api/v1/care/invitations/qr', { permissions: ALL });
    expect(
      (await paul.client.post('/api/v1/care/invitations/redeem', { token: first.body.token }))
        .status,
    ).toBe(201);
    const reused = await luc.client.post('/api/v1/care/invitations/redeem', {
      token: first.body.token,
    });
    expect(reused.status).toBe(404);
    expect(reused.body.code).toBe('invite_invalid');

    const second = await patient.client.post('/api/v1/care/invitations/qr', { permissions: ALL });
    await prisma.careInviteToken.updateMany({
      where: { patientId: patient.userId, usedAt: null },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(
      (await luc.client.post('/api/v1/care/invitations/redeem', { token: second.body.token }))
        .status,
    ).toBe(404);
    // Le jeton n'est jamais stocké en clair.
    const rows = await prisma.careInviteToken.findMany({ where: { patientId: patient.userId } });
    expect(rows.every((row) => row.tokenHash !== first.body.token)).toBe(true);
  });

  it('l’ordre d’escalade se change, et un lien ne peut pas être doublé', async () => {
    const patient = await newPatient();
    const paul = await newCaregiver('Paul');
    const luc = await newCaregiver('Luc');
    await link(patient, paul);
    await link(patient, luc);
    const pId = await relationshipId(patient, paul);
    const lId = await relationshipId(patient, luc);
    let list = await patient.client.get('/api/v1/care/caregivers');
    expect(list.body.items.map((r: { firstName: string }) => r.firstName)).toEqual(['Paul', 'Luc']);

    expect(
      (await patient.client.put('/api/v1/care/caregivers/order', { ids: [lId, pId] })).status,
    ).toBe(204);
    list = await patient.client.get('/api/v1/care/caregivers');
    expect(list.body.items.map((r: { firstName: string }) => r.firstName)).toEqual(['Luc', 'Paul']);

    const bad = await patient.client.put('/api/v1/care/caregivers/order', {
      ids: [lId, randomUUID()],
    });
    expect(bad.status).toBe(422);

    // Réinviter un proche déjà lié ne crée pas de second lien.
    await patient.client.post('/api/v1/care/caregivers/invite', {
      phone: paul.phone,
      permissions: ALL,
    });
    expect(
      await prisma.careRelationship.count({
        where: {
          patientId: patient.userId,
          caregiverId: paul.userId,
          status: { in: ['ACTIVE', 'INVITED'] },
        },
      }),
    ).toBe(1);
  });
});

describe('scénario 2 : prise non confirmée → rappels puis alerte au proche', () => {
  it.skipIf(!dayViewHasMissed)(
    'alerte le proche n° 1 une seule fois, avec un texte neutre',
    async () => {
      const patient = await newPatient();
      const paul = await newCaregiver('Paul');
      await link(patient, paul);
      pushSpy.mockClear();
      const sms = app.get<MockSmsProvider>(SMS_PROVIDER);
      const smsBefore = sms.sent.length;

      const intakeId = await missedIntake(patient);
      await dispatch();
      await dispatch(); // rejouer le relais ne duplique rien

      const alert = await alertFor(intakeId);
      expect(alert).toMatchObject({ kind: 'INTAKE_UNCONFIRMED', status: 'OPEN', currentRank: 1 });
      const list = await deliveries(alert!.id);
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ caregiverId: paul.userId, pushStatus: 'SENT' });

      const toPaul = pushSpy.mock.calls.map(([input]) => input as { body: string; title: string });
      const alertPush = toPaul.filter((input) => /alerte Salissa/.test(input.body));
      expect(alertPush).toHaveLength(1);
      // Aucun nom de médicament, aucune maladie, jamais « oubli ».
      expect(JSON.stringify(alertPush)).not.toMatch(/Médicament|500 mg|oubli|Marie/i);
      const smsToPaul = sms.sent.slice(smsBefore).filter((m) => m.to === `+242${paul.phone}`);
      for (const message of smsToPaul) expect(message.body).not.toMatch(/Médicament|oubli/i);

      // Le proche lit l'alerte : « prise non confirmée », jamais « oubli ».
      const seen = await paul.client.get(`/api/v1/care/patients/${patient.userId}/alerts`);
      expect(seen.body.items).toHaveLength(1);
      const dash = await paul.client.get(`/api/v1/care/patients/${patient.userId}/dashboard`);
      expect(dash.body.summary.unconfirmed).toBe(1);
      expect(JSON.stringify(dash.body)).not.toMatch(/oubli/i);
    },
  );

  it('ne prévient pas un proche sans le droit de recevoir les alertes', async () => {
    const patient = await newPatient();
    const paul = await newCaregiver('Paul');
    await link(patient, paul, ['VIEW_INTAKES']);
    const intakeId = await missedIntake(patient);
    await dispatch();
    const alert = await alertFor(intakeId);
    expect(alert?.status).toBe('EXHAUSTED');
    expect(await deliveries(alert!.id)).toHaveLength(0);
  });

  it('escalade vers le proche suivant sans réponse, et s’arrête quand quelqu’un répond', async () => {
    const patient = await newPatient();
    const paul = await newCaregiver('Paul');
    const luc = await newCaregiver('Luc');
    await link(patient, paul);
    await link(patient, luc);
    const intakeId = await missedIntake(patient);
    await dispatch();
    const alert = (await alertFor(intakeId))!;

    // Avant le délai (20 min) : personne de plus.
    await alertsSvc().processDue(minutesFromNow(10));
    expect(await deliveries(alert.id)).toHaveLength(1);
    // Après le délai : le proche n° 2.
    await alertsSvc().processDue(minutesFromNow(21));
    expect((await deliveries(alert.id)).map((d) => d.caregiverId)).toEqual([
      paul.userId,
      luc.userId,
    ]);

    // Luc s'en occupe : plus aucune escalade, l'alerte est traitée.
    const handled = await luc.client.post(`/api/v1/care/alerts/${alert.id}/respond`, {
      response: 'HANDLING',
    });
    expect(handled.status).toBe(204);
    expect((await prisma.careAlert.findUniqueOrThrow({ where: { id: alert.id } })).status).toBe(
      'ANSWERED',
    );
    await alertsSvc().processDue(minutesFromNow(90));
    expect(await deliveries(alert.id)).toHaveLength(2);
  });

  it.skipIf(!dayViewHasMissed)(
    'se referme quand la prise est confirmée (par le patient ou déclarée par un proche)',
    async () => {
      const patient = await newPatient();
      const paul = await newCaregiver('Paul');
      const luc = await newCaregiver('Luc');
      await link(patient, paul);
      await link(patient, luc);
      const first = await missedIntake(patient);
      await dispatch();
      // Le patient confirme tardivement : l'alerte se ferme.
      const taken = await patient.client.post('/api/v1/intakes/events', {
        events: [
          {
            eventId: randomUUID(),
            intakeId: first,
            type: 'TAKE',
            occurredAt: new Date().toISOString(),
          },
        ],
      });
      expect(taken.body.results[0].outcome).toBe('applied');
      expect((await alertFor(first))!.status).toBe('CLOSED');
      await alertsSvc().processDue(minutesFromNow(60));
      expect(await deliveries((await alertFor(first))!.id)).toHaveLength(1);

      // Un proche note « je l'ai vue la prendre » : prise déclarée, distincte de celle du patient.
      const second = await missedIntake(patient);
      await dispatch();
      const declared = await paul.client.post(
        `/api/v1/care/patients/${patient.userId}/intakes/${second}/declare`,
        {},
      );
      expect(declared.status).toBe(201);
      expect(declared.body.intake).toMatchObject({ status: 'TAKEN', declaredByCaregiver: true });
      const row = await prisma.intake.findUniqueOrThrow({ where: { id: second } });
      expect(row.actor).toBe('CAREGIVER');
      const journal = await prisma.intakeEvent.findFirstOrThrow({
        where: { intakeId: second, actor: 'CAREGIVER' },
      });
      expect(journal.actorUserId).toBe(paul.userId);
      expect((await alertFor(second))!.status).toBe('CLOSED');
      // Le patient voit que c'est un proche qui l'a noté.
      const today = await patient.client.get('/api/v1/intakes/today');
      const mine = today.body.items.find((i: { id: string }) => i.id === second);
      expect(mine.declaredByCaregiver).toBe(true);
    },
  );

  it('« Envoyer un rappel » est neutre et limité en fréquence', async () => {
    const patient = await newPatient();
    await subscribe(patient);
    const paul = await newCaregiver('Paul');
    await link(patient, paul);
    pushSpy.mockClear();
    const first = await paul.client.post(`/api/v1/care/patients/${patient.userId}/reminders`, {});
    expect(first.status).toBe(204);
    expect(pushSpy).toHaveBeenCalledTimes(1);
    expect((pushSpy.mock.calls[0]![0] as { body: string }).body).toBe(
      'C’est l’heure de votre rappel Salissa.',
    );
    const second = await paul.client.post(`/api/v1/care/patients/${patient.userId}/reminders`, {});
    expect(second.status).toBe(429);
    expect(second.body.code).toBe('nudge_too_soon');
  });
});

describe('scénario 3 : un accès révoqué est perdu immédiatement', () => {
  it('le proche révoqué ne voit plus rien, ne répond plus et n’est plus alerté', async () => {
    const patient = await newPatient();
    const paul = await newCaregiver('Paul');
    await link(patient, paul);
    const base = `/api/v1/care/patients/${patient.userId}`;
    expect((await paul.client.get(`${base}/dashboard`)).status).toBe(200);

    // Une alerte déjà reçue, avant la révocation.
    const firstIntake = await missedIntake(patient);
    await dispatch();
    const firstAlert = (await alertFor(firstIntake))!;

    const revoked = await patient.client.delete(
      `/api/v1/care/caregivers/${await relationshipId(patient, paul)}`,
    );
    expect(revoked.status).toBe(204);

    // Immédiat : aucune requête suivante n'aboutit, même avec une session encore valide.
    expect((await paul.client.get(`${base}/dashboard`)).status).toBe(404);
    expect((await paul.client.get(`${base}/alerts`)).status).toBe(404);
    expect((await paul.client.post(`${base}/reminders`, {})).status).toBe(404);
    expect((await paul.client.post(`${base}/intakes/${firstIntake}/declare`, {})).status).toBe(404);
    expect(
      (
        await paul.client.post(`/api/v1/care/alerts/${firstAlert.id}/respond`, {
          response: 'HANDLING',
        })
      ).status,
    ).toBe(404);
    const mine = await paul.client.get('/api/v1/care/patients');
    expect(mine.body.items).toHaveLength(0);

    // Plus d'alerte non plus : ni push, ni ligne d'envoi pour la prochaine prise non confirmée.
    pushSpy.mockClear();
    const secondIntake = await missedIntake(patient);
    await dispatch();
    const secondAlert = (await alertFor(secondIntake))!;
    expect(await deliveries(secondAlert.id)).toHaveLength(0);
    expect(
      pushSpy.mock.calls.filter(([i]) => /alerte Salissa/.test((i as { body: string }).body)),
    ).toHaveLength(0);
    expect(secondAlert.status).toBe('EXHAUSTED');
  });

  it('retirer un seul droit coupe seulement ce droit, tout de suite', async () => {
    const patient = await newPatient();
    const paul = await newCaregiver('Paul');
    await link(patient, paul);
    const id = await relationshipId(patient, paul);
    const base = `/api/v1/care/patients/${patient.userId}`;
    expect((await paul.client.get(`${base}/alerts`)).status).toBe(200);

    await patient.client.put(`/api/v1/care/caregivers/${id}/permissions`, {
      permissions: ['VIEW_INTAKES'],
    });
    expect((await paul.client.get(`${base}/alerts`)).status).toBe(403);
    expect((await paul.client.get(`${base}/dashboard`)).status).toBe(200);

    await patient.client.put(`/api/v1/care/caregivers/${id}/permissions`, { permissions: [] });
    expect((await paul.client.get(`${base}/dashboard`)).status).toBe(403);
  });

  it('le proche peut aussi mettre fin au suivi lui-même', async () => {
    const patient = await newPatient();
    const paul = await newCaregiver('Paul');
    await link(patient, paul);
    expect((await paul.client.delete(`/api/v1/care/patients/${patient.userId}`)).status).toBe(204);
    expect(
      (await paul.client.get(`/api/v1/care/patients/${patient.userId}/dashboard`)).status,
    ).toBe(404);
  });
});

describe('scénario 4 : changer un identifiant ne donne accès à rien', () => {
  it('refuse l’accès aux données d’un patient qu’on ne suit pas', async () => {
    const alice = await newPatient('Alice');
    const bob = await newPatient('Bob');
    const paul = await newCaregiver('Paul');
    await link(alice, paul);
    const aliceIntake = await missedIntake(alice);
    const bobIntake = await missedIntake(bob);
    await dispatch();

    const read = await paul.client.get(`/api/v1/care/patients/${bob.userId}/dashboard`);
    expect(read.status).toBe(404);
    // Même réponse qu'un identifiant qui n'existe pas : on ne confirme rien.
    const unknown = await paul.client.get(`/api/v1/care/patients/${randomUUID()}/dashboard`);
    expect(unknown.status).toBe(404);
    expect(unknown.body.code).toBe(read.body.code);

    expect((await paul.client.get(`/api/v1/care/patients/${bob.userId}/alerts`)).status).toBe(404);
    expect(
      (await paul.client.post(`/api/v1/care/patients/${bob.userId}/reminders`, {})).status,
    ).toBe(404);
    // Une prise de Bob présentée sous le patient qu'on suit (Alice) : introuvable.
    const crossed = await paul.client.post(
      `/api/v1/care/patients/${alice.userId}/intakes/${bobIntake}/declare`,
      {},
    );
    expect(crossed.status).toBe(404);
    expect((await prisma.intake.findUniqueOrThrow({ where: { id: bobIntake } })).status).toBe(
      'MISSED',
    );
    // L'alerte de Bob n'appartient pas à Paul.
    const bobAlert = (await alertFor(bobIntake))!;
    expect(
      (await paul.client.post(`/api/v1/care/alerts/${bobAlert.id}/respond`, { response: 'SEEN' }))
        .status,
    ).toBe(404);
    // Et la prise d'Alice n'est pas modifiable par Bob.
    expect(
      (
        await bob.client.post('/api/v1/intakes/events', {
          events: [
            {
              eventId: randomUUID(),
              intakeId: aliceIntake,
              type: 'TAKE',
              occurredAt: new Date().toISOString(),
            },
          ],
        })
      ).body.results[0].outcome,
    ).toBe('rejected');
  });

  it('les routes d’un rôle ne sont pas ouvertes à l’autre', async () => {
    const patient = await newPatient();
    const paul = await newCaregiver('Paul');
    expect((await patient.client.get('/api/v1/care/patients')).status).toBe(403);
    expect((await paul.client.get('/api/v1/care/caregivers')).status).toBe(403);
    expect(
      (await paul.client.post('/api/v1/help', { requestId: randomUUID(), kind: 'CALL_ME' })).status,
    ).toBe(403);
    // Pas de session : refusé.
    const anonymous = new (
      patient.client.constructor as new (a: NestExpressApplication) => typeof patient.client
    )(app);
    expect((await anonymous.get('/api/v1/care/caregivers')).status).toBe(401);
  });

  it('un patient ne lit pas la demande d’aide d’un autre', async () => {
    const alice = await newPatient('Alice');
    const bob = await newPatient('Bob');
    const help = await alice.client.post('/api/v1/help', {
      requestId: randomUUID(),
      kind: 'CALL_ME',
    });
    expect(help.status).toBe(201);
    expect((await bob.client.get(`/api/v1/help/${help.body.id}`)).status).toBe(404);
    expect((await bob.client.post(`/api/v1/help/${help.body.id}/close`, {})).status).toBe(404);
    // Rejouer le même identifiant de demande sous un autre compte ne dévoile rien.
    const replay = await bob.client.post('/api/v1/help', {
      requestId: help.body.id,
      kind: 'CALL_ME',
    });
    expect([201, 404]).toContain(replay.status);
    const sameRequest = await prisma.careAlert.findMany({ where: { patientId: alice.userId } });
    expect(sameRequest).toHaveLength(1);
  });

  it('le journal d’accès montre qui a consulté, et ne se modifie pas', async () => {
    const patient = await newPatient();
    const paul = await newCaregiver('Paul');
    await link(patient, paul);
    await paul.client.get(`/api/v1/care/patients/${patient.userId}/dashboard`);
    const log = await patient.client.get('/api/v1/care/access-log');
    expect(log.status).toBe(200);
    expect(log.body.items[0]).toMatchObject({ firstName: 'Paul', action: 'DASHBOARD_VIEWED' });
    await expect(prisma.dataAccessLog.updateMany({ data: { action: 'X' } })).rejects.toThrow();
    await expect(prisma.dataAccessLog.deleteMany({})).rejects.toThrow();
  });
});

describe('scénario 8 : une demande d’aide sans réponse passe au proche suivant', () => {
  it('prévient le n° 1, puis le n° 2 après le délai, et le patient voit qui a reçu et répondu', async () => {
    const patient = await newPatient('Awa');
    const paul = await newCaregiver('Paul');
    const luc = await newCaregiver('Luc');
    await link(patient, paul);
    await link(patient, luc);
    pushSpy.mockClear();
    const sms = app.get<MockSmsProvider>(SMS_PROVIDER);
    const smsBefore = sms.sent.length;

    const requestId = randomUUID();
    const created = await patient.client.post('/api/v1/help', { requestId, kind: 'FEEL_UNWELL' });
    expect(created.status).toBe(201);
    expect(created.body.deliveries.map((d: { firstName: string }) => d.firstName)).toEqual([
      'Paul',
    ]);

    // Renvoyer la même demande (téléphone qui réessaie) ne prévient personne de plus.
    const again = await patient.client.post('/api/v1/help', { requestId, kind: 'FEEL_UNWELL' });
    expect(again.body.id).toBe(created.body.id);
    expect(await prisma.careAlertDelivery.count({ where: { alertId: created.body.id } })).toBe(1);

    // Le texte reçu ne dit pas de quoi il s'agit.
    const helpPush = pushSpy.mock.calls
      .map(([input]) => (input as { body: string }).body)
      .filter((body) => /demandé de l’aide/.test(body));
    expect(helpPush).toEqual(['Awa a demandé de l’aide sur Salissa. Ouvrez l’application.']);
    for (const message of sms.sent.slice(smsBefore)) {
      expect(message.body).not.toMatch(/mal|malaise|médicament/i);
    }

    // Paul a vu mais ne répond pas vraiment : après 10 min, Luc est prévenu.
    await paul.client.post(`/api/v1/care/alerts/${created.body.id}/respond`, { response: 'SEEN' });
    await alertsSvc().processDue(minutesFromNow(5));
    expect(await deliveries(created.body.id)).toHaveLength(1);
    await alertsSvc().processDue(minutesFromNow(11));
    expect(await deliveries(created.body.id)).toHaveLength(2);

    await luc.client.post(`/api/v1/care/alerts/${created.body.id}/respond`, {
      response: 'HANDLING',
    });
    const view = await patient.client.get(`/api/v1/help/${created.body.id}`);
    expect(view.body.status).toBe('ANSWERED');
    expect(view.body.deliveries).toMatchObject([
      { firstName: 'Paul', seen: true, response: 'SEEN' },
      { firstName: 'Luc', seen: true, response: 'HANDLING' },
    ]);
    const current = await patient.client.get('/api/v1/help/current');
    expect(current.body.help.id).toBe(created.body.id);
  });

  it('dit clairement quand personne n’a pu être prévenu', async () => {
    const lonely = await newPatient();
    const none = await lonely.client.post('/api/v1/help', {
      requestId: randomUUID(),
      kind: 'CALL_ME',
    });
    expect(none.status).toBe(201);
    expect(none.body).toMatchObject({ status: 'EXHAUSTED', noOneToNotify: true, deliveries: [] });

    const patient = await newPatient();
    const paul = await newCaregiver('Paul');
    await link(patient, paul);
    const help = await patient.client.post('/api/v1/help', {
      requestId: randomUUID(),
      kind: 'NO_MEDICATION',
    });
    await alertsSvc().processDue(minutesFromNow(11));
    const view = await patient.client.get(`/api/v1/help/${help.body.id}`);
    // Dernier proche prévenu, sans réponse : l'escalade est épuisée, le patient doit le savoir.
    expect(view.body.status).toBe('EXHAUSTED');
    expect(view.body.deliveries).toHaveLength(1);
  });

  it('le patient peut refermer sa demande, et le délai d’escalade est réglable', async () => {
    const patient = await newPatient();
    const paul = await newCaregiver('Paul');
    const luc = await newCaregiver('Luc');
    await link(patient, paul);
    await link(patient, luc);
    const saved = await patient.client.put('/api/v1/me/reminder-settings', {
      helpEscalationAfterMin: 3,
    });
    expect(saved.status).toBe(200);
    const help = await patient.client.post('/api/v1/help', {
      requestId: randomUUID(),
      kind: 'CALL_ME',
    });
    await alertsSvc().processDue(minutesFromNow(4));
    expect(await deliveries(help.body.id)).toHaveLength(2);

    const second = await patient.client.post('/api/v1/help', {
      requestId: randomUUID(),
      kind: 'CALL_ME',
    });
    expect((await patient.client.post(`/api/v1/help/${second.body.id}/close`, {})).status).toBe(
      204,
    );
    await alertsSvc().processDue(minutesFromNow(30));
    expect(await deliveries(second.body.id)).toHaveLength(1);
    expect((await patient.client.get(`/api/v1/help/${second.body.id}`)).body.status).toBe('CLOSED');
  });

  it('la position n’est partagée que si le patient l’envoie, chiffrée, et effacée après 24 h', async () => {
    const patient = await newPatient();
    const paul = await newCaregiver('Paul');
    await link(patient, paul);
    const without = await patient.client.post('/api/v1/help', {
      requestId: randomUUID(),
      kind: 'CALL_ME',
    });
    const withPlace = await patient.client.post('/api/v1/help', {
      requestId: randomUUID(),
      kind: 'CALL_ME',
      location: { lat: -4.2634, lng: 15.2429 },
    });
    // Un second proche n'est pas concerné ici : on lit côté Paul.
    const seen = await paul.client.get(`/api/v1/care/patients/${patient.userId}/alerts`);
    const byId = new Map(seen.body.items.map((a: { id: string }) => [a.id, a]));
    expect((byId.get(without.body.id) as { location: unknown }).location).toBeNull();
    expect((byId.get(withPlace.body.id) as { location: unknown }).location).toEqual({
      lat: -4.2634,
      lng: 15.2429,
    });
    const row = await prisma.careAlert.findUniqueOrThrow({ where: { id: withPlace.body.id } });
    expect(row.locationEncrypted).not.toMatch(/4\.2634|15\.2429/);

    expect(await alertsSvc().purgeLocations(minutesFromNow(25 * 60))).toBe(1);
    const after = await paul.client.get(`/api/v1/care/patients/${patient.userId}/alerts`);
    expect(after.body.items.every((a: { location: unknown }) => a.location === null)).toBe(true);
  });

  it('expose les numéros d’urgence configurés, sans en inventer', async () => {
    const patient = await newPatient();
    const config = await patient.client.get('/api/v1/help/config');
    expect(config.status).toBe(200);
    expect(Array.isArray(config.body.emergencyNumbers)).toBe(true);
  });
});
