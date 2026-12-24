<script setup lang="ts">
import { useForm } from 'vee-validate';
import { useI18n } from 'vue-i18n';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseCheckbox from '@/shared/ui/BaseCheckbox.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { zodSchema } from '@/shared/forms/zod-schema';
import type { ConsentChoices } from '../auth-api';
import { consentSchema } from '../schemas';

defineProps<{ pending?: boolean; error?: string | null }>();
const emit = defineEmits<{ done: [choices: ConsentChoices] }>();

const { t } = useI18n();
const { defineField, errors, handleSubmit } = useForm({
  validationSchema: zodSchema(consentSchema(t)),
  initialValues: { healthData: false, notifications: false, caregiverSharing: false },
});
const [healthData] = defineField('healthData');
const [notifications] = defineField('notifications');
const [caregiverSharing] = defineField('caregiverSharing');
const submit = handleSubmit((values) => emit('done', values));
</script>

<template>
  <form class="flex flex-col gap-4" novalidate @submit.prevent="submit">
    <StatusBanner v-if="error" variant="error" :title="error" />
    <BaseCheckbox
      v-model="healthData"
      :label="t('auth.signup.consentHealth')"
      :description="t('auth.signup.consentHealthHint')"
    />
    <p v-if="errors.healthData" class="font-bold text-danger" role="alert">
      {{ t('common.errorPrefix') }} {{ errors.healthData }}
    </p>
    <BaseCheckbox
      v-model="notifications"
      :label="t('auth.signup.consentNotifications')"
      :description="t('auth.signup.consentNotificationsHint')"
    />
    <BaseCheckbox
      v-model="caregiverSharing"
      :label="t('auth.signup.consentSharing')"
      :description="t('auth.signup.consentSharingHint')"
    />
    <BaseButton
      type="submit"
      size="large"
      block
      :loading="pending"
      :loading-label="t('auth.signup.creating')"
    >
      {{ t('auth.signup.submit') }}
    </BaseButton>
  </form>
</template>
