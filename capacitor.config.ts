import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.github.itzmasoodahmad.localleaf',
  appName: 'LocalLeaf',
  webDir: 'apps/web/dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    path: 'apps/android',
    allowMixedContent: false,
  },
};

export default config;
