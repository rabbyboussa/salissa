<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';
import { useAction } from '@/shared/forms/use-action';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { authApi } from './auth-api';
import CodeStep from './steps/CodeStep.vue';
import PhoneStep from './steps/PhoneStep.vue';
import { useAuthFlow } from './use-auth-flow';

const { t } = useI18n();
const finish = useAuthFlow();
const login = useAction();

const phone = ref('');
const wait = ref(0);
const step = ref<'phone' | 'code'>('phone');

function onPhone(value: string, seconds: number): void {
  phone.value = value;
  wait.value = seconds;
  step.value = 'code';
}

async function onVerified(result: {
  verificationToken: string;
  accountExists: boolean;
}): Promise<void> {
  const outcome = await login.run(() => authApi.loginWithSms(result.verificationToken));
  if (outcome) await finish(outcome);
}
</script>

<template>
  <PageLayout :title="t('auth.sms.title')" :lead="t('auth.sms.lead')">
    <StatusBanner v-if="login.error.value" variant="error" :title="login.error.value" />
    <PhoneStep v-if="step === 'phone'" :initial="phone" @done="onPhone" />
    <CodeStep
      v-else
      :phone="phone"
      :initial-wait="wait"
      :submit-label="t('auth.sms.submit')"
      @verified="onVerified"
    />
    <RouterLink
      :to="{ name: 'login' }"
      class="inline-flex min-h-12 items-center font-bold text-primary underline"
    >
      {{ t('auth.sms.backToLogin') }}
    </RouterLink>
  </PageLayout>
</template>
