<script setup lang="ts">
import { ref } from 'vue';
import { useForm } from 'vee-validate';
import { useI18n } from 'vue-i18n';
import { useAction } from '@/shared/forms/use-action';
import { zodSchema } from '@/shared/forms/zod-schema';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { authApi } from './auth-api';
import { assistedStartSchema } from './schemas';

const { t } = useI18n();
const { pending, error, run } = useAction();
const sentTo = ref<string | null>(null);

const { defineField, errors, handleSubmit, resetForm } = useForm({
  validationSchema: zodSchema(assistedStartSchema(t)),
  initialValues: { firstName: '', phone: '' },
});
const [firstName] = defineField('firstName', { validateOnModelUpdate: false });
const [phone] = defineField('phone', { validateOnModelUpdate: false });

const submit = handleSubmit(async (values) => {
  const result = await run(() => authApi.startAssisted(values.phone, values.firstName));
  if (result) sentTo.value = values.phone;
});

function again(): void {
  sentTo.value = null;
  resetForm();
}
</script>

<template>
  <PageLayout :title="t('auth.assisted.title')" :lead="t('auth.assisted.lead')">
    <template v-if="sentTo">
      <StatusBanner variant="success" :title="t('auth.assisted.sentTitle')" />
      <p class="text-lg">{{ t('auth.assisted.sentBody', { phone: sentTo }) }}</p>
      <BaseButton variant="secondary" @click="again">{{ t('auth.assisted.another') }}</BaseButton>
    </template>

    <form v-else class="flex flex-col gap-6" novalidate @submit.prevent="submit">
      <StatusBanner v-if="error" variant="error" :title="error" />
      <BaseInput
        v-model="firstName"
        name="firstName"
        required
        :label="t('auth.assisted.nameLabel')"
        :error="errors.firstName"
        :error-prefix="t('common.errorPrefix')"
      />
      <BaseInput
        v-model="phone"
        name="phone"
        type="tel"
        inputmode="tel"
        required
        :label="t('auth.assisted.phoneLabel')"
        :hint="t('auth.phone.hint')"
        :error="errors.phone"
        :error-prefix="t('common.errorPrefix')"
      />
      <BaseButton
        type="submit"
        size="large"
        block
        :loading="pending"
        :loading-label="t('common.loading')"
      >
        {{ t('auth.assisted.submit') }}
      </BaseButton>
    </form>
  </PageLayout>
</template>
