<script setup lang="ts">
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';
import PatientShell from '@/features/intakes/PatientShell.vue';
import { TODAY_KEY } from '@/features/intakes/use-today';
import { useAction, useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import ConfirmDialog from '@/shared/ui/ConfirmDialog.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { treatmentsApi, type Treatment } from './treatments-api';

const { t } = useI18n();
const client = useQueryClient();
const errorMessage = useErrorMessage();
const action = useAction();

const list = useQuery({
  queryKey: ['treatments', 'all'],
  queryFn: ({ signal }) => treatmentsApi.list(undefined, signal),
  retry: 1,
});

const toArchive = ref<Treatment | null>(null);
const archiveOpen = ref(false);

function describe(item: Treatment): string {
  const s = item.schedule;
  if (!s) return '';
  const times = s.localTimes.join(', ').replaceAll(':', ' h ');
  const days = s.weekdays
    .map((d) => (t('care.wizard.weekdayNames') as unknown as string[])[d - 1])
    .join(', ');
  return t(`care.treatments.schedule.${s.kind}`, {
    times,
    days,
    n: s.kind === 'EVERY_X_HOURS' ? s.intervalHours : s.intervalDays,
  });
}

async function setStatus(item: Treatment, status: 'ACTIVE' | 'PAUSED' | 'ARCHIVED'): Promise<void> {
  await action.run(async () => {
    await treatmentsApi.update(item.id, { status });
    await Promise.all([
      client.invalidateQueries({ queryKey: ['treatments'] }),
      client.invalidateQueries({ queryKey: TODAY_KEY }),
    ]);
  });
}
function askArchive(item: Treatment): void {
  toArchive.value = item;
  archiveOpen.value = true;
}
async function confirmArchive(): Promise<void> {
  if (toArchive.value) await setStatus(toArchive.value, 'ARCHIVED');
}
const visible = (items: Treatment[]) => items.filter((item) => item.status !== 'ARCHIVED');
</script>

<template>
  <PatientShell>
    <PageLayout :title="t('care.treatments.title')">
      <StateView v-if="list.isPending.value" kind="loading" :title="t('common.loading')" />
      <StateView
        v-else-if="list.isError.value"
        kind="error"
        :title="errorMessage(list.error.value)"
      >
        <template #action
          ><BaseButton @click="list.refetch()">{{ t('common.retry') }}</BaseButton></template
        >
      </StateView>
      <template v-else>
        <StatusBanner v-if="action.error.value" variant="error" :title="t('common.errorPrefix')">
          {{ action.error.value }}
        </StatusBanner>

        <StateView
          v-if="visible(list.data.value?.items ?? []).length === 0"
          kind="empty"
          :title="t('care.treatments.emptyTitle')"
        >
          {{ t('care.treatments.emptyBody') }}
        </StateView>

        <ul class="flex flex-col gap-4">
          <li
            v-for="item in visible(list.data.value?.items ?? [])"
            :key="item.id"
            class="rounded-card border-2 border-line bg-surface p-4"
            data-testid="treatment-card"
          >
            <h2 class="text-2xl font-bold break-words">{{ item.name }}</h2>
            <p class="text-lg">
              {{ item.dosageText }} · {{ item.form }} · {{ t(`care.meal.${item.meal}`) }}
            </p>
            <p class="mt-1 text-lg">{{ describe(item) }}</p>
            <p v-if="item.instructions" class="mt-1 text-muted">{{ item.instructions }}</p>
            <p v-if="item.status === 'PAUSED'" class="mt-2 font-bold text-warn">
              {{ t('care.treatments.paused') }}
            </p>
            <p
              v-if="item.daysLeft !== null"
              class="mt-2"
              :class="item.renewalSuggested ? 'font-bold' : 'text-muted'"
            >
              {{ t('care.treatments.stockLeft', { days: item.daysLeft }) }}
              <template v-if="item.renewalSuggested">
                · {{ t('care.treatments.renewal') }}</template
              >
            </p>
            <div class="mt-3 flex flex-wrap gap-3">
              <RouterLink
                :to="{ name: 'treatment-edit', params: { id: item.id } }"
                class="inline-flex min-h-12 items-center rounded-control border-2 border-primary bg-surface px-5 text-lg font-bold text-primary"
              >
                {{ t('care.treatments.edit') }}
              </RouterLink>
              <BaseButton
                v-if="item.status === 'ACTIVE'"
                variant="secondary"
                @click="setStatus(item, 'PAUSED')"
              >
                {{ t('care.treatments.pause') }}
              </BaseButton>
              <BaseButton v-else variant="secondary" @click="setStatus(item, 'ACTIVE')">
                {{ t('care.treatments.resume') }}
              </BaseButton>
              <BaseButton variant="ghost" @click="askArchive(item)">{{
                t('care.treatments.archive')
              }}</BaseButton>
            </div>
          </li>
        </ul>

        <RouterLink
          :to="{ name: 'treatment-new' }"
          class="inline-flex min-h-16 items-center justify-center rounded-control border-2 border-primary bg-primary px-6 text-xl font-bold text-on-primary"
        >
          {{ t('care.treatments.add') }}
        </RouterLink>
      </template>

      <ConfirmDialog
        v-model:open="archiveOpen"
        :title="t('care.treatments.archiveTitle')"
        :description="t('care.treatments.archiveBody')"
        :confirm-label="t('common.confirm')"
        :cancel-label="t('common.cancel')"
        @confirm="confirmArchive"
      />
    </PageLayout>
  </PatientShell>
</template>
