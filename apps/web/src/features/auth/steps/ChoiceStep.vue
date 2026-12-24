<script setup lang="ts" generic="V extends string">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseRadioGroup from '@/shared/ui/BaseRadioGroup.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';

const props = defineProps<{
  legend: string;
  options: Array<{ value: V; label: string; description?: string }>;
  initial?: V | undefined;
}>();
const emit = defineEmits<{ done: [value: V] }>();

const { t } = useI18n();
const choice = ref<string | undefined>(props.initial);
const missing = ref(false);

function submit(): void {
  const selected = props.options.find((option) => option.value === choice.value);
  if (!selected) {
    missing.value = true;
    return;
  }
  emit('done', selected.value);
}
</script>

<template>
  <form class="flex flex-col gap-6" novalidate @submit.prevent="submit">
    <StatusBanner v-if="missing" variant="error" :title="t('validation.roleRequired')" />
    <BaseRadioGroup v-model="choice" :legend="legend" :options="options" />
    <BaseButton type="submit" size="large" block>{{ t('auth.phone.next') }}</BaseButton>
  </form>
</template>
