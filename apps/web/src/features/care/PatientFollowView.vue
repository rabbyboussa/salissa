<script setup lang="ts">
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { formatClock } from '@/features/intakes/time';
import { useAction, useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseCard from '@/shared/ui/BaseCard.vue';
import ConfirmDialog from '@/shared/ui/ConfirmDialog.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { careApi, type CaregiverAlert } from './care-api';
import CaregiverFollowSections from '@/features/follow/CaregiverFollowSections.vue';
import CaregiverShell from './CaregiverShell.vue';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const client = useQueryClient();
const errorMessage = useErrorMessage();
const action = useAction();
const patientId = computed(() => String(route.params['patientId']));
const done = ref('');

const dashboard = useQuery({
  queryKey: computed(() => ['care', 'dashboard', patientId.value]),
  queryFn: ({ signal }) => careApi.dashboard(patientId.value, signal),
  refetchInterval: 30_000,
  retry: 1,
});
const alerts = useQuery({
  queryKey: computed(() => ['care', 'alerts', patientId.value]),
  queryFn: ({ signal }) => careApi.alerts(patientId.value, signal),
  refetchInterval: 15_000,
  retry: 0,
});

const patients = useQuery({
  queryKey: ['care', 'patients'],
  queryFn: ({ signal }) => careApi.patients(signal),
  retry: 0,
});
const myRights = computed(
  () => patients.data.value?.items.find((p) => p.patientId === patientId.value)?.permissions ?? [],
);

const data = computed(() => dashboard.data.value);
const clock = (iso: string | null) =>
  iso && data.value ? formatClock(iso, data.value.timezone) : '';
const name = computed(() => data.value?.patientFirstName ?? '');

/** La phrase d'accueil : ce qui est confirmé, sans jamais conclure à un oubli. */
const headline = computed(() => {
  const summary = data.value?.summary;
  if (!summary) return '';
  if (summary.taken > 0)
    return t(
      'family.caregiver.takenToday',
      { name: name.value, count: summary.taken },
      summary.taken,
    );
  return t('family.caregiver.nothingYet');
});

const refresh = () => client.invalidateQueries({ queryKey: ['care'] });

async function run(fn: () => Promise<unknown>, message: string): Promise<void> {
  done.value = '';
  const result = await action.run(async () => {
    await fn();
    return true;
  });
  if (result) {
    done.value = message;
    await refresh();
  }
}
const nudge = () => run(() => careApi.nudge(patientId.value), t('family.caregiver.nudgeDone'));
const declare = (intakeId: string) =>
  run(() => careApi.declare(patientId.value, intakeId), t('family.caregiver.declareDone'));
const respond = (alert: CaregiverAlert, response: 'SEEN' | 'HANDLING') =>
  run(() => careApi.respond(alert.id, response), t('family.caregiver.alertDone'));

const leaveOpen = ref(false);
async function leave(): Promise<void> {
  const ok = await action.run(async () => {
    await careApi.leave(patientId.value);
    return true;
  });
  if (ok) {
    await refresh();
    await router.push({ name: 'home' });
  }
}
const alertText = (alert: CaregiverAlert) =>
  alert.kind === 'HELP'
    ? t('family.caregiver.alertHelp', { name: name.value })
    : t('family.caregiver.alertUnconfirmed');
const stateText = (alert: CaregiverAlert) =>
  alert.myResponse === 'HANDLING'
    ? t('family.caregiver.alertHandlingState')
    : alert.myResponse === 'SEEN'
      ? t('family.caregiver.alertSeenState')
      : '';
const when = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
</script>

<template>
  <CaregiverShell>
    <PageLayout :title="name || t('family.caregiver.title')">
      <RouterLink
        :to="{ name: 'home' }"
        class="inline-flex min-h-12 items-center font-bold text-primary underline"
      >
        {{ t('family.caregiver.back') }}
      </RouterLink>

      <StateView v-if="dashboard.isPending.value" kind="loading" :title="t('common.loading')" />
      <StateView
        v-else-if="dashboard.isError.value"
        kind="error"
        :title="errorMessage(dashboard.error.value)"
      >
        <template #action
          ><BaseButton @click="dashboard.refetch()">{{ t('common.retry') }}</BaseButton></template
        >
      </StateView>

      <template v-else-if="data">
        <BaseCard as="section">
          <p class="text-2xl font-bold" data-testid="headline">{{ headline }}</p>
          <p v-if="data.summary.last" class="mt-2 text-lg">
            {{
              t('family.caregiver.lastTaken', {
                drug: data.summary.last.treatmentName,
                time: clock(data.summary.last.at),
              })
            }}
            <span v-if="data.summary.last.declaredByCaregiver" class="font-bold">
              · {{ t('family.caregiver.declaredBy') }}</span
            >
          </p>
          <p v-if="data.summary.next" class="mt-1 text-lg">
            {{
              t('family.caregiver.nextIntake', {
                drug: data.summary.next.treatmentName,
                time: clock(data.summary.next.at),
              })
            }}
          </p>
        </BaseCard>

        <section
          v-if="data.summary.unconfirmedLines.length > 0"
          class="rounded-card border-2 border-warn bg-warn-bg p-4"
          aria-labelledby="unc"
          data-testid="unconfirmed"
        >
          <h2 id="unc" class="text-xl font-bold">{{ t('family.caregiver.unconfirmedTitle') }}</h2>
          <p class="mt-1">{{ t('family.caregiver.unconfirmedNote') }}</p>
          <ul class="mt-3 flex flex-col gap-3">
            <li v-for="line in data.summary.unconfirmedLines" :key="line.intakeId">
              <p class="text-lg font-bold">
                {{
                  t('family.caregiver.unconfirmedLine', {
                    drug: line.treatmentName,
                    time: clock(line.at),
                  })
                }}
              </p>
              <BaseButton
                class="mt-2"
                variant="secondary"
                icon="check"
                @click="declare(line.intakeId)"
              >
                {{ t('family.caregiver.declare') }}
              </BaseButton>
            </li>
          </ul>
        </section>

        <div class="flex flex-col gap-3">
          <a
            v-if="data.phone"
            :href="`tel:${data.phone}`"
            class="inline-flex min-h-16 items-center justify-center gap-3 rounded-control border-2 border-primary bg-primary px-6 text-xl font-bold text-on-primary"
          >
            {{ t('family.caregiver.call', { name }) }}
          </a>
          <BaseButton
            variant="secondary"
            size="large"
            block
            :loading="action.pending.value"
            @click="nudge"
          >
            {{ t('family.caregiver.nudge') }}
          </BaseButton>
        </div>
        <StatusBanner v-if="done" variant="success" :title="done" />
        <StatusBanner v-if="action.error.value" variant="error" :title="t('common.errorPrefix')">{{
          action.error.value
        }}</StatusBanner>

        <CaregiverFollowSections
          :patient-id="patientId"
          :timezone="data.timezone"
          :permissions="myRights"
        />

        <BaseCard :title="t('family.caregiver.alertsTitle')">
          <p v-if="alerts.isError.value" class="text-muted">
            {{ errorMessage(alerts.error.value) }}
          </p>
          <p v-else-if="(alerts.data.value?.items ?? []).length === 0" class="text-muted">
            {{ t('family.caregiver.alertsEmpty') }}
          </p>
          <ul v-else class="flex flex-col gap-4">
            <li
              v-for="alert in alerts.data.value?.items"
              :key="alert.id"
              class="flex flex-col gap-2"
              data-testid="alert"
            >
              <p class="text-lg font-bold">
                {{ alertText(alert) }}
                <span class="font-normal text-muted">· {{ when(alert.createdAt) }}</span>
              </p>
              <p>
                {{ t(`family.caregiver.status.${alert.status}`)
                }}<template v-if="stateText(alert)"> · {{ stateText(alert) }}</template>
              </p>
              <a
                v-if="alert.location"
                :href="`geo:${alert.location.lat},${alert.location.lng}`"
                class="inline-flex min-h-12 items-center font-bold text-primary underline"
              >
                {{ t('family.caregiver.alertLocation') }}
              </a>
              <div v-if="alert.status === 'OPEN'" class="flex flex-wrap gap-3">
                <BaseButton variant="secondary" @click="respond(alert, 'SEEN')">{{
                  t('family.caregiver.alertSeen')
                }}</BaseButton>
                <BaseButton @click="respond(alert, 'HANDLING')">{{
                  t('family.caregiver.alertHandling')
                }}</BaseButton>
              </div>
            </li>
          </ul>
        </BaseCard>

        <BaseButton variant="ghost" @click="leaveOpen = true">{{
          t('family.caregiver.leave')
        }}</BaseButton>
      </template>

      <ConfirmDialog
        v-model:open="leaveOpen"
        :title="t('family.caregiver.leaveTitle')"
        :description="t('family.caregiver.leaveBody')"
        :confirm-label="t('common.confirm')"
        :cancel-label="t('common.cancel')"
        danger
        @confirm="leave"
      />
    </PageLayout>
  </CaregiverShell>
</template>
