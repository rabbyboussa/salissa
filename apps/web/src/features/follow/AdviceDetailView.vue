<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import LinkButton from '@/shared/ui/LinkButton.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import AdviceShell from './AdviceShell.vue';
import { adviceApi } from './follow-api';
import { useSpeech } from './use-speech';

const { t } = useI18n();
const route = useRoute();
const errorMessage = useErrorMessage();
const speech = useSpeech();

const slug = computed(() => String(route.params['slug'] ?? ''));
const article = useQuery({
  queryKey: computed(() => ['advice', 'one', slug.value]),
  queryFn: ({ signal }) => adviceApi.get(slug.value, signal),
  retry: 1,
});

function toggleAudio(): void {
  const data = article.data.value;
  if (!data) return;
  if (speech.speaking.value) speech.stop();
  else speech.speak([data.title, data.summary, ...data.paragraphs].join('. '));
}
</script>

<template>
  <AdviceShell>
    <PageLayout :title="article.data.value?.title ?? t('follow.advice.title')">
      <StateView v-if="article.isPending.value" kind="loading" :title="t('common.loading')" />
      <StateView
        v-else-if="article.isError.value"
        kind="error"
        :title="errorMessage(article.error.value)"
      >
        <template #action
          ><LinkButton to="/conseils">{{ t('follow.advice.back') }}</LinkButton></template
        >
      </StateView>
      <template v-else-if="article.data.value">
        <StatusBanner
          v-if="article.data.value.isSample"
          variant="warning"
          :title="t('follow.advice.sample')"
        />
        <p class="font-bold text-primary">
          {{ t(`follow.advice.category.${article.data.value.category}`) }} ·
          {{ article.data.value.conditionLabel }}
        </p>
        <p class="text-xl">{{ article.data.value.summary }}</p>

        <div>
          <BaseButton
            v-if="speech.supported"
            variant="secondary"
            icon="speaker"
            :aria-pressed="speech.speaking.value"
            @click="toggleAudio"
          >
            {{ speech.speaking.value ? t('follow.advice.stop') : t('follow.advice.listen') }}
          </BaseButton>
          <p v-else class="text-muted">{{ t('follow.advice.noAudio') }}</p>
        </div>

        <article class="flex flex-col gap-4 text-lg leading-relaxed" data-testid="advice-body">
          <p v-for="(paragraph, i) in article.data.value.paragraphs" :key="i">{{ paragraph }}</p>
        </article>

        <footer
          class="flex flex-col gap-1 rounded-card border-2 border-line bg-surface p-4 text-muted"
        >
          <p v-if="article.data.value.reviewerName">
            {{
              t('follow.advice.reviewedBy', {
                name: article.data.value.reviewerName,
                title: article.data.value.reviewerTitle ?? '',
              })
            }}
          </p>
          <p v-if="article.data.value.source">
            {{ t('follow.advice.source', { source: article.data.value.source }) }}
          </p>
          <p v-if="article.data.value.reviewedOn">
            {{
              t('follow.advice.reviewedOn', {
                date: article.data.value.reviewedOn.split('-').reverse().join('/'),
              })
            }}
          </p>
          <p class="font-bold">{{ t('follow.advice.disclaimer') }}</p>
        </footer>
        <LinkButton to="/conseils">{{ t('follow.advice.back') }}</LinkButton>
      </template>
    </PageLayout>
  </AdviceShell>
</template>
