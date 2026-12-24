<script setup lang="ts">
import { RadioGroupIndicator, RadioGroupItem, RadioGroupRoot } from 'reka-ui';
import { useId } from 'vue';

export interface RadioOption {
  value: string;
  label: string;
  description?: string;
}

defineProps<{ legend: string; options: RadioOption[] }>();
const model = defineModel<string>();
const id = useId();
</script>

<template>
  <div role="presentation">
    <p :id="`${id}-legend`" class="mb-2 text-lg font-bold">{{ legend }}</p>
    <RadioGroupRoot v-model="model" :aria-labelledby="`${id}-legend`" class="flex flex-col gap-3">
      <div
        v-for="option in options"
        :key="option.value"
        class="flex items-start gap-4 rounded-control border-2 bg-surface p-4"
        :class="model === option.value ? 'border-primary' : 'border-line'"
      >
        <RadioGroupItem
          :id="`${id}-${option.value}`"
          :value="option.value"
          class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border-2 border-line bg-paper data-[state=checked]:border-primary"
        >
          <RadioGroupIndicator class="size-4 rounded-full bg-primary" />
        </RadioGroupItem>
        <div class="flex min-w-0 flex-col gap-1">
          <label :for="`${id}-${option.value}`" class="cursor-pointer text-lg font-bold">
            {{ option.label }}
          </label>
          <p v-if="option.description" class="text-muted">{{ option.description }}</p>
        </div>
      </div>
    </RadioGroupRoot>
  </div>
</template>
