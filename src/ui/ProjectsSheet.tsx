import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Download, MoreHorizontal, Plus, Search, Trash2, X } from 'lucide-react';
import { useStudioStore } from '../state/store';
import {
  deleteProjectFromDb,
  listProjectsFromDb,
  loadProjectFromDb,
  saveProjectToDb,
  type ProjectSummary,
} from '../persist/db';
import { buildLastLetterWideSample } from '../samples/lastLetterWide';
import { buildDesertCamperSample } from '../samples/desertCamper';
import { buildNightCanyon360Sample } from '../samples/nightCanyon360';
import { exportLxsProject } from '../export/lxs';
import { formatRelativeDate } from '../utils/frostMath';

export function ProjectsSheet({ onTriggerFilePicker }: { onTriggerFilePicker: () => void }) {
  const open = useStudioStore((s) => s.projectsOpen);
  const setOpen = useStudioStore((s) => s.setProjectsOpen);
  const loadProject = useStudioStore((s) => s.loadProject);
  const addToast = useStudioStore((s) => s.addToast);

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'name' | 'layers'>('recent');
  const [menuId, setMenuId] = useState<string | null>(null);

  const refresh = async () => {
    const list = await listProjectsFromDb();
    setProjects(list);
  };

  useEffect(() => {
    if (open) {
      void refresh();
    }
  }, [open]);

  const filtered = projects
    .filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'layers') return b.layerCount - a.layerCount;
      return b.updatedAt - a.updatedAt;
    });

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/45 backdrop-blur-sm"
          />

          <motion.aside
            initial={{ x: -540, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -540, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            className="glass relative z-10 m-4 flex w-full max-w-[520px] flex-col overflow-hidden rounded-[26px]"
          >
            <div className="flex items-center justify-between border-b border-[var(--stroke)] px-5 py-4">
              <div>
                <h2 className="text-[17px] font-semibold text-[var(--text)]">Projects</h2>
                <p className="text-[12px] text-[var(--text-3)]">
                  Saved locally in IndexedDB · drag .lxs anywhere to import
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onTriggerFilePicker();
                  }}
                  style={{ background: 'var(--primary-bg)', color: 'var(--primary-fg)' }}
                  className="flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[12px] font-semibold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>New</span>
                </button>
                <button
                  type="button"
                  aria-label="Close projects"
                  onClick={() => setOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-2)] hover:bg-[var(--glass-2)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Search & Sort */}
            <div className="flex items-center gap-2 px-5 pt-3 pb-2">
              <div className="flex flex-1 items-center gap-2 rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] px-3 py-1.5">
                <Search className="h-3.5 w-3.5 text-[var(--text-3)]" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search projects…"
                  className="w-full bg-transparent text-[12.5px] text-[var(--text)] outline-none"
                />
              </div>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] px-2.5 py-1.5 text-[12px] text-[var(--text)] outline-none"
              >
                <option value="recent" className="bg-[#16171c]">Recent</option>
                <option value="name" className="bg-[#16171c]">Name</option>
                <option value="layers" className="bg-[#16171c]">Layers</option>
              </select>
            </div>

            {/* Projects Grid */}
            <div className="slab-scroll flex-1 space-y-5 overflow-y-auto px-5 py-3">
              {filtered.length > 0 && (
                <div className="grid grid-cols-2 gap-3">
                  {filtered.map((p) => (
                    <div
                      key={p.id}
                      onClick={async () => {
                        const full = await loadProjectFromDb(p.id);
                        if (full) loadProject(full);
                      }}
                      className="glass-inner frost-interactive group relative cursor-pointer rounded-[18px] p-2.5"
                    >
                      <div className="relative h-28 overflow-hidden rounded-[12px] bg-black/30">
                        <img
                          src={p.thumbnailDataUrl}
                          alt={p.name}
                          className="h-full w-full object-cover"
                        />
                        <div className="absolute top-2 left-2 flex gap-1">
                          {p.projection === 'equirectangular' && (
                            <span className="rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
                              360°
                            </span>
                          )}
                          {p.variantCount > 0 && (
                            <span className="rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
                              {p.variantCount} var
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setMenuId(menuId === p.id ? null : p.id);
                          }}
                          className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white opacity-0 transition-opacity group-hover:opacity-100"
                        >
                          <MoreHorizontal className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="mt-2 px-0.5">
                        <div className="truncate text-[13px] font-semibold text-[var(--text)]">
                          {p.name}
                        </div>
                        <div className="font-mono-num mt-0.5 flex items-center justify-between text-[11px] text-[var(--text-3)]">
                          <span>{p.layerCount} layers</span>
                          <span>{formatRelativeDate(p.updatedAt)}</span>
                        </div>
                      </div>

                      {menuId === p.id && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="glass absolute top-11 right-2 z-30 w-40 rounded-[14px] p-1 shadow-xl"
                        >
                          <button
                            type="button"
                            onClick={async () => {
                              const full = await loadProjectFromDb(p.id);
                              if (full) {
                                await exportLxsProject(full);
                                addToast({ kind: 'ok', message: 'Exported .lxs project' });
                              }
                              setMenuId(null);
                            }}
                            className="flex w-full items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--glass-2)]"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>Export .lxs</span>
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const deleted = await loadProjectFromDb(p.id);
                              await deleteProjectFromDb(p.id);
                              await refresh();
                              setMenuId(null);
                              if (deleted) {
                                addToast({
                                  kind: 'info',
                                  message: `Deleted "${deleted.name}"`,
                                  actionLabel: 'Undo',
                                  onAction: async () => {
                                    await saveProjectToDb(deleted);
                                    await refresh();
                                  },
                                });
                              }
                            }}
                            className="flex w-full items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-left text-[12px] text-[var(--err)] hover:bg-[var(--glass-2)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Built-in Offline Samples */}
              <div className="border-t border-[var(--stroke)] pt-4">
                <h3 className="mb-2.5 text-[12px] font-medium text-[var(--text-3)]">
                  Built-in samples (offline ready)
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => loadProject(buildLastLetterWideSample())}
                    className="glass-inner frost-interactive rounded-[16px] p-2.5 text-left"
                  >
                    <div className="h-16 w-full rounded-[10px] bg-gradient-to-br from-[#1D2948] via-[#7B5BA6] to-[#E490A4]" />
                    <div className="mt-2 truncate text-[12.5px] font-semibold">The Last Letter</div>
                    <div className="font-mono-num text-[11px] text-[var(--text-3)]">
                      16:9 · 5 layers
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => loadProject(buildDesertCamperSample())}
                    className="glass-inner frost-interactive rounded-[16px] p-2.5 text-left"
                  >
                    <div className="h-16 w-full rounded-[10px] bg-gradient-to-br from-[#2A2246] via-[#C86D51] to-[#FCE39C]" />
                    <div className="mt-2 truncate text-[12.5px] font-semibold">Desert Camper</div>
                    <div className="font-mono-num text-[11px] text-[var(--text-3)]">
                      3:2 · 6 layers
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => loadProject(buildNightCanyon360Sample())}
                    className="glass-inner frost-interactive rounded-[16px] p-2.5 text-left"
                  >
                    <div className="h-16 w-full rounded-[10px] bg-gradient-to-br from-[#070B19] via-[#27294F] to-[#CC5833]" />
                    <div className="mt-2 truncate text-[12.5px] font-semibold">Night Canyon 360°</div>
                    <div className="font-mono-num text-[11px] text-[var(--text-3)]">
                      2:1 · 4 spheres
                    </div>
                  </button>
                </div>
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
