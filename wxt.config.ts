import { defineConfig } from 'wxt';

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-svelte'],
  manifest: {
    name: 'Pockmark',
    description:
      'A bookmark manager for your browser: WebDAV sync, agent-assisted tidying, and selective import.',
    permissions: ['bookmarks', 'storage', 'unlimitedStorage', 'alarms', 'menus', 'activeTab'],
    optional_host_permissions: ['http://*/*', 'https://*/*'],
    action: { default_title: 'Pockmark' },
  },
});
