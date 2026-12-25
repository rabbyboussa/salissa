<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';
import PatientShell from '@/features/intakes/PatientShell.vue';
import { useErrorMessage } from '@/shared/forms/use-action';
import AppIcon from '@/shared/ui/AppIcon.vue';
import BaseButton from '@/shared/ui/BaseButton.vue';
import LinkButton from '@/shared/ui/LinkButton.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import { emergencyApi, MEASURE_KINDS, measuresApi, type Measure } from './follow-api';
import { formatMeasure, formatWhen } from './measure-format';
import { useGlucoseUnit } from './use-glucose-unit';
import { usePatientTimezone } from './use-timezone';

const { t } = useI18n();
const errorMessage = useErrorMessage();
const unit = useGlucoseUnit();
const timezone = usePatientTimezone();

const latest = useQuery({
  queryKey: ['measures', 'latest'],
  queryFn: ({ signal }) => measuresApi.latest(signal),
  retry: 1,
});
const contacts = useQuery({
  queryKey: ['emergency', 'contacts'],
  queryFn: ({ signal }) => emergencyApi.contacts(signal),
});
const profile = useQuery({
  queryKey: ['emergency', 'profile'],
  queryFn: ({ signal }) => emergencyApi.profile(signal),
});

const byKind = computed(() => new Map((latest.data.value?.items ?? []).map((m) => [m.kind, m])));
/** Une mesure hors des valeurs du médecin : le message neutre et les moyens de le joindre. */
const flagged = computed<Measure | undefined>(() =>
  (latest.data.value?.items ?? []).find((m) => m.outOfRange !== null),
);
const firstContact = computed(() => contacts.data.value?.items[0]);
</script>

<template>
  <PatientShell>
    <PageLayout wide :title="t('follow.measures.title')" :lead="t('follow.measures.lead')">
      <StateView v-if="latest.isPending.value" kind="loading" :title="t('common.loading')" />
      <StateView
        v-else-if="latest.isError.value"
        kind="error"
        :title="errorMessage(latest.error.value)"
      >
        <template #action
          ><BaseButton @click="latest.refetch()">{{ t('common.retry') }}</BaseButton></template
        >
      </StateView>
      <template v-else>
        <section
          v-if="flagged"
          class="flex flex-col gap-3 rounded-card border-2 border-primary bg-info-bg p-4"
          aria-labelledby="notice-title"
          data-testid="out-of-range-notice"
        >
          <h2 id="notice-title" class="text-xl font-bold">
            {{ t(`follow.measures.kind.${flagged.kind}`) }} :
            {{ t(`follow.measures.outOfRange.${flagged.outOfRange!}`) }}
          </h2>
          <p>{{ t('follow.measures.notice') }}</p>
          <div class="flex flex-wrap gap-3">
            <a
              v-if="profile.data.value?.doctorPhone"
              :href="`tel:${profile.data.value.doctorPhone}`"
              class="inline-flex min-h-12 items-center gap-3 rounded-control border-2 border-primary bg-surface px-5 text-lg font-bold text-primary"
            >
              <AppIcon name="phone" /> {{ t('follow.measures.callDoctor') }}
            </a>
            <a
              v-if="firstContact"
              :href="`tel:${firstContact.phone}`"
              class="inline-flex min-h-12 items-center gap-3 rounded-control border-2 border-primary bg-surface px-5 text-lg font-bold text-primary"
            >
              <AppIcon name="phone" />
              {{ t('follow.measures.callContact', { name: firstContact.name }) }}
            </a>
          </div>
        </section>

        <ul class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <li
            v-for="kind in MEASURE_KINDS"
            :key="kind"
            class="flex flex-col gap-3 rounded-card border-2 border-line bg-surface p-4"
            :data-testid="`measure-${kind}`"
          >
            <h2 class="text-xl font-bold">{{ t(`follow.measures.kind.${kind}`) }}</h2>
            <p v-if="byKind.get(kind)" class="text-lg">
              {{
                t('follow.measures.last', {
                  value: formatMeasure(byKind.get(kind)!, unit),
                  date: formatWhen(byKind.get(kind)!.measuredAt, timezone),
                })
              }}
              <span v-if="byKind.get(kind)!.outOfRange" class="mt-1 block font-bold">
                <AppIcon name="info" />
                {{ t(`follow.measures.outOfRange.${byKind.get(kind)!.outOfRange!}`) }}
              </span>
            </p>
            <p v-else class="text-muted">{{ t('follow.measures.none') }}</p>
            <div class="flex flex-wrap gap-3">
              <LinkButton :to="`/mesures/ajouter/${kind}`" variant="primary">
                <AppIcon name="plus" />
                {{ t('follow.measures.addKind', { kind: t(`follow.measures.kind.${kind}`) }) }}
              </LinkButton>
              <LinkButton v-if="byKind.get(kind)" :to="`/mesures/${kind}`">
                {{ t('follow.measures.seeAll') }}
              </LinkButton>
            </div>
          </li>
        </ul>

        <RouterLink
          to="/mesures/valeurs-du-medecin"
          class="inline-flex min-h-12 items-center text-lg font-bold text-primary underline"
        >
          {{ t('follow.measures.thresholdsLink') }}
        </RouterLink>
      </template>
    </PageLayout>
  </PatientShell>
</template>
