<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useErrorMessage } from '@/shared/forms/use-action';
import AppIcon from '@/shared/ui/AppIcon.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import { emergencyApi, type PublicCard } from './follow-api';

/**
 * Page ouverte par un tiers qui a scanné la carte : aucun compte, aucun menu.
 * Le jeton est lu dans le fragment (#…), envoyé en corps de requête, puis effacé de la barre d'adresse.
 */
const { t } = useI18n();
const errorMessage = useErrorMessage();
const state = ref<'loading' | 'ok' | 'invalid' | 'error'>('loading');
const card = ref<PublicCard | null>(null);
const problem = ref('');

onMounted(async () => {
  const token = window.location.hash.replace(/^#/, '');
  history.replaceState(null, '', window.location.pathname);
  if (!token) {
    state.value = 'invalid';
    return;
  }
  try {
    card.value = await emergencyApi.lookup(token);
    state.value = 'ok';
  } catch (error) {
    const status = (error as { status?: number }).status;
    if (status === 404) state.value = 'invalid';
    else {
      problem.value = errorMessage(error);
      state.value = 'error';
    }
  }
});
</script>

<template>
  <main class="min-h-dvh bg-paper">
    <PageLayout
      wide
      :title="card ? t('follow.public.for', { name: card.firstName }) : t('follow.public.title')"
    >
      <StateView v-if="state === 'loading'" kind="loading" :title="t('follow.public.loading')" />
      <StateView v-else-if="state === 'invalid'" kind="error" :title="t('follow.public.invalid')">
        {{ t('follow.public.invalidBody') }}
      </StateView>
      <StateView v-else-if="state === 'error'" kind="error" :title="problem" />
      <template v-else-if="card">
        <p class="rounded-card border-2 border-primary bg-info-bg p-4 text-lg font-bold">
          {{ t('follow.public.notice') }}
        </p>
        <div class="grid gap-6 lg:grid-cols-2 lg:items-start">
          <section
            v-if="card.allergies"
            class="rounded-card border-2 border-line bg-surface p-4"
            aria-labelledby="p-allergies"
          >
            <h2 id="p-allergies" class="mb-2 text-2xl font-bold">
              {{ t('follow.public.allergies') }}
            </h2>
            <p class="text-xl break-words">{{ card.allergies }}</p>
          </section>
          <section
            v-if="card.treatments && card.treatments.length > 0"
            class="rounded-card border-2 border-line bg-surface p-4"
            aria-labelledby="p-treatments"
          >
            <h2 id="p-treatments" class="mb-2 text-2xl font-bold">
              {{ t('follow.public.treatments') }}
            </h2>
            <ul class="flex flex-col gap-2">
              <li v-for="(item, i) in card.treatments" :key="i" class="text-xl break-words">
                <strong>{{ item.name }}</strong> · {{ item.dosageText }}
              </li>
            </ul>
          </section>
          <section
            v-if="card.contacts && card.contacts.length > 0"
            class="rounded-card border-2 border-line bg-surface p-4 lg:col-span-2"
            aria-labelledby="p-contacts"
          >
            <h2 id="p-contacts" class="mb-3 text-2xl font-bold">
              {{ t('follow.public.contacts') }}
            </h2>
            <ul class="flex flex-col gap-3">
              <li v-for="(c, i) in card.contacts" :key="i">
                <a
                  :href="`tel:${c.phone}`"
                  class="inline-flex min-h-16 w-full items-center gap-3 rounded-control border-2 border-primary bg-surface px-5 text-xl font-bold text-primary"
                >
                  <AppIcon name="phone" />
                  {{ t('follow.public.call', { name: c.name })
                  }}<span v-if="c.relation" class="font-normal"> ({{ c.relation }})</span>
                </a>
              </li>
            </ul>
          </section>
        </div>
        <p
          v-if="
            !card.allergies &&
            (!card.treatments || card.treatments.length === 0) &&
            (!card.contacts || card.contacts.length === 0)
          "
          class="text-lg"
        >
          {{ t('follow.public.nothing') }}
        </p>
      </template>
    </PageLayout>
  </main>
</template>
