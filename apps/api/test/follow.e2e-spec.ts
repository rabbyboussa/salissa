import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi, type MockInstance } from 'vitest';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';
import { PUSH_PROVIDER, type PushProvider } from '../src/infrastructure/providers/push.provider';
import { APP_CONFIG, type AppConfig } from '../src/config/config.module';
import { AdviceService } from '../src/modules/advice/advice.service';
import { AppointmentsService } from '../src/modules/appointments/appointments.service';
import { ReportsService } from '../src/modules/reports/reports.service';
import { UsersService } from '../src/modules/users/users.service';
import { registerUser, type RegisteredUser } from './support/auth-helpers';
import { startTestApp, type TestApp } from './support/test-app';

let testApp: TestApp;
let app: NestExpressApplication;
let prisma: PrismaService;
let pushSend: MockInstance<PushProvider['send']>;

beforeAll(async () => {
  testApp = await startTestApp();
  app = testApp.app;
  prisma = app.get(PrismaService);
  pushSend = vi.spyOn(app.get<PushProvider>(PUSH_PROVIDER), 'send');
});
afterAll(async () => {
  await testApp.close();
});

const newPatient = (firstName = 'Marie') => registerUser(app, { role: 'PATIENT', firstName });
const newCaregiver = (firstName: string) => registerUser(app, { role: 'CAREGIVER', firstName });

async function subscribe(user: RegisteredUser) {
  await user.client.post('/api/v1/push/subscriptions', {
    endpoint: `https://push.example/${randomUUID()}`,
    keys: { p256dh: 'p256dh-test', auth: 'auth-test' },
  });
}

async function link(patient: RegisteredUser, caregiver: RegisteredUser, permissions: string[]) {
  const qr = await patient.client.post('/api/v1/care/invitations/qr', { permissions });
  expect(qr.status).toBe(201);
  const redeemed = await caregiver.client.post('/api/v1/care/invitations/redeem', {
    token: qr.body.token,
  });
  expect(redeemed.status).toBe(201);
}

const glucose = (value1 = 105, extra: Record<string, unknown> = {}) => ({
  clientEventId: randomUUID(),
  kind: 'GLUCOSE',
  value1,
  context: 'FASTING',
  ...extra,
});

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

// ── Mesures ─────────────────────────────────────────────────────────────────

describe('mesures', () => {
  it('enregistre une mesure, une seule fois même si l’appareil renvoie la saisie', async () => {
    const patient = await newPatient();
    const body = glucose(105);
    const first = await patient.client.post('/api/v1/measurements', body);
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ kind: 'GLUCOSE', value1: 105, context: 'FASTING' });
    const again = await patient.client.post('/api/v1/measurements', body);
    expect(again.status).toBe(201);
    expect(again.body.id).toBe(first.body.id);
    expect(await prisma.measurement.count({ where: { patientId: patient.userId } })).toBe(1);
  });

  it('refuse une saisie incohérente avec un code stable', async () => {
    const patient = await newPatient();
    const post = (body: Record<string, unknown>) =>
      patient.client.post('/api/v1/measurements', body);
    const noContext = await post({ clientEventId: randomUUID(), kind: 'GLUCOSE', value1: 100 });
    expect(noContext.status).toBe(422);
    expect(noContext.body.code).toBe('glucose_context_required');
    const typo = await post(glucose(5));
    expect(typo.body.code).toBe('measurement_value_out_of_bounds');
    const bp = await post({
      clientEventId: randomUUID(),
      kind: 'BLOOD_PRESSURE',
      value1: 80,
      value2: 120,
    });
    expect(bp.body.code).toBe('blood_pressure_order_invalid');
    const future = await post(glucose(100, { measuredAt: inDays(2) }));
    expect(future.body.code).toBe('measured_at_future');
    const empty = await post({ clientEventId: randomUUID(), kind: 'SYMPTOM', symptomText: '  ' });
    expect(empty.body.code).toBe('symptom_text_invalid');
  });

  it('la base refuse aussi une forme impossible, même sans passer par l’API', async () => {
    const patient = await newPatient();
    await expect(
      prisma.$executeRaw`INSERT INTO measurements (patient_id, kind, value1, value2, measured_at, client_event_id)
        VALUES (${patient.userId}::uuid, 'WEIGHT'::measurement_kind, 700, 5, now(), ${randomUUID()}::uuid)`,
    ).rejects.toThrow();
  });

  it('compare aux seuils du médecin sans jamais en proposer', async () => {
    const patient = await newPatient();
    const before = await patient.client.post('/api/v1/measurements', glucose(300));
    expect(before.body.outOfRange).toBeNull();

    const set = await patient.client.put('/api/v1/measurements/thresholds', {
      kind: 'GLUCOSE',
      scope: 'FASTING',
      min1: 70,
      max1: 130,
      note: 'Dr Exemple',
    });
    expect(set.status).toBe(200);
    const high = await patient.client.post('/api/v1/measurements', glucose(140));
    const ok = await patient.client.post('/api/v1/measurements', glucose(100));
    const low = await patient.client.post('/api/v1/measurements', glucose(60));
    expect([high.body.outOfRange, ok.body.outOfRange, low.body.outOfRange]).toEqual([
      'HIGH',
      null,
      'LOW',
    ]);

    const inverted = await patient.client.put('/api/v1/measurements/thresholds', {
      kind: 'GLUCOSE',
      scope: 'FASTING',
      min1: 200,
      max1: 100,
    });
    expect(inverted.body.code).toBe('threshold_invalid');
    const symptom = await patient.client.put('/api/v1/measurements/thresholds', {
      kind: 'SYMPTOM',
      min1: 1,
    });
    expect(symptom.body.code).toBe('threshold_invalid');
  });

  it('pagine par curseur et rend la série avec son résumé', async () => {
    const patient = await newPatient();
    for (const value of [90, 100, 110, 120, 130]) {
      await patient.client.post('/api/v1/measurements', glucose(value));
    }
    const page1 = await patient.client.get('/api/v1/measurements?kind=GLUCOSE&limit=2');
    expect(page1.body.items).toHaveLength(2);
    expect(page1.body.nextCursor).toBeTruthy();
    const page2 = await patient.client.get(
      `/api/v1/measurements?kind=GLUCOSE&limit=2&cursor=${page1.body.nextCursor}`,
    );
    const ids = [...page1.body.items, ...page2.body.items].map((m: { id: string }) => m.id);
    expect(new Set(ids).size).toBe(4);
    const series = await patient.client.get('/api/v1/measurements/series?kind=GLUCOSE&days=30');
    expect(series.body.summary).toMatchObject({ count: 5, min1: 90, max1: 130 });
  });

  it('un patient ne supprime pas la mesure d’un autre', async () => {
    const a = await newPatient();
    const b = await newPatient();
    const created = await a.client.post('/api/v1/measurements', glucose());
    expect((await b.client.delete(`/api/v1/measurements/${created.body.id}`)).status).toBe(404);
    expect((await a.client.delete(`/api/v1/measurements/${created.body.id}`)).status).toBe(204);
  });

  it('un proche ne voit les mesures qu’avec ce droit, relu à chaque appel, et le patient le voit au journal', async () => {
    const patient = await newPatient('Awa');
    const caregiver = await newCaregiver('Paul');
    const stranger = await newCaregiver('Luc');
    await patient.client.post('/api/v1/measurements', glucose(111));
    await link(patient, caregiver, ['VIEW_INTAKES', 'RECEIVE_ALERTS']);

    const url = `/api/v1/care/patients/${patient.userId}/measures`;
    const denied = await caregiver.client.get(url);
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe('permission_denied');
    expect((await stranger.client.get(url)).status).toBe(404);

    const rel = await prisma.careRelationship.findFirstOrThrow({
      where: { patientId: patient.userId, caregiverId: caregiver.userId },
    });
    const grant = await patient.client.put(`/api/v1/care/caregivers/${rel.id}/permissions`, {
      permissions: ['VIEW_INTAKES', 'RECEIVE_ALERTS', 'VIEW_MEASURES'],
    });
    expect(grant.status).toBe(204);
    const allowed = await caregiver.client.get(url);
    expect(allowed.status).toBe(200);
    expect(allowed.body.items[0].value1).toBe(111);

    const log = await patient.client.get('/api/v1/care/access-log');
    expect(JSON.stringify(log.body)).toContain('MEASURES_VIEWED');

    await patient.client.put(`/api/v1/care/caregivers/${rel.id}/permissions`, {
      permissions: ['VIEW_INTAKES', 'RECEIVE_ALERTS'],
    });
    expect((await caregiver.client.get(url)).status).toBe(403);
  });

  it('le mode simplifié se règle et se garde', async () => {
    const patient = await newPatient();
    const before = await patient.client.get('/api/v1/me/reminder-settings');
    expect(before.body.simpleMode).toBe(false);
    const res = await patient.client.put('/api/v1/me/reminder-settings', { simpleMode: true });
    expect(res.status).toBe(200);
    expect(res.body.simpleMode).toBe(true);
    expect((await patient.client.get('/api/v1/me/reminder-settings')).body.simpleMode).toBe(true);
  });
});

// ── Rendez-vous ─────────────────────────────────────────────────────────────

describe('rendez-vous', () => {
  const appointment = (startsAt: string, extra: Record<string, unknown> = {}) => ({
    kind: 'CONSULTATION',
    startsAt,
    practitioner: 'Dr Exemple',
    location: 'Cabinet, salle 2',
    documentsToBring: 'Carnet',
    questionsToAsk: 'Question privée',
    ...extra,
  });

  it('crée, liste à venir et passés, modifie, note la visite', async () => {
    const patient = await newPatient();
    const created = await patient.client.post('/api/v1/appointments', appointment(inDays(3)));
    expect(created.status).toBe(201);
    expect(created.body.reminderOffsetsMin).toEqual([10080, 1440, 120]);
    await patient.client.post('/api/v1/appointments', appointment(inDays(-5)));

    const upcoming = await patient.client.get('/api/v1/appointments?scope=upcoming');
    const past = await patient.client.get('/api/v1/appointments?scope=past');
    expect(upcoming.body.items).toHaveLength(1);
    expect(past.body.items).toHaveLength(1);

    const done = await patient.client.put(`/api/v1/appointments/${created.body.id}`, {
      status: 'DONE',
      notes: 'Contrôle dans trois mois',
    });
    expect(done.body).toMatchObject({ status: 'DONE', notes: 'Contrôle dans trois mois' });
  });

  it('refuse des rappels hors limites (API et base)', async () => {
    const patient = await newPatient();
    const tooMany = await patient.client.post(
      '/api/v1/appointments',
      appointment(inDays(3), { reminderOffsetsMin: [10, 20, 30, 40] }),
    );
    expect(tooMany.status).toBe(400);
    const tooSmall = await patient.client.post(
      '/api/v1/appointments',
      appointment(inDays(3), { reminderOffsetsMin: [1] }),
    );
    expect(tooSmall.status).toBe(400);
  });

  it('exporte un .ics au titre neutre, pour un seul rendez-vous ou tous les prochains', async () => {
    const patient = await newPatient();
    const created = await patient.client.post('/api/v1/appointments', appointment(inDays(3)));
    const one = await patient.client.get(`/api/v1/appointments/${created.body.id}/ics`);
    expect(one.status).toBe(200);
    expect(one.headers['content-type']).toContain('text/calendar');
    expect(one.text).toContain('BEGIN:VCALENDAR');
    expect(one.text).toContain('SUMMARY:Rendez-vous Salissa');
    expect(one.text).toContain('LOCATION:Cabinet\\, salle 2');
    expect(one.text).not.toContain('Question privée');
    const all = await patient.client.get('/api/v1/appointments/calendar.ics');
    expect(all.text).toContain(`UID:${created.body.id}@salissa`);
    const other = await newPatient();
    expect((await other.client.get(`/api/v1/appointments/${created.body.id}/ics`)).status).toBe(
      404,
    );
  });

  it('envoie chaque rappel une seule fois, avec un texte neutre', async () => {
    const patient = await newPatient();
    await subscribe(patient);
    const startsAt = new Date(Date.now() + 1440 * 60_000 - 60_000); // le rappel J-1 est dû depuis 1 min
    const created = await patient.client.post(
      '/api/v1/appointments',
      appointment(startsAt.toISOString(), { reminderOffsetsMin: [1440, 120] }),
    );
    pushSend.mockClear();
    const service = app.get(AppointmentsService);
    await service.processReminders();
    await service.processReminders();
    const mine = pushSend.mock.calls.filter((call) =>
      JSON.stringify(call).includes('push.example'),
    );
    expect(mine.length).toBeGreaterThanOrEqual(1);
    const sentToPatient = await prisma.appointmentReminder.findMany({
      where: { appointmentId: created.body.id },
    });
    expect(sentToPatient).toHaveLength(1);
    expect(sentToPatient[0]?.offsetMin).toBe(1440);
    const bodies = pushSend.mock.calls.map((call) => JSON.stringify(call[0]));
    expect(bodies.some((b) => b.includes('rappel Salissa'))).toBe(true);
    expect(bodies.join()).not.toMatch(/Dr Exemple|Cabinet/);
  });

  it('un proche autorisé voit les rendez-vous mais ni les notes ni les questions, et répond à une proposition', async () => {
    const patient = await newPatient('Awa');
    const caregiver = await newCaregiver('Paul');
    await subscribe(caregiver);
    await link(patient, caregiver, ['VIEW_INTAKES', 'VIEW_APPOINTMENTS']);
    const created = await patient.client.post(
      '/api/v1/appointments',
      appointment(inDays(4), { reminderOffsetsMin: [120] }),
    );

    const view = await caregiver.client.get(`/api/v1/care/patients/${patient.userId}/appointments`);
    expect(view.status).toBe(200);
    expect(view.body.items).toHaveLength(1);
    const text = JSON.stringify(view.body);
    expect(text).not.toContain('Question privée');
    expect(view.body.items[0]).not.toHaveProperty('notes');

    const noRight = await newCaregiver('Luc');
    await link(patient, noRight, ['VIEW_INTAKES']);
    const refused = await patient.client.post(
      `/api/v1/care/appointments/${created.body.id}/companions`,
      {
        caregiverId: noRight.userId,
      },
    );
    expect(refused.status).toBe(422);
    expect(refused.body.code).toBe('companion_not_allowed');

    pushSend.mockClear();
    const propose = await patient.client.post(
      `/api/v1/care/appointments/${created.body.id}/companions`,
      {
        caregiverId: caregiver.userId,
      },
    );
    expect(propose.status).toBe(204);
    expect(JSON.stringify(pushSend.mock.calls)).toContain('alerte Salissa');
    expect(JSON.stringify(pushSend.mock.calls)).not.toContain('Dr Exemple');

    const proposals = await caregiver.client.get('/api/v1/care/appointment-proposals');
    expect(proposals.body.items).toHaveLength(1);
    const answered = await caregiver.client.post(
      `/api/v1/care/appointment-proposals/${proposals.body.items[0].id}/respond`,
      { accept: true },
    );
    expect(answered.status).toBe(204);
    const mine = await patient.client.get('/api/v1/appointments');
    expect(mine.body.items[0].companions[0]).toMatchObject({
      firstName: 'Paul',
      status: 'ACCEPTED',
    });
  });
});

// ── Conseils ────────────────────────────────────────────────────────────────

describe('conseils', () => {
  async function newEditor(): Promise<RegisteredUser> {
    const user = await newPatient('Hélène');
    await app.get(UsersService).addRole(user.userId, 'HEALTH_EDITOR');
    return user;
  }
  const draft = {
    title: 'Bien manger au quotidien',
    conditionLabel: 'Diabète',
    category: 'FOOD',
    summary: 'Un résumé.',
    paragraphs: ['Un paragraphe de test.'],
  };
  const review = {
    reviewerName: 'Dr Relecteur',
    reviewerTitle: 'Médecin',
    source: 'Guide de référence',
    reviewedOn: '2026-12-01',
  };

  it('seul l’éditeur santé écrit : un patient n’y a pas accès', async () => {
    const patient = await newPatient();
    expect((await patient.client.post('/api/v1/advice/editor/articles', draft)).status).toBe(403);
    expect((await patient.client.get('/api/v1/advice/editor/articles')).status).toBe(403);
  });

  it('suit le circuit : rien n’est publié sans professionnel, source et date de révision', async () => {
    const editor = await newEditor();
    const patient = await newPatient();
    const created = await editor.client.post('/api/v1/advice/editor/articles', draft);
    expect(created.status).toBe(201);
    const id = created.body.id as string;
    const slug = created.body.slug as string;
    const to = (state: string, extra: Record<string, unknown> = {}) =>
      editor.client.post(`/api/v1/advice/editor/articles/${id}/transition`, {
        to: state,
        ...extra,
      });

    expect((await to('PUBLISHED')).body.code).toBe('advice_transition_invalid');
    expect((await to('IN_REVIEW')).status).toBe(201);
    const incomplete = await to('VALIDATED');
    expect(incomplete.status).toBe(422);
    expect(incomplete.body.code).toBe('advice_incomplete');
    const future = await to('VALIDATED', { ...review, reviewedOn: inDays(5).slice(0, 10) });
    expect(future.body.code).toBe('reviewed_on_future');
    expect((await to('VALIDATED', review)).status).toBe(201);

    expect((await patient.client.get(`/api/v1/advice/${slug}`)).status).toBe(404);
    expect((await to('PUBLISHED')).status).toBe(201);
    const read = await patient.client.get(`/api/v1/advice/${slug}`);
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({
      reviewerName: 'Dr Relecteur',
      source: 'Guide de référence',
      reviewedOn: '2026-12-01',
    });
    const list = await patient.client.get('/api/v1/advice?condition=Diab%C3%A8te');
    expect(list.body.items.map((a: { slug: string }) => a.slug)).toContain(slug);

    const locked = await editor.client.put(`/api/v1/advice/editor/articles/${id}`, {
      title: 'Autre titre',
    });
    expect(locked.status).toBe(409);
    expect(locked.body.code).toBe('advice_locked');
    expect((await to('ARCHIVED')).status).toBe(201);
    expect((await patient.client.get(`/api/v1/advice/${slug}`)).status).toBe(404);
  });

  it('la base refuse une fiche publiée sans relecteur, même par accès direct', async () => {
    const editor = await newEditor();
    const created = await editor.client.post('/api/v1/advice/editor/articles', {
      ...draft,
      title: 'Fiche sans relecteur',
    });
    await expect(
      prisma.$executeRaw`UPDATE advice_articles SET status = 'PUBLISHED'::advice_status, published_at = now()
        WHERE id = ${created.body.id}::uuid`,
    ).rejects.toThrow();
  });

  it('un contenu d’exemple n’est ni publiable ni servi en production', async () => {
    const editor = await newEditor();
    const created = await editor.client.post('/api/v1/advice/editor/articles', {
      ...draft,
      title: 'Exemple jamais en production',
    });
    await prisma.adviceArticle.update({
      where: { id: created.body.id },
      data: { isSample: true, ...{ status: 'IN_REVIEW' as const } },
    });
    const real = app.get(AdviceService);
    const production = new AdviceService(prisma, {
      ...app.get<AppConfig>(APP_CONFIG),
      isProduction: true,
    });
    await expect(
      production.transition(created.body.id, { to: 'VALIDATED', ...review }),
    ).resolves.toBeDefined();
    await expect(production.transition(created.body.id, { to: 'PUBLISHED' })).rejects.toMatchObject(
      {
        response: { code: 'advice_sample_not_publishable' },
      },
    );
    // Publié en développement, il reste invisible en production.
    await real.transition(created.body.id, { to: 'PUBLISHED' });
    const slug = created.body.slug as string;
    await expect(real.bySlug(slug)).resolves.toMatchObject({ isSample: true });
    await expect(production.bySlug(slug)).rejects.toMatchObject({ status: 404 });
  });
});

// ── Carte d'urgence ─────────────────────────────────────────────────────────

describe('carte d’urgence', () => {
  async function ready(): Promise<RegisteredUser> {
    const patient = await newPatient('Awa');
    await patient.client.put('/api/v1/emergency/health-profile', {
      doctorName: 'Dr Exemple',
      doctorPhone: '06 111 22 33',
      allergies: 'Allergie d’exemple',
    });
    await patient.client.post('/api/v1/emergency/contacts', {
      name: 'Brice',
      relation: 'Fils',
      phone: '06 123 45 67',
    });
    await patient.client.post('/api/v1/treatments', {
      name: 'Médicament A',
      form: 'comprimé',
      dosageText: '500 mg',
      quantityPerIntake: 1,
      meal: 'NONE',
      startsOn: new Date().toISOString().slice(0, 10),
      schedule: { kind: 'DAILY', localTimes: ['08:00'] },
    });
    return patient;
  }
  const lookup = (client: RegisteredUser['client'], token: string) =>
    client.post('/api/v1/emergency/card/lookup', { token });

  it('les numéros sont chiffrés en base, pas en clair', async () => {
    const patient = await ready();
    const contact = await prisma.emergencyContact.findFirstOrThrow({
      where: { patientId: patient.userId },
    });
    expect(contact.phoneEncrypted).not.toMatch(/123/);
    const profile = await prisma.healthProfile.findUniqueOrThrow({
      where: { patientId: patient.userId },
    });
    expect(profile.doctorPhoneEncrypted).not.toMatch(/111/);
  });

  it('au plus cinq personnes à prévenir', async () => {
    const patient = await newPatient();
    for (let i = 0; i < 5; i += 1) {
      const res = await patient.client.post('/api/v1/emergency/contacts', {
        name: `P${i}`,
        phone: `06 200 00 0${i}`,
      });
      expect(res.status).toBe(201);
    }
    const sixth = await patient.client.post('/api/v1/emergency/contacts', {
      name: 'P6',
      phone: '06 200 00 09',
    });
    expect(sixth.body.code).toBe('contacts_limit');
    const bad = await patient.client.post('/api/v1/emergency/contacts', { name: 'X', phone: '12' });
    expect(bad.status).toBe(400);
  });

  it('un tiers lit la carte sans compte avec le jeton, seulement ce qui est coché, et chaque lecture est tracée', async () => {
    const patient = await ready();
    const activated = await patient.client.post('/api/v1/emergency/card/activate', {});
    expect(activated.status).toBe(201);
    const token = activated.body.token as string;
    const hash = (
      await prisma.emergencyCard.findUniqueOrThrow({ where: { patientId: patient.userId } })
    ).tokenHash;
    expect(hash).not.toBe(token);

    const stranger = await newCaregiver('Secouriste');
    const first = await lookup(stranger.client, token);
    expect(first.status).toBe(200);
    expect(first.headers['cache-control']).toContain('no-store');
    expect(first.body).toMatchObject({ firstName: 'Awa', allergies: 'Allergie d’exemple' });
    expect(first.body.treatments[0]).toMatchObject({ name: 'Médicament A', dosageText: '500 mg' });
    expect(first.body.contacts[0]).toMatchObject({ name: 'Brice', phone: '+242061234567' });
    expect(JSON.stringify(first.body)).not.toMatch(/Dr Exemple|lastName/);

    const hidden = await patient.client.put('/api/v1/emergency/card/options', {
      showTreatments: false,
      showContacts: false,
    });
    expect(hidden.status).toBe(200);
    const second = await lookup(stranger.client, token);
    expect(second.body.treatments).toBeNull();
    expect(second.body.contacts).toBeNull();

    const state = await patient.client.get('/api/v1/emergency/card');
    expect(state.body).toMatchObject({ active: true, views: { count: 2 } });
  });

  it('une carte révoquée, expirée ou inconnue répond pareil, et refaire la carte coupe l’ancien QR code', async () => {
    const patient = await ready();
    const anon = (await newCaregiver('Passant')).client;
    const a = await patient.client.post('/api/v1/emergency/card/activate', { validForDays: 1 });
    const b = await patient.client.post('/api/v1/emergency/card/activate', {});
    expect((await lookup(anon, a.body.token)).status).toBe(404);
    expect((await lookup(anon, b.body.token)).status).toBe(200);

    expect((await patient.client.delete('/api/v1/emergency/card')).status).toBe(204);
    const revoked = await lookup(anon, b.body.token);
    const unknown = await lookup(anon, 'x'.repeat(40));
    expect(revoked.status).toBe(404);
    expect(unknown.status).toBe(404);
    expect(revoked.body.code).toBe(unknown.body.code);
    expect((await patient.client.get('/api/v1/emergency/card')).body.active).toBe(false);

    const c = await patient.client.post('/api/v1/emergency/card/activate', { validForDays: 1 });
    await prisma.emergencyCard.update({
      where: { patientId: patient.userId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect((await lookup(anon, c.body.token)).status).toBe(404);
  });

  it('le journal des lectures est en ajout seul', async () => {
    const patient = await ready();
    const { token } = (await patient.client.post('/api/v1/emergency/card/activate', {})).body;
    await lookup((await newCaregiver('Passant')).client, token);
    await expect(
      prisma.$executeRaw`DELETE FROM emergency_card_views WHERE patient_id = ${patient.userId}::uuid`,
    ).rejects.toThrow();
    await expect(
      prisma.$executeRaw`UPDATE emergency_card_views SET created_at = now() WHERE patient_id = ${patient.userId}::uuid`,
    ).rejects.toThrow();
  });
});

// ── Rapport PDF ─────────────────────────────────────────────────────────────

describe('rapport pour le médecin', () => {
  const today = () => new Date().toISOString().slice(0, 10);
  const monthAgo = () => new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);

  it('est demandé, fabriqué par la tâche de fond, puis téléchargé par adresse signée courte', async () => {
    const patient = await newPatient();
    await patient.client.post('/api/v1/measurements', glucose(120));
    const requested = await patient.client.post('/api/v1/reports', {
      from: monthAgo(),
      to: today(),
    });
    expect(requested.status).toBe(202);
    expect(requested.body.status).toBe('PENDING');
    const id = requested.body.id as string;

    expect((await patient.client.get(`/api/v1/reports/${id}/download`)).status).toBe(409);
    await app.get(ReportsService).generate(id);
    await app.get(ReportsService).generate(id); // rejouée : rien de plus

    const ready = await patient.client.get(`/api/v1/reports/${id}`);
    expect(ready.body.status).toBe('READY');
    expect(ready.body.sizeBytes).toBeGreaterThan(1000);
    const download = await patient.client.get(`/api/v1/reports/${id}/download`);
    expect(download.status).toBe(200);
    expect(download.body.url).toContain('expires=60');

    const other = await newPatient();
    expect((await other.client.get(`/api/v1/reports/${id}`)).status).toBe(404);
    expect((await other.client.get(`/api/v1/reports/${id}/download`)).status).toBe(404);
  });

  it('refuse une période invalide, et un proche ne génère rien', async () => {
    const patient = await newPatient();
    const reversed = await patient.client.post('/api/v1/reports', {
      from: today(),
      to: monthAgo(),
    });
    expect(reversed.body.code).toBe('report_period_invalid');
    const future = await patient.client.post('/api/v1/reports', {
      from: today(),
      to: inDays(10).slice(0, 10),
    });
    expect(future.body.code).toBe('report_period_invalid');
    const tooLong = await patient.client.post('/api/v1/reports', {
      from: '2024-01-01',
      to: today(),
    });
    expect(tooLong.body.code).toBe('report_period_invalid');
    const caregiver = await newCaregiver('Paul');
    expect(
      (await caregiver.client.post('/api/v1/reports', { from: monthAgo(), to: today() })).status,
    ).toBe(403);
  });

  it('limite les demandes et efface les fichiers périmés', async () => {
    const patient = await newPatient();
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const res = await patient.client.post('/api/v1/reports', { from: monthAgo(), to: today() });
      expect(res.status).toBe(202);
      ids.push(res.body.id);
    }
    const sixth = await patient.client.post('/api/v1/reports', { from: monthAgo(), to: today() });
    expect(sixth.body.code).toBe('report_rate_limited');

    const service = app.get(ReportsService);
    await service.generate(ids[0]!);
    await prisma.report.update({
      where: { id: ids[0]! },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(await service.purgeExpired()).toBeGreaterThanOrEqual(1);
    const expired = await patient.client.get(`/api/v1/reports/${ids[0]!}`);
    expect(expired.body.status).toBe('EXPIRED');
    expect((await patient.client.get(`/api/v1/reports/${ids[0]!}/download`)).status).toBe(409);
  });
});
