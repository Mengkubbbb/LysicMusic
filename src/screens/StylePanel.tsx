import { useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Image as ImageIcon,
  Loader2,
  Palette,
  Trash2,
  Type,
  Upload,
  Wand2
} from 'lucide-react';
import type { AspectRatio, BackgroundType, LineTransition, StyleSettings, TextAlign, TextAnimation } from '../types';
import { nearestWeight, supportedWeights, fontStack } from '../lib/fonts';
import { applyTemplate, TEMPLATES } from '../lib/templates';
import { storeBackground, useMedia } from '../store/mediaStore';
import { useEditor } from '../store/editorStore';
import { toast } from '../store/toastStore';
import { PreviewCanvas } from '../components/PreviewCanvas';
import { TransportBar } from '../components/TransportBar';
import { Button, ColorField, cx, Panel, Segmented, SelectField, Slider, Toggle } from '../components/ui';

const MAX_BG_BYTES = 200 * 1024 * 1024;

export function StylePanel({ viewportHeight }: { viewportHeight: number }) {
  const project = useEditor((s) => s.project)!;
  const update = useEditor((s) => s.update);
  const bgFileRef = useRef<HTMLInputElement>(null);
  const [bgBusy, setBgBusy] = useState(false);
  const hasBg = useMedia((s) => s.hasBg);
  const bgKind = useMedia((s) => s.bgKind);
  const style = project.style;

  const setStyle = (patch: Partial<StyleSettings>, coalesce?: string, keepTemplate = false) => {
    update(
      (d) => {
        Object.assign(d.style, patch);
        if (!keepTemplate) d.style.templateId = 'custom';
      },
      coalesce ? { coalesce } : undefined
    );
  };

  const chooseTemplate = (id: string) => {
    update((d) => {
      d.style = applyTemplate(d.style, id);
    });
  };

  const handleBackgroundFile = async (file: File | null) => {
    if (!file) return;
    const isImage = file.type.startsWith('image/');
    const isVideo = file.type.startsWith('video/');
    if (!isImage && !isVideo) {
      toast.error('Choose an image or video file for the background.');
      return;
    }
    if (file.size > MAX_BG_BYTES) {
      toast.error('That background file is larger than 200 MB. Use a shorter or smaller clip.');
      return;
    }
    setBgBusy(true);
    try {
      await storeBackground(project.id, file);
      setStyle({ backgroundType: isVideo ? 'video' : 'image' });
      toast.success(isVideo ? 'Video background added. It plays in sync with the song.' : 'Image background added.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save the background.');
    } finally {
      setBgBusy(false);
      if (bgFileRef.current) bgFileRef.current.value = '';
    }
  };

  const chooseBackgroundType = (type: BackgroundType) => {
    setStyle({ backgroundType: type });
    const media = useMedia.getState();
    if (type !== 'solid' && (!media.hasBg || media.bgKind !== type)) {
      bgFileRef.current?.click();
    }
  };

  const removeBackground = async () => {
    setBgBusy(true);
    try {
      await storeBackground(project.id, null);
      setStyle({ backgroundType: 'solid' });
      toast.success('Background removed. Solid gradient is active.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove the background.');
    } finally {
      setBgBusy(false);
    }
  };

  const bgNeedsFile = style.backgroundType !== 'solid' && (!hasBg || bgKind !== style.backgroundType);

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-white/[0.07] bg-ink-850/90 p-3">
        <PreviewCanvas project={project} maxHeight={Math.max(130, Math.min(360, Math.round(viewportHeight * 0.34)))} className="mb-2" />
        <TransportBar showSpeed={false} />
        <p className="mt-1 text-center text-[10.5px] text-slate-500">Live preview uses the same renderer as the MP4 export.</p>
      </div>

      {/* Templates */}
      <Panel title="Templates" subtitle="Tap a look, then fine-tune everything below." icon={<Wand2 size={17} />}>
        <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1.5 no-scrollbar">
          {TEMPLATES.map((t) => {
            const selected = style.templateId === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => chooseTemplate(t.id)}
                aria-pressed={selected}
                title={t.description}
                className={cx(
                  'w-[104px] shrink-0 snap-start rounded-2xl border p-2 text-left transition active:scale-[0.97]',
                  selected ? 'border-accent bg-accent/15 shadow-glow' : 'border-white/[0.07] bg-ink-900/50 hover:border-white/15'
                )}
              >
                <span
                  className="flex h-[76px] items-end justify-center rounded-xl p-2.5"
                  style={{ background: `linear-gradient(150deg, ${t.swatch[0]}, ${t.swatch[1]})` }}
                >
                  <span
                    className="text-[22px] font-extrabold leading-none"
                    style={{ color: t.swatch[2], fontFamily: fontStack(t.style.fontFamily ?? 'Poppins') }}
                  >
                    Aa
                  </span>
                </span>
                <span className={cx('mt-1.5 block truncate text-[11px] font-semibold', selected ? 'text-white' : 'text-slate-200')}>
                  {t.name}
                </span>
              </button>
            );
          })}
        </div>
        {style.templateId === 'custom' && (
          <p className="mt-1 text-[11px] text-slate-500">Custom style. Pick a template to reset the look.</p>
        )}
      </Panel>

      {/* Frame + typography */}
      <Panel title="Frame & typography" icon={<Type size={17} />} contentClassName="space-y-3.5">
        <div>
          <span className="mb-1.5 block text-xs font-medium text-slate-300">Aspect ratio</span>
          <Segmented<AspectRatio>
            ariaLabel="Aspect ratio"
            value={style.aspectRatio}
            onChange={(v) => setStyle({ aspectRatio: v })}
            options={[
              { value: '9:16', label: '9:16 Reels' },
              { value: '16:9', label: '16:9 YouTube' },
              { value: '1:1', label: '1:1 Square' }
            ]}
          />
        </div>

        <SelectField label="Font family" value={style.fontFamily} onChange={(e) => {
          const family = e.target.value;
          const weights = supportedWeights(family);
          setStyle({ fontFamily: family, fontWeight: nearestWeight(family, style.fontWeight) || weights[0] });
        }}>
          {['Poppins', 'Inter', 'Bebas Neue', 'Oswald', 'Playfair Display', 'Caveat'].map((f) => (
            <option key={f} value={f}>{f}</option>
          ))}
        </SelectField>

        <div>
          <span className="mb-1.5 block text-xs font-medium text-slate-300">Font weight</span>
          <div className="flex flex-wrap gap-1.5">
            {supportedWeights(style.fontFamily).map((w) => (
              <button
                key={w}
                type="button"
                aria-pressed={nearestWeight(style.fontFamily, style.fontWeight) === w}
                onClick={() => setStyle({ fontWeight: w })}
                className={cx(
                  'h-10 min-w-[48px] flex-1 rounded-xl border text-xs font-semibold transition active:scale-95',
                  nearestWeight(style.fontFamily, style.fontWeight) === w
                    ? 'border-accent bg-accent text-white'
                    : 'border-white/[0.08] bg-ink-900/60 text-slate-300'
                )}
              >
                {w}
              </button>
            ))}
          </div>
        </div>

        <Slider label="Font size" value={style.fontSize} min={32} max={140} step={1} onChange={(v) => setStyle({ fontSize: v }, 'style:fontSize')} format={(v) => `${v} px`} hint="Scale reference: 1080p frame. Long lines shrink automatically to fit." />

        <div>
          <span className="mb-1.5 block text-xs font-medium text-slate-300">Text alignment</span>
          <Segmented<TextAlign>
            ariaLabel="Text alignment"
            value={style.align}
            onChange={(v) => setStyle({ align: v })}
            options={[
              { value: 'left', label: 'Left', icon: <AlignLeft size={14} /> },
              { value: 'center', label: 'Center', icon: <AlignCenter size={14} /> },
              { value: 'right', label: 'Right', icon: <AlignRight size={14} /> }
            ]}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Slider label="Horizontal position" value={style.posX} min={10} max={90} step={1} onChange={(v) => setStyle({ posX: v }, 'style:posX')} format={(v) => `${v}%`} />
          <Slider label="Vertical position" value={style.posY} min={8} max={90} step={1} onChange={(v) => setStyle({ posY: v }, 'style:posY')} format={(v) => `${v}%`} />
        </div>
        <div className="flex gap-1.5">
          {[
            { label: 'Top', y: 24 },
            { label: 'Middle', y: 50 },
            { label: 'Lower', y: 70 },
            { label: 'Bottom', y: 82 }
          ].map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => setStyle({ posY: p.y })}
              className={cx(
                'h-9 flex-1 rounded-lg border text-[11px] font-semibold transition active:scale-95',
                style.posY === p.y ? 'border-accent/60 bg-accent/20 text-white' : 'border-white/[0.08] bg-ink-900/60 text-slate-400'
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
      </Panel>

      {/* Colors */}
      <Panel title="Colors" icon={<Palette size={17} />} contentClassName="grid grid-cols-2 gap-2.5">
        <ColorField label="Text color" value={style.textColor} onChange={(hex) => setStyle({ textColor: hex }, 'style:textColor')} />
        <ColorField label="Highlight (karaoke)" value={style.highlightColor} onChange={(hex) => setStyle({ highlightColor: hex }, 'style:highlightColor')} />
      </Panel>

      {/* Background */}
      <Panel
        title="Background"
        icon={<ImageIcon size={17} />}
        action={
          hasBg ? (
            <Button size="sm" variant="danger" onClick={() => void removeBackground()} disabled={bgBusy}>
              <Trash2 size={14} />
              Remove
            </Button>
          ) : undefined
        }
        contentClassName="space-y-3.5"
      >
        <input
          ref={bgFileRef}
          type="file"
          accept="image/*,video/*"
          className="hidden"
          onChange={(e) => void handleBackgroundFile(e.target.files?.[0] ?? null)}
        />
        <div className="grid grid-cols-2 gap-2.5">
          <ColorField label="Base color" value={style.backgroundColor} onChange={(hex) => setStyle({ backgroundColor: hex }, 'style:backgroundColor')} />
          <ColorField label="Glow / accent" value={style.backgroundAccent} onChange={(hex) => setStyle({ backgroundAccent: hex }, 'style:backgroundAccent')} />
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-medium text-slate-300">Background source</span>
          <Segmented<BackgroundType>
            ariaLabel="Background source"
            value={style.backgroundType}
            onChange={chooseBackgroundType}
            options={[
              { value: 'solid', label: 'Gradient' },
              { value: 'image', label: 'Image' },
              { value: 'video', label: 'Video' }
            ]}
          />
        </div>

        {bgNeedsFile ? (
          <button
            type="button"
            onClick={() => bgFileRef.current?.click()}
            disabled={bgBusy}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-accent/40 bg-accent/[0.06] px-3 py-3.5 text-xs font-semibold text-accent-soft transition active:scale-[0.99] disabled:opacity-50"
          >
            {bgBusy ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
            {bgBusy ? 'Saving background…' : `Upload a ${style.backgroundType === 'video' ? 'background video' : 'background image'}`}
          </button>
        ) : style.backgroundType !== 'solid' ? (
          <>
            <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-ink-900/50 px-3 py-2">
              <span className="text-xs text-slate-300">
                {style.backgroundType === 'video' ? 'Video background active' : 'Image background active'}
              </span>
              <Button size="sm" onClick={() => bgFileRef.current?.click()} disabled={bgBusy}>
                {bgBusy ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                Replace
              </Button>
            </div>
            {style.backgroundType === 'video' && (
              <p className="text-[11px] leading-snug text-slate-500">
                Video backgrounds export slower because every video frame is matched to the song.
              </p>
            )}
          </>
        ) : (
          <p className="text-[11px] leading-snug text-slate-500">
            Gradient is built from the base color and glow accent. Choose Image or Video to use your own background.
          </p>
        )}

        <Slider label="Background blur" value={style.backgroundBlur} min={0} max={40} step={1} onChange={(v) => setStyle({ backgroundBlur: v }, 'style:backgroundBlur')} format={(v) => `${v} px`} disabled={style.backgroundType === 'solid'} />
        <Slider label="Background opacity" value={style.backgroundOpacity} min={0.05} max={1} step={0.05} onChange={(v) => setStyle({ backgroundOpacity: v }, 'style:backgroundOpacity')} format={(v) => `${Math.round(v * 100)}%`} disabled={style.backgroundType === 'solid'} hint="Lower opacity lets more of the gradient show through." />
      </Panel>

      {/* Motion */}
      <Panel title="Animation & karaoke" contentClassName="space-y-3.5">
        <div className="grid grid-cols-2 gap-2.5">
          <SelectField label="Text animation" value={style.textAnimation} onChange={(e) => setStyle({ textAnimation: e.target.value as TextAnimation })}>
            <option value="none">None</option>
            <option value="fade">Fade in</option>
            <option value="rise">Rise up</option>
            <option value="pop">Pop</option>
            <option value="slide">Slide in</option>
            <option value="typewriter">Typewriter</option>
          </SelectField>
          <SelectField label="Line transition" value={style.lineTransition} onChange={(e) => setStyle({ lineTransition: e.target.value as LineTransition })}>
            <option value="fade">Fade</option>
            <option value="slide">Slide up</option>
            <option value="zoom">Zoom</option>
            <option value="none">None</option>
          </SelectField>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Slider label="Fade in" value={style.fadeIn} min={0} max={1.5} step={0.05} onChange={(v) => setStyle({ fadeIn: v }, 'style:fadeIn')} format={(v) => `${v.toFixed(2)} s`} />
          <Slider label="Fade out" value={style.fadeOut} min={0} max={1.5} step={0.05} onChange={(v) => setStyle({ fadeOut: v }, 'style:fadeOut')} format={(v) => `${v.toFixed(2)} s`} />
        </div>
        <div className="rounded-xl border border-white/[0.06] bg-ink-900/40 px-2.5 py-1">
          <Toggle
            label="Karaoke word highlighting"
            description="Fills each word with the highlight color as it is sung."
            checked={style.karaoke}
            onChange={(v) => setStyle({ karaoke: v })}
          />
        </div>
      </Panel>

      {/* Extras */}
      <Panel title="Details" contentClassName="space-y-0.5">
        <Toggle label="Uppercase lyrics" checked={style.uppercase} onChange={(v) => setStyle({ uppercase: v })} />
        <Toggle label="Show next line" description="A smaller, faded preview of the upcoming line." checked={style.showNextLine} onChange={(v) => setStyle({ showNextLine: v })} />
        <Toggle label="Text shadow" description="Adds contrast over busy backgrounds." checked={style.textShadow} onChange={(v) => setStyle({ textShadow: v })} />
        <Toggle label="Progress bar" description="Thin highlight bar along the bottom of the video." checked={style.progressBar} onChange={(v) => setStyle({ progressBar: v })} />
      </Panel>
    </div>
  );
}
