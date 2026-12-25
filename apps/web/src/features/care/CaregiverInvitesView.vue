<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query';
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAction, useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseCard from '@/shared/ui/BaseCard.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { careApi } from './care-api';
import CaregiverShell from './CaregiverShell.vue';

const { t } = useI18n();
const client = useQueryClient();
const errorMessage = useErrorMessage();
const redeem = useAction();
const request = useAction();

const incoming = useQuery({
  queryKey: ['care', 'incoming'],
  queryFn: ({ signal }) => careApi.incoming(signal),
  retry: 1,
});
const refresh = () => client.invalidateQueries({ queryKey: ['care'] });
const respond = useMutation({
  mutationFn: (input: { id: string; accept: boolean }) =>
    input.accept ? careApi.accept(input.id) : careApi.decline(input.id),
  onSuccess: refresh,
});

const code = ref('');
const redeemed = ref('');
async function useCode(): Promise<void> {
  redeemed.value = '';
  const result = await redeem.run(() => careApi.redeem(code.value.trim()));
  if (result) {
    redeemed.value = t('family.caregiver.codeDone', { name: result.patientFirstName });
    code.value = '';
    await refresh();
  }
}
// Arrivée par le QR code : le jeton est dans le fragment de l'adresse (jamais envoyé au serveur), puis effacé.
onMounted(() => {
  const fromLink = window.location.hash.slice(1);
  if (fromLink.length >= 20) {
    code.value = fromLink;
    history.replaceState(null, '', window.location.pathname);
    void useCode();
  }
});

const phone = ref('');
const requestDone = ref(false);
async function sendRequest(): Promise<void> {
  requestDone.value = false;
  const ok = await request.run(async () => {
    await careApi.requestPatient(phone.value);
    return true;
  });
  if (ok) {
    requestDone.value = true;
    phone.value = '';
  }
}
</script>

<template>
  <CaregiverShell>
    <PageLayout :title="t('family.caregiver.invitationsTitle')">
      <BaseCard v-if="(incoming.data.value?.items ?? []).length > 0">
        <ul class="flex flex-col gap-4">
          <li v-for="item in incoming.data.value?.items" :key="item.id" class="flex flex-col gap-3">
            <p class="text-lg font-bold">
              {{ t('family.caregiver.incomingFrom', { name: item.firstName }) }}
            </p>
            <div class="flex flex-wrap gap-3">
              <BaseButton icon="check" @click="respond.mutate({ id: item.id, accept: true })">{{
                t('family.mine.accept')
              }}</BaseButton>
              <BaseButton
                variant="secondary"
                @click="respond.mutate({ id: item.id, accept: false })"
                >{{ t('family.mine.decline') }}</BaseButton
              >
            </div>
          </li>
        </ul>
      </BaseCard>
      <p v-if="incoming.isError.value" class="font-bold text-danger" role="alert">
        {{ errorMessage(incoming.error.value) }}
      </p>

      <BaseCard :title="t('family.caregiver.codeTitle')">
        <form class="flex flex-col gap-4" novalidate @submit.prevent="useCode">
          <BaseInput
            v-model="code"
            autocomplete="off"
            :label="t('family.caregiver.codeLabel')"
            required
          />
          <StatusBanner v-if="redeemed" variant="success" :title="redeemed" />
          <StatusBanner
            v-if="redeem.error.value"
            variant="error"
            :title="t('common.errorPrefix')"
            >{{ redeem.error.value }}</StatusBanner
          >
          <BaseButton type="submit" :loading="redeem.pending.value">{{
            t('family.caregiver.codeSend')
          }}</BaseButton>
        </form>
      </BaseCard>

      <BaseCard :title="t('family.caregiver.requestTitle')">
        <form class="flex flex-col gap-4" novalidate @submit.prevent="sendRequest">
          <BaseInput
            v-model="phone"
            type="tel"
            inputmode="tel"
            autocomplete="off"
            :label="t('family.caregiver.requestPhone')"
            required
          />
          <StatusBanner
            v-if="requestDone"
            variant="success"
            :title="t('family.caregiver.requestSent')"
          />
          <StatusBanner
            v-if="request.error.value"
            variant="error"
            :title="t('common.errorPrefix')"
            >{{ request.error.value }}</StatusBanner
          >
          <BaseButton type="submit" :loading="request.pending.value">{{
            t('family.caregiver.requestSend')
          }}</BaseButton>
        </form>
      </BaseCard>
    </PageLayout>
  </CaregiverShell>
</template>
