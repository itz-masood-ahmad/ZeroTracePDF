export type LocalModelId = 'lamini-248m' | 'lamini-783m';

export type ModelEligibilityTier = 'eligible' | 'marginal' | 'blocked';

export type ModelDtype = 'q8';

export interface LocalModelSpec {
  id: LocalModelId;
  repoId: string;
  label: string;
  badge: string;
  description: string;
  capabilitiesNote: string;
  recommended: boolean;
  approxMb: number;
  maxPromptChars: number;
  minDesktopRamGb: number;
  minMobileRamGb: number;
  recommendedRamGb: number;
  minLiveAvailRamMb: number;
  minCores: number;
  minRecommendedCores: number;
  minStorageMb: number;
  recommendedStorageMb: number;
  requiresDesktop: boolean;
}

export interface DeviceHardwareSnapshot {
  /** Reported or OS-queried total RAM in GiB, null when hidden by browser (e.g., Firefox/Safari). */
  totalRamGb: number | null;
  /** Currently available free RAM in MiB when native bridge reports it. */
  availableRamMb: number | null;
  isLowRamDevice: boolean;
  lowMemoryNow: boolean;
  cpuCores: number;
  storageAvailableMb: number | null;
  storageUsedMb: number | null;
  hasWebGpu: boolean;
  webGpuIsFallback: boolean;
  hasShaderF16: boolean;
  webGpuMaxBufferMb: number | null;
  hasWasmSimd: boolean;
  hasCacheApi: boolean;
  hasWorkers: boolean;
  isMobile: boolean;
  isNativeAndroid: boolean;
  saveData: boolean;
}

export interface ModelEligibilityReport {
  modelId: LocalModelId;
  tier: ModelEligibilityTier;
  canDownload: boolean;
  canOverride: boolean;
  canRun: boolean;
  recommendedBackend: 'wasm';
  selectedDtype: ModelDtype;
  expectedDownloadMb: number;
  headline: string;
  reasons: string[];
}

export const DEFAULT_LOCAL_MODEL_ID: LocalModelId = 'lamini-248m';

export const LOCAL_MODEL_CATALOG: readonly LocalModelSpec[] = [
  {
    id: 'lamini-248m',
    repoId: 'Xenova/LaMini-Flan-T5-248M',
    label: 'LaMini Flan-T5 (248M)',
    badge: 'Recommended • All PDFs',
    description:
      'Fast instruction-tuned encoder-decoder (~5s per section) for factual summaries and Q&A across invoices, forms, reports, and papers.',
    capabilitiesNote: 'WASM Safe • ~274 MB split encoder/decoder',
    recommended: true,
    approxMb: 274,
    maxPromptChars: 1350,
    minDesktopRamGb: 3.6,
    minMobileRamGb: 5.2,
    recommendedRamGb: 5.5,
    minLiveAvailRamMb: 900,
    minCores: 2,
    minRecommendedCores: 4,
    minStorageMb: 550,
    recommendedStorageMb: 900,
    requiresDesktop: false,
  },
  {
    id: 'lamini-783m',
    repoId: 'Xenova/LaMini-Flan-T5-783M',
    label: 'LaMini Flan-T5 (783M Pro)',
    badge: 'High-Precision • Desktop',
    description:
      'Larger 783M instruction model capturing finer multi-field invoice breakdowns, dense contracts, and technical literature.',
    capabilitiesNote: 'WASM Safe • Desktop >= 8 GB RAM',
    recommended: false,
    approxMb: 785,
    maxPromptChars: 1450,
    minDesktopRamGb: 7.2,
    minMobileRamGb: 99,
    recommendedRamGb: 7.5,
    minLiveAvailRamMb: 1800,
    minCores: 4,
    minRecommendedCores: 6,
    minStorageMb: 1350,
    recommendedStorageMb: 2000,
    requiresDesktop: true,
  },
] as const;

export function getModelSpec(modelId: LocalModelId): LocalModelSpec {
  return (
    LOCAL_MODEL_CATALOG.find((m) => m.id === modelId) ??
    LOCAL_MODEL_CATALOG.find((m) => m.id === DEFAULT_LOCAL_MODEL_ID)!
  );
}

/**
 * Evaluates whether a device is eligible, marginal (user override permitted),
 * or hard-blocked (cannot download or override) for a given local model.
 */
export function evaluateModelEligibility(
  modelId: LocalModelId,
  snap: DeviceHardwareSnapshot,
): ModelEligibilityReport {
  const spec = getModelSpec(modelId);
  const blockingReasons: string[] = [];
  const marginalReasons: string[] = [];

  if (!snap.hasWorkers) {
    blockingReasons.push('Web Workers are unavailable in this environment.');
  }
  if (!snap.hasCacheApi && !snap.isNativeAndroid) {
    blockingReasons.push('Browser Cache Storage is disabled (required to store offline weights).');
  }
  if (!snap.hasWasmSimd) {
    blockingReasons.push('WebAssembly SIMD is unsupported by this browser or CPU.');
  }
  if (snap.cpuCores < spec.minCores) {
    blockingReasons.push(
      `Requires at least ${spec.minCores} CPU threads (detected ${snap.cpuCores}).`,
    );
  }
  if (snap.isLowRamDevice) {
    blockingReasons.push('Device is flagged by the OS as a low-RAM device.');
  }
  if (snap.lowMemoryNow) {
    blockingReasons.push('Device is currently under low-memory pressure.');
  }
  if (snap.availableRamMb !== null && snap.availableRamMb < spec.minLiveAvailRamMb) {
    blockingReasons.push(
      `Only ~${Math.round(snap.availableRamMb)} MB RAM is free right now (needs >= ${spec.minLiveAvailRamMb} MB).`,
    );
  }

  if (spec.requiresDesktop && snap.isMobile) {
    blockingReasons.push(
      `${spec.label} requires a desktop browser and is locked on mobile devices to prevent out-of-memory crashes.`,
    );
  }

  const requiredRamGb = snap.isMobile ? spec.minMobileRamGb : spec.minDesktopRamGb;
  if (snap.totalRamGb !== null && snap.totalRamGb < requiredRamGb) {
    const humanRam = snap.isMobile ? '6 GB' : `${Math.ceil(spec.minDesktopRamGb)} GB`;
    blockingReasons.push(
      `Requires at least ~${humanRam} system RAM on ${snap.isMobile ? 'mobile' : 'desktop'} (detected ~${snap.totalRamGb.toFixed(1)} GB).`,
    );
  }

  if (snap.isMobile && snap.totalRamGb === null) {
    blockingReasons.push(
      'Mobile browser hides total RAM, making on-device model loading unsafe to verify.',
    );
  }

  if (snap.storageAvailableMb !== null && snap.storageAvailableMb < spec.minStorageMb) {
    blockingReasons.push(
      `Requires at least ${spec.minStorageMb} MB free storage (~${snap.storageAvailableMb} MB available).`,
    );
  }

  if (blockingReasons.length > 0) {
    return {
      modelId: spec.id,
      tier: 'blocked',
      canDownload: false,
      canOverride: false,
      canRun: false,
      recommendedBackend: 'wasm',
      selectedDtype: 'q8',
      expectedDownloadMb: spec.approxMb,
      headline: 'Not eligible on this device — cannot be overridden',
      reasons: blockingReasons,
    };
  }

  // Marginal checks (safe floor met, but slower or tighter resources — user may override).
  if (snap.totalRamGb === null) {
    marginalReasons.push(
      'This browser hides total system RAM; ensure adequate free RAM before running.',
    );
  } else if (snap.totalRamGb < spec.recommendedRamGb) {
    marginalReasons.push(
      `Detected ~${snap.totalRamGb.toFixed(1)} GB RAM; ${Math.ceil(spec.recommendedRamGb)} GB+ is recommended for smooth multi-page runs.`,
    );
  }

  if (snap.cpuCores < spec.minRecommendedCores) {
    marginalReasons.push(
      `Detected ${snap.cpuCores} CPU threads (${spec.minRecommendedCores}+ recommended for faster generation).`,
    );
  }

  if (snap.storageAvailableMb !== null && snap.storageAvailableMb < spec.recommendedStorageMb) {
    marginalReasons.push(
      `Free storage (~${snap.storageAvailableMb} MB) is below the ${spec.recommendedStorageMb} MB recommended headroom.`,
    );
  }

  if (snap.saveData) {
    marginalReasons.push(`Browser Data Saver is enabled for a ~${spec.approxMb} MB download.`);
  }

  if (marginalReasons.length > 0) {
    return {
      modelId: spec.id,
      tier: 'marginal',
      canDownload: true,
      canOverride: true,
      canRun: true,
      recommendedBackend: 'wasm',
      selectedDtype: 'q8',
      expectedDownloadMb: spec.approxMb,
      headline: 'Below recommended specs — optional override',
      reasons: marginalReasons,
    };
  }

  return {
    modelId: spec.id,
    tier: 'eligible',
    canDownload: true,
    canOverride: false,
    canRun: true,
    recommendedBackend: 'wasm',
    selectedDtype: 'q8',
    expectedDownloadMb: spec.approxMb,
    headline: `Ready on this device (WASM • ~${spec.approxMb} MB)`,
    reasons: [],
  };
}
