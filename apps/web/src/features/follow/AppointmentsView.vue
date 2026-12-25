<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query';
import { useI18n } from 'vue-i18n';
import PatientShell from '@/features/intakes/PatientShell.vue';
import { useAction, useErrorMessage } from '@/shared/forms/use-action';
import AppIcon from '@/shared/ui/AppIcon.vue';
import BaseButton from '@/shared/ui/BaseButton.vue';
import LinkButton from '@/shared/ui/LinkButton.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { appointmentsApi, type Appointment } from './follow-api';
import { downloadBlob } from './download';
import { formatDay } from './measure-format';
import { usePatientTimezone } from './use-timezone';

const { t } = useI18n();
const errorMessage = useErrorMessage();
const timezone = usePatientTimezone();
const exporting = useAction();

const upcoming = useQuery({
  queryKey: ['appointments', 'upcoming'],
  queryFn: ({ signal }) => appointmentsApi.list('upcoming', signal),
  retry: 1,
});
const past = useQuery({
  queryKey: ['appointments', 'past'],
  queryFn: ({ signal }) => appointmentsApi.list('past', signal),
  retry: 1,
});

function clock(iso: string): string {
  const parts = new Intl.DateTimeFormat('fr-FR', {
    timeZone: timezone.value,
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${Number(get('hour'))} h ${get('minute')}`;
}

async function exportOne(item?: Appointment): Promise<void> {
  await exporting.run(async () => {
    try {
      downloadBlob(await appointmentsApi.ics(item?.id), 'rendez-vous-salissa.ics');
    } catch {
      throw new Error('ics');
    }
  });
}
</script>

<template>
  <PatientShell>
    <PageLayout wide :title="t('follow.appointments.title')" :lead="t('follow.appointments.lead')">
      <div class="flex flex-wrap gap-3">
        <LinkButton to="/rendez-vous/nouveau" variant="primary" size="large">
          <AppIcon name="plus" /> {{ t('follow.appointments.add') }}
        </LinkButton>
        <BaseButton
          v-if="(upcoming.data.value?.items.length ?? 0) > 0"
          variant="secondary"
          icon="download"
          :loading="exporting.pending.value"
          @click="exportOne()"
        >
          {{ t('follow.appointments.calendarAll') }}
        </BaseButton>
      </div>
      <StatusBanner v-if="exporting.error.value" variant="error" :title="t('common.errorPrefix')">
        {{ t('follow.appointments.calendarFailed') }}
      </StatusBanner>

      <div class="grid gap-8 lg:grid-cols-2 lg:items-start">
        <section aria-labelledby="up-title" class="flex flex-col gap-3">
          <h2 id="up-title" class="text-2xl font-bold">{{ t('follow.appointments.upcoming') }}</h2>
          <StateView v-if="upcoming.isPending.value" kind="loading" :title="t('common.loading')" />
          <StateView
            v-else-if="upcoming.isError.value"
            kind="error"
            :title="errorMessage(upcoming.error.value)"
          >
            <template #action
              ><BaseButton @click="upcoming.refetch()">{{
                t('common.retry')
              }}</BaseButton></template
            >
          </StateView>
          <StateView
            v-else-if="upcoming.data.value!.items.length === 0"
            kind="empty"
            :title="t('follow.appointments.none')"
          >
            {{ t('follow.appointments.noneBody') }}
          </StateView>
          <ul v-else class="flex flex-col gap-3">
            <li
              v-for="item in upcoming.data.value!.items"
              :key="item.id"
              class="flex flex-col gap-2 rounded-card border-2 border-line bg-surface p-4"
              data-testid="appointment-card"
            >
              <p class="text-lg font-bold capitalize">
                {{ formatDay(item.startsAt, timezone) }} · {{ clock(item.startsAt) }}
              </p>
              <h3 class="text-xl font-bold">
                {{ t(`follow.appointments.kind.${item.kind}`) }}
                <span v-if="item.status !== 'PLANNED'" class="font-normal text-muted">
                  ({{ t(`follow.appointments.status.${item.status}`) }})
                </span>
              </h3>
              <p v-if="item.practitioner">{{ item.practitioner }}</p>
              <p v-if="item.location" class="text-muted">{{ item.location }}</p>
              <p v-for="c in item.companions" :key="c.caregiverId" class="text-muted">
                {{ c.firstName }} {{ t(`follow.appointments.companion.${c.status}`) }}
              </p>
              <div class="mt-1 flex flex-wrap gap-3">
                <LinkButton :to="`/rendez-vous/${item.id}`">{{
                  t('care.treatments.edit')
                }}</LinkButton>
                <BaseButton variant="secondary" icon="download" @click="exportOne(item)">
                  {{ t('follow.appointments.calendar') }}
                </BaseButton>
              </div>
            </li>
          </ul>
        </section>

        <section aria-labelledby="past-title" class="flex flex-col gap-3">
          <h2 id="past-title" class="text-2xl font-bold">{{ t('follow.appointments.past') }}</h2>
          <StateView v-if="past.isPending.value" kind="loading" :title="t('common.loading')" />
          <StateView
            v-else-if="past.isError.value"
            kind="error"
            :title="errorMessage(past.error.value)"
          />
          <p v-else-if="past.data.value!.items.length === 0" class="text-muted">
            {{ t('follow.appointments.nonePast') }}
          </p>
          <ul v-else class="flex flex-col gap-3">
            <li
              v-for="item in past.data.value!.items"
              :key="item.id"
              class="flex flex-col gap-1 rounded-card border-2 border-line bg-surface p-4"
            >
              <p class="font-bold capitalize">{{ formatDay(item.startsAt, timezone) }}</p>
              <p>
                {{ t(`follow.appointments.kind.${item.kind}`) }}
                <template v-if="item.practitioner"> · {{ item.practitioner }}</template>
              </p>
              <p v-if="item.notes" class="text-muted">{{ item.notes }}</p>
              <LinkButton :to="`/rendez-vous/${item.id}`" class="mt-1 self-start">
                {{ t('care.treatments.edit') }}
              </LinkButton>
            </li>
          </ul>
        </section>
      </div>
    </PageLayout>
  </PatientShell>
</template>
