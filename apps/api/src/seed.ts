import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { normalizePhone } from './common/phone';
import { HashingService } from './common/security/hashing.service';
import { APP_CONFIG, type AppConfig } from './config/config.module';
import { PrismaService } from './infrastructure/prisma/prisma.service';
import { ConsentsService } from './modules/consents/consents.service';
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
    process.stdout.write(
      `\nMot de passe de tous les comptes de démonstration : ${DEMO_PASSWORD}\n`,
    );
  } finally {
    await app.close();
  }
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
    { phone: '06 000 00 02', rank: 1, permissions: ['VIEW_INTAKES', 'RECEIVE_ALERTS'] as const },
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
    if (open) continue;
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

main().catch((error: unknown) => {
  process.stderr.write(`Échec : ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
