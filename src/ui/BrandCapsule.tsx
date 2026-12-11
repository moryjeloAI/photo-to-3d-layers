import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Copy, Download, FolderOpen, Pencil, Trash2 } from 'lucide-react';
import { useStudioStore } from '../state/store';
import { exportLxsProject } from '../export/lxs';
import { deleteProjectFromDb, saveProjectToDb } from '../persist/db';

export function BrandCapsule() {
  const project = useStudioStore((s) => s.project);
  const saveState = useStudioStore((s) => s.saveState);
  const updateProjectMeta = useStudioStore((s) => s.updateProjectMeta);
  const setProjectsOpen = useStudioStore((s) => s.setProjectsOpen);
  const closeProjectToEmpty = useStudioStore((s) => s.closeProjectToEmpty);
  const loadProject = useStudioStore((s) => s.loadProject);
  const addToast = useStudioStore((s) => s.addToast);

  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, []);

  const commitRename = () => {
    if (project && draftName.trim()) {
      updateProjectMeta({ name: draftName.trim() });
    }
    setRenaming(false);
  };

  return (
    <div ref={menuRef} className="relative z-30 min-w-0">
      <div className="glass flex h-[40px] sm:h-[46px] items-center gap-2 sm:gap-3 rounded-full px-2.5 sm:px-4">
        {/* Three overlapping rounded-square outlines mark */}
        <svg width="24" height="20" viewBox="0 0 24 20" fill="none" className="shrink-0" aria-hidden="true">
          <rect
            x="2"
            y="6"
            width="11"
            height="11"
            rx="3"
            stroke="#B9BCC6"
            strokeWidth="1.5"
            opacity="0.85"
          />
          <rect
            x="6.5"
            y="4"
            width="11"
            height="11"
            rx="3"
            stroke="#7CB6FF"
            strokeWidth="1.5"
          />
          <rect
            x="11"
            y="2"
            width="11"
            height="11"
            rx="3"
            stroke="#FF8A7A"
            strokeWidth="1.5"
          />
        </svg>

        <span className="font-serif-brand hidden text-[21px] leading-none italic whitespace-nowrap text-[var(--text)] sm:inline">
          Layer Explode
        </span>

        {project && (
          <>
            <span className="hidden h-4 w-[1px] bg-[var(--stroke-2)] sm:inline-block" aria-hidden="true" />

            <span
              title={saveState === 'saved' ? 'Saved to IndexedDB' : 'Saving…'}
              className="h-2 w-2 shrink-0 rounded-full transition-colors"
              style={{
                backgroundColor: saveState === 'saved' ? 'var(--ok)' : 'var(--warn)',
                boxShadow:
                  saveState === 'saved'
                    ? '0 0 8px var(--ok)'
                    : '0 0 8px var(--warn)',
              }}
            />

            {renaming ? (
              <input
                autoFocus
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename();
                  if (e.key === 'Escape') setRenaming(false);
                }}
                className="w-32 sm:w-44 rounded-md bg-[var(--glass-in)] px-2 py-0.5 text-[13px] font-medium text-[var(--text)] outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                className="flex max-w-[115px] sm:max-w-[230px] items-center gap-1 sm:gap-1.5 rounded-full py-1 text-[12.5px] sm:text-[13px] font-medium text-[var(--text)] hover:text-[var(--accent)] transition-colors"
              >
                <span className="truncate">{project.name}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-65" />
              </button>
            )}
          </>
        )}
      </div>

      {/* Project dropdown menu */}
      {menuOpen && project && (
        <div className="glass absolute top-[54px] left-0 z-50 w-52 rounded-[18px] p-1.5 shadow-2xl">
          <button
            type="button"
            onClick={() => {
              setDraftName(project.name);
              setRenaming(true);
              setMenuOpen(false);
            }}
            className="flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[12.5px] text-[var(--text)] hover:bg-[var(--glass-2)]"
          >
            <Pencil className="h-3.5 w-3.5 opacity-75" />
            <span>Rename</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              const dup = {
                ...project,
                id: `proj-${Date.now()}`,
                name: `${project.name} Copy`,
                isSample: false,
                updatedAt: Date.now(),
              };
              await saveProjectToDb(dup);
              loadProject(dup);
              setMenuOpen(false);
              addToast({ kind: 'ok', message: `Duplicated "${project.name}"` });
            }}
            className="flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[12.5px] text-[var(--text)] hover:bg-[var(--glass-2)]"
          >
            <Copy className="h-3.5 w-3.5 opacity-75" />
            <span>Duplicate</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setProjectsOpen(true);
              setMenuOpen(false);
            }}
            className="flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[12.5px] text-[var(--text)] hover:bg-[var(--glass-2)]"
          >
            <FolderOpen className="h-3.5 w-3.5 opacity-75" />
            <span>Open Projects…</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              setMenuOpen(false);
              await exportLxsProject(project);
              addToast({ kind: 'ok', message: 'Exported .lxs project archive' });
            }}
            className="flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[12.5px] text-[var(--text)] hover:bg-[var(--glass-2)]"
          >
            <Download className="h-3.5 w-3.5 opacity-75" />
            <span>Export .lxs project</span>
          </button>
          <div className="my-1 h-[1px] bg-[var(--stroke)]" />
          <button
            type="button"
            onClick={async () => {
              const deleted = project;
              setMenuOpen(false);
              await deleteProjectFromDb(deleted.id);
              closeProjectToEmpty();
              addToast({
                kind: 'info',
                message: `Deleted "${deleted.name}"`,
                actionLabel: 'Undo',
                onAction: async () => {
                  await saveProjectToDb(deleted);
                  loadProject(deleted);
                },
              });
            }}
            className="flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[12.5px] text-[var(--err)] hover:bg-[var(--glass-2)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete</span>
          </button>
        </div>
      )}
    </div>
  );
}
