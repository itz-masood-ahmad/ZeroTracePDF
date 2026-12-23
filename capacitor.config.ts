import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.github.itzmasoodahmad.zerotracepdf',
  appName: 'Zero Trace PDF',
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
