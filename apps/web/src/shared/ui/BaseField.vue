<script setup lang="ts">
import AppIcon from './AppIcon.vue';

defineProps<{
  id: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  /** Texte du marqueur « facultatif », fourni par la page (i18n). */
  optionalLabel?: string;
  errorPrefix?: string;
}>();
</script>

<template>
  <div class="flex flex-col gap-2">
    <label :for="id" class="text-lg font-bold">
      {{ label }}
      <span v-if="!required && optionalLabel" class="font-normal text-muted">
        ({{ optionalLabel }})
      </span>
    </label>
    <p v-if="hint" :id="`${id}-hint`" class="text-muted">{{ hint }}</p>
    <slot />
    <p v-if="error" :id="`${id}-error`" class="flex items-start gap-2 font-bold text-danger">
      <AppIcon name="alert" />
      <span>
        <span v-if="errorPrefix">{{ errorPrefix }} </span>{{ error }}
      </span>
    </p>
  </div>
</template>
