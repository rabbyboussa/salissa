<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseCard from '@/shared/ui/BaseCard.vue';
import { caregiverFollowApi } from './follow-api';
import { formatDay, formatMeasure, formatWhen } from './measure-format';
import { useGlucoseUnit } from './use-glucose-unit';

/**
 * Mesures et rendez-vous d'un patient, vus par un proche. Chaque bloc n'existe que si le patient a donné le droit
 * correspondant ; l'API le vérifie de toute façon (403) à chaque lecture et la consulte est inscrite au journal.
 */
const props = defineProps<{ patientId: string; timezone: string; permissions: string[] }>();
const { t } = useI18n();
const errorMessage = useErrorMessage();
const unit = useGlucoseUnit();

const canMeasures = computed(() => props.permissions.includes('VIEW_MEASURES'));
const canAppointments = computed(() => props.permissions.includes('VIEW_APPOINTMENTS'));

const measures = useQuery({
  queryKey: computed(() => ['care', 'measures', props.patientId]),
  queryFn: ({ signal }) => caregiverFollowApi.measures(props.patientId, signal),
  enabled: canMeasures,
  retry: 0,
});
const appointments = useQuery({
  queryKey: computed(() => ['care', 'appointments', props.patientId]),
  queryFn: ({ signal }) => caregiverFollowApi.appointments(props.patientId, signal),
  enabled: canAppointments,
  retry: 0,
});
</script>

<template>
  <BaseCard v-if="canMeasures" as="section" :title="t('follow.caregiver.measures')">
    <p v-if="measures.isPending.value" class="text-muted">{{ t('common.loading') }}</p>
    <div v-else-if="measures.isError.value" class="flex flex-col gap-3">
      <p role="alert" class="font-medium text-danger">{{ errorMessage(measures.error.value) }}</p>
      <BaseButton variant="secondary" @click="measures.refetch()">{{
        t('common.retry')
      }}</BaseButton>
    </div>
    <p v-else-if="(measures.data.value?.items ?? []).length === 0" class="text-muted">
      {{ t('follow.caregiver.measuresNone') }}
    </p>
    <ul v-else class="flex flex-col gap-3" data-testid="caregiver-measures">
      <li v-for="m in measures.data.value?.items" :key="m.id" class="flex flex-col">
        <span class="text-lg font-bold">
          {{ t(`follow.measures.kind.${m.kind}`) }} : {{ formatMeasure(m, unit) }}
        </span>
        <span class="text-muted">{{ formatWhen(m.measuredAt, timezone) }}</span>
        <span v-if="m.outOfRange" class="font-bold">
          {{ t(`follow.caregiver.outOfRange.${m.outOfRange}`) }}
        </span>
      </li>
    </ul>
  </BaseCard>

  <BaseCard v-if="canAppointments" as="section" :title="t('follow.caregiver.appointments')">
    <p v-if="appointments.isPending.value" class="text-muted">{{ t('common.loading') }}</p>
    <div v-else-if="appointments.isError.value" class="flex flex-col gap-3">
      <p role="alert" class="font-medium text-danger">
        {{ errorMessage(appointments.error.value) }}
      </p>
      <BaseButton variant="secondary" @click="appointments.refetch()">{{
        t('common.retry')
      }}</BaseButton>
    </div>
    <p v-else-if="(appointments.data.value?.items ?? []).length === 0" class="text-muted">
      {{ t('follow.caregiver.appointmentsNone') }}
    </p>
    <ul v-else class="flex flex-col gap-3" data-testid="caregiver-appointments">
      <li v-for="a in appointments.data.value?.items" :key="a.id" class="flex flex-col">
        <span class="text-lg font-bold">{{ t(`follow.appointments.kind.${a.kind}`) }}</span>
        <span>{{ formatDay(a.startsAt, timezone) }} · {{ formatWhen(a.startsAt, timezone) }}</span>
        <span v-if="a.location" class="text-muted">{{ a.location }}</span>
        <span v-if="a.myStatus === 'ACCEPTED'" class="font-bold">{{
          t('follow.caregiver.willCome')
        }}</span>
        <span v-else-if="a.myStatus === 'DECLINED'" class="font-bold">{{
          t('follow.caregiver.cannot')
        }}</span>
        <span v-else-if="a.myStatus === 'PROPOSED'" class="font-bold">{{
          t('follow.caregiver.proposed')
        }}</span>
      </li>
    </ul>
  </BaseCard>
</template>
