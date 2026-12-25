import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { normalizePhone } from './common/phone';
import { HashingService } from './common/security/hashing.service';
import { APP_CONFIG, type AppConfig } from './config/config.module';
import { PrismaService } from './infrastructure/prisma/prisma.service';
import { nameKey } from './modules/orders/domain/quote';
import { AdviceService } from './modules/advice/advice.service';
import { ConsentsService } from './modules/consents/consents.service';
import { EmergencyService } from './modules/emergency/emergency.service';
import { UsersService } from './modules/users/users.service';

/**
 * Comptes fictifs pour le développement. Refusé en production.
 * Personnes et numéros imaginaires ; mot de passe commun affiché dans la console, jamais réutilisable
 * ailleurs. Les pharmacien et administrateur devront configurer leur second facteur à la première connexion.
 */
const DEMO_PASSWORD = 'Salissa-demo-2026';

const DEMO_ACCOUNTS = [
  { phone: '06 000 00 01', firstName: 'Awa', lastName: 'Patiente (démo)', roles: ['PATIENT'] },
  { phone: '06 000 00 02', firstName: 'Brice', lastName: 'Aidant (démo)', roles: ['CAREGIVER'] },
  { phone: '06 000 00 03', firstName: 'Carine', lastName: 'Aidante (démo)', roles: ['CAREGIVER'] },
  { phone: '06 000 00 04', firstName: 'Docteur Pharma', lastName: '(démo)', roles: ['PHARMACIST'] },
  { phone: '06 000 00 05', firstName: 'Eliot', lastName: 'Livreur (démo)', roles: ['COURIER'] },
  { phone: '06 000 00 06', firstName: 'Fanny', lastName: 'Admin (démo)', roles: ['ADMIN'] },
  {
    phone: '06 000 00 07',
    firstName: 'Hélène',
    lastName: 'Éditrice santé (démo)',
    roles: ['HEALTH_EDITOR'],
  },
] as const;

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    const config = app.get<AppConfig>(APP_CONFIG);
    if (config.isProduction) {
      throw new Error('Le jeu de données de démonstration est interdit en production.');
    }
    const users = app.get(UsersService);
    const hashing = app.get(HashingService);
    const consents = app.get(ConsentsService);
    const hash = await hashing.hashSecret(DEMO_PASSWORD);

    for (const account of DEMO_ACCOUNTS) {
      const phoneE164 = normalizePhone(account.phone, config.countryCallingCode);
      if (!phoneE164) throw new Error(`Numéro de démonstration invalide : ${account.phone}`);
      if (await users.findByPhone(phoneE164)) {
        process.stdout.write(`déjà présent : ${account.firstName} (${account.phone})\n`);
        continue;
      }
      const user = await users.create({
        phoneE164,
        firstName: account.firstName,
        lastName: account.lastName,
        roles: [...account.roles],
        status: 'ACTIVE',
        credential: { type: 'PASSWORD', hash },
        timezone: config.defaultTimezone,
      });
      if (account.roles.some((role) => role === 'PATIENT' || role === 'CAREGIVER')) {
        await consents.record(user.id, { HEALTH_DATA: true });
      }
      process.stdout.write(
        `créé : ${account.firstName} (${account.phone}) ${account.roles.join()}\n`,
      );
    }
    await linkDemoCaregivers(app.get(PrismaService), users, config.countryCallingCode);
    await seedFollowUp(app, users, config.countryCallingCode);
    await seedPharmacy(app.get(PrismaService), users, config.countryCallingCode);
    process.stdout.write(
      `\nMot de passe de tous les comptes de démonstration : ${DEMO_PASSWORD}\n`,
    );
  } finally {
    await app.close();
  }
}

/**
 * Une pharmacie fictive validée, son pharmacien (06 000 00 04), un stock d'exemple et une liste d'exclusion.
 * Les noms de médicaments et les prix sont inventés : aucun avis médical, aucune donnée réelle.
 */
async function seedPharmacy(
  prisma: PrismaService,
  users: UsersService,
  callingCode: string,
): Promise<void> {
  if ((await prisma.pharmacy.count()) > 0) return;
  const e164 = normalizePhone('06 000 00 04', callingCode);
  const pharmacist = e164 ? await users.findByPhone(e164) : null;
  const pharmacy = await prisma.pharmacy.create({
    data: {
      name: 'Pharmacie du Marché (démo)',
      city: 'Brazzaville',
      district: 'Poto-Poto',
      landmark: 'En face du marché (exemple)',
      phone: '06 000 10 10',
      status: 'APPROVED',
      hours: {
        create: [1, 2, 3, 4, 5, 6].map((weekday) => ({
          weekday,
          opensMin: 8 * 60,
          closesMin: weekday === 6 ? 13 * 60 : 19 * 60,
        })),
      },
    },
  });
  if (pharmacist) {
    await prisma.pharmacyMember.create({
      data: { pharmacyId: pharmacy.id, userId: pharmacist.id },
    });
  }
  const stock = [
    ['Metformine 500 mg (exemple)', 1500, 120],
    ['Metformine 850 mg (exemple)', 1900, 60],
    ['Amlodipine 5 mg (exemple)', 2200, 80],
    ['Amlodipine 10 mg (exemple)', 2800, 40],
    ['Paracétamol 500 mg (exemple)', 800, 200],
    ['Morphine 10 mg (exemple)', 6500, 10],
  ] as const;
  for (const [name, unitPriceXaf, onHand] of stock) {
    const item = await prisma.stockItem.create({
      data: { pharmacyId: pharmacy.id, name, nameKey: nameKey(name), unitPriceXaf, onHand },
    });
    await prisma.stockMovement.create({
      data: { stockItemId: item.id, kind: 'RESTOCK', delta: onHand },
    });
  }
  await prisma.excludedMedication.upsert({
    where: { nameKey: 'morphine' },
    create: { name: 'Morphine', nameKey: 'morphine' },
    update: {},
  });
  process.stdout.write('créé : pharmacie de démonstration, stock d’exemple, liste d’exclusion\n');
}

/** Awa (patiente) suit Brice en premier, puis Carine : de quoi essayer l'escalade. Sans effet si les liens existent. */
async function linkDemoCaregivers(
  prisma: PrismaService,
  users: UsersService,
  callingCode: string,
): Promise<void> {
  const find = async (phone: string) => {
    const e164 = normalizePhone(phone, callingCode);
    return e164 ? users.findByPhone(e164) : null;
  };
  const patient = await find('06 000 00 01');
  if (!patient) return;
  const plan = [
    {
      phone: '06 000 00 02',
      rank: 1,
      permissions: [
        'VIEW_INTAKES',
        'RECEIVE_ALERTS',
        'VIEW_MEASURES',
        'VIEW_APPOINTMENTS',
      ] as const,
    },
    { phone: '06 000 00 03', rank: 2, permissions: ['VIEW_INTAKES', 'RECEIVE_ALERTS'] as const },
  ];
  for (const entry of plan) {
    const caregiver = await find(entry.phone);
    if (!caregiver) continue;
    const open = await prisma.careRelationship.findFirst({
      where: {
        patientId: patient.id,
        caregiverId: caregiver.id,
        status: { in: ['ACTIVE', 'INVITED'] },
      },
    });
    if (open) {
      // Liens déjà créés par une version précédente : on ajoute seulement les droits qui manquent.
      await prisma.carePermissionGrant.createMany({
        data: entry.permissions.map((permission) => ({ relationshipId: open.id, permission })),
        skipDuplicates: true,
      });
      continue;
    }
    await prisma.careRelationship.create({
      data: {
        patientId: patient.id,
        caregiverId: caregiver.id,
        status: 'ACTIVE',
        initiatedBy: 'PATIENT',
        escalationRank: entry.rank,
        acceptedAt: new Date(),
        permissions: { create: entry.permissions.map((permission) => ({ permission })) },
      },
    });
    process.stdout.write(`lien de suivi créé : Awa ← ${entry.phone}\n`);
  }
}

const SAMPLE_NOTICE =
  'Texte d’exemple pour montrer la mise en page. Il ne contient aucun conseil médical : demandez conseil à votre médecin ou à votre pharmacien.';

/** Mesures, rendez-vous, fiche santé et fiches de conseils d'exemple (tout est fictif, rien n'est un avis médical). */
async function seedFollowUp(
  app: Awaited<ReturnType<typeof NestFactory.createApplicationContext>>,
  users: UsersService,
  callingCode: string,
): Promise<void> {
  const prisma = app.get(PrismaService);
  const e164 = normalizePhone('06 000 00 01', callingCode);
  const patient = e164 ? await users.findByPhone(e164) : null;
  if (!patient) return;
  const day = 86_400_000;
  const now = Date.now();

  if ((await prisma.measurement.count({ where: { patientId: patient.id } })) === 0) {
    const rows = [];
    for (let i = 0; i < 10; i += 1) {
      rows.push({
        patientId: patient.id,
        kind: 'GLUCOSE' as const,
        value1: 95 + ((i * 7) % 40),
        context: 'FASTING' as const,
        measuredAt: new Date(now - i * day - 3_600_000),
        clientEventId: crypto.randomUUID(),
      });
    }
    for (let i = 0; i < 6; i += 1) {
      rows.push({
        patientId: patient.id,
        kind: 'BLOOD_PRESSURE' as const,
        value1: 118 + ((i * 5) % 20),
        value2: 76 + ((i * 3) % 12),
        measuredAt: new Date(now - i * day * 2 - 7_200_000),
        clientEventId: crypto.randomUUID(),
      });
    }
    await prisma.measurement.createMany({ data: rows });
    await prisma.measurementThreshold.create({
      data: {
        patientId: patient.id,
        kind: 'GLUCOSE',
        scope: 'FASTING',
        min1: 80,
        max1: 120,
        note: 'Valeurs d’exemple pour la démonstration, pas un avis médical',
      },
    });
    process.stdout.write('mesures d’exemple créées pour Awa\n');
  }

  if ((await prisma.appointment.count({ where: { patientId: patient.id } })) === 0) {
    await prisma.appointment.createMany({
      data: [
        {
          patientId: patient.id,
          kind: 'CONSULTATION',
          startsAt: new Date(now + 5 * day),
          practitioner: 'Dr Démo',
          location: 'Cabinet d’exemple',
          documentsToBring: 'Carnet de santé, dernières analyses',
          questionsToAsk: 'Question d’exemple',
        },
        {
          patientId: patient.id,
          kind: 'ANALYSIS',
          startsAt: new Date(now + 20 * day),
          location: 'Laboratoire d’exemple',
        },
      ],
    });
    process.stdout.write('rendez-vous d’exemple créés pour Awa\n');
  }

  const emergency = app.get(EmergencyService);
  if ((await emergency.contacts(patient.id)).length === 0) {
    await emergency.addContact(patient.id, {
      name: 'Brice (démo)',
      relation: 'Proche',
      phone: '06 000 00 02',
    });
    await emergency.setHealthProfile(patient.id, {
      doctorName: 'Dr Démo',
      doctorPhone: '06 000 00 09',
      allergies: 'Allergie d’exemple (démonstration)',
    });
  }

  const advice = app.get(AdviceService);
  const editorPhone = normalizePhone('06 000 00 07', callingCode);
  const editor = editorPhone ? await users.findByPhone(editorPhone) : null;
  const samples = [
    { title: 'Exemple : l’alimentation au quotidien', category: 'FOOD' as const },
    { title: 'Exemple : bouger chaque jour', category: 'ACTIVITY' as const },
    { title: 'Exemple : prendre soin de soi', category: 'CARE' as const },
  ];
  for (const sample of samples) {
    const exists = await prisma.adviceArticle.findFirst({ where: { title: sample.title } });
    if (exists) continue;
    const created = await advice.create(editor?.id ?? patient.id, {
      title: sample.title,
      conditionLabel: 'Exemple',
      category: sample.category,
      summary: 'Fiche d’exemple, non validée.',
      paragraphs: [
        SAMPLE_NOTICE,
        'Les vraies fiches sont écrites et relues par un professionnel de santé.',
      ],
    });
    // Contenu d'exemple : publié pour la démonstration seulement, jamais en production (voir AdviceService).
    await prisma.adviceArticle.update({
      where: { id: created.id },
      data: {
        isSample: true,
        status: 'PUBLISHED',
        reviewerName: 'Relecteur fictif',
        reviewerTitle: 'Exemple non validé',
        source: 'Contenu d’exemple',
        reviewedOn: new Date(),
        publishedAt: new Date(),
      },
    });
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`Échec : ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
