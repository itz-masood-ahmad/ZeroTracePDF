import { Capacitor, registerPlugin } from '@capacitor/core';

export interface LocalLeafNativePlugin {
  scanDocument(): Promise<{ imagesBase64: string[] }>;
  printLiveUrlToPdf(options: { url: string }): Promise<{ started: boolean }>;
  setSecureScreen(options: { enabled: boolean }): Promise<{ enabled: boolean }>;
}

const LocalLeafNative = registerPlugin<LocalLeafNativePlugin>('LocalLeafNative');

export function isNativeAndroidApp(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function runNativeDocumentScanner(): Promise<File[] | null> {
  if (!isNativeAndroidApp()) return null;
  const res = await LocalLeafNative.scanDocument();
  return res.imagesBase64.map((b64, idx) => {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new File([bytes], `scan-page-${idx + 1}.jpg`, { type: 'image/jpeg' });
  });
}

export async function runNativeUrlToPdf(url: string): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  const res = await LocalLeafNative.printLiveUrlToPdf({ url });
  return res.started;
}

export async function toggleNativeSecureScreen(enabled: boolean): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  const res = await LocalLeafNative.setSecureScreen({ enabled });
  return res.enabled;
}
