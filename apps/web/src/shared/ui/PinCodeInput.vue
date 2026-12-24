<script setup lang="ts">
import { PinInputInput, PinInputRoot } from 'reka-ui';
import { computed, useId } from 'vue';
import BaseField from './BaseField.vue';

const props = withDefaults(
  defineProps<{
    label: string;
    hint?: string;
    error?: string;
    errorPrefix?: string;
    length?: number;
    /** Masque les chiffres (PIN) ; laisser faux pour un code SMS. */
    mask?: boolean;
    /** Autorise le remplissage automatique du code reçu par SMS. */
    otp?: boolean;
  }>(),
  { length: 6 },
);

const model = defineModel<string>({ default: '' });
const emit = defineEmits<{ complete: [value: string] }>();
const id = useId();

const digits = computed({
  get: () =>
    Array.from({ length: props.length }, (_, index) => {
      const digit = model.value[index];
      return digit === undefined ? undefined : Number(digit);
    }),
  set: (value: Array<number | undefined>) => {
    model.value = value.filter((digit) => digit !== undefined).join('');
  },
});
</script>

<template>
  <BaseField
    :id="id"
    :label="label"
    :hint="hint"
    :error="error"
    :error-prefix="errorPrefix"
    required
  >
    <PinInputRoot
      :id="id"
      v-model="digits"
      type="number"
      :mask="mask"
      :otp="otp"
      :aria-describedby="error ? `${id}-error` : hint ? `${id}-hint` : undefined"
      class="flex gap-2"
      @complete="emit('complete', $event.join(''))"
    >
      <PinInputInput
        v-for="(_, index) in length"
        :key="index"
        :index="index"
        :aria-label="`${label} ${index + 1} / ${length}`"
        inputmode="numeric"
        class="h-16 min-w-0 flex-1 rounded-control border-2 bg-surface text-center text-2xl font-bold text-ink"
        :class="error ? 'border-danger' : 'border-line'"
      />
    </PinInputRoot>
  </BaseField>
</template>
