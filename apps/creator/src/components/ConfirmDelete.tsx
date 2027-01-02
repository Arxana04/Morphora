import React, { useEffect, useId, useLayoutEffect, useRef } from 'react';

type Props = {
  name: string;
  label: string;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onDelete: () => void;
  className: string;
  openClassName?: string;
  triggerClassName: string;
  trigger: React.ReactNode;
  children: React.ReactNode;
};

export function ConfirmDelete({ name, label, open, onOpen, onClose, onDelete, className, openClassName, triggerClassName, trigger, children }: Props) {
  const questionId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);

  useLayoutEffect(() => {
    if (open) cancel.current?.focus();
    else if (restoreFocus.current) {
      restoreFocus.current = false;
      button.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      event.preventDefault();
      event.stopPropagation();
      restoreFocus.current = true;
      onClose();
    };
    document.addEventListener('keydown', escape, true);
    return () => document.removeEventListener('keydown', escape, true);
  }, [open, onClose]);

  return <div className={open ? (openClassName ?? className) : className}>
    {open ? <>
      <span id={questionId} className="min-w-0 break-words">Delete “{name}”?</span>
      <button ref={cancel} type="button" aria-describedby={questionId} className="cursor-pointer" onClick={() => { restoreFocus.current = true; onClose(); }}>Cancel</button>
      <button type="button" aria-describedby={questionId} className="cursor-pointer text-red-400" onClick={() => { onClose(); onDelete(); }}>Delete</button>
    </> : <>
      {children}
      <button ref={button} type="button" aria-label={label} className={triggerClassName} onClick={onOpen}>{trigger}</button>
    </>}
  </div>;
}
