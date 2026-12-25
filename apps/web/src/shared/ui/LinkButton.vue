<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from 'vue-router';

/** Lien qui a l'allure d'un bouton (même taille, mêmes contrastes). */
withDefaults(
  defineProps<{
    to: RouteLocationRaw;
    variant?: 'primary' | 'secondary';
    size?: 'normal' | 'large';
    block?: boolean;
  }>(),
  { variant: 'secondary', size: 'normal' },
);
</script>

<template>
  <RouterLink
    :to="to"
    class="inline-flex max-w-full items-center justify-center gap-3 rounded-control border-2 border-primary px-6 text-center font-bold"
    :class="[
      size === 'large' ? 'min-h-16 text-xl' : 'min-h-12 text-lg',
      variant === 'primary' ? 'bg-primary text-on-primary' : 'bg-surface text-primary',
      block ? 'w-full' : '',
    ]"
  >
    <slot />
  </RouterLink>
</template>
