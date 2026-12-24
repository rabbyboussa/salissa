<script setup lang="ts" generic="T extends string | number">
import { RadioGroupItem, RadioGroupRoot } from 'reka-ui';
import { computed } from 'vue';

const props = defineProps<{
  legend: string;
  options: Array<{ value: T; label: string }>;
}>();
const model = defineModel<T>({ required: true });

// Reka manipule des chaînes ; on convertit pour accepter aussi des nombres.
const asString = computed({
  get: () => String(model.value),
  set: (value: string) => {
    const match = props.options.find((option) => String(option.value) === value);
    if (match) model.value = match.value;
  },
});
</script>

<template>
  <div role="presentation">
    <p class="mb-2 text-lg font-bold">{{ legend }}</p>
    <RadioGroupRoot v-model="asString" :aria-label="legend" class="flex flex-wrap gap-2">
      <RadioGroupItem
        v-for="option in options"
        :key="String(option.value)"
        :value="String(option.value)"
        class="min-h-12 min-w-20 flex-1 rounded-control border-2 border-primary px-4 text-lg font-bold data-[state=checked]:bg-primary data-[state=checked]:text-on-primary data-[state=unchecked]:bg-surface data-[state=unchecked]:text-primary"
      >
        {{ option.label }}
      </RadioGroupItem>
    </RadioGroupRoot>
  </div>
</template>
