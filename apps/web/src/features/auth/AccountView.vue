<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query';
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink, useRouter } from 'vue-router';
import { useErrorMessage } from '@/shared/forms/use-action';
import { useSessionStore } from '@/stores/session';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseCard from '@/shared/ui/BaseCard.vue';
import BaseCheckbox from '@/shared/ui/BaseCheckbox.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { useSimpleMode } from '@/features/follow/use-simple-mode';
import { authApi, type ConsentState } from './auth-api';

const { t } = useI18n();
const router = useRouter();
const session = useSessionStore();
const errorMessage = useErrorMessage();
const queryClient = useQueryClient();

const consents = useQuery({
  queryKey: ['me', 'consents'],
  queryFn: () => authApi.consents(),
});

const { simple, set: setSimple } = useSimpleMode();
const simpleSaved = ref(false);
async function toggleSimple(value: boolean): Promise<void> {
  simpleSaved.value = false;
  await setSimple(value);
  simpleSaved.value = true;
}

const saved = ref(false);
const change = useMutation({
  mutationFn: (input: { type: 'NOTIFICATIONS' | 'CAREGIVER_SHARING'; granted: boolean }) =>
    authApi.updateConsent(input.type, input.granted),
  onMutate: () => (saved.value = false),
  onSuccess: (state: ConsentState) => {
    queryClient.setQueryData(['me', 'consents'], state);
    saved.value = true;
  },
});

const loggingOut = ref(false);
async function logout(): Promise<void> {
  loggingOut.value = true;
  await session.logout();
  queryClient.clear();
  await router.replace({ name: 'login' });
}
</script>

<template>
  <PageLayout :title="t('auth.account.title')">
    <BaseCard v-if="session.user" as="section">
      <p class="text-xl font-bold">
        {{ session.user.firstName }} {{ session.user.lastName ?? '' }}
      </p>
      <p class="mt-2">{{ t('auth.account.phone') }} : {{ session.user.phoneMasked }}</p>
      <p>
        {{ t('auth.account.roles') }} :
        {{ session.user.roles.map((role) => t(`auth.account.role.${role}`)).join(', ') }}
      </p>
    </BaseCard>

    <section class="flex flex-col gap-4" aria-labelledby="consents-title">
      <h2 id="consents-title" class="text-xl font-bold">{{ t('auth.account.consents') }}</h2>
      <StateView
        v-if="consents.isPending.value"
        kind="loading"
        :title="t('auth.account.consentsLoading')"
      />
      <template v-else-if="consents.isError.value">
        <StateView kind="error" :title="t('auth.account.consentsError')" />
        <BaseButton variant="secondary" @click="consents.refetch()">{{
          t('common.retry')
        }}</BaseButton>
      </template>
      <template v-else-if="consents.data.value">
        <StatusBanner
          v-if="change.isError.value"
          variant="error"
          :title="errorMessage(change.error.value)"
        />
        <StatusBanner v-if="saved" variant="success" :title="t('auth.account.saved')" />
        <BaseCheckbox
          :model-value="consents.data.value.NOTIFICATIONS"
          :label="t('auth.account.notifications')"
          @update:model-value="change.mutate({ type: 'NOTIFICATIONS', granted: $event })"
        />
        <BaseCheckbox
          :model-value="consents.data.value.CAREGIVER_SHARING"
          :label="t('auth.account.caregiverSharing')"
          @update:model-value="change.mutate({ type: 'CAREGIVER_SHARING', granted: $event })"
        />
      </template>
    </section>

    <section
      v-if="session.hasRole('PATIENT')"
      class="flex flex-col gap-3"
      aria-labelledby="simple-title"
    >
      <h2 id="simple-title" class="text-xl font-bold">{{ t('follow.simple.settingTitle') }}</h2>
      <p>{{ t('follow.simple.settingBody') }}</p>
      <BaseCheckbox
        :model-value="simple"
        :label="t('follow.simple.settingLabel')"
        @update:model-value="toggleSimple"
      />
      <StatusBanner v-if="simpleSaved" variant="success" :title="t('follow.simple.settingSaved')" />
    </section>

    <RouterLink
      v-if="session.hasRole('PATIENT')"
      :to="{ name: 'family' }"
      class="inline-flex min-h-12 items-center font-bold text-primary underline"
    >
      {{ t('family.mine.title') }}
    </RouterLink>

    <RouterLink
      v-if="session.hasRole('PATIENT')"
      :to="{ name: 'reminder-settings' }"
      class="inline-flex min-h-12 items-center font-bold text-primary underline"
    >
      {{ t('care.settings.title') }}
    </RouterLink>

    <RouterLink
      v-if="session.hasRole('CAREGIVER')"
      :to="{ name: 'assisted-start' }"
      class="inline-flex min-h-12 items-center font-bold text-primary underline"
    >
      {{ t('auth.account.addRelative') }}
    </RouterLink>

    <BaseButton
      variant="secondary"
      block
      :loading="loggingOut"
      :loading-label="t('auth.account.loggingOut')"
      @click="logout"
    >
      {{ t('auth.account.logout') }}
    </BaseButton>
  </PageLayout>
</template>
