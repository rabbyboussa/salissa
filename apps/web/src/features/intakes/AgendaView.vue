<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import { fetchAdherence, fetchSummary, type DaySummary } from './intakes-api';
import PatientShell from './PatientShell.vue';
import { addDaysToDate, formatLongDate } from './time';

const { t } = useI18n();
const errorMessage = useErrorMessage();

const adherence = useQuery({
  queryKey: ['intakes', 'adherence'],
  queryFn: ({ signal }) => fetchAdherence(signal),
  retry: 1,
});

// Fenêtre de 14 jours glissante, par pas de 14 jours (le serveur limite les périodes à 100 jours).
const offset = ref(0);
const todayIso = new Date().toLocaleDateString('en-CA');
const to = computed(() => addDaysToDate(todayIso, offset.value));
const from = computed(() => addDaysToDate(to.value, -13));
const summary = useQuery({
  queryKey: computed(() => ['intakes', 'summary', from.value, to.value]),
  queryFn: ({ signal }) => fetchSummary(from.value, to.value, signal),
  retry: 1,
});

const periods = [
  ['d7', 'care.agenda.d7'],
  ['d30', 'care.agenda.d30'],
  ['d90', 'care.agenda.d90'],
] as const;

const days = computed<DaySummary[]>(() => [...(summary.data.value?.days ?? [])].reverse());
const hasAnything = (day: DaySummary) =>
  day.taken + day.skipped + day.unconfirmed + day.planned > 0;
</script>

<template>
  <PatientShell>
    <PageLayout :title="t('care.agenda.title')">
      <section
        aria-labelledby="adherence-title"
        class="rounded-card border-2 border-line bg-surface p-4"
      >
        <h2 id="adherence-title" class="text-xl font-bold">
          {{ t('care.agenda.adherenceTitle') }}
        </h2>
        <StateView v-if="adherence.isPending.value" kind="loading" :title="t('common.loading')" />
        <StateView
          v-else-if="adherence.isError.value"
          kind="error"
          :title="errorMessage(adherence.error.value)"
        >
          <template #action
            ><BaseButton @click="adherence.refetch()">{{ t('common.retry') }}</BaseButton></template
          >
        </StateView>
        <template v-else-if="adherence.data.value">
          <p class="mt-1 text-muted">{{ t('care.agenda.encourage') }}</p>
          <ul class="mt-3 flex flex-col gap-3">
            <li
              v-for="[key, label] in periods"
              :key="key"
              class="rounded-control border-2 border-line p-3"
            >
              <p class="font-bold">{{ t(label) }}</p>
              <p v-if="adherence.data.value[key].total === 0" class="text-muted">
                {{ t('care.agenda.none') }}
              </p>
              <template v-else>
                <p class="text-lg">
                  {{
                    t('care.agenda.summary', {
                      taken: adherence.data.value[key].taken,
                      total: adherence.data.value[key].total,
                    })
                  }}
                </p>
                <p class="text-muted">
                  <template v-if="adherence.data.value[key].unconfirmed > 0">
                    {{
                      t(
                        'care.agenda.unconfirmed',
                        { n: adherence.data.value[key].unconfirmed },
                        adherence.data.value[key].unconfirmed,
                      )
                    }}
                  </template>
                  <template v-if="adherence.data.value[key].skipped > 0">
                    ·
                    {{
                      t(
                        'care.agenda.skipped',
                        { n: adherence.data.value[key].skipped },
                        adherence.data.value[key].skipped,
                      )
                    }}
                  </template>
                </p>
              </template>
            </li>
          </ul>
          <p class="mt-3">{{ t('care.missedAdvice') }}</p>
        </template>
      </section>

      <section aria-labelledby="days-title">
        <h2 id="days-title" class="mb-3 text-xl font-bold">{{ t('care.agenda.monthTitle') }}</h2>
        <div class="mb-3 flex flex-wrap gap-3">
          <BaseButton variant="secondary" @click="offset -= 14">{{
            t('care.agenda.previous')
          }}</BaseButton>
          <BaseButton variant="secondary" :disabled="offset >= 0" @click="offset += 14">{{
            t('care.agenda.following')
          }}</BaseButton>
        </div>
        <StateView v-if="summary.isPending.value" kind="loading" :title="t('common.loading')" />
        <StateView
          v-else-if="summary.isError.value"
          kind="error"
          :title="errorMessage(summary.error.value)"
        >
          <template #action
            ><BaseButton @click="summary.refetch()">{{ t('common.retry') }}</BaseButton></template
          >
        </StateView>
        <ul v-else class="flex flex-col gap-3">
          <li
            v-for="day in days.filter(hasAnything)"
            :key="day.date"
            class="rounded-card border-2 border-line bg-surface p-4"
          >
            <h3 class="text-lg font-bold first-letter:uppercase">{{ formatLongDate(day.date) }}</h3>
            <p v-if="day.taken">{{ t('care.agenda.dayTaken', { n: day.taken }) }}</p>
            <p v-if="day.unconfirmed">
              {{ t('care.agenda.dayUnconfirmed', { n: day.unconfirmed }) }}
            </p>
            <p v-if="day.skipped">{{ t('care.agenda.daySkipped', { n: day.skipped }) }}</p>
            <p v-if="day.planned">{{ t('care.agenda.dayPlanned', { n: day.planned }) }}</p>
          </li>
          <li v-if="days.filter(hasAnything).length === 0" class="text-muted">
            {{ t('care.agenda.dayEmpty') }}
          </li>
        </ul>
      </section>
    </PageLayout>
  </PatientShell>
</template>
