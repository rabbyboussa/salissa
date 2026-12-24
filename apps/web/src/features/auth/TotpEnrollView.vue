<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useForm } from 'vee-validate';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { useAction } from '@/shared/forms/use-action';
import { zodSchema } from '@/shared/forms/zod-schema';
import { useSessionStore } from '@/stores/session';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseCard from '@/shared/ui/BaseCard.vue';
import BaseCheckbox from '@/shared/ui/BaseCheckbox.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import PinCodeInput from '@/shared/ui/PinCodeInput.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { authApi } from './auth-api';
import { totpCodeSchema } from './schemas';

const { t } = useI18n();
const router = useRouter();
const session = useSessionStore();
const start = useAction();
const confirm = useAction();

const enrollment = ref<{ secret: string; otpauthUri: string } | null>(null);
const recoveryCodes = ref<string[] | null>(null);
const noted = ref(false);
const notedMissing = ref(false);

const groupedSecret = computed(() => enrollment.value?.secret.replace(/(.{4})/g, '$1 ').trim());

const { defineField, errors, handleSubmit } = useForm({
  validationSchema: zodSchema(totpCodeSchema(t)),
  initialValues: { code: '' },
});
const [code] = defineField('code', { validateOnModelUpdate: false });

async function begin(): Promise<void> {
  const result = await start.run(() => authApi.enrollTotp());
  if (result) enrollment.value = result;
}
onMounted(() => void begin());

const submit = handleSubmit(async (values) => {
  const result = await confirm.run(() => authApi.confirmTotp(values.code));
  if (result) recoveryCodes.value = result.recoveryCodes;
});

async function finish(): Promise<void> {
  if (!noted.value) {
    notedMissing.value = true;
    return;
  }
  session.markMfaDone();
  await session.load();
  await router.replace({ name: 'home' });
}
</script>

<template>
  <PageLayout
    :title="recoveryCodes ? t('auth.totp.recoveryTitle') : t('auth.totp.enrollTitle')"
    :lead="recoveryCodes ? t('auth.totp.recoveryLead') : t('auth.totp.enrollLead')"
  >
    <template v-if="recoveryCodes">
      <BaseCard>
        <ul class="grid grid-cols-1 gap-2 font-mono text-xl font-bold @min-[20rem]:grid-cols-2">
          <li v-for="item in recoveryCodes" :key="item">{{ item }}</li>
        </ul>
      </BaseCard>
      <StatusBanner v-if="notedMissing" variant="error" :title="t('validation.notedRequired')" />
      <BaseCheckbox v-model="noted" :label="t('auth.totp.recoveryNoted')" />
      <BaseButton size="large" block @click="finish">{{
        t('auth.totp.recoveryContinue')
      }}</BaseButton>
    </template>

    <StateView v-else-if="start.pending.value" kind="loading" :title="t('common.loading')" />

    <template v-else-if="start.error.value">
      <StateView kind="error" :title="start.error.value" />
      <BaseButton @click="begin">{{ t('common.retry') }}</BaseButton>
    </template>

    <template v-else-if="enrollment">
      <BaseCard :title="t('auth.totp.enrollKey')">
        <p class="font-mono text-2xl font-bold break-all" data-testid="totp-secret">
          {{ groupedSecret }}
        </p>
        <p class="mt-3 text-muted">{{ t('auth.totp.enrollKeyHint') }}</p>
        <a
          :href="enrollment.otpauthUri"
          class="mt-3 inline-flex min-h-12 items-center font-bold text-primary underline"
        >
          {{ t('auth.totp.enrollLink') }}
        </a>
      </BaseCard>
      <form class="flex flex-col gap-6" novalidate @submit.prevent="submit">
        <StatusBanner v-if="confirm.error.value" variant="error" :title="confirm.error.value" />
        <PinCodeInput
          v-model="code"
          otp
          :label="t('auth.totp.enrollCode')"
          :error="errors.code"
          :error-prefix="t('common.errorPrefix')"
        />
        <BaseButton
          type="submit"
          size="large"
          block
          :loading="confirm.pending.value"
          :loading-label="t('common.loading')"
        >
          {{ t('auth.totp.enrollSubmit') }}
        </BaseButton>
      </form>
    </template>
  </PageLayout>
</template>
