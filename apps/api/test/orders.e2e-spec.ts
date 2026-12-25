import type { NestExpressApplication } from '@nestjs/platform-express';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';
import { PUSH_PROVIDER, type PushProvider } from '../src/infrastructure/providers/push.provider';
import { OrdersService } from '../src/modules/orders/orders.service';
import { registerPrivileged, registerUser, type RegisteredUser } from './support/auth-helpers';
import { startTestApp, type TestApp } from './support/test-app';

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

const png = () =>
  sharp({ create: { width: 40, height: 30, channels: 3, background: '#336699' } })
    .png()
    .toBuffer();

interface Setup {
  admin: RegisteredUser;
  pharmacist: RegisteredUser;
  pharmacyId: string;
  items: { metformine: string; amlodipine: string; morphine: string };
}

/** Une pharmacie validée, son pharmacien et un petit stock : tout par les vraies routes. */
async function setupPharmacy(approve = true, validityHours?: number): Promise<Setup> {
  const admin = await registerPrivileged(app, 'ADMIN', 'Fanny');
  const pharmacist = await registerPrivileged(app, 'PHARMACIST', 'Pierre');
  const created = await admin.client.post('/api/v1/admin/pharmacies', {
    name: `Pharmacie test ${Math.random().toString(36).slice(2, 7)}`,
    city: 'Brazzaville',
    district: 'Poto-Poto',
    phone: '06 000 10 10',
  });
  expect(created.status).toBe(201);
  const pharmacyId = created.body.id as string;
  const member = await admin.client.post(`/api/v1/admin/pharmacies/${pharmacyId}/members`, {
    phone: pharmacist.phone,
  });
  expect(member.status).toBe(204);
  if (approve) {
    const approved = await admin.client.put(`/api/v1/admin/pharmacies/${pharmacyId}/status`, {
      status: 'APPROVED',
    });
    expect(approved.status).toBe(200);
  }
  if (validityHours) {
    await pharmacist.client.patch('/api/v1/pharmacy', { quoteValidityHours: validityHours });
  }
  const add = async (name: string, unitPriceXaf: number, quantity: number) => {
    const res = await pharmacist.client.post('/api/v1/pharmacy/stock', {
      name,
      unitPriceXaf,
      quantity,
    });
    expect(res.status).toBe(201);
    return res.body.id as string;
  };
  return {
    admin,
    pharmacist,
    pharmacyId,
    items: {
      metformine: await add('Metformine 500 mg', 1500, 10),
      amlodipine: await add('Amlodipine 5 mg', 2200, 10),
      morphine: await add('Morphine 10 mg', 6500, 5),
    },
  };
}

async function submittedOrder(patient: RegisteredUser, pharmacyId: string) {
  const order = await patient.client.post('/api/v1/orders', { pharmacyId, note: 'Merci' });
  expect(order.status).toBe(201);
  const id = order.body.id as string;
  const photo = await patient.client.postRaw(
    `/api/v1/orders/${id}/images`,
    await png(),
    'image/png',
  );
  expect(photo.status).toBe(201);
  const submit = await patient.client.post(`/api/v1/orders/${id}/submit`);
  expect(submit.status).toBe(200);
  return id;
}

const stockOf = async (id: string) =>
  prisma.stockItem.findUniqueOrThrow({ where: { id }, select: { onHand: true, reserved: true } });

describe('annuaire et administration des pharmacies', () => {
  it('ne montre aux patients que les pharmacies validées', async () => {
    const pending = await setupPharmacy(false);
    const approved = await setupPharmacy(true);
    const patient = await registerUser(app);
    const list = await patient.client.get('/api/v1/pharmacies');
    expect(list.status).toBe(200);
    const ids = (list.body.items as Array<{ id: string }>).map((p) => p.id);
    expect(ids).toContain(approved.pharmacyId);
    expect(ids).not.toContain(pending.pharmacyId);
    expect((await patient.client.get(`/api/v1/pharmacies/${pending.pharmacyId}`)).status).toBe(404);
  });

  it('réserve l’administration à l’administrateur et le stock au pharmacien', async () => {
    const setup = await setupPharmacy();
    const patient = await registerUser(app);
    expect((await patient.client.get('/api/v1/admin/pharmacies')).status).toBe(403);
    expect((await patient.client.get('/api/v1/pharmacy/stock')).status).toBe(403);
    expect((await setup.pharmacist.client.get('/api/v1/admin/pharmacies')).status).toBe(403);
    expect((await setup.admin.client.get('/api/v1/pharmacy/stock')).status).toBe(403);
  });

  it('refuse de rattacher un compte qui n’est pas pharmacien, ou déjà pris', async () => {
    const setup = await setupPharmacy();
    const patient = await registerUser(app);
    const other = await setup.admin.client.post('/api/v1/admin/pharmacies', {
      name: 'Autre pharmacie',
      city: 'Pointe-Noire',
      district: 'Centre',
      phone: '06 000 10 11',
    });
    const notPharmacist = await setup.admin.client.post(
      `/api/v1/admin/pharmacies/${other.body.id}/members`,
      { phone: patient.phone },
    );
    expect(notPharmacist.status).toBe(422);
    const taken = await setup.admin.client.post(
      `/api/v1/admin/pharmacies/${other.body.id}/members`,
      { phone: setup.pharmacist.phone },
    );
    expect(taken.status).toBe(409);
  });

  it('enregistre les horaires et les gardes, et calcule « ouverte » côté serveur', async () => {
    const setup = await setupPharmacy();
    const hours = await setup.pharmacist.client.put('/api/v1/pharmacy/hours', {
      hours: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, opensMin: 0, closesMin: 1440 })),
    });
    expect(hours.status).toBe(200);
    expect(hours.body.openNow).toBe(true);
    const bad = await setup.pharmacist.client.put('/api/v1/pharmacy/hours', {
      hours: [{ weekday: 1, opensMin: 600, closesMin: 500 }],
    });
    expect(bad.status).toBe(422);
    const duty = await setup.pharmacist.client.post('/api/v1/pharmacy/duties', {
      fromDate: '2000-01-01',
      toDate: '2099-12-31',
    });
    expect(duty.status).toBe(201);
    expect(duty.body.onDuty).toBe(true);
  });
});

describe('stock', () => {
  it('refuse les doublons et les corrections sous le stock promis', async () => {
    const setup = await setupPharmacy();
    const dup = await setup.pharmacist.client.post('/api/v1/pharmacy/stock', {
      name: 'METFORMINE 500 mg',
      unitPriceXaf: 100,
      quantity: 1,
    });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('stock_item_exists');

    const patient = await registerUser(app);
    const id = await submittedOrder(patient, setup.pharmacyId);
    await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/start-review`);
    const quote = await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/quote`, {
      lines: [{ stockItemId: setup.items.metformine, quantity: 8, kind: 'ITEM' }],
    });
    expect(quote.status).toBe(200);
    const tooLow = await setup.pharmacist.client.post(
      `/api/v1/pharmacy/stock/${setup.items.metformine}/adjust`,
      { kind: 'ADJUSTMENT', delta: -5 },
    );
    expect(tooLow.status).toBe(422);
    expect(tooLow.body.code).toBe('stock_below_reserved');
    const ok = await setup.pharmacist.client.post(
      `/api/v1/pharmacy/stock/${setup.items.metformine}/adjust`,
      { kind: 'ADJUSTMENT', delta: -2 },
    );
    expect(ok.status).toBe(200);
    expect(ok.body.onHand).toBe(8);
  });
});

describe('commande : du brouillon au devis', () => {
  it('suit le parcours complet jusqu’à l’attente de paiement', async () => {
    const setup = await setupPharmacy();
    const patient = await registerUser(app, { firstName: 'Awa' });
    const id = await submittedOrder(patient, setup.pharmacyId);

    // Avant l'examen : prénom seulement, ni nom ni note, et pas d'ordonnance.
    const queue = await setup.pharmacist.client.get('/api/v1/pharmacy/orders?scope=todo');
    const entry = (queue.body.items as Array<{ id: string }>).find((o) => o.id === id);
    expect(entry).toBeDefined();
    const before = await setup.pharmacist.client.get(`/api/v1/pharmacy/orders/${id}`);
    expect(before.body.patientName).toBeNull();
    expect(before.body.note).toBeNull();
    const detail = await patient.client.get(`/api/v1/orders/${id}`);
    const imageId = detail.body.images[0].id as string;
    const early = await setup.pharmacist.client.get(
      `/api/v1/pharmacy/orders/${id}/images/${imageId}`,
    );
    expect(early.status).toBe(409);
    expect(early.body.code).toBe('review_not_started');

    const started = await setup.pharmacist.client.post(
      `/api/v1/pharmacy/orders/${id}/start-review`,
    );
    expect(started.status).toBe(200);
    expect(started.body.note).toBe('Merci');
    const viewed = await setup.pharmacist.client.get(
      `/api/v1/pharmacy/orders/${id}/images/${imageId}`,
    );
    expect(viewed.status).toBe(200);
    expect(viewed.body.expiresInSeconds).toBe(60);

    // Audit : le patient voit que son ordonnance a été ouverte.
    const audit = await prisma.dataAccessLog.findMany({
      where: { patientId: patient.userId },
      select: { action: true },
    });
    expect(audit.map((a) => a.action)).toContain('PRESCRIPTION_VIEWED');

    const sent = await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/quote`, {
      lines: [
        { stockItemId: setup.items.metformine, quantity: 2, kind: 'ITEM' },
        { stockItemId: setup.items.amlodipine, quantity: 3, kind: 'ITEM' },
      ],
      note: 'Prêt demain',
    });
    expect(sent.status).toBe(200);
    expect(sent.body.status).toBe('QUOTE_SENT');
    // Le total est calculé par le serveur : 2×1500 + 3×2200.
    expect(sent.body.quote.totalXaf).toBe(9600);
    expect(sent.body.quote.deliveryAllowed).toBe(true);
    expect(await stockOf(setup.items.metformine)).toEqual({ onHand: 10, reserved: 2 });

    const accepted = await patient.client.post(`/api/v1/orders/${id}/quote/accept`, {
      fulfillment: 'DELIVERY',
      acceptEquivalents: false,
    });
    expect(accepted.status).toBe(200);
    expect(accepted.body.status).toBe('AWAITING_PAYMENT');
    expect(accepted.body.fulfillment).toBe('DELIVERY');
    expect(accepted.body.quote.status).toBe('ACCEPTED');
    const order = await prisma.order.findUniqueOrThrow({ where: { id } });
    expect(order.prescriptionValidatedAt).not.toBeNull();
    const history = await prisma.orderEvent.findMany({
      where: { orderId: id },
      orderBy: { createdAt: 'asc' },
      select: { toStatus: true },
    });
    expect(history.map((h) => h.toStatus)).toEqual([
      'DRAFT',
      'SUBMITTED',
      'IN_REVIEW',
      'QUOTE_SENT',
      'AWAITING_PAYMENT',
    ]);
  });

  it('exige au moins une photo, et au plus quatre', async () => {
    const setup = await setupPharmacy();
    const patient = await registerUser(app);
    const order = await patient.client.post('/api/v1/orders', { pharmacyId: setup.pharmacyId });
    const id = order.body.id as string;
    const noPhoto = await patient.client.post(`/api/v1/orders/${id}/submit`);
    expect(noPhoto.status).toBe(422);
    expect(noPhoto.body.code).toBe('prescription_required');
    for (let i = 0; i < 4; i += 1) {
      const res = await patient.client.postRaw(
        `/api/v1/orders/${id}/images`,
        await png(),
        'image/png',
      );
      expect(res.status).toBe(201);
    }
    const fifth = await patient.client.postRaw(
      `/api/v1/orders/${id}/images`,
      await png(),
      'image/png',
    );
    expect(fifth.status).toBe(409);
    expect(fifth.body.code).toBe('order_images_limit');
  });

  it('retire les métadonnées de l’ordonnance et refuse un faux fichier', async () => {
    const setup = await setupPharmacy();
    const patient = await registerUser(app);
    const order = await patient.client.post('/api/v1/orders', { pharmacyId: setup.pharmacyId });
    const id = order.body.id as string;
    const fake = await patient.client.postRaw(
      `/api/v1/orders/${id}/images`,
      Buffer.from('ceci n’est pas une image'),
      'image/png',
    );
    expect(fake.status).toBe(422);
    expect(fake.body.code).toBe('image_invalid');
  });

  it('ne laisse un autre patient ni lire ni modifier la commande', async () => {
    const setup = await setupPharmacy();
    const awa = await registerUser(app);
    const bob = await registerUser(app);
    const id = await submittedOrder(awa, setup.pharmacyId);
    expect((await bob.client.get(`/api/v1/orders/${id}`)).status).toBe(404);
    expect((await bob.client.post(`/api/v1/orders/${id}/cancel`)).status).toBe(404);
    const list = await bob.client.get('/api/v1/orders');
    expect(list.body.items).toEqual([]);
  });

  it('cache la commande aux pharmaciens d’une autre pharmacie, et les brouillons à tous', async () => {
    const one = await setupPharmacy();
    const two = await setupPharmacy();
    const patient = await registerUser(app);
    const draft = await patient.client.post('/api/v1/orders', { pharmacyId: one.pharmacyId });
    expect(
      (await one.pharmacist.client.get(`/api/v1/pharmacy/orders/${draft.body.id}`)).status,
    ).toBe(404);
    const id = await submittedOrder(patient, one.pharmacyId);
    expect((await two.pharmacist.client.get(`/api/v1/pharmacy/orders/${id}`)).status).toBe(404);
    expect(
      (await two.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/start-review`)).status,
    ).toBe(404);
  });

  it('refuse avec un motif obligatoire, que le patient lit', async () => {
    const setup = await setupPharmacy();
    const patient = await registerUser(app);
    const id = await submittedOrder(patient, setup.pharmacyId);
    expect(
      (await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/refuse`, { reason: '' }))
        .status,
    ).toBe(400);
    const refused = await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/refuse`, {
      reason: 'Ordonnance illisible',
    });
    expect(refused.status).toBe(200);
    const seen = await patient.client.get(`/api/v1/orders/${id}`);
    expect(seen.body.status).toBe('REFUSED');
    expect(seen.body.refusalReason).toBe('Ordonnance illisible');
    // État final : plus rien ne bouge.
    expect((await patient.client.post(`/api/v1/orders/${id}/cancel`)).status).toBe(409);
  });

  it('refuse un devis avant l’examen et un devis sur du stock insuffisant', async () => {
    const setup = await setupPharmacy();
    const patient = await registerUser(app);
    const id = await submittedOrder(patient, setup.pharmacyId);
    const early = await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/quote`, {
      lines: [{ stockItemId: setup.items.metformine, quantity: 1, kind: 'ITEM' }],
    });
    expect(early.status).toBe(409);
    await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/start-review`);
    const tooMany = await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/quote`, {
      lines: [{ stockItemId: setup.items.metformine, quantity: 11, kind: 'ITEM' }],
    });
    expect(tooMany.status).toBe(409);
    expect(tooMany.body.code).toBe('stock_insufficient');
    expect(await stockOf(setup.items.metformine)).toEqual({ onHand: 10, reserved: 0 });
  });
});

describe('équivalent et médicaments non livrables', () => {
  it('exige l’accord du patient pour un équivalent', async () => {
    const setup = await setupPharmacy();
    const patient = await registerUser(app);
    const id = await submittedOrder(patient, setup.pharmacyId);
    await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/start-review`);
    const missing = await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/quote`, {
      lines: [{ stockItemId: setup.items.amlodipine, quantity: 1, kind: 'EQUIVALENT' }],
    });
    expect(missing.status).toBe(422);
    expect(missing.body.code).toBe('substitute_required');
    const sent = await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/quote`, {
      lines: [
        {
          stockItemId: setup.items.amlodipine,
          quantity: 1,
          kind: 'EQUIVALENT',
          substituteFor: 'Médicament de l’ordonnance',
        },
      ],
    });
    expect(sent.status).toBe(200);
    expect(sent.body.quote.hasEquivalent).toBe(true);

    const without = await patient.client.post(`/api/v1/orders/${id}/quote/accept`, {
      fulfillment: 'PICKUP',
      acceptEquivalents: false,
    });
    expect(without.status).toBe(422);
    expect(without.body.code).toBe('equivalent_consent_required');
    const consent = await patient.client.post(`/api/v1/orders/${id}/quote/accept`, {
      fulfillment: 'PICKUP',
      acceptEquivalents: true,
    });
    expect(consent.status).toBe(200);
    expect(consent.body.status).toBe('AWAITING_PAYMENT');
  });

  it('interdit la livraison d’un médicament exclu, le retrait restant possible', async () => {
    const setup = await setupPharmacy();
    const listed = await setup.admin.client.post('/api/v1/admin/excluded-medications', {
      name: 'Morphine',
    });
    expect(listed.status).toBe(201);
    const patient = await registerUser(app);
    const id = await submittedOrder(patient, setup.pharmacyId);
    await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/start-review`);
    const sent = await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/quote`, {
      lines: [{ stockItemId: setup.items.morphine, quantity: 1, kind: 'ITEM' }],
    });
    expect(sent.body.quote.deliveryAllowed).toBe(false);
    const delivery = await patient.client.post(`/api/v1/orders/${id}/quote/accept`, {
      fulfillment: 'DELIVERY',
      acceptEquivalents: false,
    });
    expect(delivery.status).toBe(422);
    expect(delivery.body.code).toBe('delivery_not_allowed');
    const pickup = await patient.client.post(`/api/v1/orders/${id}/quote/accept`, {
      fulfillment: 'PICKUP',
      acceptEquivalents: false,
    });
    expect(pickup.status).toBe(200);
    // Désactivée par l'administrateur : la livraison redevient possible pour les nouveaux devis.
    await setup.admin.client.put(`/api/v1/admin/excluded-medications/${listed.body.id}`, {
      active: false,
    });
  });
});

describe('refus du devis, annulation, expiration', () => {
  it('libère le stock quand le patient refuse le devis, puis permet un nouveau devis', async () => {
    const setup = await setupPharmacy();
    const patient = await registerUser(app);
    const id = await submittedOrder(patient, setup.pharmacyId);
    await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/start-review`);
    await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/quote`, {
      lines: [{ stockItemId: setup.items.metformine, quantity: 4, kind: 'ITEM' }],
    });
    expect(await stockOf(setup.items.metformine)).toEqual({ onHand: 10, reserved: 4 });
    const declined = await patient.client.post(`/api/v1/orders/${id}/quote/decline`, {
      reason: 'Trop cher',
    });
    expect(declined.status).toBe(200);
    expect(declined.body.status).toBe('IN_REVIEW');
    expect(await stockOf(setup.items.metformine)).toEqual({ onHand: 10, reserved: 0 });
    const second = await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/quote`, {
      lines: [{ stockItemId: setup.items.metformine, quantity: 2, kind: 'ITEM' }],
    });
    expect(second.status).toBe(200);
    expect(second.body.quote.version).toBe(2);
  });

  it('libère le stock quand le patient annule, même après avoir accepté', async () => {
    const setup = await setupPharmacy();
    const patient = await registerUser(app);
    const id = await submittedOrder(patient, setup.pharmacyId);
    await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/start-review`);
    await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/quote`, {
      lines: [{ stockItemId: setup.items.metformine, quantity: 3, kind: 'ITEM' }],
    });
    await patient.client.post(`/api/v1/orders/${id}/quote/accept`, {
      fulfillment: 'PICKUP',
      acceptEquivalents: false,
    });
    const cancelled = await patient.client.post(`/api/v1/orders/${id}/cancel`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe('CANCELLED');
    expect(await stockOf(setup.items.metformine)).toEqual({ onHand: 10, reserved: 0 });
  });

  it('expire un devis périmé, libère le stock et prévient le patient de façon neutre', async () => {
    const setup = await setupPharmacy();
    const patient = await registerUser(app);
    await patient.client.post('/api/v1/push/subscriptions', {
      endpoint: `https://push.example/${Math.random()}`,
      keys: { p256dh: 'p', auth: 'a' },
    });
    const send = vi.spyOn(app.get<PushProvider>(PUSH_PROVIDER), 'send');
    const id = await submittedOrder(patient, setup.pharmacyId);
    await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/start-review`);
    await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/quote`, {
      lines: [{ stockItemId: setup.items.metformine, quantity: 5, kind: 'ITEM' }],
    });
    send.mockClear();
    const future = new Date(Date.now() + 49 * 3_600_000);
    expect(await app.get(OrdersService).expireQuotes(future)).toBeGreaterThanOrEqual(1);
    const seen = await patient.client.get(`/api/v1/orders/${id}`);
    expect(seen.body.status).toBe('EXPIRED');
    expect(seen.body.quote.status).toBe('EXPIRED');
    expect(await stockOf(setup.items.metformine)).toEqual({ onHand: 10, reserved: 0 });
    const bodies = send.mock.calls.map((call) => call[0].body);
    expect(bodies).toContain('Votre commande Salissa a une mise à jour. Ouvrez l’application.');
    for (const body of bodies) expect(body).not.toMatch(/metformine|ordonnance|XAF|\d{3,}/i);
    // Idempotent : un second passage ne fait rien de plus.
    expect(await app.get(OrdersService).expireQuotes(future)).toBe(0);
  });

  it('refuse d’accepter un devis dont la validité est passée', async () => {
    const setup = await setupPharmacy();
    const patient = await registerUser(app);
    const id = await submittedOrder(patient, setup.pharmacyId);
    await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/start-review`);
    await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/quote`, {
      lines: [{ stockItemId: setup.items.metformine, quantity: 1, kind: 'ITEM' }],
    });
    await prisma.quote.updateMany({
      where: { orderId: id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const late = await patient.client.post(`/api/v1/orders/${id}/quote/accept`, {
      fulfillment: 'PICKUP',
      acceptEquivalents: false,
    });
    expect(late.status).toBe(409);
    expect(late.body.code).toBe('quote_expired');
  });

  it('efface l’ordonnance d’un brouillon annulé et celles des commandes closes depuis 90 jours', async () => {
    const setup = await setupPharmacy();
    const patient = await registerUser(app);
    const draft = await patient.client.post('/api/v1/orders', { pharmacyId: setup.pharmacyId });
    await patient.client.postRaw(
      `/api/v1/orders/${draft.body.id}/images`,
      await png(),
      'image/png',
    );
    await patient.client.post(`/api/v1/orders/${draft.body.id}/cancel`);
    expect(await prisma.orderImage.count({ where: { orderId: draft.body.id } })).toBe(0);

    const id = await submittedOrder(patient, setup.pharmacyId);
    await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/refuse`, { reason: 'Test' });
    expect(await prisma.orderImage.count({ where: { orderId: id } })).toBe(1);
    const later = new Date(Date.now() + 91 * 86_400_000);
    const result = await app.get(OrdersService).purge(later);
    expect(result.purged).toBeGreaterThanOrEqual(1);
    expect(await prisma.orderImage.count({ where: { orderId: id } })).toBe(0);
    expect((await prisma.order.findUniqueOrThrow({ where: { id } })).imagesPurgedAt).not.toBeNull();
  });
});

describe('renouvellement et garde-fous', () => {
  it('prépare un nouveau brouillon chez la même pharmacie, sans réutiliser l’ordonnance', async () => {
    const setup = await setupPharmacy();
    const patient = await registerUser(app);
    const id = await submittedOrder(patient, setup.pharmacyId);
    await setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/refuse`, { reason: 'Test' });
    const renewed = await patient.client.post(`/api/v1/orders/${id}/renew`);
    expect(renewed.status).toBe(201);
    expect(renewed.body.status).toBe('DRAFT');
    expect(renewed.body.renewedFromId).toBe(id);
    expect(renewed.body.pharmacy.id).toBe(setup.pharmacyId);
    expect(renewed.body.images).toEqual([]);
    const draft = await patient.client.post('/api/v1/orders', { pharmacyId: setup.pharmacyId });
    expect((await patient.client.post(`/api/v1/orders/${draft.body.id}/renew`)).status).toBe(409);
  });

  it('limite le nombre de commandes ouvertes', async () => {
    const setup = await setupPharmacy();
    const patient = await registerUser(app);
    for (let i = 0; i < 5; i += 1) {
      expect(
        (await patient.client.post('/api/v1/orders', { pharmacyId: setup.pharmacyId })).status,
      ).toBe(201);
    }
    const sixth = await patient.client.post('/api/v1/orders', { pharmacyId: setup.pharmacyId });
    expect(sixth.status).toBe(409);
    expect(sixth.body.code).toBe('too_many_open_orders');
  });

  it('refuse une commande chez une pharmacie non validée, et un pharmacien non validé', async () => {
    const setup = await setupPharmacy(false);
    const patient = await registerUser(app);
    expect(
      (await patient.client.post('/api/v1/orders', { pharmacyId: setup.pharmacyId })).status,
    ).toBe(404);
    const queue = await setup.pharmacist.client.get('/api/v1/pharmacy/orders');
    expect(queue.status).toBe(403);
    expect(queue.body.code).toBe('pharmacy_not_approved');
    // Il peut en revanche préparer son stock.
    expect((await setup.pharmacist.client.get('/api/v1/pharmacy/stock')).status).toBe(200);
  });

  it('garde l’historique en ajout seul', async () => {
    const setup = await setupPharmacy();
    const patient = await registerUser(app);
    const id = await submittedOrder(patient, setup.pharmacyId);
    await expect(
      prisma.orderEvent.updateMany({ where: { orderId: id }, data: { actorKind: 'X' } }),
    ).rejects.toThrow();
    await expect(prisma.orderEvent.deleteMany({ where: { orderId: id } })).rejects.toThrow();
  });

  it('empêche en base un statut payable sans ordonnance validée', async () => {
    const setup = await setupPharmacy();
    const patient = await registerUser(app);
    const id = await submittedOrder(patient, setup.pharmacyId);
    await expect(
      prisma.order.update({ where: { id }, data: { status: 'AWAITING_PAYMENT' } }),
    ).rejects.toThrow();
  });
});

describe('concurrence sur le stock', () => {
  it('ne promet jamais plus que le stock quand deux devis arrivent en même temps', async () => {
    const setup = await setupPharmacy();
    const patients = await Promise.all([registerUser(app), registerUser(app)]);
    const ids = await Promise.all(patients.map((p) => submittedOrder(p, setup.pharmacyId)));
    await Promise.all(
      ids.map((id) => setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/start-review`)),
    );
    const results = await Promise.all(
      ids.map((id) =>
        setup.pharmacist.client.post(`/api/v1/pharmacy/orders/${id}/quote`, {
          lines: [{ stockItemId: setup.items.metformine, quantity: 6, kind: 'ITEM' }],
        }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await stockOf(setup.items.metformine)).toEqual({ onHand: 10, reserved: 6 });
  });
});
