<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { useAction } from '@/shared/forms/use-action';
import { useSessionStore } from '@/stores/session';
import BaseButton from '@/shared/ui/BaseButton.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import StepProgress from '@/shared/ui/StepProgress.vue';
import { authApi, type ConsentChoices, type CredentialType } from './auth-api';
import ChoiceStep from './steps/ChoiceStep.vue';
import CodeStep from './steps/CodeStep.vue';
import ConsentStep from './steps/ConsentStep.vue';
import NameStep from './steps/NameStep.vue';
import PhoneStep from './steps/PhoneStep.vue';
import SecretStep from './steps/SecretStep.vue';

/**
 * Inscription : une question par écran.
 * - `self` : je crée mon compte (le numéro est vérifié par SMS avant tout).
 * - `assisted` : j'active le compte qu'un proche a commencé ; le code reçu est contrôlé à la fin.
 */
const props = defineProps<{ mode: 'self' | 'assisted' }>();

type StepName = 'phone' | 'code' | 'name' | 'role' | 'type' | 'secret' | 'consent';

const { t } = useI18n();
const router = useRouter();
const session = useSessionStore();
const submission = useAction();

const steps = computed<StepName[]>(() =>
  props.mode === 'self'
    ? ['phone', 'code', 'name', 'role', 'type', 'secret', 'consent']
    : ['phone', 'code', 'type', 'secret', 'consent'],
);
const index = ref(0);
const current = computed(() => steps.value[index.value] ?? 'phone');

const draft = reactive({
  phone: '',
  wait: 0,
  code: '',
  verificationToken: '',
  firstName: '',
  role: undefined as 'PATIENT' | 'CAREGIVER' | undefined,
  type: undefined as CredentialType | undefined,
  secret: '',
});
const accountExists = ref(false);
const stepError = ref<string | null>(null);
const layout = ref<InstanceType<typeof PageLayout> | null>(null);

const titles: Record<StepName, string> = {
  phone: 'auth.signup.phoneTitle',
  code: 'auth.signup.codeTitle',
  name: 'auth.signup.nameTitle',
  role: 'auth.signup.roleTitle',
  type: 'auth.signup.typeTitle',
  secret: 'auth.signup.pinTitle',
  consent: 'auth.signup.consentTitle',
};
const title = computed(() => {
  if (current.value === 'secret') {
    return t(draft.type === 'PASSWORD' ? 'auth.signup.passwordTitle' : 'auth.signup.pinTitle');
  }
  return t(titles[current.value]);
});
const lead = computed(() => {
  if (current.value === 'phone') {
    return props.mode === 'self' ? t('auth.signup.phoneLead') : t('auth.assisted.activateLead');
  }
  if (current.value === 'consent') return t('auth.signup.consentLead');
  return undefined;
});

const roleOptions = computed(() => [
  {
    value: 'PATIENT' as const,
    label: t('auth.signup.roles.patient'),
    description: t('auth.signup.roles.patientHint'),
  },
  {
    value: 'CAREGIVER' as const,
    label: t('auth.signup.roles.caregiver'),
    description: t('auth.signup.roles.caregiverHint'),
  },
]);
const typeOptions = computed(() => [
  {
    value: 'PIN' as const,
    label: t('auth.signup.types.pin'),
    description: t('auth.signup.types.pinHint'),
  },
  {
    value: 'PASSWORD' as const,
    label: t('auth.signup.types.password'),
    description: t('auth.signup.types.passwordHint'),
  },
]);

async function go(target: number): Promise<void> {
  index.value = Math.max(0, Math.min(target, steps.value.length - 1));
  await nextTick();
  layout.value?.focusHeading();
}
function next(): Promise<void> {
  stepError.value = null;
  return go(index.value + 1);
}
function back(): Promise<void> {
  stepError.value = null;
  return go(index.value - 1);
}
function goTo(step: StepName): Promise<void> {
  return go(steps.value.indexOf(step));
}

function onPhone(phone: string, wait: number): void {
  draft.phone = phone;
  draft.wait = wait;
  void next();
}
function onVerified(result: { verificationToken: string; accountExists: boolean }): void {
  draft.verificationToken = result.verificationToken;
  accountExists.value = result.accountExists;
  if (!result.accountExists) void next();
}
function onCollected(code: string): void {
  draft.code = code;
  void next();
}
function onName(firstName: string): void {
  draft.firstName = firstName;
  void next();
}
function onRole(role: 'PATIENT' | 'CAREGIVER'): void {
  draft.role = role;
  void next();
}
function onType(type: CredentialType): void {
  if (draft.type !== type) draft.secret = '';
  draft.type = type;
  void next();
}
function onSecret(value: string): void {
  draft.secret = value;
  void next();
}

const SECRET_CODES = new Set([
  'pin_format',
  'pin_too_simple',
  'password_too_short',
  'password_too_common',
  'password_all_digits',
]);

async function onConsent(consents: ConsentChoices): Promise<void> {
  if (!draft.type) return;
  const credential = { type: draft.type, value: draft.secret };
  const outcome = await submission.run(() =>
    props.mode === 'self' && draft.role
      ? authApi.register({
          verificationToken: draft.verificationToken,
          firstName: draft.firstName,
          roles: [draft.role],
          credential,
          consents,
        })
      : authApi.confirmAssisted({ phone: draft.phone, code: draft.code, credential, consents }),
  );
  if (!outcome) {
    const code = submission.errorCode.value ?? '';
    if (SECRET_CODES.has(code)) {
      stepError.value = submission.error.value;
      await goTo('secret');
    } else if (code === 'invalid_token') {
      stepError.value = submission.error.value;
      await goTo('phone');
    } else if (code === 'invalid_code') {
      stepError.value = submission.error.value;
      await goTo('code');
    }
    return;
  }
  const next = session.applyOutcome(outcome);
  draft.secret = '';
  if (next === 'enroll') await router.replace({ name: 'totp-enroll' });
  else if (next === 'totp') await router.replace({ name: 'totp-verify' });
  else await router.replace({ name: 'home' });
}
</script>

<template>
  <PageLayout ref="layout" :title="title" :lead="lead">
    <StepProgress
      :current="index + 1"
      :total="steps.length"
      :label="t('auth.stepOf', { current: index + 1, total: steps.length })"
    />

    <StatusBanner v-if="stepError" variant="error" :title="stepError" />

    <PhoneStep
      v-if="current === 'phone'"
      :send-code="mode === 'self'"
      :initial="draft.phone"
      @done="onPhone"
    />

    <template v-else-if="current === 'code'">
      <StatusBanner v-if="accountExists" variant="info" :title="t('auth.signup.accountExists')" />
      <CodeStep
        :phone="draft.phone"
        :mode="mode === 'self' ? 'verify' : 'collect'"
        :initial-wait="draft.wait"
        @verified="onVerified"
        @collected="onCollected"
      />
      <BaseButton v-if="accountExists" variant="secondary" @click="router.push({ name: 'login' })">
        {{ t('auth.signup.goToLogin') }}
      </BaseButton>
    </template>

    <NameStep v-else-if="current === 'name'" :initial="draft.firstName" @done="onName" />

    <ChoiceStep
      v-else-if="current === 'role'"
      :legend="t('auth.signup.roleLegend')"
      :options="roleOptions"
      :initial="draft.role"
      @done="onRole"
    />

    <ChoiceStep
      v-else-if="current === 'type'"
      :legend="t('auth.signup.typeLegend')"
      :options="typeOptions"
      :initial="draft.type"
      @done="onType"
    />

    <SecretStep
      v-else-if="current === 'secret' && draft.type"
      :type="draft.type"
      @done="onSecret"
    />

    <ConsentStep
      v-else-if="current === 'consent'"
      :pending="submission.pending.value"
      :error="submission.error.value"
      @done="onConsent"
    />

    <BaseButton v-if="index > 0" variant="ghost" @click="back">
      {{ t('auth.back') }}
    </BaseButton>
    <div v-else-if="mode === 'self'" class="flex flex-col items-start gap-2">
      <p>{{ t('auth.login.noAccount') }}</p>
      <BaseButton variant="secondary" @click="router.push({ name: 'login' })">
        {{ t('auth.login.title') }}
      </BaseButton>
    </div>
  </PageLayout>
</template>
