import createQpdfModule from '@neslinesli93/qpdf-wasm';

interface EmscriptenRuntimeFs {
  mkdir(path: string): void;
  writeFile(path: string, data: Uint8Array): void;
  readFile(path: string): Uint8Array;
  unlink(path: string): void;
}

interface QpdfRuntime {
  callMain(args: string[]): number;
  FS: EmscriptenRuntimeFs;
}

export interface QpdfRunResult {
  exitCode: number;
  outputBytes?: Uint8Array;
}

const createQpdfTyped = createQpdfModule as unknown as (opts?: {
  locateFile?: (path: string, prefix: string) => string;
  noInitialRun?: boolean;
}) => Promise<QpdfRuntime>;

function resetNodeExitCodeIfPresent(): void {
  if (typeof process !== 'undefined' && process && typeof process.exitCode === 'number') {
    process.exitCode = 0;
  }
}

/**
 * Runs a single isolated QPDF WASM CLI invocation against in-memory buffers
 * and cleans up virtual filesystem entries immediately afterward.
 */
export async function runQpdf(
  args: string[],
  inputFiles: Record<string, Uint8Array>,
  outputPath?: string,
  wasmUrl?: string,
): Promise<QpdfRunResult> {
  const qpdf = await createQpdfTyped(
    wasmUrl
      ? {
          locateFile: () => wasmUrl,
          noInitialRun: true,
        }
      : {
          noInitialRun: true,
        },
  );

  const writtenPaths: string[] = [];
  try {
    for (const [vfsPath, bytes] of Object.entries(inputFiles)) {
      qpdf.FS.writeFile(vfsPath, bytes);
      writtenPaths.push(vfsPath);
    }

    const exitCode = qpdf.callMain([...args]);
    resetNodeExitCodeIfPresent();

    let outputBytes: Uint8Array | undefined;
    if (outputPath) {
      try {
        const raw = qpdf.FS.readFile(outputPath);
        outputBytes = new Uint8Array(raw);
        writtenPaths.push(outputPath);
      } catch {
        outputBytes = undefined;
      }
    }

    return { exitCode, outputBytes };
  } finally {
    resetNodeExitCodeIfPresent();
    for (const vfsPath of writtenPaths) {
      try {
        qpdf.FS.unlink(vfsPath);
      } catch {
        // Ignore cleanup errors for missing files
      }
    }
  }
}
