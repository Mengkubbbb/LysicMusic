import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useToast } from '../store/toastStore';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  full?: boolean;
  children?: ReactNode;
}

export function Button({ variant = 'secondary', size = 'md', full, className, children, ...rest }: ButtonProps) {
  const base =
    'inline-flex select-none items-center justify-center gap-2 rounded-xl font-semibold transition active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40';
  const variants: Record<ButtonVariant, string> = {
    primary:
      'bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-500 text-white shadow-[0_8px_24px_rgba(139,92,246,0.3)] hover:brightness-110',
    secondary: 'border border-white/10 bg-ink-700 text-slate-100 hover:bg-ink-600',
    ghost: 'text-slate-300 hover:bg-white/[0.06]',
    danger: 'border border-red-500/30 bg-red-500/15 text-red-200 hover:bg-red-500/25',
    success: 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
  };
  const sizes: Record<ButtonSize, string> = {
    sm: 'h-9 px-3 text-xs',
    md: 'h-11 px-4 text-sm',
    lg: 'h-13 min-h-[52px] px-5 text-base'
  };
  return (
    <button type="button" className={cx(base, variants[variant], sizes[size], full && 'w-full', className)} {...rest}>
      {children}
    </button>
  );
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  active?: boolean;
  tone?: 'default' | 'accent' | 'danger';
  children: ReactNode;
}

export function IconButton({ label, active, tone = 'default', className, children, ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-ink-800 text-slate-200 transition active:scale-95 disabled:pointer-events-none disabled:opacity-35',
        active && 'border-accent/60 bg-accent/20 text-white',
        tone === 'accent' && 'border-accent/50 bg-accent/15 text-accent-soft',
        tone === 'danger' && 'border-red-500/25 bg-red-500/10 text-red-300',
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Panel({
  title,
  subtitle,
  action,
  icon,
  children,
  className,
  contentClassName,
  onClick
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  onClick?: (e: React.MouseEvent<HTMLElement>) => void;
}) {
  return (
    <section className={cx('panel', className)} onClick={onClick}>
      {(title || action) && (
        <header className="mb-3 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {icon && <span className="text-accent-soft">{icon}</span>}
            <div className="min-w-0">
              {title && <h2 className="truncate text-sm font-semibold tracking-wide text-slate-100">{title}</h2>}
              {subtitle && <p className="mt-0.5 text-xs leading-snug text-slate-400">{subtitle}</p>}
            </div>
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </header>
      )}
      <div className={contentClassName}>{children}</div>
    </section>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  format,
  disabled,
  hint
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
  disabled?: boolean;
  hint?: string;
}) {
  return (
    <label className={cx('block', disabled && 'opacity-50')}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-slate-300">{label}</span>
        <span className="rounded-md bg-ink-900/80 px-2 py-0.5 font-mono text-[11px] text-slate-200">
          {format ? format(value) : value}
        </span>
      </div>
      <input
        type="range"
        className="range mt-1"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
      />
      {hint && <p className="-mt-1 text-[11px] leading-snug text-slate-500">{hint}</p>}
    </label>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
  ariaLabel
}: {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cx('flex gap-1 rounded-xl border border-white/[0.07] bg-ink-900/70 p-1', className)}
    >
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          disabled={opt.disabled}
          aria-pressed={value === opt.value}
          onClick={() => onChange(opt.value)}
          className={cx(
            'flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition active:scale-[0.97] disabled:opacity-35',
            value === opt.value ? 'bg-accent text-white shadow-glow' : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'
          )}
        >
          {opt.icon}
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl px-1 text-left"
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium text-slate-200">{label}</span>
        {description && <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">{description}</span>}
      </span>
      <span
        className={cx(
          'relative h-6 w-11 shrink-0 rounded-full border transition-colors',
          checked ? 'border-accent/60 bg-accent' : 'border-white/10 bg-ink-700'
        )}
      >
        <span
          className={cx(
            'absolute top-0.5 h-[18px] w-[18px] rounded-full bg-white shadow transition-transform',
            checked ? 'translate-x-[22px]' : 'translate-x-0.5'
          )}
        />
      </span>
    </button>
  );
}

export function SelectField({
  label,
  className,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { label?: string; children: ReactNode }) {
  return (
    <label className={cx('block', className)}>
      {label && <span className="mb-1.5 block text-xs font-medium text-slate-300">{label}</span>}
      <select className="field appearance-none bg-[length:14px] pr-8" {...rest}>
        {children}
      </select>
    </label>
  );
}

export function ColorField({
  label,
  value,
  onChange
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}) {
  const [text, setText] = useState(value.replace('#', '').toUpperCase());
  useEffect(() => {
    setText(value.replace('#', '').toUpperCase());
  }, [value]);

  const commit = (raw: string) => {
    const clean = raw.replace(/[^0-9a-fA-F]/g, '').slice(0, 6).toUpperCase();
    setText(clean);
    if (clean.length === 6) onChange(`#${clean}`);
  };
  const valid = /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#000000';

  return (
    <div className="block">
      <span className="mb-1.5 block text-xs font-medium text-slate-300">{label}</span>
      <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-ink-900/70 p-1.5">
        <input
          type="color"
          className="swatch h-9 w-11 shrink-0"
          value={valid}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          aria-label={`${label} picker`}
        />
        <span className="text-slate-500">#</span>
        <input
          className="h-9 min-w-0 flex-1 bg-transparent font-mono text-sm uppercase text-slate-100 outline-none"
          value={text}
          maxLength={6}
          spellCheck={false}
          inputMode="text"
          aria-label={`${label} hex value`}
          onChange={(e) => commit(e.target.value)}
        />
      </div>
    </div>
  );
}

export function EmptyHint({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-white/10 bg-ink-900/40 px-4 py-5 text-center text-xs leading-relaxed text-slate-400">
      {children}
    </div>
  );
}

export function Toaster() {
  const toasts = useToast((s) => s.toasts);
  const dismiss = useToast((s) => s.dismiss);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[80] flex flex-col items-center gap-2 px-4 pt-[calc(var(--safe-top)+10px)]">
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={cx(
            'pointer-events-auto flex w-full max-w-md animate-slide-up items-start gap-2.5 rounded-2xl border px-3.5 py-3 text-sm shadow-panel backdrop-blur-xl',
            t.tone === 'error'
              ? 'border-red-500/30 bg-[#2a1116]/95 text-red-100'
              : t.tone === 'success'
                ? 'border-emerald-500/30 bg-[#0d211b]/95 text-emerald-50'
                : 'border-white/10 bg-ink-800/95 text-slate-100'
          )}
        >
          <span className="mt-0.5 shrink-0">
            {t.tone === 'error' ? (
              <AlertTriangle size={17} className="text-red-300" />
            ) : t.tone === 'success' ? (
              <CheckCircle2 size={17} className="text-emerald-300" />
            ) : (
              <Info size={17} className="text-accent-soft" />
            )}
          </span>
          <p className="min-w-0 flex-1 leading-snug">{t.message}</p>
          <button
            type="button"
            aria-label="Dismiss message"
            className="-mr-1 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10"
            onClick={() => dismiss(t.id)}
          >
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}
