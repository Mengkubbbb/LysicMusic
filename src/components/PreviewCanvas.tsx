import { useEffect, useMemo, useRef, useState } from 'react';
import type { Project } from '../types';
import { usePlayer } from '../audio/player';
import { useMedia } from '../store/mediaStore';
import { BackgroundController } from '../export/background';
import { canvasDimensions, drawFrame } from '../export/render';
import { cx } from './ui';
import { flattenLines, hasValidTiming } from '../lib/lyrics';
import { clamp } from '../lib/time';

function ratioFor(aspect: Project['style']['aspectRatio']): number {
  if (aspect === '9:16') return 9 / 16;
  if (aspect === '16:9') return 16 / 9;
  return 1;
}

/**
 * Live canvas preview. It uses the same drawFrame() function as the exporters,
 * so style changes, word highlighting and transitions match the final MP4.
 */
export function PreviewCanvas({
  project,
  maxHeight,
  className,
  frameClassName
}: {
  project: Project;
  maxHeight: number;
  className?: string;
  frameClassName?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const projectRef = useRef(project);
  projectRef.current = project;
  const bgRef = useRef<BackgroundController | null>(null);
  const bgUrl = useMedia((s) => s.bgUrl);
  const bgKind = useMedia((s) => s.bgKind);

  const ratio = ratioFor(project.style.aspectRatio);
  const [box, setBox] = useState({ width: 180, height: 320 });

  // Fit the frame inside the available width and maxHeight while keeping aspect ratio.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const compute = () => {
      const availW = Math.max(80, root.clientWidth);
      const arW = ratio >= 1 ? ratio : 1;
      const arH = ratio >= 1 ? 1 : 1 / ratio;
      const scale = Math.min(availW / arW, maxHeight / arH);
      setBox({ width: Math.max(72, Math.round(arW * scale)), height: Math.max(72, Math.round(arH * scale)) });
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(root);
    return () => ro.disconnect();
  }, [ratio, maxHeight]);

  // Match the backing canvas resolution to the displayed size (capped for low-RAM phones).
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const shortCss = Math.min(box.width, box.height);
    const shortPx = clamp(Math.round(shortCss * dpr), 320, 1080);
    const dims = canvasDimensions(project.style.aspectRatio, shortPx);
    if (canvas.width !== dims.width || canvas.height !== dims.height) {
      canvas.width = dims.width;
      canvas.height = dims.height;
    }
  }, [box.width, box.height, project.style.aspectRatio]);

  // Load the background image/video for this project.
  useEffect(() => {
    const controller = new BackgroundController();
    bgRef.current = controller;
    void controller.load(bgUrl, bgKind);
    return () => {
      if (bgRef.current === controller) bgRef.current = null;
      controller.dispose();
    };
  }, [bgUrl, bgKind]);

  // One animation loop reads the audio clock directly, so React does not re-render at 60 fps.
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d', { alpha: false });
        if (ctx) {
          const p = usePlayer.getState();
          let time = p.currentTime;
          if (!p.url || !p.ready) {
            // Without audio, preview the first timed line so style changes are visible.
            const first = flattenLines(projectRef.current).find((l) => hasValidTiming(l) && l.text.trim());
            time = first && first.start != null ? first.start + Math.min(0.6, (first.end! - first.start) * 0.45) : 0;
          }
          bgRef.current?.sync(time, p.playing && p.url != null, p.rate);
          drawFrame(ctx, projectRef.current, time, bgRef.current?.getSource() ?? null, canvas.width, canvas.height);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const frameStyle = useMemo(() => ({ width: box.width, height: box.height }), [box.width, box.height]);

  return (
    <div ref={rootRef} className={cx('flex w-full justify-center', className)}>
      <div
        ref={frameRef}
        className={cx(
          'relative shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-black shadow-[0_16px_50px_rgba(0,0,0,0.5)]',
          frameClassName
        )}
        style={frameStyle}
        data-preview-frame
      >
        <canvas ref={canvasRef} className="block h-full w-full" aria-label="Lyric video preview" />
      </div>
    </div>
  );
}
