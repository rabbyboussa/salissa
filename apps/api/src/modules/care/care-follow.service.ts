import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { domainError } from '../../common/http-errors';
import { AppointmentsService } from '../appointments/appointments.service';
import type { MeasurementKindName } from '../measurements/domain/measures';
import { MeasurementsService } from '../measurements/measurements.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { CareService } from './care.service';

const ALERT_TEXT = 'Vous avez une alerte Salissa. Ouvrez l’application.';

/**
 * Mesures et rendez-vous vus par un proche : seulement avec le droit précis, relu en base à chaque appel,
 * et chaque consultation est inscrite au journal que le patient peut lire.
 */
@Injectable()
export class CareFollowService {
  constructor(
    @Inject(CareService) private readonly care: CareService,
    @Inject(MeasurementsService) private readonly measurements: MeasurementsService,
    @Inject(AppointmentsService) private readonly appointments: AppointmentsService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(UsersService) private readonly users: UsersService,
  ) {}

  async latestMeasures(caregiverId: string, patientId: string) {
    await this.care.requireAccess(caregiverId, patientId, 'VIEW_MEASURES');
    await this.care.logAccess(patientId, caregiverId, 'MEASURES_VIEWED');
    return { items: await this.measurements.latestByKind(patientId) };
  }

  async measureSeries(
    caregiverId: string,
    patientId: string,
    kind: MeasurementKindName,
    days: number | undefined,
  ) {
    await this.care.requireAccess(caregiverId, patientId, 'VIEW_MEASURES');
    await this.care.logAccess(patientId, caregiverId, 'MEASURES_VIEWED');
    return this.measurements.series(patientId, kind, days);
  }

  async appointmentsOf(caregiverId: string, patientId: string) {
    await this.care.requireAccess(caregiverId, patientId, 'VIEW_APPOINTMENTS');
    await this.care.logAccess(patientId, caregiverId, 'APPOINTMENTS_VIEWED');
    return { items: await this.appointments.upcomingForCaregiver(patientId, caregiverId) };
  }

  /** Le patient propose à un proche d'accompagner. Il faut que ce proche puisse déjà voir les rendez-vous. */
  async proposeCompanion(patientId: string, appointmentId: string, caregiverId: string) {
    await this.appointments.assertOwned(patientId, appointmentId);
    try {
      await this.care.requireAccess(caregiverId, patientId, 'VIEW_APPOINTMENTS');
    } catch {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'companion_not_allowed',
        'Ce proche ne peut pas voir vos rendez-vous. Donnez-lui d’abord ce droit.',
      );
    }
    await this.appointments.proposeCompanion(patientId, appointmentId, caregiverId);
    await this.notifications.notifyNeutral(caregiverId, { push: ALERT_TEXT });
  }

  async withdrawCompanion(patientId: string, appointmentId: string, caregiverId: string) {
    await this.appointments.withdrawCompanion(patientId, appointmentId, caregiverId);
  }

  /** Propositions en attente, seulement pour les patients dont le droit est encore accordé. */
  async proposals(caregiverId: string) {
    const rows = await this.appointments.proposalsFor(caregiverId);
    const kept: typeof rows = [];
    for (const row of rows) {
      try {
        await this.care.requireAccess(caregiverId, row.patientId, 'VIEW_APPOINTMENTS');
        kept.push(row);
      } catch {
        // droit retiré depuis : la proposition n'est plus visible
      }
    }
    const names = await this.users.firstNames([...new Set(kept.map((row) => row.patientId))]);
    return {
      items: kept.map((row) => ({ ...row, patientFirstName: names.get(row.patientId) ?? '' })),
    };
  }

  async respond(caregiverId: string, proposalId: string, accept: boolean) {
    await this.appointments.respondProposal(caregiverId, proposalId, accept);
  }
}
