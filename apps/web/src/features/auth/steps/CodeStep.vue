<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import { useForm } from 'vee-validate';
import { useI18n } from 'vue-i18n';
import BaseButton from '@/shared/ui/BaseButton.vue';
import PinCodeInput from '@/shared/ui/PinCodeInput.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { useAction } from '@/shared/forms/use-action';
import { zodSchema } from '@/shared/forms/zod-schema';
import { authApi } from '../auth-api';
import { codeSchema } from '../schemas';

const props = withDefaults(
  defineProps<{
    phone: string;
    /** `verify` : le serveur contrôle le code ici. `collect` : on le garde pour l'étape finale. */
    mode?: 'verify' | 'collect';
    /** Délai avant de pouvoir redemander un code (secondes). */
    initialWait?: number;
    submitLabel?: string;
  }>(),
  { mode: 'verify', initialWait: 0 },
);
const emit = defineEmits<{
  verified: [result: { verificationToken: string; accountExists: boolean }];
  collected: [code: string];
}>();

const { t } = useI18n();
const { pending, error, run } = useAction();
const resend = useAction();
const { defineField, errors, handleSubmit } = useForm({
  validationSchema: zodSchema(codeSchema(t)),
  initialValues: { code: '' },
});
const [code] = defineField('code', { validateOnModelUpdate: false });

const wait = ref(props.initialWait);
const resent = ref(false);
let timer: ReturnType<typeof setInterval> | undefined;

function startCountdown(): void {
  clearInterval(timer);
  timer = setInterval(() => {
    wait.value = Math.max(0, wait.value - 1);
    if (wait.value === 0) clearInterval(timer);
  }, 1000);
}
if (wait.value > 0) startCountdown();
onBeforeUnmount(() => clearInterval(timer));
watch(code, () => (resent.value = false));

const submit = handleSubmit(async (values) => {
  if (props.mode === 'collect') {
    emit('collected', values.code);
    return;
  }
  const result = await run(() => authApi.verifyCode(props.phone, values.code));
  if (result) emit('verified', result);
});

async function askAgain(): Promise<void> {
  const sent = await resend.run(() => authApi.requestCode(props.phone));
  if (sent) {
    wait.value = sent.retryAfterSeconds;
    resent.value = true;
    startCountdown();
  }
}
</script>

<template>
  <form class="flex flex-col gap-6" novalidate @submit.prevent="submit">
    <StatusBanner v-if="error" variant="error" :title="error" />
    <StatusBanner v-if="resend.error.value" variant="error" :title="resend.error.value" />
    <StatusBanner v-if="resent" variant="success" :title="t('auth.code.resent')" />
    <PinCodeInput
      v-model="code"
      otp
      :label="t('auth.code.label')"
      :hint="
        t(mode === 'verify' ? 'auth.code.hint' : 'auth.code.hintCollect', { phone: props.phone })
      "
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
      {{ submitLabel ?? (mode === 'verify' ? t('auth.code.verify') : t('auth.code.next')) }}
    </BaseButton>
    <div v-if="mode === 'verify'" class="flex flex-col items-start gap-2">
      <p v-if="wait > 0" class="text-muted" role="status">
        {{ t('auth.code.resendIn', { seconds: wait }) }}
      </p>
      <BaseButton
        variant="secondary"
        :disabled="wait > 0"
        :loading="resend.pending.value"
        :loading-label="t('common.loading')"
        @click="askAgain"
      >
        {{ t('auth.code.resend') }}
      </BaseButton>
    </div>
  </form>
</template>
