import type { CapacitorConfig } from '@capacitor/cli';
const config: CapacitorConfig = {
  appId: 'com.bigsmoke.maihan',
  appName: 'BIG SMOKE',
  webDir: 'client',
  bundledWebRuntime: false,
  server: { androidScheme: 'https' },
  ios: { contentInset: 'automatic', preferredContentMode: 'mobile' },
  android: { allowMixedContent: false }
};
export default config;
