<script setup lang="ts">
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAction } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseCard from '@/shared/ui/BaseCard.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { caregiverFollowApi } from './follow-api';

/** Propositions « venir à un rendez-vous » reçues par un proche : il accepte ou décline. */
const { t } = useI18n();
const client = useQueryClient();
const action = useAction();
const done = ref(false);

const proposals = useQuery({
  queryKey: ['care', 'proposals'],
  queryFn: ({ signal }) => caregiverFollowApi.proposals(signal),
  refetchInterval: 60_000,
  retry: 0,
});

async function answer(id: string, accept: boolean): Promise<void> {
  done.value = false;
  const ok = await action.run(async () => {
    await caregiverFollowApi.respond(id, accept);
    return true;
  });
  if (ok) {
    done.value = true;
    await client.invalidateQueries({ queryKey: ['care'] });
  }
}
const when = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' });
</script>

<template>
  <BaseCard
    v-if="(proposals.data.value?.items ?? []).length > 0 || done"
    as="section"
    :title="t('follow.caregiver.proposalsTitle')"
  >
    <StatusBanner v-if="done" variant="success" :title="t('follow.caregiver.answered')" />
    <StatusBanner v-if="action.error.value" variant="error" :title="t('common.errorPrefix')">{{
      action.error.value
    }}</StatusBanner>
    <ul class="flex flex-col gap-4" data-testid="proposals">
      <li v-for="p in proposals.data.value?.items" :key="p.id" class="flex flex-col gap-2">
        <p class="text-lg font-bold">
          {{ t('follow.caregiver.proposalText', { name: p.patientFirstName }) }}
        </p>
        <p>{{ t(`follow.appointments.kind.${p.kind}`) }} · {{ when(p.startsAt) }}</p>
        <p v-if="p.location" class="text-muted">{{ p.location }}</p>
        <div class="flex flex-col gap-2 sm:flex-row">
          <BaseButton :loading="action.pending.value" @click="answer(p.id, true)">{{
            t('follow.caregiver.accept')
          }}</BaseButton>
          <BaseButton
            variant="secondary"
            :loading="action.pending.value"
            @click="answer(p.id, false)"
            >{{ t('follow.caregiver.decline') }}</BaseButton
          >
        </div>
      </li>
    </ul>
  </BaseCard>
</template>
