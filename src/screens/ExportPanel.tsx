import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Film,
  Loader2,
  MonitorPlay,
  Share2,
  Sparkles,
  XCircle
} from 'lucide-react';
import type { ExportProgress, ExportResult, ExportSettings } from '../types';
import { getAudioBlob, getBackgroundBlob } from '../lib/db';
import { flattenLines, hasValidTiming } from '../lib/lyrics';
import { downloadBlob } from '../lib/projectIO';
import { formatBytes, formatTime } from '../lib/time';
import { useEditor } from '../store/editorStore';
import { useMedia } from '../store/mediaStore';
import { toast } from '../store/toastStore';
import { estimateFileSize, exportProjectVideo, shortSideFor } from '../export';
import { canvasDimensions } from '../export/render';
import { checkResolutionSupport, isAbortError } from '../export/webcodecs';
import { PreviewCanvas } from '../components/PreviewCanvas';
import { TransportBar } from '../components/TransportBar';
import { Button, cx, Panel, Segmented } from '../components/ui';

const PHASE_LABEL: Record<ExportProgress['phase'], string> = {
  preparing: 'Preparing',
  rendering: 'Rendering',
  finishing: 'Finishing'
};

function pipelineLabel(pipeline: ExportResult['pipeline']): string {
  return pipeline === 'webcodecs' ? 'Fast on-device encoder (H.264 + AAC/Opus)' : 'Local recorder + FFmpeg.wasm';
}

function canShareFile(file: File): boolean {
  try {
    const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
    return typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export function ExportPanel({ viewportHeight }: { viewportHeight: number }) {
  const project = useEditor((s) => s.project)!;
  const audioUrl = useMedia((s) => s.audioUrl);

  const [settings, setSettings] = useState<ExportSettings>({ resolution: '1080p', fps: 30 });
  const [k4Supported, setK4Supported] = useState<boolean | null>(null);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress>({ phase: 'preparing', progress: 0 });
  const [result, setResult] = useState<ExportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const resultRef = useRef<ExportResult | null>(null);
  resultRef.current = result;
  const exportingRef = useRef(false);
  exportingRef.current = exporting;

  const aspect = project.style.aspectRatio;
  const dims = useMemo(() => canvasDimensions(aspect, shortSideFor(settings.resolution)), [aspect, settings.resolution]);
  const estimate = useMemo(() => estimateFileSize(project, settings), [project, settings]);
  const lines = flattenLines(project).filter((l) => l.text.trim());
  const timedCount = lines.filter(hasValidTiming).length;

  // 4K is optional and only offered when this device can encode it with WebCodecs.
  useEffect(() => {
    let cancelled = false;
    setK4Supported(null);
    const d = canvasDimensions(aspect, 2160);
    checkResolutionSupport(d.width, d.height, settings.fps)
      .then((ok) => {
        if (!cancelled) setK4Supported(ok);
      })
      .catch(() => {
        if (!cancelled) setK4Supported(false);
      });
    return () => {
      cancelled = true;
    };
  }, [aspect, settings.fps]);

  useEffect(() => {
    if (k4Supported === false && settings.resolution === '4k') {
      setSettings((s) => ({ ...s, resolution: '1080p' }));
    }
  }, [k4Supported, settings.resolution]);

  const revokeResult = useCallback(() => {
    if (resultRef.current) {
      URL.revokeObjectURL(resultRef.current.url);
      resultRef.current = null;
    }
  }, []);

  // Leaving the tab cancels an in-flight export and frees the result URL.
  useEffect(() => {
    return () => {
      if (controllerRef.current) {
        controllerRef.current.abort();
        controllerRef.current = null;
      }
      revokeResult();
    };
  }, [revokeResult]);

  const startExport = async () => {
    if (exporting) return;
    if (!project.audio || !audioUrl) {
      toast.error('Import a song before exporting.');
      return;
    }
    setError(null);
    revokeResult();
    setResult(null);
    const controller = new AbortController();
    controllerRef.current = controller;
    setExporting(true);
    setProgress({ phase: 'preparing', progress: 0, detail: 'Starting…' });
    try {
      const audioBlob = await getAudioBlob(project.id);
      if (!audioBlob) throw new Error('The song file is missing from local storage. Import it again on the Lyrics tab.');
      // Snapshot the project so later edits cannot change the running export.
      const snapshot = structuredClone(project);
      snapshot.updatedAt = Date.now();
      const bgBlob = await getBackgroundBlob(project.id);
      const snapshotBgUrl = bgBlob ? URL.createObjectURL(bgBlob) : null;
      const snapshotBgKind = bgBlob ? (bgBlob.type.startsWith('video') ? 'video' : 'image') : null;
      try {
        const res = await exportProjectVideo({
          project: snapshot,
          audioBlob,
          audioUrl,
          backgroundUrl: snapshotBgUrl,
          backgroundKind: snapshotBgKind,
          settings,
          onProgress: (p) => {
            if (!controller.signal.aborted) setProgress(p);
          },
          signal: controller.signal
        });
        if (controller.signal.aborted) {
          URL.revokeObjectURL(res.url);
          return;
        }
        setResult(res);
        setProgress({ phase: 'finishing', progress: 1, detail: 'Export complete' });
        toast.success(`MP4 ready · ${formatBytes(res.size)}`);
      } finally {
        if (snapshotBgUrl) URL.revokeObjectURL(snapshotBgUrl);
      }
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted) {
        toast.info('Export cancelled.');
      } else {
        const message = err instanceof Error ? err.message : 'Export failed.';
        setError(message);
        toast.error(message);
      }
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
      setExporting(false);
    }
  };

  const cancelExport = () => {
    controllerRef.current?.abort();
  };

  const download = () => {
    if (!result) return;
    downloadBlob(result.blob, result.fileName);
    toast.success('Saved to your downloads.');
  };

  const share = async () => {
    if (!result) return;
    try {
      const file = new File([result.blob], result.fileName, { type: 'video/mp4' });
      await navigator.share({ files: [file], title: project.name, text: 'Lyric video made with LyricSync Studio' });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        toast.info('Sharing is not available here. Use Download instead.');
      }
    }
  };

  const shareable = useMemo(() => {
    if (!result) return false;
    try {
      return canShareFile(new File([result.blob], result.fileName, { type: 'video/mp4' }));
    } catch {
      return false;
    }
  }, [result]);

  const percent = Math.round(progress.progress * 100);
  const resolutionOptions: { value: ExportSettings['resolution']; label: string; disabled?: boolean }[] = [
    { value: '720p', label: '720p' },
    { value: '1080p', label: '1080p' },
    { value: '4k', label: k4Supported === true ? '4K' : '4K', disabled: k4Supported !== true }
  ];

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-white/[0.07] bg-ink-850/90 p-3">
        <PreviewCanvas project={project} maxHeight={Math.max(140, Math.min(430, Math.round(viewportHeight * 0.4)))} className="mb-2" />
        <TransportBar showSpeed={false} />
        <p className="mt-1 text-center text-[10.5px] text-slate-500">
          Full preview · {formatTime(project.duration)} · {aspect === '9:16' ? 'Vertical 9:16' : aspect === '16:9' ? 'Landscape 16:9' : 'Square 1:1'}
        </p>
      </div>

      {!result && (
        <Panel title="Export MP4" icon={<Film size={17} />} subtitle="Rendered on this phone. No cloud, no watermark." contentClassName="space-y-3.5">
          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-300">Resolution</span>
            <Segmented
              ariaLabel="Export resolution"
              value={settings.resolution}
              onChange={(v) => setSettings((s) => ({ ...s, resolution: v as ExportSettings['resolution'] }))}
              options={resolutionOptions}
            />
            <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
              {dims.width} × {dims.height} px · {settings.fps} fps · about {formatBytes(estimate)} (estimated)
            </p>
            {k4Supported === false && (
              <p className="mt-1 text-[11px] leading-snug text-slate-500">
                4K is not available on this device. 1080p and 720p work with the fast encoder or the built-in fallback.
              </p>
            )}
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-300">Frame rate</span>
            <Segmented
              ariaLabel="Frame rate"
              value={String(settings.fps)}
              onChange={(v) => setSettings((s) => ({ ...s, fps: Number(v) === 24 ? 24 : 30 }))}
              options={[
                { value: '24', label: '24 fps · cinematic' },
                { value: '30', label: '30 fps · smooth' }
              ]}
            />
          </div>

          {timedCount === 0 && lines.length > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.08] p-3 text-xs leading-snug text-amber-200">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              No lines are synced yet. The video will export with music and background only. Sync lyrics on the Sync tab first.
            </div>
          )}
          {lines.length === 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.08] p-3 text-xs leading-snug text-amber-200">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              No lyrics yet. Add lines on the Lyrics tab to show text in the video.
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/[0.1] p-3 text-xs leading-relaxed text-red-200">
              <XCircle size={15} className="mt-0.5 shrink-0" />
              <span className="min-w-0 break-words">{error}</span>
            </div>
          )}

          <Button variant="primary" size="lg" full onClick={() => void startExport()} disabled={exporting || !audioUrl || !project.audio}>
            {exporting ? <Loader2 size={19} className="animate-spin" /> : <Sparkles size={19} />}
            Export {settings.resolution === '4k' ? '4K' : settings.resolution} MP4
          </Button>
          <p className="text-center text-[11px] leading-relaxed text-slate-500">
            {timedCount}/{lines.length} lines synced. Exports use the {aspect} frame set on the Style tab. Fast encoder is used when
            available; older browsers use a local FFmpeg fallback that records in real time.
          </p>
        </Panel>
      )}

      {exporting && (
        <Panel title="Exporting…" icon={<Loader2 size={17} className="animate-spin" />} contentClassName="space-y-3">
          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-200">
                {PHASE_LABEL[progress.phase]}
                {progress.detail ? <span className="text-slate-500"> · {progress.detail}</span> : null}
              </span>
              <span className="ml-2 shrink-0 font-mono text-sm font-semibold text-white">{percent}%</span>
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-ink-700">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-400 transition-[width] duration-200"
                style={{ width: `${Math.max(2, percent)}%` }}
              />
            </div>
          </div>
          <p className="text-[11px] leading-relaxed text-slate-500">
            {progress.phase === 'rendering' && progress.progress < 0.16
              ? 'Encoding the song audio first. Then each video frame is drawn and encoded.'
              : progress.phase === 'finishing'
                ? 'Finishing the MP4 container. This can take a moment.'
                : 'Keep this tab open. You can cancel at any time.'}
          </p>
          <Button variant="danger" full onClick={cancelExport}>
            <XCircle size={17} />
            Cancel export
          </Button>
        </Panel>
      )}

      {result && !exporting && (
        <Panel
          title="Your video is ready"
          icon={<CheckCircle2 size={18} className="text-emerald-300" />}
          action={
            <Button size="sm" variant="ghost" onClick={() => { revokeResult(); setResult(null); setError(null); }}>
              Export again
            </Button>
          }
          contentClassName="space-y-3"
        >
          <video
            src={result.url}
            controls
            playsInline
            preload="metadata"
            className="mx-auto max-h-[56vh] w-auto max-w-full rounded-xl border border-white/10 bg-black"
          />
          <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-emerald-200">
              <MonitorPlay size={12} /> MP4 · {result.width}×{result.height}
            </span>
            <span className="rounded-full border border-white/[0.08] bg-ink-900/70 px-2.5 py-1 text-slate-300">{formatBytes(result.size)}</span>
            <span className="rounded-full border border-white/[0.08] bg-ink-900/70 px-2.5 py-1 text-slate-300">{formatTime(result.duration)}</span>
            <span className="rounded-full border border-white/[0.08] bg-ink-900/70 px-2.5 py-1 text-slate-300">{pipelineLabel(result.pipeline)}</span>
          </div>
          <div className={cx('grid gap-2', shareable && 'grid-cols-2')}>
            <Button variant="primary" size="lg" full onClick={download}>
              <Download size={18} />
              Download MP4
            </Button>
            {shareable && (
              <Button size="lg" full onClick={() => void share()}>
                <Share2 size={18} />
                Share
              </Button>
            )}
          </div>
          <p className="text-center text-[11px] leading-relaxed text-slate-500">
            Play the video above to check that lyrics land on the beat. If something is off, adjust timings on the Sync tab and
            export again.
          </p>
        </Panel>
      )}
    </div>
  );
}
