import { HttpStatus, Injectable } from '@nestjs/common';
import { domainError } from '../../common/http-errors';
import type { Prisma } from '../../generated/prisma/client';
import {
  canTransition,
  isTerminal,
  type OrderActor,
  type OrderStatusName,
} from './domain/order-state';

export interface LockedOrder {
  id: string;
  status: OrderStatusName;
  patientId: string;
  pharmacyId: string;
}

/**
 * Seul endroit qui change l'état d'une commande : verrou de la ligne, contrôle de la machine à états,
 * mise à jour et écriture de l'historique dans la même transaction.
 */
@Injectable()
export class OrderFlow {
  async lock(tx: Prisma.TransactionClient, orderId: string): Promise<LockedOrder | null> {
    const rows = await tx.$queryRaw<
      Array<{ id: string; status: OrderStatusName; patient_id: string; pharmacy_id: string }>
    >`SELECT id, status, patient_id, pharmacy_id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
    const row = rows[0];
    return row
      ? { id: row.id, status: row.status, patientId: row.patient_id, pharmacyId: row.pharmacy_id }
      : null;
  }

  async move(
    tx: Prisma.TransactionClient,
    order: LockedOrder,
    to: OrderStatusName,
    actor: { kind: OrderActor; id: string | null },
    data: Prisma.OrderUncheckedUpdateInput = {},
  ): Promise<void> {
    if (!canTransition(order.status, to, actor.kind)) {
      throw domainError(
        HttpStatus.CONFLICT,
        'order_transition_invalid',
        'Cette action n’est pas possible à cette étape de la commande.',
      );
    }
    await tx.order.update({
      where: { id: order.id },
      data: { ...data, status: to, ...(isTerminal(to) ? { closedAt: new Date() } : {}) },
    });
    await tx.orderEvent.create({
      data: {
        orderId: order.id,
        fromStatus: order.status,
        toStatus: to,
        actorId: actor.id,
        actorKind: actor.kind,
      },
    });
    order.status = to;
  }
}
