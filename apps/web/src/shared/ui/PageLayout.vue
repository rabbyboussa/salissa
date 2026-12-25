<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue';

defineProps<{
  title: string;
  lead?: string;
  /** Écran conçu aussi pour le bureau : large sur grand écran, une colonne sur mobile. */
  wide?: boolean;
}>();

const heading = ref<HTMLElement | null>(null);

/** Place le focus sur le titre : le lecteur d'écran annonce la nouvelle page ou la nouvelle question. */
function focusHeading(): void {
  heading.value?.focus();
}
defineExpose({ focusHeading });
onMounted(() => void nextTick(focusHeading));
</script>

<template>
  <div
    class="mx-auto flex w-full flex-col gap-6 px-4 py-8 lg:px-8 lg:py-10"
    :class="wide ? 'max-w-6xl' : 'max-w-xl'"
  >
    <header class="flex flex-col gap-2">
      <h1 ref="heading" tabindex="-1" class="text-3xl font-bold outline-none">{{ title }}</h1>
      <p v-if="lead" class="text-lg">{{ lead }}</p>
    </header>
    <slot />
  </div>
</template>
