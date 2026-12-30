import { Capacitor, registerPlugin } from '@capacitor/core';

export interface AppVersionInfo {
  versionName: string;
  versionCode: number;
}

export interface AppUpdateCheckResult {
  status: 'up-to-date' | 'update-available' | 'error';
  currentVersion: string;
  latestVersion?: string;
  releaseName?: string;
  releaseUrl: string;
  publishedAt?: string;
  message: string;
}

export type LauncherIconMode = 'auto' | 'light' | 'dark';

export interface LauncherIconState {
  icon: LauncherIconMode;
  activeIcon?: LauncherIconMode;
  pendingRestart: boolean;
}

export interface NativeHardwareInfo {
  totalMemoryMb?: number;
  availableMemoryMb?: number;
  lowMemory?: boolean;
  isLowRamDevice?: boolean;
  freeStorageMb?: number;
  cpuCores?: number;
  sdkInt?: number;
}

export interface ZeroTraceNativePlugin {
  getLocalModelStatus(): Promise<{ downloaded: boolean; sizeBytes: number }>;
  getDeviceHardwareInfo(): Promise<NativeHardwareInfo>;
  downloadLocalModel(options: { url: string }): Promise<{ downloaded: boolean; sizeBytes: number }>;
  deleteLocalModel(): Promise<{ deleted: boolean }>;
  getLauncherIcon(): Promise<LauncherIconState>;
  setLauncherIcon(options: { icon: LauncherIconMode }): Promise<LauncherIconState>;
  applyLauncherIconNow(): Promise<{ icon: LauncherIconMode; pendingRestart: boolean }>;
  getAppVersion(): Promise<AppVersionInfo>;
  checkForUpdates(): Promise<AppUpdateCheckResult>;
  openExternalUrl(options: { url: string }): Promise<{ opened: boolean }>;
  setSystemBarTheme(options: { dark: boolean }): Promise<{ dark: boolean }>;
  scanDocument(): Promise<{ imagesBase64: string[] }>;
  printLiveUrlToPdf(options: { url: string }): Promise<{ started: boolean }>;
  setSecureScreen(options: { enabled: boolean }): Promise<{ enabled: boolean }>;
  shareFile(options: {
    filename: string;
    mimeType: string;
    dataBase64: string;
  }): Promise<{ started: boolean }>;
  openFileWithApp(options: {
    filename: string;
    mimeType: string;
    dataBase64: string;
  }): Promise<{ started: boolean }>;
}

const ZeroTraceNative = registerPlugin<ZeroTraceNativePlugin>('ZeroTraceNative');

export function isNativeAndroidApp(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function getNativeDeviceHardwareInfo(): Promise<NativeHardwareInfo | null> {
  if (!isNativeAndroidApp()) return null;
  try {
    return await ZeroTraceNative.getDeviceHardwareInfo();
  } catch {
    return null;
  }
}

export async function getNativeLocalModelStatus(): Promise<{
  downloaded: boolean;
  sizeBytes: number;
} | null> {
  if (!isNativeAndroidApp()) return null;
  return ZeroTraceNative.getLocalModelStatus();
}

export async function downloadNativeLocalModel(url: string): Promise<{
  downloaded: boolean;
  sizeBytes: number;
} | null> {
  if (!isNativeAndroidApp()) return null;
  return ZeroTraceNative.downloadLocalModel({ url });
}

export async function deleteNativeLocalModel(): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  const res = await ZeroTraceNative.deleteLocalModel();
  return res.deleted;
}

export async function getNativeLauncherIcon(): Promise<LauncherIconState | null> {
  if (!isNativeAndroidApp()) return null;
  return ZeroTraceNative.getLauncherIcon();
}

export async function setNativeLauncherIcon(
  icon: LauncherIconMode,
): Promise<LauncherIconState | null> {
  if (!isNativeAndroidApp()) return null;
  return ZeroTraceNative.setLauncherIcon({ icon });
}

export async function applyNativeLauncherIconNow(): Promise<{
  icon: LauncherIconMode;
  pendingRestart: boolean;
} | null> {
  if (!isNativeAndroidApp()) return null;
  return ZeroTraceNative.applyLauncherIconNow();
}

export async function getNativeAppVersion(): Promise<AppVersionInfo | null> {
  if (!isNativeAndroidApp()) return null;
  return ZeroTraceNative.getAppVersion();
}

export async function checkNativeForUpdates(): Promise<AppUpdateCheckResult | null> {
  if (!isNativeAndroidApp()) return null;
  return ZeroTraceNative.checkForUpdates();
}

export async function openNativeExternalUrl(url: string): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  const res = await ZeroTraceNative.openExternalUrl({ url });
  return res.opened;
}

export async function syncNativeSystemBars(dark: boolean): Promise<void> {
  if (!isNativeAndroidApp()) return;
  try {
    await ZeroTraceNative.setSystemBarTheme({ dark });
  } catch {
    // Ignore on web or older bridges without system bar helper.
  }
}

export async function runNativeDocumentScanner(): Promise<File[] | null> {
  if (!isNativeAndroidApp()) return null;
  const res = await ZeroTraceNative.scanDocument();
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
  const res = await ZeroTraceNative.printLiveUrlToPdf({ url });
  return res.started;
}

export async function toggleNativeSecureScreen(enabled: boolean): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  const res = await ZeroTraceNative.setSecureScreen({ enabled });
  return res.enabled;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    chunks.push(String.fromCharCode(...slice));
  }
  return btoa(chunks.join(''));
}

export async function shareNativeOutputFile(
  filename: string,
  mimeType: string,
  bytes: Uint8Array,
): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  const res = await ZeroTraceNative.shareFile({
    filename,
    mimeType,
    dataBase64: uint8ArrayToBase64(bytes),
  });
  return res.started;
}

export async function openNativeOutputFile(
  filename: string,
  mimeType: string,
  bytes: Uint8Array,
): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  const res = await ZeroTraceNative.openFileWithApp({
    filename,
    mimeType,
    dataBase64: uint8ArrayToBase64(bytes),
  });
  return res.started;
}
