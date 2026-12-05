import { isLocale, resolveLocale, translate, type Locale, type MessageKey } from '../lib/i18n/messages';

/**
 * Current UI locale. Lives in a `.svelte.ts` module so components re-render
 * when it changes (AGENTS.md §2.4); the worker and tests read it through the
 * same getter.
 */

const STORAGE_KEY = 'uiLocale';

let locale = $state<Locale>('zh-CN');

export const i18n = {
  get locale(): Locale {
    return locale;
  },

  /** Translate with the active locale; calling it inside markup tracks `locale`. */
  t(key: MessageKey, params?: Record<string, string | number>): string {
    return translate(locale, key, params);
  },

  async setLocale(next: Locale): Promise<void> {
    locale = next;
    await browser.storage.local.set({ [STORAGE_KEY]: next });
  },

  /** Reads the override, then the browser language. Safe to call more than once. */
  async init(): Promise<Locale> {
    const stored = (await browser.storage.local.get(STORAGE_KEY)) as { [STORAGE_KEY]?: unknown };
    if (isLocale(stored[STORAGE_KEY])) {
      locale = stored[STORAGE_KEY];
      return locale;
    }
    locale = resolveLocale(browser.i18n.getUILanguage());
    return locale;
  },
};
