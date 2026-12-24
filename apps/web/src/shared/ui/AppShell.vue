<script setup lang="ts">
import NavBar, { type NavEntry } from './NavBar.vue';

/** Mise en page responsive : barre du bas sur mobile, navigation latérale dès `lg`. */
defineProps<{
  entries: [NavEntry, NavEntry?, NavEntry?, NavEntry?];
  navLabel: string;
}>();
</script>

<template>
  <div class="flex min-h-dvh flex-col lg:flex-row">
    <div class="hidden lg:block">
      <div class="sticky top-0 h-dvh">
        <NavBar :entries="entries" :label="navLabel" orientation="side" />
      </div>
    </div>
    <div class="min-w-0 flex-1">
      <slot />
    </div>
    <!-- « sticky » et non « fixed » : la barre reste en bas sans jamais recouvrir le contenu, même à 150 %. -->
    <div class="sticky bottom-0 z-30 lg:hidden">
      <NavBar :entries="entries" :label="navLabel" orientation="bottom" />
    </div>
  </div>
</template>
