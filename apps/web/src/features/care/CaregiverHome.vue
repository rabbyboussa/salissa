<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query';
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';
import { useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import { useSessionStore } from '@/stores/session';
import { careApi } from './care-api';
import CaregiverShell from './CaregiverShell.vue';
import ProposalsCard from '@/features/follow/ProposalsCard.vue';

const { t } = useI18n();
const session = useSessionStore();
const errorMessage = useErrorMessage();
const patients = useQuery({
  queryKey: ['care', 'patients'],
  queryFn: ({ signal }) => careApi.patients(signal),
  refetchInterval: 60_000,
  retry: 1,
});
</script>

<template>
  <CaregiverShell>
    <PageLayout
      :title="t('auth.home.hello', { name: session.user?.firstName ?? '' })"
      :lead="t('family.caregiver.title')"
    >
      <StateView v-if="patients.isPending.value" kind="loading" :title="t('common.loading')" />
      <StateView
        v-else-if="patients.isError.value"
        kind="error"
        :title="errorMessage(patients.error.value)"
      >
        <template #action
          ><BaseButton @click="patients.refetch()">{{ t('common.retry') }}</BaseButton></template
        >
      </StateView>
      <StateView
        v-else-if="(patients.data.value?.items ?? []).length === 0"
        kind="empty"
        :title="t('family.caregiver.empty')"
      >
        {{ t('family.caregiver.emptyBody') }}
        <template #action>
          <RouterLink
            :to="{ name: 'caregiver-invitations' }"
            class="inline-flex min-h-12 items-center rounded-control border-2 border-primary bg-primary px-6 text-lg font-bold text-on-primary"
          >
            {{ t('nav.invitations') }}
          </RouterLink>
        </template>
      </StateView>
      <template v-else>
        <ProposalsCard />
        <ul class="flex flex-col gap-4">
          <li v-for="p in patients.data.value?.items" :key="p.patientId">
            <RouterLink
              :to="{ name: 'follow', params: { patientId: p.patientId } }"
              class="flex min-h-16 items-center justify-between gap-3 rounded-card border-2 border-primary bg-surface p-4 text-2xl font-bold text-primary"
              data-testid="patient-card"
            >
              <span class="break-words">{{ p.firstName }}</span>
              <span class="text-lg">{{ t('family.caregiver.open') }}</span>
            </RouterLink>
          </li>
        </ul>
        <RouterLink
          :to="{ name: 'advice' }"
          class="inline-flex min-h-12 items-center font-bold text-primary underline"
        >
          {{ t('follow.caregiver.adviceLink') }}
        </RouterLink>
      </template>
    </PageLayout>
  </CaregiverShell>
</template>
