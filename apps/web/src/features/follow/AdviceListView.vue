<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';
import { useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import AdviceShell from './AdviceShell.vue';
import { adviceApi } from './follow-api';

const { t } = useI18n();
const errorMessage = useErrorMessage();
const condition = ref('');

const conditions = useQuery({
  queryKey: ['advice', 'conditions'],
  queryFn: ({ signal }) => adviceApi.conditions(signal),
});
const list = useQuery({
  queryKey: computed(() => ['advice', 'list', condition.value]),
  queryFn: ({ signal }) => adviceApi.list(condition.value || undefined, signal),
  retry: 1,
});
</script>

<template>
  <AdviceShell>
    <PageLayout wide :title="t('follow.advice.title')" :lead="t('follow.advice.lead')">
      <nav
        v-if="(conditions.data.value?.items.length ?? 0) > 1"
        :aria-label="t('follow.advice.filter')"
        class="flex flex-wrap gap-2"
      >
        <button
          type="button"
          class="min-h-12 rounded-control border-2 px-5 text-lg font-bold"
          :class="
            condition === ''
              ? 'border-primary bg-primary text-on-primary'
              : 'border-primary bg-surface text-primary'
          "
          :aria-pressed="condition === ''"
          @click="condition = ''"
        >
          {{ t('follow.advice.all') }}
        </button>
        <button
          v-for="c in conditions.data.value!.items"
          :key="c"
          type="button"
          class="min-h-12 rounded-control border-2 px-5 text-lg font-bold"
          :class="
            condition === c
              ? 'border-primary bg-primary text-on-primary'
              : 'border-primary bg-surface text-primary'
          "
          :aria-pressed="condition === c"
          @click="condition = c"
        >
          {{ c }}
        </button>
      </nav>

      <StateView v-if="list.isPending.value" kind="loading" :title="t('common.loading')" />
      <StateView
        v-else-if="list.isError.value"
        kind="error"
        :title="errorMessage(list.error.value)"
      >
        <template #action
          ><BaseButton @click="list.refetch()">{{ t('common.retry') }}</BaseButton></template
        >
      </StateView>
      <StateView
        v-else-if="list.data.value!.items.length === 0"
        kind="empty"
        :title="t('follow.advice.none')"
      >
        {{ t('follow.advice.noneBody') }}
      </StateView>
      <ul v-else class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <li v-for="item in list.data.value!.items" :key="item.id">
          <RouterLink
            :to="`/conseils/${item.slug}`"
            class="flex h-full flex-col gap-2 rounded-card border-2 border-line bg-surface p-4"
            data-testid="advice-card"
          >
            <span class="font-bold text-primary"
              >{{ t(`follow.advice.category.${item.category}`) }} · {{ item.conditionLabel }}</span
            >
            <span class="text-xl font-bold">{{ item.title }}</span>
            <span class="text-muted">{{ item.summary }}</span>
            <span v-if="item.isSample" class="font-bold text-warn">{{
              t('follow.advice.sample')
            }}</span>
          </RouterLink>
        </li>
      </ul>
    </PageLayout>
  </AdviceShell>
</template>
