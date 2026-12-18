import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minus, Plus } from 'lucide-react';
import type { LyricLine, Project } from '../types';
import { seekAudio, usePlayer } from '../audio/player';
import { formatTime, clamp } from '../lib/time';
import { hasValidTiming, nearestBeat, sectionTypeInfo } from '../lib/lyrics';
import { applyLineRange, locateLine, MIN_LINE_DURATION } from '../lib/projectOps';
import { useEditor } from '../store/editorStore';
import { cx } from './ui';

const HEIGHT = 168;
const RULER_H = 24;
const WAVE_TOP = 24;
const WAVE_H = 64;
const LANE_TOP = 98;
const LANE_H = 58;
const BLOCK_TOP = LANE_TOP + 7;
const BLOCK_H = 44;

interface ViewState {
  seconds: number | null; // null = fit whole track
  start: number;
}

interface HitInfo {
  lineId: string;
  mode: 'move' | 'start' | 'end';
}

interface DragState {
  pointerId: number;
  lineId: string;
  mode: 'move' | 'start' | 'end';
  startX: number;
  origStart: number;
  origEnd: number;
  seq: number;
}

interface PinchState {
  dist: number;
  centerTime: number;
  midFrac: number;
  seconds: number;
}

const RULER_STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];

function pickStep(visibleSeconds: number, width: number): number {
  const targetTicks = Math.max(3, Math.floor(width / 78));
  for (const step of RULER_STEPS) {
    if (visibleSeconds / step <= targetTicks) return step;
  }
  return RULER_STEPS[RULER_STEPS.length - 1];
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (maxWidth <= 4) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(`${text.slice(0, mid).trimEnd()}…`).width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? `${text.slice(0, lo).trimEnd()}…` : '';
}

function timedLines(project: Project): { line: LyricLine; color: string }[] {
  const out: { line: LyricLine; color: string }[] = [];
  for (const section of project.sections) {
    const color = sectionTypeInfo(section.type).color;
    for (const line of section.lines) {
      if (hasValidTiming(line) && line.text.trim()) out.push({ line, color });
    }
  }
  return out;
}

/**
 * Canvas timeline with waveform, beat grid, activity regions, lyric blocks and playhead.
 * Supports scrubbing, block move, edge trim, pinch zoom and loop range display.
 */
export function Timeline({
  project,
  selectedLineId,
  onSelectLine
}: {
  project: Project;
  selectedLineId: string | null;
  onSelectLine: (lineId: string) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sizeRef = useRef({ width: 320, height: HEIGHT, dpr: 1 });
  const projectRef = useRef(project);
  projectRef.current = project;
  const selectedRef = useRef(selectedLineId);
  selectedRef.current = selectedLineId;

  const [view, setView] = useState<ViewState>({ seconds: null, start: 0 });
  const viewRef = useRef(view);
  const dragRef = useRef<DragState | null>(null);
  const pinchRef = useRef<PinchState | null>(null);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const scrubbingRef = useRef(false);
  const ignoreUntilEmptyRef = useRef(false);
  const dragSeqRef = useRef(0);
  const update = useEditor((s) => s.update);

  const duration = project.duration;

  const visibleSeconds = (v: ViewState, dur: number): number => (v.seconds == null ? Math.max(0.001, dur) : Math.min(Math.max(0.001, v.seconds), Math.max(0.001, dur)));

  const applyView = (seconds: number | null, start: number) => {
    const dur = projectRef.current.duration;
    let nextSeconds: number | null = seconds;
    if (dur > 0 && nextSeconds != null && nextSeconds >= dur - 0.02) nextSeconds = null;
    const vis = nextSeconds == null ? dur : Math.min(nextSeconds, dur);
    const maxStart = Math.max(0, dur - vis);
    const next = { seconds: nextSeconds, start: nextSeconds == null ? 0 : clamp(start, 0, maxStart) };
    viewRef.current = next;
    setView((prev) => (prev.seconds === next.seconds && Math.abs(prev.start - next.start) < 0.002 ? prev : next));
  };

  // Keep the zoom window valid when the project duration changes (new song / closed project).
  useEffect(() => {
    const v = viewRef.current;
    if (v.seconds != null) {
      if (duration <= 0) applyView(null, 0);
      else {
        const vis = Math.min(v.seconds, duration);
        applyView(vis, clamp(v.start, 0, Math.max(0, duration - vis)));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [duration]);

  // Bring the selected line into view when zoomed in.
  useEffect(() => {
    if (!selectedLineId) return;
    const v = viewRef.current;
    const dur = projectRef.current.duration;
    if (v.seconds == null || dur <= 0) return;
    const pos = locateLine(projectRef.current, selectedLineId);
    const line = pos?.line ?? null;
    if (!line || line.start == null) return;
    const vis = Math.min(v.seconds, dur);
    if (line.start < v.start || line.start > v.start + vis - 0.2) {
      applyView(vis, clamp(line.start - vis * 0.25, 0, Math.max(0, dur - vis)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLineId]);

  const zoomBy = (factor: number) => {
    const dur = projectRef.current.duration;
    if (dur <= 0) return;
    const v = viewRef.current;
    const curVis = visibleSeconds(v, dur);
    const minVis = Math.min(dur, 3);
    const newVis = clamp(curVis * factor, minVis, dur);
    const playTime = usePlayer.getState().currentTime;
    const center = playTime >= v.start && playTime <= v.start + curVis ? playTime : v.start + curVis / 2;
    applyView(newVis, center - newVis / 2);
  };

  // Canvas sizing.
  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const resize = () => {
      const width = Math.max(100, wrap.clientWidth);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      sizeRef.current = { width, height: HEIGHT, dpr };
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(HEIGHT * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(HEIGHT * dpr);
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  // Geometry helpers based on current view.
  const localPoint = (e: { clientX: number; clientY: number }) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  const timeAtX = (x: number, v = viewRef.current): number => {
    const dur = projectRef.current.duration;
    const { width } = sizeRef.current;
    const vis = visibleSeconds(v, dur);
    return clamp(v.start + clamp(x, 0, width) / width * vis, 0, Math.max(0, dur));
  };
  const xAtTime = (t: number, v = viewRef.current): number => {
    const dur = projectRef.current.duration;
    const { width } = sizeRef.current;
    const vis = visibleSeconds(v, dur);
    return ((t - v.start) / vis) * width;
  };

  const hitTest = (x: number, y: number): HitInfo | null => {
    if (y < LANE_TOP - 6 || y > LANE_TOP + LANE_H + 4) return null;
    const p = projectRef.current;
    const lines = timedLines(p);
    const sel = selectedRef.current;
    lines.sort((a, b) => (a.line.id === sel ? 1 : 0) - (b.line.id === sel ? 1 : 0));
    const v = viewRef.current;
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].line;
      const x1 = xAtTime(line.start!, v);
      const x2 = xAtTime(line.end!, v);
      const left = Math.max(x1, -8);
      const right = Math.min(x2, sizeRef.current.width + 8);
      if (right - left < 2) continue;
      if (x >= left - 6 && x <= right + 6) {
        const w = right - left;
        if (w >= 34) {
          if (Math.abs(x - x1) <= 13) return { lineId: line.id, mode: 'start' };
          if (Math.abs(x - x2) <= 13) return { lineId: line.id, mode: 'end' };
        }
        return { lineId: line.id, mode: 'move' };
      }
    }
    return null;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button != null && e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const pt = localPoint(e);
    pointersRef.current.set(e.pointerId, pt);

    if (pointersRef.current.size === 2) {
      // Second finger: cancel any single-finger drag/scrub and start pinch zoom.
      dragRef.current = null;
      scrubbingRef.current = false;
      const pts = [...pointersRef.current.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      const midX = (pts[0].x + pts[1].x) / 2;
      const v = viewRef.current;
      pinchRef.current = {
        dist,
        centerTime: timeAtX(midX, v),
        midFrac: clamp(midX / sizeRef.current.width, 0, 1),
        seconds: visibleSeconds(v, projectRef.current.duration)
      };
      return;
    }
    if (pointersRef.current.size > 2) return;
    ignoreUntilEmptyRef.current = false;

    const hit = hitTest(pt.x, pt.y);
    if (hit) {
      onSelectLine(hit.lineId);
      const pos = locateLine(projectRef.current, hit.lineId);
      const line = pos?.line ?? null;
      if (!line || line.start == null || line.end == null) return;
      dragSeqRef.current += 1;
      dragRef.current = {
        pointerId: e.pointerId,
        lineId: hit.lineId,
        mode: hit.mode,
        startX: pt.x,
        origStart: line.start,
        origEnd: line.end,
        seq: dragSeqRef.current
      };
    } else {
      scrubbingRef.current = true;
      seekAudio(timeAtX(pt.x));
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    const pt = localPoint(e);
    pointersRef.current.set(e.pointerId, pt);
    if (ignoreUntilEmptyRef.current) return;

    if (pointersRef.current.size >= 2) {
      const pinch = pinchRef.current;
      if (!pinch) return;
      const pts = [...pointersRef.current.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      const dur = projectRef.current.duration;
      if (dur <= 0) return;
      const minVis = Math.min(dur, 3);
      const newVis = clamp((pinch.seconds * pinch.dist) / dist, minVis, dur);
      applyView(newVis, pinch.centerTime - pinch.midFrac * newVis);
      return;
    }

    const drag = dragRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      const p = projectRef.current;
      const v = viewRef.current;
      const { width } = sizeRef.current;
      const vis = visibleSeconds(v, p.duration);
      const dx = pt.x - drag.startX;
      if (Math.abs(dx) < 0.5) return;
      const dt = (dx / width) * vis;
      const snap = usePlayer.getState().snapEnabled;
      const tol = Math.min(0.35, (14 / width) * vis);
      const snapTime = (t: number): number => {
        if (!snap || !p.analysis || p.analysis.beats.length === 0) return t;
        const beat = nearestBeat(t, p.analysis);
        return beat != null && Math.abs(beat - t) <= tol ? beat : t;
      };
      let s = drag.origStart + dt;
      let eTime = drag.origEnd + dt;
      if (drag.mode === 'move') {
        const len = drag.origEnd - drag.origStart;
        const rawStart = clamp(s, 0, Math.max(0, p.duration - len));
        const snappedStart = snapTime(rawStart);
        const finalStart = clamp(snappedStart, 0, Math.max(0, p.duration - len));
        s = finalStart;
        eTime = finalStart + len;
      } else if (drag.mode === 'start') {
        s = clamp(snapTime(s), 0, drag.origEnd - MIN_LINE_DURATION);
        eTime = drag.origEnd;
      } else {
        s = drag.origStart;
        eTime = clamp(snapTime(eTime), drag.origStart + MIN_LINE_DURATION, p.duration);
      }
      const newStart = Math.round(s * 1000) / 1000;
      const newEnd = Math.round(eTime * 1000) / 1000;
      update((d) => applyLineRange(d, drag.lineId, newStart, newEnd), {
        coalesce: `timeline-drag:${drag.seq}`
      });
      return;
    }

    if (scrubbingRef.current) {
      seekAudio(timeAtX(pt.x));
    }
  };

  const endPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (pointersRef.current.size === 0) {
      dragRef.current = null;
      pinchRef.current = null;
      scrubbingRef.current = false;
      ignoreUntilEmptyRef.current = false;
    } else if (pinchRef.current) {
      // One finger lifted after a pinch: ignore the rest of this gesture.
      ignoreUntilEmptyRef.current = true;
    }
  };

  // Drawing loop.
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) {
        raf = requestAnimationFrame(draw);
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        raf = requestAnimationFrame(draw);
        return;
      }
      const { width, dpr } = sizeRef.current;
      const H = HEIGHT;
      const p = projectRef.current;
      const player = usePlayer.getState();
      const dur = p.duration;
      const v = viewRef.current;
      const vis = visibleSeconds(v, dur);
      const maxStart = Math.max(0, dur - vis);

      // Auto-follow playhead when zoomed.
      if (v.seconds != null && dur > 0 && vis < dur - 0.01) {
        const t = player.currentTime;
        let ns: number | null = null;
        if (t < v.start || t > v.start + vis * 0.96) ns = clamp(t - vis * 0.35, 0, maxStart);
        else if (v.start > maxStart + 0.01) ns = maxStart;
        if (ns != null && Math.abs(ns - v.start) > 0.03) applyView(vis, ns);
      }
      const start = clamp(viewRef.current.start, 0, maxStart);
      const xOf = (t: number) => ((t - start) / vis) * width;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, H);

      // Base surfaces.
      ctx.fillStyle = '#0b0e15';
      ctx.fillRect(0, 0, width, H);
      ctx.fillStyle = '#0e121b';
      ctx.fillRect(0, RULER_H, width, WAVE_H + 6);
      // Lane background.
      roundRect(ctx, 8, LANE_TOP, width - 16, LANE_H, 12);
      ctx.fillStyle = '#10141e';
      ctx.fill();

      // Activity (VAD) regions behind the waveform.
      if (p.analysis) {
        for (const seg of p.analysis.vad) {
          if (seg.end < start || seg.start > start + vis) continue;
          const ax = Math.max(0, xOf(seg.start));
          const bx = Math.min(width, xOf(seg.end));
          if (bx - ax < 1) continue;
          ctx.fillStyle = 'rgba(34, 211, 238, 0.07)';
          ctx.fillRect(ax, WAVE_TOP, bx - ax, WAVE_H);
        }
      }

      // Beat grid.
      if (p.analysis && p.analysis.beats.length > 0) {
        const beats = p.analysis.beats;
        ctx.lineWidth = 1;
        for (let i = 0; i < beats.length; i++) {
          const bt = beats[i];
          if (bt < start - 0.1 || bt > start + vis + 0.1) continue;
          const bx = Math.round(xOf(bt)) + 0.5;
          ctx.strokeStyle = i % 4 === 0 ? 'rgba(148, 163, 184, 0.2)' : 'rgba(148, 163, 184, 0.09)';
          ctx.beginPath();
          ctx.moveTo(bx, WAVE_TOP);
          ctx.lineTo(bx, RULER_H + WAVE_H + 6);
          ctx.stroke();
        }
      }

      // Ruler ticks and labels.
      const step = pickStep(vis, width);
      const firstTick = Math.ceil(start / step) * step;
      ctx.font = '600 10px Inter, system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      for (let t = firstTick; t <= start + vis + 1e-6; t += step) {
        const tx = Math.round(xOf(t)) + 0.5;
        if (tx < -2 || tx > width + 2) continue;
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.beginPath();
        ctx.moveTo(tx, RULER_H - 6);
        ctx.lineTo(tx, RULER_H);
        ctx.stroke();
        ctx.fillStyle = '#7c8aa5';
        const label = formatTime(t);
        if (tx + 34 < width) ctx.fillText(label, tx + 4, RULER_H / 2);
      }
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
      ctx.beginPath();
      ctx.moveTo(0, RULER_H + 0.5);
      ctx.lineTo(width, RULER_H + 0.5);
      ctx.stroke();

      // Waveform bars.
      const wave = p.analysis?.waveform ?? [];
      const waveRate = p.analysis?.waveformRate ?? 0;
      const centerY = WAVE_TOP + WAVE_H / 2;
      if (wave.length > 0 && waveRate > 0 && dur > 0) {
        const barW = vis > 120 ? 2 : vis > 30 ? 3 : 4;
        const gap = 1.5;
        const playX = xOf(player.currentTime);
        for (let x = 0; x < width; x += barW + gap) {
          const t = start + ((x + barW / 2) / width) * vis;
          const idx = Math.floor(t * waveRate);
          if (idx < 0 || idx >= wave.length) continue;
          const amp = wave[idx];
          const half = Math.max(1.2, amp * (WAVE_H * 0.46));
          ctx.fillStyle = t <= player.currentTime && player.url ? 'rgba(167, 139, 250, 0.92)' : 'rgba(86, 104, 134, 0.85)';
          roundRect(ctx, x, centerY - half, barW, half * 2, Math.min(1.5, barW / 2));
          ctx.fill();
        }
        if (player.url && playX > 0) {
          // Soft highlight edge at the playhead on the waveform.
          const grad = ctx.createLinearGradient(playX - 28, 0, playX, 0);
          grad.addColorStop(0, 'rgba(244, 114, 182, 0)');
          grad.addColorStop(1, 'rgba(244, 114, 182, 0.16)');
          ctx.fillStyle = grad;
          ctx.fillRect(playX - 28, WAVE_TOP, 28, WAVE_H);
        }
      } else {
        ctx.fillStyle = '#5b6880';
        ctx.font = '500 11px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(dur > 0 ? 'Analyzing waveform…' : 'Import a song to see the waveform', width / 2, centerY);
        ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.fillRect(width * 0.1, centerY, width * 0.8, 1);
      }

      // Loop range.
      if (player.loopEnabled && dur > 0) {
        const la = player.loopA ?? 0;
        const lb = player.loopB ?? dur;
        const ax = Math.max(0, xOf(la));
        const bx = Math.min(width, xOf(lb));
        if (bx > ax) {
          ctx.fillStyle = 'rgba(34, 211, 238, 0.07)';
          ctx.fillRect(ax, RULER_H, bx - ax, H - RULER_H);
          ctx.fillStyle = 'rgba(34, 211, 238, 0.85)';
          ctx.fillRect(ax, RULER_H, bx - ax, 2);
        }
      }

      // Lyric blocks.
      const blocks = timedLines(p);
      const sel = selectedRef.current;
      const ordered = [...blocks].sort((a, b) => (a.line.id === sel ? 1 : 0) - (b.line.id === sel ? 1 : 0));
      let timedDrawn = 0;
      for (const { line, color } of ordered) {
        if (line.end! < start - 0.2 || line.start! > start + vis + 0.2) continue;
        const isSelected = line.id === sel;
        const active = player.currentTime >= line.start! && player.currentTime < line.end!;
        const rawX1 = xOf(line.start!);
        const rawX2 = xOf(line.end!);
        const x1 = Math.max(4, rawX1);
        const x2 = Math.min(width - 4, rawX2);
        if (x2 - x1 < 2) continue;
        timedDrawn += 1;
        const bw = x2 - x1;

        ctx.save();
        if (isSelected) {
          ctx.shadowColor = 'rgba(139, 92, 246, 0.45)';
          ctx.shadowBlur = 12;
        }
        roundRect(ctx, x1, BLOCK_TOP, bw, BLOCK_H, 8);
        ctx.fillStyle = hexAlpha(color, isSelected ? 0.4 : active ? 0.32 : 0.18);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.shadowColor = 'transparent';
        ctx.lineWidth = isSelected ? 2 : 1;
        ctx.strokeStyle = isSelected ? 'rgba(255,255,255,0.92)' : hexAlpha(color, active ? 0.95 : 0.65);
        ctx.stroke();
        ctx.restore();

        // Trim handles on the selected block.
        if (isSelected && bw > 26) {
          ctx.fillStyle = 'rgba(255,255,255,0.92)';
          roundRect(ctx, x1 + 4, BLOCK_TOP + 11, 4, BLOCK_H - 22, 2);
          ctx.fill();
          roundRect(ctx, x2 - 8, BLOCK_TOP + 11, 4, BLOCK_H - 22, 2);
          ctx.fill();
        }

        // Block label.
        if (bw > 24) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(x1 + (isSelected && bw > 40 ? 11 : 6), BLOCK_TOP, Math.max(0, bw - (isSelected && bw > 40 ? 22 : 12)), BLOCK_H);
          ctx.clip();
          ctx.font = '600 11px Inter, system-ui, sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = isSelected ? '#ffffff' : '#d5dbe8';
          const label = truncateText(ctx, line.text, bw - (isSelected && bw > 40 ? 22 : 12));
          if (label) ctx.fillText(label, x1 + (isSelected && bw > 40 ? 11 : 6), BLOCK_TOP + BLOCK_H / 2);
          ctx.restore();
        }
      }

      if (timedDrawn === 0 && dur > 0) {
        ctx.fillStyle = '#64748b';
        ctx.font = '500 11px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Timed lines appear here. Tap start and end to sync.', width / 2, LANE_TOP + LANE_H / 2);
      }

      // Playhead.
      if (dur > 0) {
        const px = Math.round(xOf(player.currentTime)) + 0.5;
        if (px >= -1 && px <= width + 1) {
          ctx.save();
          ctx.strokeStyle = '#f472b6';
          ctx.lineWidth = 1.5;
          ctx.shadowColor = 'rgba(244, 114, 182, 0.7)';
          ctx.shadowBlur = 8;
          ctx.beginPath();
          ctx.moveTo(px, RULER_H - 4);
          ctx.lineTo(px, HEIGHT - 6);
          ctx.stroke();
          ctx.shadowBlur = 0;
          ctx.fillStyle = '#f472b6';
          ctx.beginPath();
          ctx.moveTo(px - 6, RULER_H - 7);
          ctx.lineTo(px + 6, RULER_H - 7);
          ctx.lineTo(px, RULER_H + 3);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const zoomLabel = view.seconds == null ? 'Fit' : `${Math.round((view.seconds / Math.max(1, duration)) * 100)}%`;

  return (
    <div className="select-none">
      <div ref={wrapRef} className="relative w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0b0e15]">
        <canvas
          ref={canvasRef}
          className="block w-full touch-none"
          style={{ height: HEIGHT }}
          aria-label="Audio timeline. Drag to move the playhead. Drag lyric blocks to move them or drag their edges to trim. Pinch to zoom."
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endPointer}
          onPointerCancel={endPointer}
          onContextMenu={(e) => e.preventDefault()}
        />
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <p className="min-w-0 flex-1 text-[10.5px] leading-snug text-slate-500">
          Drag the waveform to seek. Drag a block to move it, or its edges to trim. Pinch the waveform to zoom.
        </p>
        <div className="flex shrink-0 items-center gap-1">
          <span className="mr-1 w-9 text-right font-mono text-[10px] text-slate-500">{zoomLabel}</span>
          <button
            type="button"
            aria-label="Zoom out"
            disabled={duration <= 0}
            onClick={() => zoomBy(1.7)}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-ink-800 text-slate-200 active:scale-90 disabled:opacity-35"
          >
            <Minus size={16} />
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            disabled={duration <= 0}
            onClick={() => zoomBy(1 / 1.7)}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-ink-800 text-slate-200 active:scale-90 disabled:opacity-35"
          >
            <Plus size={16} />
          </button>
          <button
            type="button"
            aria-label="Fit whole song"
            disabled={duration <= 0 || view.seconds == null}
            onClick={() => applyView(null, 0)}
            className={cx(
              'flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-ink-800 text-slate-200 active:scale-90 disabled:opacity-35'
            )}
          >
            <Maximize2 size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, radius);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function hexAlpha(hex: string, alpha: number): string {
  const m = hex.match(/^#([0-9a-f]{6})$/i);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

