<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query';
import { computed, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import PatientShell from '@/features/intakes/PatientShell.vue';
import { useAction, useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseCard from '@/shared/ui/BaseCard.vue';
import BaseCheckbox from '@/shared/ui/BaseCheckbox.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import ConfirmDialog from '@/shared/ui/ConfirmDialog.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { careApi, PERMISSIONS, type CareLink, type CarePermission } from './care-api';
import { qrShape, type QrShape } from './qr';

const { t } = useI18n();
const client = useQueryClient();
const errorMessage = useErrorMessage();
const action = useAction();

const list = useQuery({
  queryKey: ['care', 'caregivers'],
  queryFn: ({ signal }) => careApi.caregivers(signal),
  retry: 1,
});
const incoming = useQuery({
  queryKey: ['care', 'incoming'],
  queryFn: ({ signal }) => careApi.incoming(signal),
  retry: 0,
});
const log = useQuery({
  queryKey: ['care', 'log'],
  queryFn: ({ signal }) => careApi.accessLog(signal),
  retry: 0,
});

const refresh = () => client.invalidateQueries({ queryKey: ['care'] });
const caregivers = computed(() => list.data.value?.items ?? []);

// Invitation par numéro
const invitePhone = ref('');
const inviteRights = reactive<Record<CarePermission, boolean>>({
  VIEW_INTAKES: true,
  RECEIVE_ALERTS: true,
});
const inviteDone = ref(false);
const rightsOf = (rights: Record<CarePermission, boolean>) => PERMISSIONS.filter((p) => rights[p]);

async function invite(): Promise<void> {
  inviteDone.value = false;
  const ok = await action.run(async () => {
    await careApi.invite(invitePhone.value, rightsOf(inviteRights));
    return true;
  });
  if (ok) {
    inviteDone.value = true;
    invitePhone.value = '';
    await refresh();
  }
}

// Invitation par QR code
const qr = ref<{ shape: QrShape; link: string; expiresAt: string } | null>(null);
async function makeQr(): Promise<void> {
  const result = await action.run(() => careApi.qr(rightsOf(inviteRights)));
  if (!result) return;
  const link = `${window.location.origin}/invitation#${result.token}`;
  qr.value = { shape: qrShape(link), link, expiresAt: result.expiresAt };
}

// Droits, ordre, retrait
async function toggle(link: CareLink, permission: CarePermission, on: boolean): Promise<void> {
  const next = PERMISSIONS.filter((p) =>
    p === permission ? on : (link.permissions as string[]).includes(p),
  );
  await action.run(() => careApi.setPermissions(link.id, next));
  await refresh();
}
async function move(link: CareLink, delta: -1 | 1): Promise<void> {
  const active = caregivers.value.filter((row) => row.status === 'ACTIVE');
  const ids = active.map((row) => row.id);
  const from = ids.indexOf(link.id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= ids.length) return;
  ids.splice(to, 0, ids.splice(from, 1)[0] as string);
  await action.run(() => careApi.reorder(ids));
  await refresh();
}
const toRemove = ref<CareLink | null>(null);
const removeOpen = ref(false);
async function remove(): Promise<void> {
  if (!toRemove.value) return;
  const id = toRemove.value.id;
  await action.run(() => careApi.revoke(id));
  await refresh();
}

// Demandes reçues d'un proche
const requestRights = reactive<Record<string, Record<CarePermission, boolean>>>({});
const rightsFor = (id: string) =>
  (requestRights[id] ??= { VIEW_INTAKES: true, RECEIVE_ALERTS: true });
const respond = useMutation({
  mutationFn: async (input: { id: string; accept: boolean }) => {
    if (input.accept) await careApi.accept(input.id, rightsOf(rightsFor(input.id)));
    else await careApi.decline(input.id);
  },
  onSuccess: refresh,
});
const requests = computed(() => incoming.data.value?.items ?? []);
const when = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
</script>

<template>
  <PatientShell>
    <PageLayout :title="t('family.mine.title')" :lead="t('family.mine.lead')">
      <StatusBanner v-if="action.error.value" variant="error" :title="t('common.errorPrefix')">{{
        action.error.value
      }}</StatusBanner>

      <BaseCard v-if="requests.length > 0" :title="t('family.mine.requestsTitle')">
        <ul class="flex flex-col gap-5">
          <li v-for="r in requests" :key="r.id" class="flex flex-col gap-3">
            <p class="text-lg font-bold">
              {{ t('family.mine.requestFrom', { name: r.firstName }) }}
            </p>
            <p>{{ t('family.mine.chooseRights', { name: r.firstName }) }}</p>
            <BaseCheckbox
              v-for="p in PERMISSIONS"
              :key="p"
              v-model="rightsFor(r.id)[p]"
              :label="t(`family.perm.${p}`)"
              :description="t(`family.perm.${p}_HINT`)"
            />
            <div class="flex flex-wrap gap-3">
              <BaseButton icon="check" @click="respond.mutate({ id: r.id, accept: true })">{{
                t('family.mine.accept')
              }}</BaseButton>
              <BaseButton
                variant="secondary"
                @click="respond.mutate({ id: r.id, accept: false })"
                >{{ t('family.mine.decline') }}</BaseButton
              >
            </div>
          </li>
        </ul>
      </BaseCard>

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
      <template v-else>
        <StateView v-if="caregivers.length === 0" kind="empty" :title="t('family.mine.empty')">{{
          t('family.mine.emptyBody')
        }}</StateView>
        <p v-else class="text-muted">{{ t('family.mine.orderHint') }}</p>

        <ul class="flex flex-col gap-4">
          <li
            v-for="link in caregivers"
            :key="link.id"
            class="rounded-card border-2 border-line bg-surface p-4"
            data-testid="caregiver-card"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="text-2xl font-bold break-words">{{ link.firstName }}</h2>
              <p v-if="link.status === 'ACTIVE'" class="font-bold">
                {{ t('family.mine.order', { n: link.escalationRank }) }}
              </p>
              <p v-else class="font-bold text-warn">{{ t('family.mine.invited') }}</p>
            </div>
            <div class="mt-3 flex flex-col gap-3">
              <BaseCheckbox
                v-for="p in PERMISSIONS"
                :key="p"
                :model-value="(link.permissions as string[]).includes(p)"
                :label="t(`family.perm.${p}`)"
                :description="t(`family.perm.${p}_HINT`)"
                @update:model-value="toggle(link, p, $event === true)"
              />
            </div>
            <div class="mt-3 flex flex-wrap gap-3">
              <template v-if="link.status === 'ACTIVE'">
                <BaseButton
                  variant="secondary"
                  :disabled="link.escalationRank <= 1"
                  @click="move(link, -1)"
                  >{{ t('family.mine.up') }}</BaseButton
                >
                <BaseButton variant="secondary" @click="move(link, 1)">{{
                  t('family.mine.down')
                }}</BaseButton>
              </template>
              <BaseButton variant="ghost" @click="((toRemove = link), (removeOpen = true))">{{
                t('family.mine.remove')
              }}</BaseButton>
            </div>
          </li>
        </ul>
      </template>

      <BaseCard :title="t('family.mine.inviteTitle')">
        <form class="flex flex-col gap-4" novalidate @submit.prevent="invite">
          <BaseInput
            v-model="invitePhone"
            type="tel"
            inputmode="tel"
            autocomplete="off"
            :label="t('family.mine.invitePhone')"
            :hint="t('family.mine.inviteHint')"
            required
          />
          <BaseCheckbox
            v-for="p in PERMISSIONS"
            :key="p"
            v-model="inviteRights[p]"
            :label="t(`family.perm.${p}`)"
            :description="t(`family.perm.${p}_HINT`)"
          />
          <StatusBanner v-if="inviteDone" variant="success" :title="t('family.mine.inviteSent')" />
          <BaseButton type="submit" :loading="action.pending.value">{{
            t('family.mine.inviteSend')
          }}</BaseButton>
        </form>
      </BaseCard>

      <BaseCard :title="t('family.mine.qrTitle')">
        <p class="mb-3">{{ t('family.mine.qrHint') }}</p>
        <BaseButton variant="secondary" @click="makeQr">{{ t('family.mine.qrCreate') }}</BaseButton>
        <div v-if="qr" class="mt-4 flex flex-col items-center gap-3">
          <svg
            class="w-64 max-w-full rounded-control bg-white p-2"
            role="img"
            :aria-label="t('family.mine.qrTitle')"
            :viewBox="`0 0 ${qr.shape.size} ${qr.shape.size}`"
            shape-rendering="crispEdges"
          >
            <path :d="qr.shape.path" fill="#000" />
          </svg>
          <p class="text-muted">{{ t('family.mine.qrLink') }}</p>
          <p class="max-w-full text-sm break-all select-all">{{ qr.link }}</p>
        </div>
      </BaseCard>

      <BaseCard :title="t('family.mine.logTitle')">
        <p v-if="(log.data.value?.items ?? []).length === 0" class="text-muted">
          {{ t('family.mine.logEmpty') }}
        </p>
        <ul v-else class="flex flex-col gap-2">
          <li v-for="entry in log.data.value?.items" :key="entry.id">
            <span class="font-bold">{{ entry.firstName }}</span>
            {{ t(`family.mine.logAction.${entry.action}`) }}
            <span class="text-muted">· {{ when(entry.at) }}</span>
          </li>
        </ul>
      </BaseCard>

      <ConfirmDialog
        v-model:open="removeOpen"
        :title="t('family.mine.removeTitle')"
        :description="t('family.mine.removeBody')"
        :confirm-label="t('common.confirm')"
        :cancel-label="t('common.cancel')"
        danger
        @confirm="remove"
      />
    </PageLayout>
  </PatientShell>
</template>
