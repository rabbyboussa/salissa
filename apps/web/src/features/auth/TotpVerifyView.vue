<script setup lang="ts">
import { computed, ref } from 'vue';
import { useForm } from 'vee-validate';
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';
import { useAction } from '@/shared/forms/use-action';
import { zodSchema } from '@/shared/forms/zod-schema';
import { useSessionStore } from '@/stores/session';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import PinCodeInput from '@/shared/ui/PinCodeInput.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { authApi } from './auth-api';
import { recoveryCodeSchema, totpCodeSchema } from './schemas';
import { useAuthFlow } from './use-auth-flow';

const { t } = useI18n();
const session = useSessionStore();
const finish = useAuthFlow();
const { pending, error, run } = useAction();

const useRecovery = ref(false);
const schema = computed(() =>
  zodSchema(useRecovery.value ? recoveryCodeSchema(t) : totpCodeSchema(t)),
);
const { defineField, errors, handleSubmit, resetForm } = useForm({
  validationSchema: schema,
  initialValues: { code: '', recoveryCode: '' },
});
const [code] = defineField('code', { validateOnModelUpdate: false });
const [recoveryCode] = defineField('recoveryCode', { validateOnModelUpdate: false });

function toggle(): void {
  useRecovery.value = !useRecovery.value;
  resetForm();
}

const submit = handleSubmit(async () => {
  const challengeToken = session.challengeToken;
  if (!challengeToken) return;
  const outcome = await run(() =>
    authApi.verifyTotp(
      useRecovery.value
        ? { challengeToken, recoveryCode: recoveryCode.value ?? '' }
        : { challengeToken, code: code.value ?? '' },
    ),
  );
  if (outcome) await finish(outcome);
});
</script>

<template>
  <PageLayout :title="t('auth.totp.title')" :lead="t('auth.totp.lead')">
    <StatusBanner
      v-if="!session.challengeToken"
      variant="warning"
      :title="t('auth.totp.expired')"
    />
    <RouterLink
      v-if="!session.challengeToken"
      :to="{ name: 'login' }"
      class="inline-flex min-h-12 items-center font-bold text-primary underline"
    >
      {{ t('auth.sms.backToLogin') }}
    </RouterLink>

    <form v-else class="flex flex-col gap-6" novalidate @submit.prevent="submit">
      <StatusBanner v-if="error" variant="error" :title="error" />
      <BaseInput
        v-if="useRecovery"
        v-model="recoveryCode"
        name="recovery"
        autocomplete="one-time-code"
        required
        :label="t('auth.totp.recoveryLabel')"
        :hint="t('auth.totp.recoveryHint')"
        :error="errors.recoveryCode"
        :error-prefix="t('common.errorPrefix')"
      />
      <PinCodeInput
        v-else
        v-model="code"
        otp
        :label="t('auth.totp.label')"
        :error="errors.code"
        :error-prefix="t('common.errorPrefix')"
      />
      <BaseButton
        type="submit"
        size="large"
        block
        :loading="pending"
        :loading-label="t('common.loading')"
      >
        {{ t('auth.totp.submit') }}
      </BaseButton>
      <BaseButton variant="ghost" @click="toggle">
        {{ useRecovery ? t('auth.totp.useApp') : t('auth.totp.useRecovery') }}
      </BaseButton>
    </form>
  </PageLayout>
</template>
