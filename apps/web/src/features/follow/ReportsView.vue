<script setup lang="ts">
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { computed, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import PatientShell from '@/features/intakes/PatientShell.vue';
import { useAction, useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { reportsApi, type Report } from './follow-api';
import { usePatientTimezone } from './use-timezone';
import { addDaysTo, todayIn } from './zoned';

const { t } = useI18n();
const client = useQueryClient();
const errorMessage = useErrorMessage();
const create = useAction();
const download = useAction();
const timezone = usePatientTimezone();

const today = computed(() => todayIn(timezone.value));
const form = reactive({
  from: addDaysTo(todayIn('Africa/Brazzaville'), -30),
  to: todayIn('Africa/Brazzaville'),
});
const requested = ref(false);
const fieldError = ref('');

// Tant qu'un rapport se prépare, on regarde toutes les 3 secondes.
const list = useQuery({
  queryKey: ['reports'],
  queryFn: ({ signal }) => reportsApi.list(signal),
  refetchInterval: (query) =>
    query.state.data?.items.some((r) => r.status === 'PENDING') ? 3000 : false,
  retry: 1,
});

const fr = (date: string) => date.split('-').reverse().join('/');

async function submit(): Promise<void> {
  requested.value = false;
  fieldError.value = '';
  if (!form.from || !form.to || form.from > form.to || form.to > today.value) {
    fieldError.value = t('follow.reports.invalid');
    return;
  }
  const result = await create.run(() => reportsApi.create(form.from, form.to));
  if (result) {
    requested.value = true;
    await client.invalidateQueries({ queryKey: ['reports'] });
  }
}

async function open(report: Report): Promise<void> {
  const link = await download.run(() => reportsApi.download(report.id));
  if (link) window.open(link.url, '_blank', 'noopener');
}
</script>

<template>
  <PatientShell>
    <PageLayout wide :title="t('follow.reports.title')" :lead="t('follow.reports.lead')">
      <div class="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:items-start">
        <form
          class="flex flex-col gap-4 rounded-card border-2 border-line bg-surface p-4"
          novalidate
          @submit.prevent="submit"
        >
          <BaseInput
            v-model="form.from"
            type="date"
            :label="t('follow.reports.from')"
            :error="fieldError || undefined"
            required
          />
          <BaseInput v-model="form.to" type="date" :label="t('follow.reports.to')" required />
          <StatusBanner
            v-if="create.error.value"
            variant="error"
            :title="t('common.errorPrefix')"
            >{{ create.error.value }}</StatusBanner
          >
          <StatusBanner v-if="requested" variant="success" :title="t('follow.reports.created')" />
          <BaseButton type="submit" size="large" block icon="file" :loading="create.pending.value">
            {{ t('follow.reports.create') }}
          </BaseButton>
          <p class="text-muted">{{ t('follow.reports.kept') }}</p>
        </form>

        <section class="flex flex-col gap-3" aria-labelledby="reports-title">
          <h2 id="reports-title" class="text-2xl font-bold">{{ t('follow.reports.listTitle') }}</h2>
          <StatusBanner
            v-if="download.error.value"
            variant="error"
            :title="t('common.errorPrefix')"
          >
            {{ t('follow.reports.downloadFailed') }}
          </StatusBanner>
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
          <StateView
            v-else-if="list.data.value!.items.length === 0"
            kind="empty"
            :title="t('follow.reports.none')"
          />
          <ul v-else class="flex flex-col gap-3">
            <li
              v-for="report in list.data.value!.items"
              :key="report.id"
              class="flex flex-col gap-2 rounded-card border-2 border-line bg-surface p-4"
              data-testid="report-row"
            >
              <p class="text-lg font-bold">
                {{ t('follow.reports.period', { from: fr(report.from), to: fr(report.to) }) }}
              </p>
              <p
                :class="report.status === 'FAILED' ? 'font-bold text-danger' : 'text-muted'"
                :role="report.status === 'PENDING' ? 'status' : undefined"
              >
                {{ t(`follow.reports.status.${report.status}`) }}
              </p>
              <BaseButton
                v-if="report.status === 'READY'"
                icon="download"
                :loading="download.pending.value"
                @click="open(report)"
              >
                {{ t('follow.reports.download') }}
              </BaseButton>
            </li>
          </ul>
        </section>
      </div>
    </PageLayout>
  </PatientShell>
</template>
