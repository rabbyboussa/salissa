<script setup lang="ts">
import { RouterLink } from 'vue-router';
import AppIcon, { type IconName } from './AppIcon.vue';

/** Grande tuile d'action (≥ 64 px) : icône + titre toujours ensemble. Lien si `to`, sinon bouton. */
defineProps<{
  title: string;
  description?: string;
  icon: IconName;
  to?: string;
  /** `emphasis` : tuile d'urgence (rouge réservé aux urgences). */
  tone?: 'default' | 'emphasis';
}>();
</script>

<template>
  <component
    :is="to ? RouterLink : 'button'"
    v-bind="to ? { to } : { type: 'button' }"
    class="flex min-h-20 w-full items-center gap-4 rounded-card border-2 p-4 text-left"
    :class="
      tone === 'emphasis'
        ? 'border-danger bg-danger-bg text-ink'
        : 'border-primary bg-surface text-ink'
    "
  >
    <span
      class="flex size-12 shrink-0 items-center justify-center rounded-full"
      :class="tone === 'emphasis' ? 'bg-danger text-paper' : 'bg-primary text-on-primary'"
    >
      <AppIcon :name="icon" />
    </span>
    <span class="flex min-w-0 flex-col">
      <span class="text-xl font-bold">{{ title }}</span>
      <span v-if="description" class="text-muted">{{ description }}</span>
    </span>
  </component>
</template>
