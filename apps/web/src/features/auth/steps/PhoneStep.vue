<script setup lang="ts">
import { useForm } from 'vee-validate';
import { useI18n } from 'vue-i18n';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { useAction } from '@/shared/forms/use-action';
import { zodSchema } from '@/shared/forms/zod-schema';
import { authApi } from '../auth-api';
import { phoneSchema } from '../schemas';

const props = withDefaults(
  defineProps<{
    /** Vrai : le code SMS est demandé ici. Faux : on ne fait que recueillir le numéro. */
    sendCode?: boolean;
    initial?: string;
    submitLabel?: string;
  }>(),
  { sendCode: true, initial: '' },
);
const emit = defineEmits<{ done: [phone: string, retryAfterSeconds: number] }>();

const { t } = useI18n();
const { pending, error, run } = useAction();
const { defineField, errors, handleSubmit } = useForm({
  validationSchema: zodSchema(phoneSchema(t)),
  initialValues: { phone: props.initial },
});
const [phone] = defineField('phone', { validateOnModelUpdate: false });

const submit = handleSubmit(async (values) => {
  const sent = props.sendCode
    ? await run(() => authApi.requestCode(values.phone))
    : { retryAfterSeconds: 0 };
  if (sent) emit('done', values.phone, sent.retryAfterSeconds);
});
</script>

<template>
  <form class="flex flex-col gap-6" novalidate @submit.prevent="submit">
    <StatusBanner v-if="error" variant="error" :title="error" />
    <BaseInput
      v-model="phone"
      name="phone"
      type="tel"
      inputmode="tel"
      autocomplete="tel"
      required
      :label="t('auth.phone.label')"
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
      {{ submitLabel ?? (sendCode ? t('auth.phone.send') : t('auth.phone.next')) }}
    </BaseButton>
  </form>
</template>
