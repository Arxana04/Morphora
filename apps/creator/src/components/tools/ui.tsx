import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Copy, UploadCloud } from 'lucide-react';

export const PanelHeader: React.FC<{ icon: React.ReactNode; title: string; subtitle: string; badge?: string }> = ({
  icon,
  title,
  subtitle,
  badge,
}) => (
  <div className="px-3.5 pt-3.5 pb-3 border-b border-[#2A2638]">
    <div className="flex items-center gap-2">
      <span className="grid place-items-center w-7 h-7 rounded-lg bg-[#7C5CFF]/15 border border-[#7C5CFF]/40 text-[#B4A2FF]">
        {icon}
      </span>
      <h2 className="text-sm font-semibold text-[#F5F3FB]">{title}</h2>
      {badge && (
        <span className="ml-auto text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#E85CF5]/12 text-[#F2A4FA] border border-[#E85CF5]/30">
          {badge}
        </span>
      )}
    </div>
    <p className="mt-1.5 text-[11px] leading-relaxed text-[#A19CB5]">{subtitle}</p>
  </div>
);

export const Card: React.FC<{ step?: number; title: string; children: React.ReactNode; aside?: React.ReactNode }> = ({
  step,
  title,
  children,
  aside,
}) => (
  <section className="rounded-lg border border-[#2A2638] bg-[var(--panel)] p-3 space-y-2.5">
    <header className="flex items-center gap-2">
      {step !== undefined && (
        <span className="grid place-items-center w-4.5 h-4.5 min-w-[18px] min-h-[18px] rounded-full bg-[#6433b7] text-[10px] font-semibold text-white">
          {step}
        </span>
      )}
      <h3 className="text-xs font-semibold text-[#F5F3FB]">{title}</h3>
      {aside && <div className="ml-auto">{aside}</div>}
    </header>
    {children}
  </section>
);

/** A numbered step that opens on demand. It opens by itself once it has something in it. */
export const Folding: React.FC<{ /** Left out for an optional part. */ step?: number; testId?: string; title: string; open: boolean; children: React.ReactNode }> = ({ step, testId, title, open, children }) => {
  const [shown, setShown] = useState(open);
  useEffect(() => { if (open) setShown(true); }, [open]);
  return (
    <section>
      <button type="button" data-testid={testId ?? 'create-step-' + step} aria-expanded={shown} onClick={() => setShown(!shown)}
        className="flex w-full items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3 text-left text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)] cursor-pointer">
        {step !== undefined && <span className="grid place-items-center size-[18px] rounded-full bg-[#6433b7] text-[10px] text-white">{step}</span>}
        {title}
        <ChevronDown className={`ml-auto size-3.5 text-[var(--muted)] transition-transform ${shown ? '' : '-rotate-90'}`} />
      </button>
      {shown && <div className="mt-3 space-y-3">{children}</div>}
    </section>
  );
};

export function useCopy(): [string | null, (key: string, text: string) => void] {
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const copy = useCallback((key: string, text: string) => {
    const done = () => {
      setCopied(key);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(null), 1600);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text) && done());
    } else if (fallbackCopy(text)) {
      done();
    }
  }, []);
  return [copied, copy];
}

function fallbackCopy(text: string): boolean {
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  return ok;
}

export const CopyBlock: React.FC<{ id: string; text: string; label?: string; wrap?: boolean; testId?: string }> = ({
  id,
  text,
  label,
  wrap = false,
  testId,
}) => {
  const [copied, copy] = useCopy();
  return (
    <div className="rounded-md border border-[#2A2638] bg-[#0A0910] overflow-hidden" data-testid={testId}>
      {label && (
        <div className="px-2 py-1 border-b border-[#2A2638] text-[10px] uppercase tracking-wider text-[#7E7994]">{label}</div>
      )}
      <div className="relative">
        <pre
          className={`px-2.5 py-2 pr-9 text-[10.5px] leading-relaxed text-[var(--ink)] font-mono ${
            wrap ? 'whitespace-pre-wrap break-words' : 'overflow-x-auto'
          }`}
        >
          {text}
        </pre>
        <button
          type="button"
          aria-label={copied === id ? 'Copied' : `Copy ${label ?? 'text'}`}
          title="Copy"
          onClick={() => copy(id, text)}
          className="absolute top-1.5 right-1.5 p-1 rounded border border-[#2A2638] bg-[#1A1724] text-[#A19CB5] hover:text-[var(--ink)] hover:border-[#7C5CFF] cursor-pointer"
        >
          {copied === id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
        </button>
      </div>
    </div>
  );
};

export const DropZone: React.FC<{
  accept: string;
  title: string;
  hint: string;
  onFile?: (file: File) => void;
  /** Takes any number of files at once. */
  onFiles?: (files: File[]) => void;
  testId?: string;
  compact?: boolean;
}> = ({ accept, title, hint, onFile, onFiles, testId, compact }) => {
  const take = (list: FileList | null) => {
    const files = [...(list ?? [])];
    if (!files.length) return;
    if (onFiles) onFiles(files);
    else onFile?.(files[0]!);
  };
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      role="button"
      tabIndex={0}
      data-testid={testId}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files);
      }}
      className={`flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-center cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#7C5CFF] ${
        compact ? 'px-3 py-3' : 'px-3 py-5'
      } ${over ? 'border-[#7C5CFF] bg-[#7C5CFF]/10' : 'border-[#3A3550] hover:border-[#7C5CFF]/70 bg-[var(--paper)]'}`}
    >
      <UploadCloud className={`text-[#B4A2FF] ${compact ? 'w-4 h-4' : 'w-5 h-5'}`} aria-hidden />
      <span className="text-[11px] font-medium text-[#F5F3FB]">{title}</span>
      <span className="text-[10px] text-[#7E7994]">{hint}</span>
      <input
        ref={inputRef}
        type="file"
        multiple={!!onFiles}
        accept={accept}
        className="hidden"
        onChange={(e) => {
          take(e.target.files);
          e.target.value = '';
        }}
      />
    </div>
  );
};

export const StatusDot: React.FC<{ tone: 'ok' | 'warn' | 'off' }> = ({ tone }) => (
  <span
    aria-hidden
    className={`inline-block w-2 h-2 rounded-full ${
      tone === 'ok' ? 'bg-emerald-400 shadow-[0_0_6px] shadow-emerald-400/60' : tone === 'warn' ? 'bg-amber-400 animate-pulse' : 'bg-[#575270]'
    }`}
  />
);
