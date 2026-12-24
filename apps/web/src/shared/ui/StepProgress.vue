<script setup lang="ts">
import { ProgressIndicator, ProgressRoot } from 'reka-ui';
import { computed } from 'vue';

const props = defineProps<{
  current: number;
  total: number;
  /** Texte complet, ex. « Question 2 sur 5 » (fourni par la page, traduit). */
  label: string;
}>();

const percent = computed(() => Math.round((props.current / props.total) * 100));
</script>

<template>
  <div class="flex flex-col gap-2">
    <p class="text-lg font-bold">{{ label }}</p>
    <ProgressRoot
      :model-value="current"
      :max="total"
      :aria-label="label"
      class="h-4 overflow-hidden rounded-full border-2 border-line bg-surface"
    >
      <ProgressIndicator
        class="h-full rounded-full bg-primary transition-[width]"
        :style="{ width: `${percent}%` }"
      />
    </ProgressRoot>
  </div>
</template>
