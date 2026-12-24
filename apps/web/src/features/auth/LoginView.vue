<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useForm } from 'vee-validate';
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';
import { useAction } from '@/shared/forms/use-action';
import { zodSchema } from '@/shared/forms/zod-schema';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import PinCodeInput from '@/shared/ui/PinCodeInput.vue';
import SegmentedControl from '@/shared/ui/SegmentedControl.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { authApi, type CredentialType } from './auth-api';
import { loginSchema } from './schemas';
import { useAuthFlow } from './use-auth-flow';

const { t } = useI18n();
const finish = useAuthFlow();
const { pending, error, errorCode, run } = useAction();

const type = ref<CredentialType>('PIN');
const typeOptions = computed(() => [
  { value: 'PIN' as const, label: t('auth.login.pin') },
  { value: 'PASSWORD' as const, label: t('auth.login.password') },
]);

const schema = computed(() => zodSchema(loginSchema(t, type.value)));
const { defineField, errors, handleSubmit, resetField } = useForm({
  validationSchema: schema,
  initialValues: { phone: '', value: '' },
});
const [phone] = defineField('phone', { validateOnModelUpdate: false });
const [value] = defineField('value', { validateOnModelUpdate: false });

// Changer de moyen efface seulement le secret : le numéro saisi est conservé.
watch(type, () => resetField('value', { value: '' }));

const submit = handleSubmit(async (values) => {
  const outcome = await run(() =>
    authApi.login(values.phone, { type: type.value, value: values.value }),
  );
  if (outcome) await finish(outcome);
});
</script>

<template>
  <PageLayout :title="t('auth.login.title')">
    <form class="flex flex-col gap-6" novalidate @submit.prevent="submit">
      <StatusBanner v-if="error" variant="error" :title="error" />
      <BaseInput
        v-model="phone"
        name="phone"
        type="tel"
        inputmode="tel"
        autocomplete="username"
        required
        :label="t('auth.phone.label')"
        :hint="t('auth.phone.hint')"
        :error="errors.phone"
        :error-prefix="t('common.errorPrefix')"
      />
      <SegmentedControl v-model="type" :legend="t('auth.login.method')" :options="typeOptions" />
      <PinCodeInput
        v-if="type === 'PIN'"
        :key="'pin'"
        v-model="value"
        mask
        :label="t('auth.login.pinLabel')"
        :error="errors.value"
        :error-prefix="t('common.errorPrefix')"
      />
      <BaseInput
        v-else
        :key="'password'"
        v-model="value"
        type="password"
        name="password"
        autocomplete="current-password"
        required
        :label="t('auth.login.passwordLabel')"
        :error="errors.value"
        :error-prefix="t('common.errorPrefix')"
      />
      <BaseButton
        type="submit"
        size="large"
        block
        :loading="pending"
        :loading-label="t('auth.login.submitting')"
      >
        {{ t('auth.login.submit') }}
      </BaseButton>
    </form>

    <div class="flex flex-col items-start gap-3">
      <p v-if="errorCode === 'pin_device_not_verified'" class="font-bold">
        {{ t('auth.login.forgot') }}
      </p>
      <RouterLink
        :to="{ name: 'login-sms' }"
        class="inline-flex min-h-12 items-center font-bold text-primary underline"
      >
        {{ t('auth.login.withSms') }}
      </RouterLink>
      <p>{{ t('auth.login.noAccount') }}</p>
      <RouterLink
        :to="{ name: 'signup' }"
        class="inline-flex min-h-12 items-center font-bold text-primary underline"
      >
        {{ t('auth.login.create') }}
      </RouterLink>
    </div>
  </PageLayout>
</template>
