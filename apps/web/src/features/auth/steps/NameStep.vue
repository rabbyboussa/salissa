<script setup lang="ts">
import { useForm } from 'vee-validate';
import { useI18n } from 'vue-i18n';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import { zodSchema } from '@/shared/forms/zod-schema';
import { firstNameSchema } from '../schemas';

const props = defineProps<{ initial?: string }>();
const emit = defineEmits<{ done: [firstName: string] }>();

const { t } = useI18n();
const { defineField, errors, handleSubmit } = useForm({
  validationSchema: zodSchema(firstNameSchema(t)),
  initialValues: { firstName: props.initial ?? '' },
});
const [firstName] = defineField('firstName', { validateOnModelUpdate: false });
const submit = handleSubmit((values) => emit('done', values.firstName));
</script>

<template>
  <form class="flex flex-col gap-6" novalidate @submit.prevent="submit">
    <BaseInput
      v-model="firstName"
      name="firstName"
      autocomplete="given-name"
      required
      :label="t('auth.signup.nameLabel')"
      :error="errors.firstName"
      :error-prefix="t('common.errorPrefix')"
    />
    <BaseButton type="submit" size="large" block>{{ t('auth.phone.next') }}</BaseButton>
  </form>
</template>
