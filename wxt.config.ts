import { defineConfig } from 'wxt';

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-svelte'],
  // The manifest is a function so the few browser-specific permissions stay
  // explicit: `favicon` is a Chrome-only API (Firefox rejects the manifest
  // entry), so it is added there and nowhere else.
  manifest: ({ browser }) => ({
    name: 'Pockmark',
    description:
      'A bookmark manager for your browser: WebDAV sync, agent-assisted tidying, and selective import.',
    permissions: [
      'bookmarks',
      'storage',
      'unlimitedStorage',
      'alarms',
      'menus',
      'activeTab',
      ...(browser === 'firefox' ? [] : ['favicon']),
    ],
    optional_host_permissions: ['http://*/*', 'https://*/*'],
    action: { default_title: 'Pockmark' },
  }),
});
