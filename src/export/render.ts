import type { AspectRatio, LyricLine, Project, StyleSettings, Word } from '../types';
import { flattenLines, getActiveLyricState } from '../lib/lyrics';
import { fontStack, nearestWeight } from '../lib/fonts';
import { clamp } from '../lib/time';

export interface BgSource {
  kind: 'image' | 'video';
  source: CanvasImageSource;
  width: number;
  height: number;
}

export interface PixelSize {
  width: number;
  height: number;
}

/** Even dimensions, aspect-accurate for previews and export (short side 720 / 1080 / 2160). */
export function canvasDimensions(aspect: AspectRatio, shortSide: number): PixelSize {
  const s = Math.max(2, Math.round(shortSide / 2) * 2);
  if (aspect === '16:9') return { width: Math.round((s * 16) / 9 / 2) * 2, height: s };
  if (aspect === '9:16') return { width: s, height: Math.round((s * 16) / 9 / 2) * 2 };
  return { width: s, height: s };
}

const hexCache = new Map<string, [number, number, number] | null>();

function parseHex(color: string): [number, number, number] | null {
  if (hexCache.has(color)) return hexCache.get(color) ?? null;
  let result: [number, number, number] | null = null;
  const m = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (m) {
    const h = m[1];
    if (h.length === 3) result = [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
    else result = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  hexCache.set(color, result);
  return result;
}

export function withAlpha(color: string, alpha: number): string {
  const a = clamp(alpha, 0, 1);
  const rgb = parseHex(color);
  if (!rgb) return color;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a.toFixed(3)})`;
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, radius);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function easeOutCubic(x: number): number {
  const t = clamp(x, 0, 1);
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutSine(x: number): number {
  const t = clamp(x, 0, 1);
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

function easeOutBack(x: number): number {
  const t = clamp(x, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sw: number,
  sh: number,
  w: number,
  h: number,
  pad: number
): void {
  if (sw <= 0 || sh <= 0) return;
  const scale = Math.max((w + pad * 2) / sw, (h + pad * 2) / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.drawImage(source, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  style: StyleSettings,
  bg: BgSource | null,
  w: number,
  h: number,
  u: number
): void {
  const base = ctx.createLinearGradient(0, 0, w, h);
  base.addColorStop(0, style.backgroundColor);
  base.addColorStop(1, style.backgroundAccent);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // Accent glow in the upper right.
  const glowRadius = Math.max(w, h) * 0.78;
  const glow = ctx.createRadialGradient(w * 0.84, h * 0.08, 0, w * 0.84, h * 0.08, glowRadius);
  glow.addColorStop(0, withAlpha(style.backgroundAccent, 0.9));
  glow.addColorStop(0.42, withAlpha(style.backgroundAccent, 0.3));
  glow.addColorStop(1, withAlpha(style.backgroundAccent, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Secondary soft glow near the lyric area for depth.
  const glow2 = ctx.createRadialGradient(w * 0.12, h * 0.86, 0, w * 0.12, h * 0.86, glowRadius * 0.7);
  glow2.addColorStop(0, withAlpha(style.backgroundColor, 0.7));
  glow2.addColorStop(1, withAlpha(style.backgroundColor, 0));
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, w, h);

  if (style.backgroundType !== 'solid' && bg) {
    const opacity = clamp(style.backgroundOpacity, 0, 1);
    const blurPx = Math.max(0, style.backgroundBlur) * u;
    ctx.save();
    ctx.globalAlpha = opacity;
    const canFilter = 'filter' in ctx;
    if (blurPx > 0.2 && canFilter) ctx.filter = `blur(${blurPx.toFixed(2)}px)`;
    drawCover(ctx, bg.source, bg.width, bg.height, w, h, blurPx > 0.2 ? blurPx * 1.5 + 2 : 0);
    ctx.restore();

    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0.22)');
    shade.addColorStop(0.45, 'rgba(0,0,0,0.10)');
    shade.addColorStop(1, 'rgba(0,0,0,0.48)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
  }

  // Vignette keeps the center readable while adding a filmic edge.
  const vignette = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.28, w / 2, h / 2, Math.max(w, h) * 0.72);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);
}

interface Token {
  word: Word;
  index: number;
  text: string;
}

interface WordBox {
  token: Token;
  text: string;
  x: number; // left inside canvas
  y: number; // center Y relative to block top
  width: number;
}

interface TextLayout {
  boxes: WordBox[];
  fontPx: number;
  lineHeight: number;
  height: number;
  rowCount: number;
}

function wrapTokens(
  ctx: CanvasRenderingContext2D,
  tokens: Token[],
  opts: {
    fontFamily: string;
    fontWeight: number;
    baseFontPx: number;
    maxWidth: number;
    boxLeft: number;
    align: StyleSettings['align'];
    maxRows: number;
    minScale?: number;
  }
): TextLayout {
  const { fontFamily, fontWeight, baseFontPx, maxWidth, boxLeft, align, maxRows } = opts;
  const minScale = opts.minScale ?? 0.45;
  const minFont = Math.max(8, baseFontPx * minScale);

  // Shrink the font until the line fits the allowed row count and width.
  let scale = 1;
  let fontPx = baseFontPx;
  let rows: { token: Token; width: number }[][] = [];
  let spaceW = 0;
  let lineHeight = fontPx * 1.2;

  for (let attempt = 0; attempt < 20; attempt++) {
    fontPx = Math.max(minFont, baseFontPx * scale);
    ctx.font = `${fontWeight} ${fontPx}px ${fontStack(fontFamily)}`;
    spaceW = ctx.measureText(' ').width;
    rows = [];
    let row: { token: Token; width: number }[] = [];
    let rowWidth = 0;
    for (const token of tokens) {
      const width = ctx.measureText(token.text).width;
      const extra = row.length > 0 ? spaceW + width : width;
      if (row.length > 0 && rowWidth + extra > maxWidth) {
        rows.push(row);
        row = [{ token, width }];
        rowWidth = width;
      } else {
        row.push({ token, width });
        rowWidth += extra;
      }
    }
    if (row.length > 0) rows.push(row);
    const widest = rows.reduce((max, r) => {
      const rw = r.reduce((s, it) => s + it.width, 0) + spaceW * Math.max(0, r.length - 1);
      return Math.max(max, rw);
    }, 0);
    const tightFamily = fontFamily === 'Bebas Neue' || fontFamily === 'Oswald';
    lineHeight = fontPx * (fontFamily === 'Caveat' ? 1.02 : tightFamily ? 1.1 : 1.22);
    if ((rows.length <= maxRows && widest <= maxWidth + 0.5) || scale <= 0 && fontPx <= minFont) break;
    if (rows.length <= maxRows && widest <= maxWidth + 0.5) break;
    if (fontPx <= minFont + 0.01) break;
    scale -= 0.07;
  }

  const boxes: WordBox[] = [];
  rows.forEach((row, rowIndex) => {
    const rowWidth = row.reduce((s, it) => s + it.width, 0) + spaceW * Math.max(0, row.length - 1);
    let x = boxLeft;
    if (align === 'center') x = boxLeft + (maxWidth - rowWidth) / 2;
    else if (align === 'right') x = boxLeft + (maxWidth - rowWidth);
    for (const item of row) {
      boxes.push({
        token: item.token,
        text: item.token.text,
        x,
        y: rowIndex * lineHeight + lineHeight / 2,
        width: item.width
      });
      x += item.width + spaceW;
    }
  });

  return { boxes, fontPx, lineHeight, height: rows.length * lineHeight, rowCount: rows.length };
}

function tokensForLine(line: LyricLine, uppercase: boolean): Token[] {
  const words: Word[] =
    line.words.length > 0
      ? line.words
      : line.text
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .map((text, i) => ({ id: `__${i}`, text, start: null, end: null }));
  return words
    .filter((w) => w.text.trim().length > 0)
    .map((word, index) => ({ word, index, text: uppercase ? word.text.toUpperCase() : word.text }));
}

function wordKaraokeProgress(tokens: Token[], token: Token, time: number, lineProgress: number): number {
  const ws = token.word.start;
  const we = token.word.end;
  if (ws != null && we != null && Number.isFinite(ws) && Number.isFinite(we) && we > ws) {
    return clamp((time - ws) / (we - ws), 0, 1);
  }
  // Fallback: spread across the line by character weight.
  const weights = tokens.map((t) => Math.max(1, t.word.text.length));
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  let before = 0;
  for (let i = 0; i < token.index; i++) before += weights[i];
  const startFraction = before / total;
  const endFraction = (before + weights[token.index]) / total;
  return clamp((lineProgress - startFraction) / Math.max(0.0001, endFraction - startFraction), 0, 1);
}

function revealStart(line: LyricLine, token: Token, total: number, style: StyleSettings, lineDuration: number): number {
  const ws = token.word.start;
  if (style.textAnimation === 'typewriter') {
    if (ws != null) return ws;
    return line.start! + lineDuration * 0.55 * (token.index / Math.max(1, total));
  }
  // Quick stagger at line start so the full line is readable while karaoke fills in.
  return line.start! + Math.min(token.index * 0.055, Math.min(0.5, lineDuration * 0.35));
}

function drawActiveLine(
  ctx: CanvasRenderingContext2D,
  project: Project,
  active: LyricLine,
  next: LyricLine | null,
  time: number,
  lineProgress: number,
  w: number,
  h: number,
  u: number
): void {
  const style = project.style;
  const start = active.start!;
  const end = active.end!;
  const lineDuration = Math.max(0.01, end - start);
  const local = time - start;
  const remaining = end - time;

  const margin = w * (style.aspectRatio === '9:16' ? 0.07 : 0.065);
  const maxWidth = w - margin * 2;
  const centerX = w * (clamp(style.posX, 0, 100) / 100);
  const boxLeft = clamp(centerX - maxWidth / 2, margin, Math.max(margin, w - margin - maxWidth));
  const anchorY = h * (clamp(style.posY, 4, 96) / 100);

  const fontWeight = nearestWeight(style.fontFamily, style.fontWeight);
  const baseFontPx = Math.max(10, style.fontSize * u);
  const tokens = tokensForLine(active, style.uppercase);
  if (tokens.length === 0) return;

  const maxRows = style.aspectRatio === '9:16' ? 4 : style.aspectRatio === '1:1' ? 3 : 2;
  const primary = wrapTokens(ctx, tokens, {
    fontFamily: style.fontFamily,
    fontWeight,
    baseFontPx,
    maxWidth,
    boxLeft,
    align: style.align,
    maxRows
  });

  // Next line preview layout.
  let nextLayout: TextLayout | null = null;
  let gap = 0;
  if (style.showNextLine && next) {
    const nextTokens = tokensForLine(next, style.uppercase);
    if (nextTokens.length > 0) {
      nextLayout = wrapTokens(ctx, nextTokens, {
        fontFamily: style.fontFamily,
        fontWeight: nearestWeight(style.fontFamily, Math.max(400, fontWeight - 100)),
        baseFontPx: primary.fontPx * 0.56,
        maxWidth,
        boxLeft,
        align: style.align,
        maxRows: 2,
        minScale: 0.65
      });
      gap = primary.fontPx * 0.5;
    }
  }

  const totalHeight = primary.height + (nextLayout ? gap + nextLayout.height : 0);
  const blockTop = clamp(anchorY - totalHeight / 2, h * 0.03, h * 0.97 - totalHeight);

  // Global fade in/out plus line transition.
  let alpha = 1;
  let ty = 0;
  let scale = 1;
  const fadeIn = Math.max(0, style.fadeIn);
  const fadeOut = Math.max(0, style.fadeOut);
  if (fadeIn > 0) alpha *= easeInOutSine(clamp(local / Math.min(fadeIn, lineDuration * 0.9), 0, 1));
  if (fadeOut > 0) alpha *= easeInOutSine(clamp(remaining / Math.min(fadeOut, lineDuration * 0.9), 0, 1));

  const inDur = Math.min(0.35, lineDuration * 0.3);
  const outDur = Math.min(0.25, lineDuration * 0.25);
  const enter = easeOutCubic(clamp(local / Math.max(0.001, inDur), 0, 1));
  const leave = clamp(remaining / Math.max(0.001, outDur), 0, 1);
  if (style.lineTransition === 'fade') {
    alpha *= Math.min(enter, leave);
  } else if (style.lineTransition === 'slide') {
    ty = (1 - enter) * 64 * u;
    alpha *= Math.min(clamp(enter * 1.4, 0, 1), leave);
  } else if (style.lineTransition === 'zoom') {
    scale = 1 + (1 - enter) * 0.09;
    alpha *= Math.min(clamp(enter * 1.25, 0, 1), leave);
  }

  const centerBlockY = blockTop + totalHeight / 2;
  ctx.save();
  ctx.translate(centerX, centerBlockY + ty);
  ctx.scale(scale, scale);
  ctx.translate(-centerX, -centerBlockY);

  const fontCss = `${fontWeight} ${primary.fontPx}px ${fontStack(style.fontFamily)}`;
  ctx.font = fontCss;
  ctx.textBaseline = 'middle';

  for (const box of primary.boxes) {
    const token = box.token;
    const cy = blockTop + box.y;
    const kp = style.karaoke ? wordKaraokeProgress(tokens, token, time, lineProgress) : 0;
    const rStart = revealStart(active, token, tokens.length, style, lineDuration);
    const r = clamp((time - rStart) / 0.24, 0, 1);
    let wordAlpha = 1;
    let dx = 0;
    let dy = 0;
    let wordScale = 1;

    if (style.textAnimation === 'fade') {
      wordAlpha = r;
    } else if (style.textAnimation === 'rise') {
      wordAlpha = r;
      dy = (1 - easeOutCubic(r)) * primary.fontPx * 0.32;
    } else if (style.textAnimation === 'pop') {
      wordAlpha = clamp(r * 1.6, 0, 1);
      wordScale = 0.82 + 0.18 * easeOutBack(r);
    } else if (style.textAnimation === 'slide') {
      wordAlpha = r;
      dx = (1 - easeOutCubic(r)) * primary.fontPx * 0.55;
    } else if (style.textAnimation === 'typewriter') {
      wordAlpha = r;
    }

    const effectiveAlpha = alpha * wordAlpha;
    if (effectiveAlpha <= 0.001) continue;

    ctx.save();
    ctx.globalAlpha = effectiveAlpha;
    ctx.translate(box.x + box.width / 2 + dx, cy + dy);
    ctx.scale(wordScale, wordScale);
    ctx.textAlign = 'center';

    if (style.textShadow) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.58)';
      ctx.shadowBlur = 12 * u;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 4 * u;
    }
    ctx.fillStyle = style.textColor;
    // Font is re-applied after measuring in wrapTokens (same weight/size), so words line up.
    ctx.font = fontCss;
    ctx.fillText(box.text, 0, 0);

    if (style.karaoke && kp > 0) {
      // Draw the highlight color clipped to the sung portion of the word.
      ctx.save();
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.beginPath();
      ctx.rect(-box.width / 2 - 2, -primary.lineHeight / 2 - 4, box.width * kp + 4, primary.lineHeight + 8);
      ctx.clip();
      ctx.fillStyle = style.highlightColor;
      ctx.font = fontCss;
      ctx.fillText(box.text, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  if (nextLayout) {
    const nextTop = blockTop + primary.height + gap;
    const nextFont = `${nearestWeight(style.fontFamily, Math.max(400, fontWeight - 100))} ${nextLayout.fontPx}px ${fontStack(style.fontFamily)}`;
    ctx.save();
    ctx.font = nextFont;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = style.textColor;
    ctx.globalAlpha = alpha * 0.46;
    for (const box of nextLayout.boxes) {
      ctx.textAlign = 'left';
      ctx.fillText(box.text, box.x, nextTop + box.y);
    }
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draws one complete video frame. Shared by the live preview and both export pipelines,
 * so the exported MP4 matches what the user sees.
 */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  project: Project,
  time: number,
  background: BgSource | null,
  width: number,
  height: number
): void {
  const w = width;
  const h = height;
  const u = Math.min(w, h) / 1080;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  drawBackground(ctx, project.style, background, w, h, u);

  const lines = flattenLines(project).filter((l) => l.text.trim().length > 0);
  const state = getActiveLyricState(lines, time);

  if (state.active) {
    drawActiveLine(ctx, project, state.active, state.next, time, state.lineProgress, w, h, u);
  }

  if (project.style.progressBar && project.duration > 0) {
    const left = w * 0.07;
    const barW = w * 0.86;
    const barH = Math.max(3, 5 * u);
    const y = h - 36 * u;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    roundedRect(ctx, left, y, barW, barH, barH / 2);
    ctx.fill();
    const p = clamp(time / project.duration, 0, 1);
    if (p > 0) {
      ctx.fillStyle = project.style.highlightColor;
      roundedRect(ctx, left, y, Math.max(barH, barW * p), barH, barH / 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore();
}
