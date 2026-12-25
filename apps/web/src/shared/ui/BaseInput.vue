<script setup lang="ts">
import { computed, useId } from 'vue';
import BaseField from './BaseField.vue';

const props = defineProps<{
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  optionalLabel?: string;
  errorPrefix?: string;
  type?: 'text' | 'tel' | 'email' | 'password' | 'search' | 'date' | 'time';
  inputmode?: 'text' | 'numeric' | 'tel' | 'email';
  autocomplete?: string;
  placeholder?: string;
  disabled?: boolean;
  name?: string;
}>();

const model = defineModel<string>({ default: '' });
const id = useId();

const describedBy = computed(
  () =>
    [props.hint ? `${id}-hint` : '', props.error ? `${id}-error` : ''].filter(Boolean).join(' ') ||
    undefined,
);
</script>

<template>
  <BaseField
    :id="id"
    :label="label"
    :hint="hint"
    :error="error"
    :required="required"
    :optional-label="optionalLabel"
    :error-prefix="errorPrefix"
  >
    <input
      :id="id"
      v-model="model"
      :name="name"
      :type="type ?? 'text'"
      :inputmode="inputmode"
      :autocomplete="autocomplete"
      :placeholder="placeholder"
      :disabled="disabled"
      :required="required"
      :aria-invalid="error ? 'true' : undefined"
      :aria-describedby="describedBy"
      class="min-h-14 w-full rounded-control border-2 bg-surface px-4 text-lg text-ink placeholder:text-muted disabled:opacity-60"
      :class="error ? 'border-danger' : 'border-line'"
    />
  </BaseField>
</template>
