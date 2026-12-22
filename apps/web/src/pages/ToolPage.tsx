import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Cpu, ShieldCheck, Smartphone } from 'lucide-react';
import {
  CATEGORY_LABELS,
  getToolBySlug,
  type PdfOutputFile,
  type ToolDefinition,
} from '@zerotracepdf/pdf-core';
import { FileDropzone } from '../components/FileDropzone.js';
import { ResultPanel } from '../components/ResultPanel.js';
import {
  CropPdfPanel,
  ImagesToPdfPanel,
  PageNumbersPanel,
  PdfToImagesPanel,
  RotatePdfPanel,
  WatermarkPdfPanel,
} from '../components/tools/EditAndConvertToolPanels.js';
import {
  BatesNumberingPanel,
  FlattenPdfPanel,
  MetadataScrubPanel,
  NupBookletPanel,
} from '../components/tools/AdvancedToolsPanels.js';
import {
  MergePdfPanel,
  OrganizePdfPanel,
  PageSelectionToolPanel,
  SplitPdfPanel,
} from '../components/tools/OrganizeToolPanels.js';
import { CompressPdfPanel, OcrPdfPanel } from '../components/tools/OptimizeToolsPanels.js';
import {
  ComparePdfPanel,
  EditPdfPanel,
  PdfFormsPanel,
  RedactPdfPanel,
  SignPdfPanel,
} from '../components/tools/InteractiveEditorPanels.js';
import {
  AiToolsPanel,
  HtmlToPdfPanel,
  OfficeToPdfPanel,
  PdfToOfficeAndMdPanel,
  PdfToPdfaPanel,
  ScanToPdfPanel,
} from '../components/tools/Phase3ToolsPanels.js';
import {
  ProtectPdfPanel,
  RepairPdfPanel,
  UnlockPdfPanel,
} from '../components/tools/SecurityToolPanels.js';
import { WorkflowToolPanel } from '../components/tools/WorkflowToolPanel.js';
import { runPdfWorkerTask, triggerLocalDownload } from '../lib/pdf-client.js';
import { getCategoryBadgeClass, ToolIcon } from '../lib/tool-icons.js';

export function ToolPage() {
  const { slug = '' } = useParams();
  const tool = getToolBySlug(slug);

  if (!tool) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-xl font-bold">Tool Not Found</h1>
        <p className="mt-2 text-sm text-slate-500">
          No PDF tool matches route <code>{slug}</code>.
        </p>
        <Link
          to="/"
          className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to All Tools
        </Link>
      </div>
    );
  }

  return <ToolWorkspace key={tool.slug} tool={tool} />;
}

function ToolWorkspace({ tool }: { tool: ToolDefinition }) {
  const [files, setFiles] = useState<File[]>([]);
  const [outputs, setOutputs] = useState<PdfOutputFile[]>([]);

  const fileListKey = files.map((f) => `${f.name}-${f.size}-${f.lastModified}`).join('|');

  const handleDownloadZip = async () => {
    if (outputs.length < 2) return;
    try {
      const zipFile = await runPdfWorkerTask((api) =>
        api.packageZip(outputs, `${tool.slug}-outputs.zip`),
      );
      triggerLocalDownload(zipFile);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Unable to build the ZIP archive.');
    }
  };

  const renderToolBody = () => {
    if (tool.status !== 'ready') {
      return (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-50/70 p-6 dark:border-amber-500/20 dark:bg-amber-950/20">
          <h2 className="text-base font-bold text-amber-900 dark:text-amber-200">
            Scheduled for Phase {tool.phase} (100% Free &amp; Client-Side)
          </h2>
          <p className="mt-2 text-sm text-amber-800/90 dark:text-amber-300/90">
            {tool.description}
          </p>
          <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <div className="rounded-xl border border-amber-500/20 bg-white p-3.5 dark:bg-slate-900">
              <div className="mb-1 flex items-center gap-1.5 font-semibold">
                <Cpu className="h-4 w-4 text-rose-500" />
                Web WASM / JS Engine
              </div>
              <p className="text-slate-600 dark:text-slate-400">{tool.engineLabel}</p>
            </div>
            <div className="rounded-xl border border-amber-500/20 bg-white p-3.5 dark:bg-slate-900">
              <div className="mb-1 flex items-center gap-1.5 font-semibold">
                <Smartphone className="h-4 w-4 text-sky-500" />
                Android Offline Engine
              </div>
              <p className="text-slate-600 dark:text-slate-400">{tool.androidEngineLabel}</p>
            </div>
          </div>
        </div>
      );
    }

    const panelProps = {
      files,
      onComplete: (res: PdfOutputFile[]) => setOutputs(res),
    };

    return (
      <div className="space-y-6">
        <FileDropzone
          files={files}
          onFilesChange={(next) => {
            setFiles(next);
            setOutputs([]);
          }}
          acceptedExtensions={tool.acceptedExtensions}
          multiple={tool.multipleFiles}
        />

        {tool.id === 'merge-pdf' && <MergePdfPanel {...panelProps} />}
        {tool.id === 'split-pdf' && <SplitPdfPanel {...panelProps} />}
        {tool.id === 'split-by-size' && <SplitPdfPanel defaultMode="by-size" {...panelProps} />}
        {tool.id === 'nup-booklet-pdf' && <NupBookletPanel {...panelProps} />}
        {tool.id === 'bates-pdf' && <BatesNumberingPanel {...panelProps} />}
        {tool.id === 'metadata-pdf' && (
          <MetadataScrubPanel key={`meta-${fileListKey}`} {...panelProps} />
        )}
        {tool.id === 'flatten-pdf' && <FlattenPdfPanel {...panelProps} />}
        {tool.id === 'remove-pages' && (
          <PageSelectionToolPanel key={`rem-${fileListKey}`} mode="remove" {...panelProps} />
        )}
        {tool.id === 'extract-pages' && (
          <PageSelectionToolPanel key={`ext-${fileListKey}`} mode="extract" {...panelProps} />
        )}
        {tool.id === 'organize-pdf' && (
          <OrganizePdfPanel key={`org-${fileListKey}`} {...panelProps} />
        )}
        {tool.id === 'scan-to-pdf' && <ScanToPdfPanel {...panelProps} />}
        {tool.id === 'protect-pdf' && <ProtectPdfPanel {...panelProps} />}
        {tool.id === 'unlock-pdf' && <UnlockPdfPanel key={`unl-${fileListKey}`} {...panelProps} />}
        {tool.id === 'compress-pdf' && <CompressPdfPanel {...panelProps} />}
        {tool.id === 'repair-pdf' && <RepairPdfPanel {...panelProps} />}
        {tool.id === 'ocr-pdf' && <OcrPdfPanel {...panelProps} />}
        {tool.id === 'rotate-pdf' && <RotatePdfPanel {...panelProps} />}
        {tool.id === 'crop-pdf' && <CropPdfPanel {...panelProps} />}
        {tool.id === 'watermark-pdf' && <WatermarkPdfPanel {...panelProps} />}
        {tool.id === 'page-numbers' && <PageNumbersPanel {...panelProps} />}
        {tool.id === 'images-to-pdf' && <ImagesToPdfPanel {...panelProps} />}
        {tool.id === 'office-to-pdf' && <OfficeToPdfPanel {...panelProps} />}
        {tool.id === 'html-to-pdf' && <HtmlToPdfPanel {...panelProps} />}
        {tool.id === 'pdf-to-images' && <PdfToImagesPanel {...panelProps} />}
        {tool.id === 'pdf-to-office' && <PdfToOfficeAndMdPanel mode="office" {...panelProps} />}
        {tool.id === 'pdf-to-markdown' && <PdfToOfficeAndMdPanel mode="markdown" {...panelProps} />}
        {tool.id === 'edit-pdf' && <EditPdfPanel key={`edt-${fileListKey}`} {...panelProps} />}
        {tool.id === 'redact-pdf' && <RedactPdfPanel key={`red-${fileListKey}`} {...panelProps} />}
        {tool.id === 'sign-pdf' && <SignPdfPanel key={`sgn-${fileListKey}`} {...panelProps} />}
        {tool.id === 'pdf-forms' && <PdfFormsPanel key={`frm-${fileListKey}`} {...panelProps} />}
        {tool.id === 'compare-pdf' && <ComparePdfPanel {...panelProps} />}
        {tool.id === 'pdf-to-pdfa' && <PdfToPdfaPanel {...panelProps} />}
        {tool.id === 'workflows' && <WorkflowToolPanel {...panelProps} />}
        {tool.id === 'ai-tools' && <AiToolsPanel {...panelProps} />}

        <ResultPanel
          outputs={outputs}
          onDownloadZip={outputs.length > 1 ? handleDownloadZip : undefined}
          onReset={() => {
            setFiles([]);
            setOutputs([]);
          }}
        />
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to All Tools
        </Link>

        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          <ShieldCheck className="h-4 w-4" />
          Engine: {tool.engineLabel} (Zero Network Uploads)
        </span>
      </div>

      <div className="flex items-start gap-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <span
          className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${getCategoryBadgeClass(tool.category)}`}
        >
          <ToolIcon toolId={tool.id} className="h-6 w-6" />
        </span>
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {CATEGORY_LABELS[tool.category]}
          </span>
          <h1 className="text-2xl font-extrabold tracking-tight">{tool.name}</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{tool.description}</p>
        </div>
      </div>

      {renderToolBody()}
    </div>
  );
}
