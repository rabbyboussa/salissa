<script setup lang="ts">
import { computed } from 'vue';
import { useForm } from 'vee-validate';
import { useI18n } from 'vue-i18n';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import PinCodeInput from '@/shared/ui/PinCodeInput.vue';
import { zodSchema } from '@/shared/forms/zod-schema';
import type { CredentialType } from '../auth-api';
import { secretSchema } from '../schemas';

const props = defineProps<{ type: CredentialType; submitLabel?: string }>();
const emit = defineEmits<{ done: [value: string] }>();

const { t } = useI18n();
const schema = computed(() => zodSchema(secretSchema(t, props.type)));
const { defineField, errors, handleSubmit } = useForm({
  validationSchema: schema,
  initialValues: { value: '', confirm: '' },
});
const [value] = defineField('value', { validateOnModelUpdate: false });
const [confirm] = defineField('confirm', { validateOnModelUpdate: false });
const submit = handleSubmit((values) => emit('done', values.value));
</script>

<template>
  <form class="flex flex-col gap-6" novalidate @submit.prevent="submit">
    <template v-if="type === 'PIN'">
      <PinCodeInput
        v-model="value"
        mask
        :label="t('auth.signup.pinLabel')"
        :hint="t('auth.signup.pinHint')"
        :error="errors.value"
        :error-prefix="t('common.errorPrefix')"
      />
      <PinCodeInput
        v-model="confirm"
        mask
        :label="t('auth.signup.pinConfirm')"
        :error="errors.confirm"
        :error-prefix="t('common.errorPrefix')"
      />
    </template>
    <template v-else>
      <BaseInput
        v-model="value"
        type="password"
        name="new-password"
        autocomplete="new-password"
        required
        :label="t('auth.signup.passwordLabel')"
        :hint="t('auth.signup.passwordHint')"
        :error="errors.value"
        :error-prefix="t('common.errorPrefix')"
      />
      <BaseInput
        v-model="confirm"
        type="password"
        name="confirm-password"
        autocomplete="new-password"
        required
        :label="t('auth.signup.passwordConfirm')"
        :error="errors.confirm"
        :error-prefix="t('common.errorPrefix')"
      />
    </template>
    <BaseButton type="submit" size="large" block>
      {{ submitLabel ?? t('auth.phone.next') }}
    </BaseButton>
  </form>
</template>
