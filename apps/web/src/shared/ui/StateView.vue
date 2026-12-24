<script setup lang="ts">
import { computed } from 'vue';
import AppIcon, { type IconName } from './AppIcon.vue';

/** États plein écran communs : chargement, vide, erreur, hors connexion. */
const props = defineProps<{
  kind: 'loading' | 'empty' | 'error' | 'offline';
  title: string;
}>();

const icons: Record<typeof props.kind, IconName> = {
  loading: 'spinner',
  empty: 'inbox',
  error: 'alert',
  offline: 'offline',
};
const icon = computed(() => icons[props.kind]);
</script>

<template>
  <div
    class="flex flex min-w-0 flex-col items-center gap-4 px-4 py-10 text-center"
    :role="kind === 'error' ? 'alert' : 'status'"
    :aria-busy="kind === 'loading' || undefined"
  >
    <span
      class="flex size-16 items-center justify-center rounded-full"
      :class="kind === 'error' ? 'bg-danger-bg text-danger' : 'bg-info-bg text-primary'"
    >
      <AppIcon :name="icon" />
    </span>
    <p class="text-xl font-bold">{{ title }}</p>
    <div class="max-w-md text-muted"><slot /></div>
    <div v-if="$slots['action']" class="max-w-full"><slot name="action" /></div>
  </div>
</template>
