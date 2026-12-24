<script setup lang="ts">
import { computed } from 'vue';
import AppIcon, { type IconName } from './AppIcon.vue';

const props = defineProps<{
  variant: 'info' | 'success' | 'warning' | 'error' | 'offline';
  title: string;
}>();

const icons: Record<typeof props.variant, IconName> = {
  info: 'info',
  success: 'check',
  warning: 'alert',
  error: 'alert',
  offline: 'offline',
};
const icon = computed(() => icons[props.variant]);

const tone = computed(
  () =>
    ({
      info: 'border-primary bg-info-bg',
      success: 'border-success bg-success-bg',
      warning: 'border-warn bg-warn-bg',
      error: 'border-danger bg-danger-bg',
      offline: 'border-warn bg-warn-bg',
    })[props.variant],
);

const iconTone = computed(
  () =>
    ({
      info: 'text-primary',
      success: 'text-success',
      warning: 'text-warn',
      error: 'text-danger',
      offline: 'text-warn',
    })[props.variant],
);
</script>

<template>
  <!-- Les erreurs sont annoncées tout de suite ; le reste poliment. L'icône et le titre disent l'état : jamais la couleur seule. -->
  <div
    :role="variant === 'error' ? 'alert' : 'status'"
    class="flex gap-3 rounded-card border-2 p-4"
    :class="tone"
  >
    <span :class="iconTone"><AppIcon :name="icon" /></span>
    <div class="flex min-w-0 flex-col gap-2">
      <p class="text-lg font-bold">{{ title }}</p>
      <div class="text-ink"><slot /></div>
      <div v-if="$slots['action']" class="mt-1"><slot name="action" /></div>
    </div>
  </div>
</template>
