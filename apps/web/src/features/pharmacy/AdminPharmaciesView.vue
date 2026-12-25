<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query';
import { reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseCard from '@/shared/ui/BaseCard.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import AdminShell from './AdminShell.vue';
import { adminApi } from './pharmacy-api';

const { t } = useI18n();
const client = useQueryClient();
const errorMessage = useErrorMessage();
const notice = ref('');

const pharmacies = useQuery({
  queryKey: ['admin', 'pharmacies'],
  queryFn: ({ signal }) => adminApi.pharmacies(signal),
  retry: 1,
});
const excluded = useQuery({
  queryKey: ['admin', 'excluded'],
  queryFn: ({ signal }) => adminApi.excluded(signal),
  retry: 1,
});

const form = reactive({ name: '', city: '', district: '', phone: '', landmark: '' });
const memberPhone = reactive<Record<string, string>>({});
const excludedName = ref('');

const refresh = (key: string) => client.invalidateQueries({ queryKey: ['admin', key] });
const job = useMutation({
  mutationFn: (fn: () => Promise<unknown>) => fn(),
  onMutate: () => (notice.value = ''),
});

async function run(fn: () => Promise<unknown>, key: string, ok = ''): Promise<void> {
  try {
    await job.mutateAsync(fn);
    notice.value = ok;
    await refresh(key);
  } catch {
    // l'erreur s'affiche via job.error
  }
}
const create = async (): Promise<void> => {
  await run(
    () => adminApi.create({ ...form, landmark: form.landmark || undefined }),
    'pharmacies',
    t('orders.admin.created'),
  );
  if (!job.isError.value)
    Object.assign(form, { name: '', city: '', district: '', phone: '', landmark: '' });
};
</script>

<template>
  <AdminShell>
    <PageLayout wide :title="t('orders.admin.title')" :lead="t('orders.admin.lead')">
      <StatusBanner
        v-if="job.isError.value"
        variant="error"
        :title="errorMessage(job.error.value)"
      />
      <StatusBanner v-if="notice" variant="success" :title="notice" />

      <div class="grid gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
        <section class="flex flex-col gap-4" aria-labelledby="ph-title">
          <h2 id="ph-title" class="text-2xl font-bold">{{ t('orders.admin.title') }}</h2>
          <StateView
            v-if="pharmacies.isPending.value"
            kind="loading"
            :title="t('common.loading')"
          />
          <StateView
            v-else-if="pharmacies.isError.value"
            kind="error"
            :title="errorMessage(pharmacies.error.value)"
          >
            <template #action
              ><BaseButton @click="pharmacies.refetch()">{{
                t('common.retry')
              }}</BaseButton></template
            >
          </StateView>
          <StateView
            v-else-if="(pharmacies.data.value?.items ?? []).length === 0"
            kind="empty"
            :title="t('orders.admin.none')"
          />
          <ul v-else class="flex flex-col gap-4" data-testid="admin-pharmacies">
            <li
              v-for="p in pharmacies.data.value?.items"
              :key="p.id"
              class="flex flex-col gap-3 rounded-card border-2 border-line bg-surface p-4"
            >
              <p class="text-xl font-bold">{{ p.name }}</p>
              <p>{{ p.district }}, {{ p.city }} · {{ p.phone }}</p>
              <p class="font-bold">
                {{ t(`orders.pharmacist.status.${p.status}`) }} ·
                {{ t('orders.admin.members', { count: p.members }, p.members) }}
              </p>
              <div class="flex flex-wrap gap-2">
                <BaseButton
                  v-if="p.status !== 'APPROVED'"
                  icon="check"
                  @click="run(() => adminApi.setStatus(p.id, 'APPROVED'), 'pharmacies')"
                >
                  {{ t('orders.admin.approve') }}
                </BaseButton>
                <BaseButton
                  v-if="p.status === 'APPROVED'"
                  variant="secondary"
                  @click="run(() => adminApi.setStatus(p.id, 'SUSPENDED'), 'pharmacies')"
                >
                  {{ t('orders.admin.suspend') }}
                </BaseButton>
              </div>
              <form
                class="flex flex-col gap-2 sm:flex-row sm:items-end"
                novalidate
                @submit.prevent="
                  run(
                    () => adminApi.addMember(p.id, memberPhone[p.id] ?? ''),
                    'pharmacies',
                    t('orders.admin.memberDone'),
                  )
                "
              >
                <BaseInput
                  v-model="memberPhone[p.id]"
                  type="tel"
                  :label="t('orders.admin.memberPhone')"
                />
                <BaseButton type="submit" variant="secondary">{{
                  t('orders.admin.memberAdd')
                }}</BaseButton>
              </form>
            </li>
          </ul>
        </section>

        <div class="flex flex-col gap-8">
          <BaseCard as="section" :title="t('orders.admin.add')">
            <form class="flex flex-col gap-4" novalidate @submit.prevent="create">
              <BaseInput v-model="form.name" :label="t('orders.pharmacist.name')" required />
              <BaseInput v-model="form.city" :label="t('orders.pharmacist.city')" required />
              <BaseInput
                v-model="form.district"
                :label="t('orders.pharmacist.district')"
                required
              />
              <BaseInput v-model="form.landmark" :label="t('orders.pharmacist.landmark')" />
              <BaseInput
                v-model="form.phone"
                type="tel"
                :label="t('orders.pharmacist.phone')"
                required
              />
              <BaseButton type="submit" icon="plus" :loading="job.isPending.value">{{
                t('orders.admin.create')
              }}</BaseButton>
            </form>
          </BaseCard>

          <BaseCard as="section" :title="t('orders.admin.excludedTitle')">
            <p>{{ t('orders.admin.excludedLead') }}</p>
            <p v-if="(excluded.data.value?.items ?? []).length === 0" class="mt-3 text-muted">
              {{ t('orders.admin.excludedNone') }}
            </p>
            <ul v-else class="mt-3 flex flex-col gap-2" data-testid="excluded">
              <li
                v-for="e in excluded.data.value?.items"
                :key="e.id"
                class="flex flex-wrap items-center justify-between gap-2"
              >
                <span class="font-bold"
                  >{{ e.name
                  }}<template v-if="!e.active">
                    · {{ t('orders.admin.excludedInactive') }}</template
                  ></span
                >
                <BaseButton
                  variant="secondary"
                  @click="run(() => adminApi.setExcluded(e.id, !e.active), 'excluded')"
                >
                  {{ e.active ? t('orders.admin.excludedOff') : t('orders.admin.excludedOn') }}
                </BaseButton>
              </li>
            </ul>
            <form
              class="mt-4 flex flex-col gap-3"
              novalidate
              @submit.prevent="
                run(() => adminApi.addExcluded(excludedName), 'excluded').then(
                  () => (excludedName = ''),
                )
              "
            >
              <BaseInput v-model="excludedName" :label="t('orders.admin.excludedName')" />
              <BaseButton type="submit" icon="plus">{{ t('orders.admin.excludedAdd') }}</BaseButton>
            </form>
          </BaseCard>
        </div>
      </div>
    </PageLayout>
  </AdminShell>
</template>
