import type {
  PdfInputFile,
  PdfOutputFile,
  ProgressCallback,
  SavedWorkflowDefinition,
  WorkflowStep,
} from '../types.js';
import { compressPdf } from './compress.js';
import { addPageNumbers, cropPdf, rotatePdf, watermarkPdf } from './edit-basic.js';
import { flattenPdf, updateOrScrubMetadata } from './advanced.js';
import { protectPdf, repairPdf, unlockPdf } from './security.js';

/**
 * Executes an ordered chain of PDF operations completely in volatile memory
 * for each input file.
 */
export async function runWorkflowOnFiles(
  files: PdfInputFile[],
  steps: WorkflowStep[],
  onProgress?: ProgressCallback,
  qpdfWasmUrl?: string,
): Promise<PdfOutputFile[]> {
  if (files.length === 0) {
    throw new Error('Add at least one PDF file to run the workflow.');
  }
  if (steps.length === 0) {
    throw new Error('Add at least one workflow step before running.');
  }

  const results: PdfOutputFile[] = [];
  const totalOps = files.length * steps.length;
  let completed = 0;

  for (const file of files) {
    let current: PdfInputFile = file;
    let lastOutput: PdfOutputFile | undefined;

    for (const step of steps) {
      onProgress?.(
        Math.round((completed / totalOps) * 100),
        `Running "${step.label}" on ${file.name}...`,
      );

      switch (step.type) {
        case 'rotate':
          lastOutput = await rotatePdf(current, step.options);
          break;
        case 'crop':
          lastOutput = await cropPdf(current, step.options);
          break;
        case 'watermark':
          lastOutput = await watermarkPdf(current, step.options);
          break;
        case 'page-numbers':
          lastOutput = await addPageNumbers(current, step.options);
          break;
        case 'compress': {
          const comp = await compressPdf(current, step.options, undefined, qpdfWasmUrl);
          lastOutput = comp.output;
          break;
        }
        case 'repair':
          lastOutput = await repairPdf(current, step.options, undefined, qpdfWasmUrl);
          break;
        case 'protect':
          lastOutput = await protectPdf(current, step.options, undefined, qpdfWasmUrl);
          break;
        case 'unlock':
          lastOutput = await unlockPdf(current, step.options, undefined, qpdfWasmUrl);
          break;
        case 'flatten':
          lastOutput = await flattenPdf(current, step.options);
          break;
        case 'scrub-metadata':
          lastOutput = await updateOrScrubMetadata(current, step.options, undefined, qpdfWasmUrl);
          break;
      }

      current = { name: lastOutput.name, bytes: lastOutput.bytes };
      completed += 1;
    }

    if (lastOutput) {
      results.push(lastOutput);
    }
  }

  onProgress?.(100, 'Workflow pipeline complete.');
  return results;
}

/** Validates an imported JSON workflow file before executing it in memory. */
export function parseWorkflowDefinition(jsonText: string): SavedWorkflowDefinition {
  const parsed: unknown = JSON.parse(jsonText);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Workflow JSON must be an object.');
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.schemaVersion !== 1 || typeof obj.name !== 'string' || !Array.isArray(obj.steps)) {
    throw new Error('Invalid workflow schema. Expected schemaVersion 1, name, and steps array.');
  }
  const validTypes = new Set([
    'rotate',
    'crop',
    'watermark',
    'page-numbers',
    'compress',
    'repair',
    'protect',
    'unlock',
    'flatten',
    'scrub-metadata',
  ]);
  for (const step of obj.steps) {
    if (
      !step ||
      typeof step !== 'object' ||
      !validTypes.has(String((step as Record<string, unknown>).type))
    ) {
      throw new Error('Workflow contains an unsupported or malformed step.');
    }
  }
  return obj as unknown as SavedWorkflowDefinition;
}
