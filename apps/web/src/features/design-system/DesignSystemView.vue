<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import ActionTile from '@/shared/ui/ActionTile.vue';
import AppShell from '@/shared/ui/AppShell.vue';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseCard from '@/shared/ui/BaseCard.vue';
import BaseCheckbox from '@/shared/ui/BaseCheckbox.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import BaseRadioGroup from '@/shared/ui/BaseRadioGroup.vue';
import ConfirmDialog from '@/shared/ui/ConfirmDialog.vue';
import NavBar, { type NavEntry } from '@/shared/ui/NavBar.vue';
import PinCodeInput from '@/shared/ui/PinCodeInput.vue';
import SegmentedControl from '@/shared/ui/SegmentedControl.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import StepProgress from '@/shared/ui/StepProgress.vue';
import { TEXT_SCALES, type TextScale, type ThemeChoice, useUiStore } from '@/stores/ui';
import ColorSwatches from './ColorSwatches.vue';

const { t } = useI18n();
const ui = useUiStore();

const phone = ref('');
const wrongPhone = ref('06 12');
const smsCode = ref('');
const pin = ref('123');
const consentHealth = ref(false);
const consentNotifications = ref(true);
const loginMode = ref('pin');
const dialogOpen = ref(false);
const deleted = ref(false);
const loadingDemo = ref(false);

const textScaleOptions = TEXT_SCALES.map((scale) => ({
  value: scale,
  label: `${Math.round(scale * 100)} %`,
}));
const themeOptions: Array<{ value: ThemeChoice; label: string }> = [
  { value: 'auto', label: t('designSystem.preferences.themeAuto') },
  { value: 'light', label: t('designSystem.preferences.themeLight') },
  { value: 'dark', label: t('designSystem.preferences.themeDark') },
];
const loginOptions = [
  {
    value: 'password',
    label: t('designSystem.choices.password'),
    description: t('designSystem.choices.passwordDescription'),
  },
  {
    value: 'pin',
    label: t('designSystem.choices.pin'),
    description: t('designSystem.choices.pinDescription'),
  },
];
// Chemins distincts (par requête) pour que seul le premier onglet soit actif dans la démonstration.
const navEntries: [NavEntry, NavEntry, NavEntry, NavEntry] = [
  { to: '/design-system', label: t('nav.home'), icon: 'home' },
  { to: '/design-system?vue=rendez-vous', label: t('nav.calendar'), icon: 'calendar' },
  { to: '/design-system?vue=aide', label: t('nav.help'), icon: 'help' },
  { to: '/design-system?vue=compte', label: t('nav.profile'), icon: 'user' },
];

function setTextScale(value: TextScale): void {
  ui.setTextScale(value);
}

function simulateLoading(): void {
  loadingDemo.value = true;
  setTimeout(() => (loadingDemo.value = false), 2500);
}
</script>

<template>
  <AppShell :entries="navEntries" :nav-label="t('nav.label')">
    <div class="mx-auto flex max-w-3xl flex-col gap-10 px-4 py-8">
      <header class="flex flex-col gap-2">
        <h1 class="text-3xl font-bold">{{ t('designSystem.title') }}</h1>
        <p class="text-muted">{{ t('designSystem.lead') }}</p>
      </header>

      <BaseCard :title="t('designSystem.sections.preferences')">
        <div class="flex flex-col gap-5">
          <SegmentedControl
            :model-value="ui.textScale"
            :legend="t('designSystem.preferences.textSize')"
            :options="textScaleOptions"
            @update:model-value="setTextScale"
          />
          <SegmentedControl
            :model-value="ui.theme"
            :legend="t('designSystem.preferences.theme')"
            :options="themeOptions"
            @update:model-value="ui.setTheme"
          />
        </div>
      </BaseCard>

      <BaseCard :title="t('designSystem.sections.colors')">
        <p class="mb-4 text-muted">{{ t('designSystem.colors.lead') }}</p>
        <ColorSwatches />
      </BaseCard>

      <BaseCard :title="t('designSystem.sections.typography')">
        <p class="text-3xl font-bold">{{ t('designSystem.typography.h1') }}</p>
        <p class="mt-2 text-xl font-bold">{{ t('designSystem.typography.h2') }}</p>
        <p class="mt-2">{{ t('designSystem.typography.body') }}</p>
        <p class="mt-2 text-muted">{{ t('designSystem.typography.muted') }}</p>
      </BaseCard>

      <BaseCard :title="t('designSystem.sections.buttons')">
        <div class="flex flex-col gap-3">
          <BaseButton size="large" block icon="check">
            {{ t('designSystem.buttons.primary') }}
          </BaseButton>
          <BaseButton variant="secondary" block>{{
            t('designSystem.buttons.secondary')
          }}</BaseButton>
          <BaseButton variant="danger" block>{{ t('designSystem.buttons.danger') }}</BaseButton>
          <BaseButton variant="ghost">{{ t('designSystem.buttons.ghost') }}</BaseButton>
          <BaseButton disabled block>{{ t('designSystem.buttons.disabled') }}</BaseButton>
          <BaseButton
            block
            :loading="loadingDemo"
            :loading-label="t('designSystem.buttons.loading')"
            @click="simulateLoading"
          >
            {{ t('designSystem.buttons.send') }}
          </BaseButton>
        </div>
      </BaseCard>

      <BaseCard :title="t('designSystem.sections.fields')">
        <div class="flex flex-col gap-5">
          <BaseInput
            v-model="phone"
            :label="t('designSystem.fields.phone')"
            :hint="t('designSystem.fields.phoneHint')"
            :placeholder="t('designSystem.fields.phonePlaceholder')"
            type="tel"
            inputmode="tel"
            autocomplete="tel"
            required
          />
          <BaseInput
            :label="t('designSystem.fields.firstName')"
            :optional-label="t('common.optional')"
            autocomplete="given-name"
          />
          <BaseInput
            v-model="wrongPhone"
            :label="t('designSystem.fields.withError')"
            :error="t('designSystem.fields.error')"
            :error-prefix="t('common.errorPrefix')"
            type="tel"
            inputmode="tel"
            required
          />
          <BaseInput :label="t('designSystem.fields.disabled')" disabled />
        </div>
      </BaseCard>

      <BaseCard :title="t('designSystem.sections.pin')">
        <div class="flex flex-col gap-5">
          <PinCodeInput
            v-model="smsCode"
            :label="t('designSystem.pin.sms')"
            :hint="t('designSystem.pin.smsHint')"
            otp
          />
          <PinCodeInput
            v-model="pin"
            :label="t('designSystem.pin.pin')"
            :hint="t('designSystem.pin.pinHint')"
            :error="t('designSystem.pin.pinError')"
            :error-prefix="t('common.errorPrefix')"
            mask
          />
        </div>
      </BaseCard>

      <BaseCard :title="t('designSystem.sections.choices')">
        <div class="flex flex-col gap-4">
          <BaseCheckbox
            v-model="consentHealth"
            :label="t('designSystem.choices.consentTitle')"
            :description="t('designSystem.choices.consentDescription')"
          />
          <BaseCheckbox
            v-model="consentNotifications"
            :label="t('designSystem.choices.notifTitle')"
            :description="t('designSystem.choices.notifDescription')"
          />
          <BaseRadioGroup
            v-model="loginMode"
            :legend="t('designSystem.choices.loginLegend')"
            :options="loginOptions"
          />
        </div>
      </BaseCard>

      <BaseCard :title="t('designSystem.sections.tiles')">
        <div class="flex flex-col gap-3">
          <ActionTile
            icon="pill"
            :title="t('designSystem.tiles.medsTitle')"
            :description="t('designSystem.tiles.medsDescription')"
          />
          <ActionTile
            icon="phone"
            :title="t('designSystem.tiles.callTitle')"
            :description="t('designSystem.tiles.callDescription')"
          />
          <ActionTile
            icon="help"
            tone="emphasis"
            :title="t('designSystem.tiles.helpTitle')"
            :description="t('designSystem.tiles.helpDescription')"
          />
        </div>
      </BaseCard>

      <BaseCard :title="t('designSystem.sections.banners')">
        <div class="flex flex-col gap-3">
          <StatusBanner variant="info" :title="t('designSystem.banners.info')">
            {{ t('designSystem.banners.infoText') }}
          </StatusBanner>
          <StatusBanner variant="success" :title="t('designSystem.banners.success')">
            {{ t('designSystem.banners.successText') }}
          </StatusBanner>
          <StatusBanner variant="warning" :title="t('designSystem.banners.warning')">
            {{ t('designSystem.banners.warningText') }}
          </StatusBanner>
          <StatusBanner variant="error" :title="t('designSystem.banners.error')">
            {{ t('designSystem.banners.errorText') }}
            <template #action>
              <BaseButton variant="secondary">{{ t('common.retry') }}</BaseButton>
            </template>
          </StatusBanner>
          <StatusBanner variant="offline" :title="t('designSystem.banners.offline')">
            {{ t('designSystem.banners.offlineText') }}
          </StatusBanner>
        </div>
      </BaseCard>

      <BaseCard :title="t('designSystem.sections.states')">
        <div class="flex flex-col divide-y-2 divide-line">
          <StateView kind="loading" :title="t('designSystem.states.loading')" />
          <StateView kind="empty" :title="t('designSystem.states.empty')">
            {{ t('designSystem.states.emptyText') }}
            <template #action>
              <BaseButton icon="pill">{{ t('designSystem.states.add') }}</BaseButton>
            </template>
          </StateView>
          <StateView kind="error" :title="t('designSystem.states.error')">
            {{ t('designSystem.states.errorText') }}
            <template #action>
              <BaseButton variant="secondary">{{ t('common.retry') }}</BaseButton>
            </template>
          </StateView>
          <StateView kind="offline" :title="t('designSystem.states.offline')">
            {{ t('designSystem.states.offlineText') }}
          </StateView>
        </div>
      </BaseCard>

      <BaseCard :title="t('designSystem.sections.progress')">
        <StepProgress
          :current="2"
          :total="5"
          :label="t('designSystem.progress.label', { current: 2, total: 5 })"
        />
      </BaseCard>

      <BaseCard :title="t('designSystem.sections.navigation')">
        <p class="mb-2 text-muted">{{ t('designSystem.navigation.bottom') }}</p>
        <div class="overflow-hidden rounded-control border-2 border-line">
          <NavBar
            :entries="navEntries"
            :label="t('designSystem.navigation.bottom')"
            orientation="bottom"
          />
        </div>
      </BaseCard>

      <BaseCard :title="t('designSystem.sections.dialog')">
        <BaseButton variant="danger" @click="dialogOpen = true">
          {{ t('designSystem.dialog.open') }}
        </BaseButton>
        <p v-if="deleted" class="mt-3 font-bold" role="status">
          {{ t('designSystem.dialog.done') }}
        </p>
        <ConfirmDialog
          v-model:open="dialogOpen"
          danger
          :title="t('designSystem.dialog.title')"
          :description="t('designSystem.dialog.description')"
          :confirm-label="t('designSystem.dialog.confirm')"
          :cancel-label="t('designSystem.dialog.cancel')"
          @confirm="deleted = true"
        />
      </BaseCard>
    </div>
  </AppShell>
</template>
