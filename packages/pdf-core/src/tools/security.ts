import { runQpdf } from '../engines/qpdf.js';
import type {
  PdfInputFile,
  PdfLockStatus,
  PdfOutputFile,
  ProgressCallback,
  ProtectPdfOptions,
  RepairPdfOptions,
  UnlockPdfOptions,
} from '../types.js';
import { buildOutputFilename } from '../utils/files.js';

/**
 * Inspects whether a PDF is unencrypted, owner/permissions-locked only,
 * or protected by a user open password using QPDF.
 */
export async function inspectPdfLock(file: PdfInputFile, wasmUrl?: string): Promise<PdfLockStatus> {
  const headerSlice = new TextDecoder('ascii').decode(file.bytes.subarray(0, 1024));
  if (!headerSlice.includes('%PDF-')) {
    throw new Error(`"${file.name}" does not appear to be a valid PDF file.`);
  }

  const reqResult = await runQpdf(
    ['--requires-password', '/inspect.pdf'],
    { '/inspect.pdf': file.bytes },
    undefined,
    wasmUrl,
  );

  // QPDF --requires-password exit codes:
  // 0: open password required
  // 3: permissions-only lock (opens without password)
  // 2: either unencrypted OR open-password failure in Emscripten QPDFJob
  if (reqResult.exitCode === 3) {
    return {
      isEncrypted: true,
      requiresOpenPassword: false,
      hasPermissionsRestrictions: true,
      detail: 'Owner permissions lock detected. Can be unlocked without a password.',
    };
  }

  if (reqResult.exitCode === 0) {
    return {
      isEncrypted: true,
      requiresOpenPassword: true,
      hasPermissionsRestrictions: true,
      detail: 'Open-password encryption detected. Enter the document password to unlock.',
    };
  }

  // Disambiguate exit code 2 by testing passwordless decryption in memory
  const probeResult = await runQpdf(
    ['--decrypt', '/inspect.pdf', '/probe.pdf'],
    { '/inspect.pdf': file.bytes },
    '/probe.pdf',
    wasmUrl,
  );

  if ((probeResult.exitCode === 0 || probeResult.exitCode === 3) && probeResult.outputBytes) {
    return {
      isEncrypted: false,
      requiresOpenPassword: false,
      hasPermissionsRestrictions: false,
      detail: 'PDF is not encrypted.',
    };
  }

  return {
    isEncrypted: true,
    requiresOpenPassword: true,
    hasPermissionsRestrictions: true,
    detail: 'Open-password encryption detected. Enter the document password to unlock.',
  };
}

/**
 * Locks/protects a PDF with AES-256 (or AES-128) encryption and granular permissions.
 */
export async function protectPdf(
  file: PdfInputFile,
  options: ProtectPdfOptions,
  onProgress?: ProgressCallback,
  wasmUrl?: string,
): Promise<PdfOutputFile> {
  const userPw = options.userPassword ?? '';
  const ownerPw = options.ownerPassword;

  if (!userPw && !ownerPw) {
    throw new Error('Provide an open password, a permissions password, or both.');
  }
  if (!ownerPw) {
    throw new Error('An owner/permissions password is required to enforce encryption cleanly.');
  }

  onProgress?.(20, 'Inspecting input PDF...');
  const lockStatus = await inspectPdfLock(file, wasmUrl);
  if (lockStatus.requiresOpenPassword) {
    throw new Error(
      `"${file.name}" is already password-locked. Unlock it first before applying new encryption.`,
    );
  }

  onProgress?.(45, `Encrypting PDF with AES-${options.keyLength}...`);

  const args: string[] = ['--encrypt'];
  if (userPw) {
    args.push(`--user-password=${userPw}`);
  }
  args.push(`--owner-password=${ownerPw}`);
  args.push(`--bits=${options.keyLength}`);

  if (options.keyLength === 128) {
    args.push('--use-aes=y');
    args.push(`--accessibility=${options.permissions.accessibility ? 'y' : 'n'}`);
  }

  args.push(`--print=${options.permissions.print}`);
  args.push(`--modify=${options.permissions.modify}`);
  args.push(`--extract=${options.permissions.extractTextAndGraphics ? 'y' : 'n'}`);
  args.push('--', '/in.pdf', '/out.pdf');

  const result = await runQpdf(args, { '/in.pdf': file.bytes }, '/out.pdf', wasmUrl);

  // QPDF returns 0 on clean success, or 3 on non-fatal warnings (e.g. matching user/owner passwords)
  if ((result.exitCode !== 0 && result.exitCode !== 3) || !result.outputBytes) {
    throw new Error(`Failed to encrypt "${file.name}" (qpdf exit ${result.exitCode}).`);
  }

  onProgress?.(100, 'PDF locked successfully.');
  return {
    name: buildOutputFilename(file.name, 'protected'),
    bytes: result.outputBytes,
    mimeType: 'application/pdf',
  };
}

/**
 * Unlocks a PDF by stripping owner restrictions or decrypting with the authorized password.
 */
export async function unlockPdf(
  file: PdfInputFile,
  options: UnlockPdfOptions = {},
  onProgress?: ProgressCallback,
  wasmUrl?: string,
): Promise<PdfOutputFile> {
  onProgress?.(20, 'Checking encryption state...');
  const status = await inspectPdfLock(file, wasmUrl);

  if (!status.isEncrypted) {
    throw new Error(`"${file.name}" is already unlocked (no encryption detected).`);
  }

  if (status.requiresOpenPassword && !options.password) {
    throw new Error(`"${file.name}" requires an open password to decrypt.`);
  }

  onProgress?.(55, 'Decrypting PDF in memory...');
  const args: string[] = [];
  if (options.password) {
    args.push(`--password=${options.password}`);
  }
  args.push('--decrypt', '/in.pdf', '/out.pdf');

  const result = await runQpdf(args, { '/in.pdf': file.bytes }, '/out.pdf', wasmUrl);
  if ((result.exitCode !== 0 && result.exitCode !== 3) || !result.outputBytes) {
    if (status.requiresOpenPassword) {
      throw new Error(`Incorrect password or unable to decrypt "${file.name}".`);
    }
    throw new Error(`Failed to unlock "${file.name}" (qpdf exit ${result.exitCode}).`);
  }

  onProgress?.(100, 'PDF unlocked.');
  return {
    name: buildOutputFilename(file.name, 'unlocked'),
    bytes: result.outputBytes,
    mimeType: 'application/pdf',
  };
}

/**
 * Rebuilds damaged cross-reference tables and streams via QPDF structural recovery.
 */
export async function repairPdf(
  file: PdfInputFile,
  options: RepairPdfOptions = {},
  onProgress?: ProgressCallback,
  wasmUrl?: string,
): Promise<PdfOutputFile> {
  onProgress?.(30, 'Reconstructing PDF cross-reference tables...');
  const args = options.linearize ? ['--linearize', '/in.pdf', '/out.pdf'] : ['/in.pdf', '/out.pdf'];

  const result = await runQpdf(args, { '/in.pdf': file.bytes }, '/out.pdf', wasmUrl);
  if ((result.exitCode !== 0 && result.exitCode !== 3) || !result.outputBytes) {
    throw new Error(
      `Unable to repair "${file.name}". The file may be encrypted or severely truncated.`,
    );
  }

  onProgress?.(100, 'PDF repaired.');
  return {
    name: buildOutputFilename(file.name, 'repaired'),
    bytes: result.outputBytes,
    mimeType: 'application/pdf',
  };
}
