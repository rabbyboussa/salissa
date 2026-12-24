<script setup lang="ts">
import { CheckboxIndicator, CheckboxRoot } from 'reka-ui';
import { useId } from 'vue';
import AppIcon from './AppIcon.vue';

defineProps<{ label: string; description?: string; disabled?: boolean }>();
const model = defineModel<boolean>({ default: false });
const id = useId();
</script>

<template>
  <div class="flex items-start gap-4 rounded-control border-2 border-line bg-surface p-4">
    <CheckboxRoot
      :id="id"
      v-model="model"
      :disabled="disabled"
      :aria-describedby="description ? `${id}-desc` : undefined"
      class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border-2 border-line bg-paper data-[state=checked]:border-primary data-[state=checked]:bg-primary"
    >
      <CheckboxIndicator class="text-on-primary"><AppIcon name="check" /></CheckboxIndicator>
    </CheckboxRoot>
    <div class="flex min-w-0 flex-col gap-1">
      <label :for="id" class="cursor-pointer text-lg font-bold">{{ label }}</label>
      <p v-if="description" :id="`${id}-desc`" class="text-muted">{{ description }}</p>
    </div>
  </div>
</template>
