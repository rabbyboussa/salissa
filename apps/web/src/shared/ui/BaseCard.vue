<script setup lang="ts">
defineProps<{ title?: string; as?: 'section' | 'div' | 'article' }>();
</script>

<template>
  <component
    :is="as ?? 'section'"
    class="rounded-card border-2 border-line bg-surface p-5 shadow-sm"
  >
    <h2 v-if="title" class="mb-3 text-xl font-bold">{{ title }}</h2>
    <slot />
  </component>
</template>
