import { Injectable } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

type Db = Prisma.TransactionClient | PrismaService;

/**
 * Événements critiques (prise non confirmée, plus tard paiement et aide) : écrits dans la même transaction
 * que le changement qui les cause, puis diffusés par un relais. La charge ne contient que des identifiants.
 */
@Injectable()
export class OutboxService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async add(
    type: string,
    aggregateId: string,
    payload: Prisma.InputJsonObject,
    db: Db = this.prisma,
  ): Promise<void> {
    await db.outboxEvent.create({ data: { type, aggregateId, payload } });
  }
}
