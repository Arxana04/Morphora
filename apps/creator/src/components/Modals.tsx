import { VrmExport } from '../avatars/VrmExport';
import React, { useEffect, useRef, useState } from 'react';
import { readCharacterJson } from '@character-studio/character-document';
import { sanitizeDisplayText, SECURITY_LIMITS } from '@character-studio/shared-types';
import { exportCharacterConfigJson } from '@character-studio/character-exporter';
import {
  Check,
  Code2,
  Copy,
  Download,
  Edit3,
  FileCode2,
  Files,
  Search,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import { fileName } from '../runtime/capture';
import { COPY_ERROR_MESSAGE, copyText } from '../runtime/clipboard';
import { downloadGlb, downloadJson, projectJson, gameCodeSnippet, spawnCodeSnippet } from '../runtime/exporting';
import { adoptSections, useDocument } from '../document/documentStore';
import { CopyBlock } from './tools/ui';
import { useTabList } from './tabControls';
import { useCreatorStore } from '../store/useCreatorStore';
import type { StudioRecord } from '../storage/characterDb';

interface ModalWrapperProps {
  title: string;
  testId: string;
  onClose: () => void;
  onCancel?: () => void;
  children: React.ReactNode;
  dragOver?: boolean;
  onDragEnter?: React.DragEventHandler<HTMLDialogElement>;
  onDragOver?: React.DragEventHandler<HTMLDialogElement>;
  onDragLeave?: React.DragEventHandler<HTMLDialogElement>;
  onDrop?: React.DragEventHandler<HTMLDialogElement>;
}

function focusableInside(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(
    'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )].filter((el) => {
    const style = getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden' && el.getClientRects().length > 0;
  });
}

const ModalWrapper: React.FC<ModalWrapperProps> = ({
  title,
  testId,
  onClose,
  onCancel,
  children,
  dragOver,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closingRef = useRef(false);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    closingRef.current = false;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!el.open) el.showModal();
    return () => {
      closingRef.current = true;
      if (el.open) el.close();
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-label={title}
      data-testid={testId}
      data-drag-over={dragOver ? 'true' : undefined}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onClose={(e) => {
        if (!e.currentTarget.open && !closingRef.current) onClose();
      }}
      onCancel={(e) => {
        if (onCancel) {
          e.preventDefault();
          onCancel();
        }
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Tab' || !dialogRef.current) return;
        const items = focusableInside(dialogRef.current);
        if (!items.length) return;
        const first = items[0]!;
        const last = items[items.length - 1]!;
        const active = document.activeElement;
        if (e.shiftKey && (active === first || active === dialogRef.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }}
      className={`m-auto w-[calc(100%-2rem)] max-w-lg max-h-[85vh] overflow-hidden rounded-2xl border bg-[#110F18] p-0 text-[#F5F3FB] shadow-2xl shadow-black/60 backdrop:bg-black/65 backdrop:backdrop-blur-xs open:flex open:flex-col ${
        dragOver ? 'border-[#7C5CFF] ring-2 ring-[#7C5CFF]/40' : 'border-white/[0.08]'
      }`}
    >
      <div className="px-4 py-2.5 border-b border-[#2A2638] flex items-center justify-between bg-[#1A1724]">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#F5F3FB]">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="p-1 rounded text-[#A19CB5] hover:text-[#F5F3FB] hover:bg-[#2A2638] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-4 overflow-y-auto flex-1">{children}</div>
    </dialog>
  );
};

export const SavedLibraryModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const savedCharacters = useCreatorStore((s) => s.savedCharacters);
  const savedCharactersStatus = useCreatorStore((s) => s.savedCharactersStatus);
  const refreshSavedCharacters = useCreatorStore((s) => s.refreshSavedCharacters);
  const openSavedCharacter = useCreatorStore((s) => s.openSavedCharacter);
  const renameSavedCharacter = useCreatorStore((s) => s.renameSavedCharacter);
  const duplicateSavedCharacter = useCreatorStore((s) => s.duplicateSavedCharacter);
  const deleteSavedCharacter = useCreatorStore((s) => s.deleteSavedCharacter);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const [confirmingId, setConfirmingId] = useState <string | null>(null);
  const [returnFocusId, setReturnFocusId] = useState<string | null>(null);

  const renameButtonsRef = useRef<Record<string, HTMLButtonElement | null>>({});
  const restoreFocusId = useRef<string | null>(null);

  const deletingIds = useRef(new Set<string>());
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    void refreshSavedCharacters();
  }, [refreshSavedCharacters]);

  useEffect(() => {
    if (renamingId === null && restoreFocusId.current) {
      const id = restoreFocusId.current;
      restoreFocusId.current = null;
      renameButtonsRef.current[id]?.focus();
    }
  }, [renamingId]);

  /** Shows `failure` when the action fails; the next one that works clears it. */
  const runAction = async (action: () => Promise<void>, failure: string): Promise<boolean> => {
    try {
      await action();
      setActionError(null);
      return true;
    } catch {
      setActionError(failure);
      return false;
    }
  };

  const cancelRename = (id: string) => {
    restoreFocusId.current = id;
    setRenamingId(null);
    setActionError(null);
  };

  const commitRename = async (id: string) => {
    const name = sanitizeDisplayText(renameText);
    if (!name) {
      setActionError('Enter a name. The characters < and > are not allowed.');
      return;
    }
    if (name.length > SECURITY_LIMITS.maxCharacterNameLength) {
      setActionError(`Use a name of ${SECURITY_LIMITS.maxCharacterNameLength} characters or fewer.`);
      return;
    }
    if (await runAction(() => renameSavedCharacter(id, name), 'Could not rename this character. Try again.')) {
      setRenamingId(null);
    }
  };
   const cancelDelete = (id: string) => {
      if (deletingIds.current.has(id)) return;
      setConfirmingId(null);
      setReturnFocusId(id);
      setActionError(null);
    };
// A deleted character leaves the list before the delete has finished. Escape then belongs to the dialog again.
const questionShown = savedCharacters.some((rec) => rec.id === confirmingId);
useEffect(() => {
  if (!confirmingId || !questionShown) return;
  const onEscape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    cancelDelete(confirmingId);
  };
  window.addEventListener('keydown', onEscape, true);
  return () => window.removeEventListener('keydown', onEscape, true);
}, [confirmingId, questionShown]);
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredCharacters = normalizedQuery
    ? savedCharacters.filter((rec) => rec.config.name.toLowerCase().includes(normalizedQuery))
    : savedCharacters;
  const errorText =
    actionError ??
    (savedCharactersStatus === 'failed' ? 'Could not read your saved characters. Close this list and open it again.' : null);

  return (
    <ModalWrapper
      title="Saved Characters (Local Library)"
      testId="saved-library-modal"
      onClose={onClose}
      onCancel={renamingId !== null ? () => cancelRename(renamingId) : undefined}
    >
      {errorText && (
        <div
          role="alert"
          data-testid="saved-library-error"
          className="mb-3 rounded border border-red-500/40 bg-red-950/30 px-3 py-2 text-xs text-red-200"
        >
          {errorText}
        </div>
      )}
      {savedCharacters.length === 0 ? (
        savedCharactersStatus === 'ready' && <div className="py-8 text-center text-xs text-[#A19CB5]">
          No saved characters yet. Use <strong>Save</strong> in the top bar to store your current
          character locally in IndexedDB.
        </div>
      ) : (
        <div className="space-y-3">
          <div className="relative">
            <Search
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#A19CB5]"
            />
            <input
              type="search"
              data-testid="saved-search-input"
              aria-label="Search saved characters"
              placeholder="Search by name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && searchQuery) {
                  e.preventDefault();
                  e.stopPropagation();
                  setSearchQuery('');
                }
              }}
              className="w-full rounded border border-[#2A2638] bg-[#13111C] pl-8 pr-3 py-1.5 text-xs text-[#F5F3FB] placeholder-[#A19CB5] focus:border-[#7C5CFF] focus:outline-none"
            />
          </div>
          {filteredCharacters.length === 0 ? (
            <div data-testid="saved-search-empty" className="py-6 text-center text-xs text-[#A19CB5]">
              No saved characters match &ldquo;{searchQuery.trim()}&rdquo;.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredCharacters.map((rec) => {
                const thumbnail = (rec as StudioRecord).thumbnail;
                return (
            <div
              key={rec.id}
              data-testid={`saved-item-${rec.id}`}
              className="rounded border border-[#2A2638] bg-[#1A1724] p-2.5 flex items-center justify-between gap-3"
            >
              <div
                data-testid={`saved-thumb-${rec.id}`}
                className="w-11 h-11 rounded border border-[#2A2638] bg-[#13111C] shrink-0 overflow-hidden flex items-center justify-center"
              >
                {thumbnail ? (
                  <img src={thumbnail} alt="" className="w-full h-full object-cover" />
                ) : (
                  <User size={16} className="text-[#A19CB5]" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                {renamingId === rec.id ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      aria-label={`New name for ${rec.config.name}`}
                      value={renameText}
                      onChange={(e) => setRenameText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void commitRename(rec.id);
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          e.stopPropagation();
                          cancelRename(rec.id);
                        }
                      }}
                      className="flex-1 bg-[#0A0910] border border-[#7C5CFF] rounded px-2 py-0.5 text-xs text-[#F5F3FB]"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => void commitRename(rec.id)}
                      className="px-2 py-0.5 text-[11px] rounded bg-[#7C5CFF] text-[#0A0910] font-medium cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <div className="text-xs font-medium text-[#F5F3FB] truncate">
                    {rec.config.name}
                  </div>
                )}
                <div className="text-[10px] text-[#A19CB5] mt-0.5 font-mono">
                  {rec.config.gender} • {rec.config.body.preset} • {rec.config.body.height.toFixed(2)}m •{' '}
                  {new Date(rec.updatedAt).toLocaleString()}
                </div>
              </div>
                {
                  confirmingId===rec.id ? (
                    <div 
                    key="confirm"
                    className="flex items-center gap-1.5 shrink-0 text-xs text-[#F5F3FB]"
                    
                    >


                      <span>Delete {rec.config.name}?</span>
                      <button
                        type="button"
                        onClick={async () => {
                          deletingIds.current.add(rec.id);
                          setDeletingId(rec.id);
                          const deleted = await runAction(
                            () => deleteSavedCharacter(rec.id),
                            'Could not delete this character. Try again.',
                          );
                          if (deleted) setConfirmingId((current) => (current === rec.id ? null : current));
                          deletingIds.current.delete(rec.id);
                          setDeletingId((current) => (current === rec.id ? null : current));
                      }}
                        className="px-2 py-1 rounded text-[11px] text-red-400 hover:bg-[#2A2638] cursor-pointer"
                        >
                          Delete
                      </button>
                      <button 
                      type="button"
                      autoFocus
                      disabled={deletingId === rec.id}
                      onClick={() => cancelDelete(rec.id)}
                      className="px-2 py-1 rounded text-[11px] hover:bg-[#2A2638] cursor-pointer disabled:opacity-50 disabled:cursor-default">
                        Cancel
                      </button>
                      </div>
              ):(
        
          
 <div key="actions" className="flex items-center gap-1 shrink-0">
    {/* 1. Load */}
    <button
      type="button"
      data-testid={`load-saved-${rec.id}`}
      onClick={() => {
        openSavedCharacter(rec);
        onClose();
      }}
      className="px-2.5 py-1 rounded text-[11px] bg-[#7C5CFF] hover:bg-[#B4A2FF] text-[#0A0910] font-medium cursor-pointer"
    >
      Load
    </button>

    {/* 2. Rename */}
    <button ref={(el) => {
    renameButtonsRef.current[rec.id] = el;
      }}
      type="button"
      title="Rename"
      aria-label={`Rename ${rec.config.name}`}
      onClick={() => {
        setRenamingId(rec.id);
        setRenameText(rec.config.name);
      }}
      className="p-1.5 rounded text-[#A19CB5] hover:text-[#F5F3FB] hover:bg-[#2A2638] cursor-pointer"
    >
      <Edit3 className="w-3.5 h-3.5" />
    </button>

    {/* 3. Duplicate */}
    <button
      type="button"
      title="Duplicate"
      aria-label={`Duplicate ${rec.config.name}`}
      onClick={() =>
        void runAction(() => duplicateSavedCharacter(rec.id), 'Could not duplicate this character. Try again.')
      }
      className="p-1.5 rounded text-[#A19CB5] hover:text-[#F5F3FB] hover:bg-[#2A2638] cursor-pointer"
    >
      <Files className="w-3.5 h-3.5" />
    </button>

    {/* 4. Bin: now only asks */}
    <button
      type="button"
      autoFocus={returnFocusId === rec.id}
      title="Delete"
      aria-label={`Delete ${rec.config.name}`}
      onClick={() =>{
        setReturnFocusId(null);
         setConfirmingId(rec.id);
        }}
      className="p-1.5 rounded text-[#A19CB5] hover:text-red-400 hover:bg-[#2A2638] cursor-pointer"
    >
      <Trash2 className="w-3.5 h-3.5" />
    </button>
    </div>
)}

              
            </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </ModalWrapper>
  );
}

const hasDroppedFiles = (dt: DataTransfer | null) =>
  Boolean(dt && (Array.from(dt.types).includes('Files') || dt.files.length > 0));

const pointerInsideDialog = (e: React.DragEvent<HTMLDialogElement>) => {
  const { left, top, right, bottom } = e.currentTarget.getBoundingClientRect();
  return e.clientX >= left && e.clientX <= right && e.clientY >= top && e.clientY <= bottom;
};

// A modal backdrop dispatches drag events on the dialog itself, so only accept
// events whose pointer is inside the dialog box.
const isOverDialog = (e: React.DragEvent<HTMLDialogElement>) =>
  e.target !== e.currentTarget || pointerInsideDialog(e);

export const ImportModal: React.FC<{ onClose: () => void; onWorkshop: () => void }> = ({ onClose, onWorkshop }) => {
  const loadNewConfig = useCreatorStore((s) => s.loadNewConfig);
  const [jsonText, setJsonText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const dragDepth = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Never let the browser open a file dropped anywhere on the page while the dialog is open.
  useEffect(() => {
    const preventOpen = (e: DragEvent) => e.preventDefault();
    window.addEventListener('dragover', preventOpen);
    window.addEventListener('drop', preventOpen);
    return () => {
      window.removeEventListener('dragover', preventOpen);
      window.removeEventListener('drop', preventOpen);
    };
  }, []);

  const handleImportText = () => {
    try {
      const { config, sections } = readCharacterJson(jsonText);
      adoptSections(config.characterId, sections);
      loadNewConfig(config);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid JSON configuration.');
    }
  };

  const readFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.json')) {
      setError('Only .json character configuration files are supported for import.');
      return;
    }
    try {
      const text = await file.text();
      setJsonText(text);
      setError(null);
    } catch {
      setError('Could not read that file. Please try choosing it again.');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Clear the value so picking the same file again fires a change event.
    e.target.value = '';
    if (file) void readFile(file);
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDialogElement>) => {
    if (!hasDroppedFiles(e.dataTransfer) || !isOverDialog(e)) return;
    e.preventDefault();
    dragDepth.current += 1;
    setDragOver(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDialogElement>) => {
    if (!hasDroppedFiles(e.dataTransfer) || !isOverDialog(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDialogElement>) => {
    if (!pointerInsideDialog(e)) {
      dragDepth.current = 0;
      setDragOver(false);
      return;
    }
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragOver(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDialogElement>) => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragOver(false);
    if (!isOverDialog(e)) return;
    const file = e.dataTransfer?.files[0];
    if (file) void readFile(file);
  };

  return (
    <ModalWrapper
      title="Import Character JSON"
      testId="import-modal"
      onClose={onClose}
      dragOver={dragOver}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="space-y-3">
        <button type="button" data-testid="import-workshop" className="w-full rounded-lg border border-[#7252ac] bg-[#7c5cff]/10 p-3 text-left text-xs text-[var(--ink)] cursor-pointer" onClick={onWorkshop}>
          <strong>Avatar workshop</strong><span className="block text-[var(--muted)]">Open a Charakuru VRM, PuppetLoom folder or layered PSD</span>
        </button>
        <div className="flex items-center justify-between gap-2">
          <label className="text-[11px] text-[#A19CB5]">
            Upload a validated <code className="text-[#B4A2FF]">.json</code> configuration or paste below:
          </label>
          <button
            type="button"
            data-testid="import-choose-file"
            onClick={() => fileInputRef.current?.click()}
            className="px-2.5 py-1 rounded border border-[#2A2638] bg-[#1A1724] hover:border-[#7C5CFF] text-xs text-[#F5F3FB] flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#7C5CFF]" /> Choose File
          </button>
          <input
            ref={fileInputRef}
            data-testid="import-file-input"
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
            tabIndex={-1}
            aria-hidden="true"
          />
        </div>

        <textarea
          data-testid="import-json-textarea"
          value={jsonText}
          onChange={(e) => {
            setJsonText(e.target.value);
            setError(null);
          }}
          rows={10}
          placeholder='{"schemaVersion": 1, ...}'
          className="w-full rounded border border-[#2A2638] bg-[#0A0910] p-2.5 font-mono text-[11px] text-[#F5F3FB] focus:outline-none focus:border-[#7C5CFF]"
        />

        {error && (
          <div
            role="alert"
            data-testid="import-error-message"
            className="rounded border border-red-500/40 bg-red-950/30 px-3 py-2 text-xs text-red-200"
          >
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded border border-[#2A2638] text-xs text-[#A19CB5] hover:text-[#F5F3FB] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="confirm-import-btn"
            onClick={handleImportText}
            className="px-3 py-1.5 rounded bg-[#7C5CFF] hover:bg-[#B4A2FF] text-xs font-medium text-[#0A0910] cursor-pointer"
          >
            Validate & Import
          </button>
        </div>
      </div>
    </ModalWrapper>
  );
};

export const ExportModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const config = useCreatorStore((s) => s.config);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [glbStatus, setGlbStatus] = useState<string | null>(null);
  const [glbError, setGlbError] = useState<string | null>(null);
  const [exportingGlb, setExportingGlb] = useState(false);
  const readyForGlb = useCreatorStore((s) => Boolean(s.capabilities) && !s.isLoadingCharacter);

  useEffect(() => () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
  }, []);

  // The game runtime reads version 1. The project file keeps everything.
  const runtimeJson = exportCharacterConfigJson(config);
  useDocument((s) => s.byCharacter[config.characterId]);
  const jsonString = projectJson(config);

  const handleCopyJson = async () => {
    setCopyError(null);
    try {
      await copyText(jsonString);
      setCopied(true);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => {
        setCopied(false);
        copyTimer.current = null;
      }, 1800);
    } catch (err) {
      if (copyTimer.current) {
        clearTimeout(copyTimer.current);
        copyTimer.current = null;
      }
      setCopied(false);
      setCopyError(err instanceof Error ? err.message : COPY_ERROR_MESSAGE);
    }
  };

  const [sidecar, setSidecar] = useState<string>();
  const [kind, setKind] = useState<'game' | 'runtime'>('game');
  const codeTabs = useTabList(['game', 'runtime'] as const, kind, setKind);
  const handleDownloadGlb = async () => {
    setExportingGlb(true);
    setGlbError(null);
    setGlbStatus(null);
    try {
      const { report, ...result } = await downloadGlb();
      setSidecar(JSON.stringify(result.manifest, null, 2));
      setGlbStatus(
        `Exported ${result.filename} (${(result.byteLength / 1024).toFixed(1)} KB • ` +
          `${report.skinnedMeshCount} skinned mesh • ${report.boneCount} bones • ` +
          `${report.morphTargetNames.length} morph targets)` +
          (result.notes.length ? `\n\nNot in the file:\n${result.notes.map((note) => `• ${note}`).join('\n')}` : ''),
      );
    } catch (err) {
      setGlbError(err instanceof Error ? err.message : 'Failed to export GLB.');
    } finally {
      setExportingGlb(false);
    }
  };

  return (
    <ModalWrapper title="Export Character" testId="export-modal" onClose={onClose}>
      <div className="space-y-4">
        {/* GLB */}
        <section className="rounded border border-[#2A2638] bg-[#1A1724] p-3 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#F5F3FB]">1. GLB for games and Blender</h3>
            <span className="text-[10px] text-emerald-400">Rig, animations and pose</span>
          </div>
          <p className="text-[11px] text-[#A19CB5]">
            One file with the mesh, standard materials, skeleton, animations and your own pose or keyframes.
          </p>
          <button
            type="button"
            data-testid="download-glb-btn"
            disabled={exportingGlb || !readyForGlb}
            onClick={() => void handleDownloadGlb()}
            className="px-3 py-1.5 rounded bg-[#7C5CFF] hover:bg-[#B4A2FF] text-xs font-medium text-[#0A0910] flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {!readyForGlb ? 'Loading character…' : exportingGlb ? 'Exporting & Validating GLB...' : 'Export & Download .glb'}
          </button>

          {sidecar && glbStatus && <a className="text-xs underline" download="manifest.json"
            href={'data:application/json;charset=utf-8,'+encodeURIComponent(sidecar)}>Download matching manifest.json</a>}
          {glbStatus && (
            <div
              data-testid="glb-export-status"
              className="whitespace-pre-line rounded border border-emerald-500/30 bg-emerald-950/30 px-2.5 py-1.5 text-[11px] text-emerald-200"
            >
              {glbStatus}
            </div>
          )}
          {glbError && (
            <div className="rounded border border-red-500/40 bg-red-950/30 px-2.5 py-1.5 text-[11px] text-red-200">
              {glbError}
            </div>
          )}
        </section>

        <VrmExport ready={readyForGlb} />

        {/* Code for a game */}
        <section data-testid="export-code" className="rounded border border-[#2A2638] bg-[#1A1724] p-3 space-y-2">
          <h3 className="text-xs font-semibold text-[#F5F3FB] flex items-center gap-1.5">
            <Code2 className="w-3.5 h-3.5 text-[#7C5CFF]" /> 2. Code for your game
          </h3>
          <div role="tablist" aria-label="Kind of code" className="grid grid-cols-2 gap-1 rounded-lg border border-[var(--line)] bg-[var(--paper)] p-1">
            {([['game', 'Any three.js project'], ['runtime', 'Morphora runtime']] as const).map(([id, label]) => (
              <button key={id} type="button" {...codeTabs.tabProps(id)} data-testid={'code-' + id} onClick={() => setKind(id)}
                className="rounded-md px-2 py-1.5 text-[11px] text-[var(--muted)] hover:text-[var(--ink)] aria-selected:bg-[#7C5CFF]/25 aria-selected:text-[var(--ink)] cursor-pointer">{label}</button>
            ))}
          </div>
          <div {...codeTabs.panelProps(kind)} className="space-y-2">
            <p className="text-[11px] text-[#A19CB5]">
              {kind === 'game'
                ? 'Loads the GLB from step 1 and plays its animations. It needs only the three package. Materials are standard, so outlines and painted expressions stay in Morphora.'
                : 'Keeps the character editable, with moving hair, blinking eyes and expressions. The packages are not on npm yet: use them from this repository and copy its assets folder into your game.'}
            </p>
            <div className="max-h-56 overflow-auto"><CopyBlock id={kind} testId="export-code-text" text={kind === 'game' ? gameCodeSnippet(fileName('glb')) : spawnCodeSnippet(runtimeJson)} /></div>
          </div>
        </section>

        {/* Editable project file */}
        <section className="rounded border border-[#2A2638] bg-[#1A1724] p-3 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#F5F3FB] flex items-center gap-1.5">
              <FileCode2 className="w-3.5 h-3.5 text-[#7C5CFF]" /> 3. Project file (JSON)
            </h3>
            <span className="text-[10px] text-emerald-400">Opens again in Morphora</span>
          </div>

          <pre
            data-testid="export-json-preview"
            className="max-h-28 overflow-auto rounded border border-[#2A2638] bg-[#0A0910] p-2 font-mono text-[10px] text-[#A19CB5]"
          >
            {jsonString}
          </pre>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="copy-json-btn"
              onClick={() => void handleCopyJson()}
              className="px-2.5 py-1.5 rounded border border-[#2A2638] bg-[#0A0910] hover:border-[#7C5CFF] text-xs text-[#F5F3FB] flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied JSON' : 'Copy JSON'}
            </button>
            <button
              type="button"
              data-testid="download-json-btn"
              onClick={downloadJson}
              className="px-2.5 py-1.5 rounded border border-[#2A2638] bg-[#0A0910] hover:border-[#7C5CFF] text-xs text-[#F5F3FB] flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#7C5CFF]" /> Download .json
            </button>
          </div>
          <span role="status" aria-live="polite" data-testid="copy-json-status" className="sr-only">
            {copied ? 'Copied JSON' : ''}
          </span>
          {copyError && (
            <div
              role="alert"
              data-testid="copy-json-error"
              className="rounded border border-red-500/40 bg-red-950/30 px-2.5 py-1.5 text-[11px] text-red-200"
            >
              {copyError}
            </div>
          )}
        </section>
      </div>
    </ModalWrapper>
  );
};
