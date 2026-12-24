import { VueQueryPlugin } from '@tanstack/vue-query';
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppI18n } from '@/locales';
import HomeView from './HomeView.vue';

function mountHome() {
  return mount(HomeView, {
    global: {
      plugins: [createAppI18n(), VueQueryPlugin, createPinia()],
      stubs: { RouterLink: RouterLinkStub },
    },
  });
}

describe('HomeView', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('affiche que le service répond', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ name: 'salissa-api', apiVersion: 'v1' }),
      }),
    );
    const wrapper = mountHome();
    await vi.waitFor(() => expect(wrapper.text()).toContain('Le service répond.'));
  });

  it('affiche une erreur claire avec un bouton Réessayer', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue({ ok: false, status: 503, json: async () => ({ code: 'not_ready' }) }),
    );
    const wrapper = mountHome();
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true), {
      timeout: 4000,
    });
    await flushPromises();
    expect(wrapper.text()).toContain('Réessayer');
  });
});
