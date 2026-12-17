import { listProjects, type CastProject } from '../animeModels/projects';
import React, { useEffect, useState } from 'react';
import {
  exportCharacterConfigJson,
  importCharacterConfigJson,
  validateExportedGlb,
} from '@character-studio/character-exporter';
import {
  Check,
  Copy,
  Download,
  Edit3,
  FileCode2,
  Files,
  Lock,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { exportCurrentCharacterGlb } from '../runtime/runtimeBridge';
import { useCreatorStore } from '../store/useCreatorStore';

interface ModalWrapperProps {
  title: string;
  testId: string;
  onClose: () => void;
  children: React.ReactNode;
}

const ModalWrapper: React.FC<ModalWrapperProps> = ({ title, testId, onClose, children }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
    <div
      data-testid={testId}
      className="w-full max-w-lg rounded border border-[#30333E] bg-[#171920] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
    >
      <div className="px-4 py-2.5 border-b border-[#30333E] flex items-center justify-between bg-[#1D2029]">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#F1F1F5]">{title}</h2>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="p-1 rounded text-[#9296A5] hover:text-[#F1F1F5] hover:bg-[#30333E] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-4 overflow-y-auto flex-1">{children}</div>
    </div>
  </div>
);

export const SavedLibraryModal: React.FC<{ onClose: () => void; onOpenCast: (project: CastProject) => void }> = ({ onClose, onOpenCast }) => {
  const [projects] = useState(listProjects);
  const savedCharacters = useCreatorStore((s) => s.savedCharacters);
  const refreshSavedCharacters = useCreatorStore((s) => s.refreshSavedCharacters);
  const openSavedCharacter = useCreatorStore((s) => s.openSavedCharacter);
  const renameSavedCharacter = useCreatorStore((s) => s.renameSavedCharacter);
  const duplicateSavedCharacter = useCreatorStore((s) => s.duplicateSavedCharacter);
  const deleteSavedCharacter = useCreatorStore((s) => s.deleteSavedCharacter);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  useEffect(() => {
    void refreshSavedCharacters();
  }, [refreshSavedCharacters]);

  const commitRename = async (id: string) => {
    if (!renameText.trim()) return;
    await renameSavedCharacter(id, renameText);
    setRenamingId(null);
  };

  return (
    <ModalWrapper title="Saved Characters (Local Library)" testId="saved-library-modal" onClose={onClose}>
      {projects.map(project => (
        <button key={project.id} onClick={() => onOpenCast(project)}
          className="w-full rounded border border-[#393448] p-3 text-left mb-2 hover:border-[#B5A2F4]">
          <strong className="block">{project.title}</strong>
          <small>{project.character} · Experimental · {new Date(project.savedAt).toLocaleString()}</small>
        </button>
      ))}
      {savedCharacters.length + projects.length === 0 ? (
        <div className="py-8 text-center text-xs text-[#9296A5]">
          No saved characters yet. Use <strong>Save</strong> in the top bar to store your current
          character locally in IndexedDB.
        </div>
      ) : (
        <div className="space-y-2">
          {savedCharacters.map((rec) => (
            <div
              key={rec.id}
              data-testid={`saved-item-${rec.id}`}
              className="rounded border border-[#30333E] bg-[#1D2029] p-2.5 flex items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                {renamingId === rec.id ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={renameText}
                      onChange={(e) => setRenameText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void commitRename(rec.id);
                      }}
                      className="flex-1 bg-[#101116] border border-[#9275E8] rounded px-2 py-0.5 text-xs text-[#F1F1F5]"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => void commitRename(rec.id)}
                      className="px-2 py-0.5 text-[11px] rounded bg-[#9275E8] text-[#101116] font-medium cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <div className="text-xs font-medium text-[#F1F1F5] truncate">
                    {rec.config.name}
                  </div>
                )}
                <div className="text-[10px] text-[#9296A5] mt-0.5 font-mono">
                  {rec.config.gender} • {rec.config.body.preset} • {rec.config.body.height.toFixed(2)}m •{' '}
                  {new Date(rec.updatedAt).toLocaleString()}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-testid={`load-saved-${rec.id}`}
                  onClick={() => {
                    openSavedCharacter(rec);
                    onClose();
                  }}
                  className="px-2.5 py-1 rounded text-[11px] bg-[#9275E8] hover:bg-[#B5A2F4] text-[#101116] font-medium cursor-pointer"
                >
                  Load
                </button>
                <button
                  type="button"
                  title="Rename"
                  onClick={() => {
                    setRenamingId(rec.id);
                    setRenameText(rec.config.name);
                  }}
                  className="p-1.5 rounded text-[#9296A5] hover:text-[#F1F1F5] hover:bg-[#30333E] cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Duplicate"
                  onClick={() => void duplicateSavedCharacter(rec.id)}
                  className="p-1.5 rounded text-[#9296A5] hover:text-[#F1F1F5] hover:bg-[#30333E] cursor-pointer"
                >
                  <Files className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Delete"
                  onClick={() => void deleteSavedCharacter(rec.id)}
                  className="p-1.5 rounded text-[#9296A5] hover:text-red-400 hover:bg-[#30333E] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </ModalWrapper>
  );
};

export const ImportModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const loadNewConfig = useCreatorStore((s) => s.loadNewConfig);
  const [jsonText, setJsonText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleImportText = () => {
    try {
      const config = importCharacterConfigJson(jsonText);
      loadNewConfig(config);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid JSON configuration.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.json')) {
      setError('Only .json character configuration files are supported for import.');
      return;
    }
    const text = await file.text();
    setJsonText(text);
    setError(null);
  };

  return (
    <ModalWrapper title="Import Character JSON" testId="import-modal" onClose={onClose}>
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <label className="text-[11px] text-[#9296A5]">
            Upload a validated <code className="text-[#B5A2F4]">.json</code> configuration or paste below:
          </label>
          <label className="px-2.5 py-1 rounded border border-[#30333E] bg-[#1D2029] hover:border-[#9275E8] text-xs text-[#F1F1F5] flex items-center gap-1.5 cursor-pointer">
            <Upload className="w-3.5 h-3.5 text-[#9275E8]" /> Choose File
            <input
              data-testid="import-file-input"
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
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
          className="w-full rounded border border-[#30333E] bg-[#101116] p-2.5 font-mono text-[11px] text-[#F1F1F5] focus:outline-none focus:border-[#9275E8]"
        />

        {error && (
          <div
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
            className="px-3 py-1.5 rounded border border-[#30333E] text-xs text-[#9296A5] hover:text-[#F1F1F5] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="confirm-import-btn"
            onClick={handleImportText}
            className="px-3 py-1.5 rounded bg-[#9275E8] hover:bg-[#B5A2F4] text-xs font-medium text-[#101116] cursor-pointer"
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
  const [glbStatus, setGlbStatus] = useState<string | null>(null);
  const [glbError, setGlbError] = useState<string | null>(null);
  const [exportingGlb, setExportingGlb] = useState(false);
  const readyForGlb = useCreatorStore((s) => Boolean(s.capabilities) && !s.isLoadingCharacter);

  const jsonString = exportCharacterConfigJson(config);

  const handleCopyJson = async () => {
    await navigator.clipboard.writeText(jsonString);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadJson = () => {
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${config.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'character'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadGlb = async () => {
    setExportingGlb(true);
    setGlbError(null);
    setGlbStatus(null);
    try {
      const result = await exportCurrentCharacterGlb();
      const report = await validateExportedGlb(result.buffer);
      if (!report.valid) {
        throw new Error(`Exported GLB validation failed: ${report.errors.join(', ')}`);
      }
      const blob = new Blob([result.buffer], { type: 'model/gltf-binary' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = result.filename;
      a.click();
      URL.revokeObjectURL(url);

      setGlbStatus(
        `Exported ${result.filename} (${(result.byteLength / 1024).toFixed(1)} KB • ` +
          `${report.skinnedMeshCount} skinned mesh • ${report.boneCount} bones • ` +
          `${report.morphTargetNames.length} morph targets)`,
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
        {/* Mode 1: Character JSON */}
        <section className="rounded border border-[#30333E] bg-[#1D2029] p-3 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#F1F1F5] flex items-center gap-1.5">
              <FileCode2 className="w-3.5 h-3.5 text-[#9275E8]" /> 1. Character Configuration JSON
            </h3>
            <span className="text-[10px] text-emerald-400">Schema v1 Ready</span>
          </div>

          <pre
            data-testid="export-json-preview"
            className="max-h-40 overflow-auto rounded border border-[#30333E] bg-[#101116] p-2 font-mono text-[10px] text-[#9296A5]"
          >
            {jsonString}
          </pre>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="copy-json-btn"
              onClick={() => void handleCopyJson()}
              className="px-2.5 py-1.5 rounded border border-[#30333E] bg-[#101116] hover:border-[#9275E8] text-xs text-[#F1F1F5] flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied JSON' : 'Copy JSON'}
            </button>
            <button
              type="button"
              data-testid="download-json-btn"
              onClick={handleDownloadJson}
              className="px-2.5 py-1.5 rounded border border-[#30333E] bg-[#101116] hover:border-[#9275E8] text-xs text-[#F1F1F5] flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#9275E8]" /> Download .json
            </button>
          </div>
        </section>

        {/* Mode 2: GLB Export */}
        <section className="rounded border border-[#30333E] bg-[#1D2029] p-3 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#F1F1F5]">2. GLB Binary Asset (.glb)</h3>
            <span className="text-[10px] text-emerald-400">Clean Pose • Verified</span>
          </div>
          <p className="text-[11px] text-[#9296A5]">
            Exports assembled geometry, materials, skeleton, skin weights, and morph target values.
            Excludes editor cameras, lights, grids, and helpers.
          </p>
          <button
            type="button"
            data-testid="download-glb-btn"
            disabled={exportingGlb || !readyForGlb}
            onClick={() => void handleDownloadGlb()}
            className="px-3 py-1.5 rounded bg-[#9275E8] hover:bg-[#B5A2F4] text-xs font-medium text-[#101116] flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {!readyForGlb ? 'Loading character…' : exportingGlb ? 'Exporting & Validating GLB...' : 'Export & Download .glb'}
          </button>

          {glbStatus && (
            <div
              data-testid="glb-export-status"
              className="rounded border border-emerald-500/30 bg-emerald-950/30 px-2.5 py-1.5 text-[11px] text-emerald-200"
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

        {/* Mode 3: Generated Spawn Code (Phase 6) */}
        <section className="rounded border border-[#30333E] bg-[#1D2029]/60 p-3 space-y-1.5 opacity-65">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#9296A5] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" /> 3. Copyable Game Spawn Code
            </h3>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#101116] border border-[#30333E] text-[#9296A5]">
              Phase 6
            </span>
          </div>
          <p className="text-[11px] text-[#9296A5]">
            Runtime <code className="text-[#B5A2F4]">spawnCharacter()</code> is active in the
            Testing Playground; snippet bundling is scheduled for Phase 6.
          </p>
        </section>
      </div>
    </ModalWrapper>
  );
};
