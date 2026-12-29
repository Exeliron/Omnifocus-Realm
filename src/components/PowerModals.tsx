import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Compass,
  Flame,
  Plus,
  Search,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import type { Quest, RealmState, Region } from '../../shared/types';
import {
  deferPresetIso,
  formatShortDate,
  generateUnstickSteps,
  getBeltTimeSummary,
  getEngageCandidates,
  getNewlyAvailableDeferredQuests,
  getTodaysBeltQuests,
  isDueToday,
  isOverdue,
  DEFAULT_ENGAGE_FILTER,
} from '../lib/gtd';
import { getRegionPalette } from '../lib/colors';

/* ============================================================
   1. CMD+K COMMAND PALETTE (Jump Anywhere in 2 Keystrokes)
   ============================================================ */
interface CommandPaletteModalProps {
  state: RealmState;
  onClose: () => void;
  onSelectRegion: (reg: Region) => void;
  onOpenMorning: () => void;
  onOpenClarify: () => void;
  onOpenDoNow: () => void;
  onOpenWaiting: () => void;
  onOpenWeeklyReview: () => void;
  onOpenShutdown?: () => void;
  onOpenUpcoming?: () => void;
  onOpenSettings: () => void;
  onOpenAddArea?: () => void;
  onUndo: () => void;
  onCompleteQuest: (q: Quest) => void;
}

interface PaletteItem {
  id: string;
  group: 'Command' | 'Region' | 'Project' | 'Action';
  title: string;
  subtitle?: string;
  onSelect: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  state,
  onClose,
  onSelectRegion,
  onOpenMorning,
  onOpenClarify,
  onOpenDoNow,
  onOpenWaiting,
  onOpenWeeklyReview,
  onOpenShutdown,
  onOpenUpcoming,
  onOpenSettings,
  onOpenAddArea,
  onUndo,
  onCompleteQuest,
}) => {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const list: PaletteItem[] = [
      {
        id: 'cmd-morning',
        group: 'Command',
        title: 'Start My Day — 60-Second Morning Briefing',
        subtitle: 'Pick 3–5 Today quests & morning focus region',
        onSelect: () => {
          onClose();
          onOpenMorning();
        },
      },
      {
        id: 'cmd-clarify',
        group: 'Command',
        title: 'Clarify Inbox & Open Loops',
        subtitle: 'Binary GTD Clarify + 2-Minute Quick Strike',
        onSelect: () => {
          onClose();
          onOpenClarify();
        },
      },
      {
        id: 'cmd-donow',
        group: 'Command',
        title: 'Do Now — Pick Best Next Action',
        subtitle: '4-criteria GTD Engage ranked list',
        onSelect: () => {
          onClose();
          onOpenDoNow();
        },
      },
      {
        id: 'cmd-waiting',
        group: 'Command',
        title: 'Waiting For & Agendas',
        subtitle: 'Follow up on delegated loops & discussion points',
        onSelect: () => {
          onClose();
          onOpenWaiting();
        },
      },
      {
        id: 'cmd-review',
        group: 'Command',
        title: 'Weekly Review — Walk the Realm',
        subtitle: '3-phase GTD review with Mind Sweep triggers',
        onSelect: () => {
          onClose();
          onOpenWeeklyReview();
        },
      },
      ...(onOpenUpcoming
        ? [
            {
              id: 'cmd-upcoming',
              group: 'Command' as const,
              title: '7-Day Upcoming Horizon (Forecast)',
              subtitle: 'See upcoming due dates & deferred tasks unlocking soon',
              onSelect: () => {
                onClose();
                onOpenUpcoming();
              },
            },
          ]
        : []),
      ...(onOpenShutdown
        ? [
            {
              id: 'cmd-shutdown',
              group: 'Command' as const,
              title: 'End Day — Evening Shutdown Ritual',
              subtitle: 'Triage unfinished Today quests, log win & close the day',
              onSelect: () => {
                onClose();
                onOpenShutdown();
              },
            },
          ]
        : []),
      ...(state.canUndo
        ? [
            {
              id: 'cmd-undo',
              group: 'Command' as const,
              title: `Undo: ${state.lastUndoLabel ?? 'Last action'}`,
              subtitle: 'Shortcut: Cmd+Z',
              onSelect: () => {
                onClose();
                onUndo();
              },
            },
          ]
        : []),
      ...(onOpenAddArea
        ? [
            {
              id: 'cmd-add-area',
              group: 'Command' as const,
              title: 'Add New Area on Map (Reveal Hidden Placeholder)',
              subtitle: `${Math.max(0, 5 - state.regions.filter((r) => r.theme === 'custom').length)} of 5 hidden Tolkien spots available`,
              onSelect: () => {
                onClose();
                onOpenAddArea();
              },
            },
          ]
        : []),
      {
        id: 'cmd-settings',
        group: 'Command',
        title: 'OmniFocus Bridge & Settings',
        subtitle: 'Folder mapping, map style & .omnijs plug-in',
        onSelect: () => {
          onClose();
          onOpenSettings();
        },
      },
    ];

    for (const reg of state.regions) {
      list.push({
        id: `reg-${reg.id}`,
        group: 'Region',
        title: reg.name,
        subtitle: 'Open all projects & quick next actions',
        onSelect: () => {
          onClose();
          onSelectRegion(reg);
        },
      });
    }

    for (const lm of state.landmarks.filter((l) => l.status === 'active')) {
      const reg = state.regions.find((r) => r.id === lm.regionId);
      list.push({
        id: `lm-${lm.id}`,
        group: 'Project',
        title: lm.name,
        subtitle: reg ? `${reg.name} · ${lm.kind}` : lm.kind,
        onSelect: () => {
          onClose();
          if (reg) onSelectRegion(reg);
        },
      });
    }

    for (const quest of state.quests.filter((x) => x.status === 'active')) {
      const reg = state.regions.find((r) => r.id === quest.regionId);
      list.push({
        id: `q-${quest.id}`,
        group: 'Action',
        title: quest.title,
        subtitle: `${reg?.name ?? 'Inbox'}${quest.estimatedMinutes ? ` · ${quest.estimatedMinutes}m` : ''} (Enter to open, Shift+Enter to complete)`,
        onSelect: () => {
          onClose();
          if (reg) onSelectRegion(reg);
          else onOpenClarify();
        },
      });
    }

    if (!q) return list.slice(0, 14);
    return list
      .filter(
        (it) =>
          it.title.toLowerCase().includes(q) ||
          (it.subtitle?.toLowerCase().includes(q) ?? false) ||
          it.group.toLowerCase().includes(q),
      )
      .slice(0, 14);
  }, [query, state]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && items[activeIdx]) {
      e.preventDefault();
      const chosen = items[activeIdx];
      if (e.shiftKey && chosen.id.startsWith('q-')) {
        const qId = chosen.id.slice(2);
        const quest = state.quests.find((x) => x.id === qId);
        if (quest) {
          onCompleteQuest(quest);
          onClose();
          return;
        }
      }
      chosen.onSelect();
    }
  };

  return (
    <div className="modal-backdrop" style={{ alignItems: 'flex-start', paddingTop: '11vh' }} onClick={onClose}>
      <div
        className="parchment-panel narrow"
        style={{ maxWidth: 580, maxHeight: '68vh' }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '12px 16px',
            borderBottom: '1px solid #cfc4ae',
            background: '#ffffff',
          }}
        >
          <Search size={17} color="#70665a" />
          <input
            autoFocus
            dir="auto"
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              fontSize: 15,
              fontFamily: 'inherit',
              background: 'transparent',
            }}
            placeholder="Jump to Region, Project, Task, or GTD Command…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd style={{ fontSize: 11, color: '#70665a', border: '1px solid #cfc4ae', borderRadius: 4, padding: '1px 5px' }}>
            Esc
          </kbd>
        </div>

        <div className="panel-body" style={{ padding: '6px 8px', background: '#faf8f3' }}>
          {items.length === 0 ? (
            <div style={{ padding: 20, textAlign: 'center', color: '#70665a', fontSize: 13.5 }}>
              No matches for &ldquo;{query}&rdquo;
            </div>
          ) : (
            items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={item.onSelect}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '8px 10px',
                  borderRadius: 6,
                  border: 'none',
                  textAlign: 'left',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  background: idx === activeIdx ? '#ece4d3' : 'transparent',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 13.5, color: '#1e1b18' }} dir="auto">
                    {item.title}
                  </div>
                  {item.subtitle && (
                    <div style={{ fontSize: 11.5, color: '#70665a' }}>{item.subtitle}</div>
                  )}
                </div>
                <span className="tag-badge" style={{ flexShrink: 0, fontSize: 10.5 }}>
                  {item.group}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================
   2. "START MY DAY" 60-SECOND MORNING BRIEFING RITUAL
   ============================================================ */
interface MorningBriefingModalProps {
  state: RealmState;
  onClose: () => void;
  onToggleFlag: (q: Quest) => Promise<void>;
  onDefer: (q: Quest, iso: string) => Promise<void>;
  onMoveTraveler: (regionId: string) => Promise<void>;
  onOpenClarify: () => void;
}

export const MorningBriefingModal: React.FC<MorningBriefingModalProps> = ({
  state,
  onClose,
  onToggleFlag,
  onDefer,
  onMoveTraveler,
  onOpenClarify,
}) => {
  const belt = getTodaysBeltQuests(state);
  const timeSummary = getBeltTimeSummary(belt, state.settings.dailyMinutesBudget ?? 180);
  const newlyUnlocked = getNewlyAvailableDeferredQuests(state);
  const candidates = getEngageCandidates(state, DEFAULT_ENGAGE_FILTER);
  const urgent = candidates.filter((q) => isOverdue(q) || isDueToday(q));
  const suggestions = candidates
    .filter((q) => !q.flagged && !isOverdue(q) && !isDueToday(q))
    .slice(0, 6);
  const inboxCount = state.quests.filter(
    (q) => q.status === 'active' && q.landmarkId === null && q.regionId === null,
  ).length;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="parchment-panel narrow" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sun size={18} color="#ea580c" />
              <h2 style={{ margin: 0, fontSize: 19 }}>Start My Day — 60-Second Briefing</h2>
            </div>
            <div style={{ fontSize: 12.5, color: '#61574c', marginTop: 2 }}>
              Pick 3–5 realistic quests for Today&apos;s Belt and choose your morning focus realm.
            </div>
          </div>
          <button className="btn-ghost" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div
          className="panel-body"
          style={{ display: 'flex', flexDirection: 'column', gap: 16, background: '#faf8f3' }}
        >
          {/* Step 1: Choose Morning Focus Region */}
          <section className="of-section">
            <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#70665a', marginBottom: 8 }}>
              1. Where is your morning focus?
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {state.regions.map((r) => {
                const rp = getRegionPalette(r);
                const active = state.travelerRegionId === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    className={`lens-chip ${active ? 'active' : ''}`}
                    style={
                      active
                        ? { background: rp.tint, borderColor: rp.accent, color: '#ffffff' }
                        : { borderColor: `${rp.tint}66`, color: rp.accent, background: rp.soft }
                    }
                    onClick={() => onMoveTraveler(r.id)}
                  >
                    <Compass size={11} style={{ marginRight: 4 }} />
                    {r.name}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Step 2: Urgent / Due Today Check */}
          {urgent.length > 0 && (
            <section className="of-section">
              <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#dc2626', marginBottom: 6 }}>
                2. Due Today &amp; Overdue ({urgent.length}) — Pin or Snooze?
              </div>
              <div className="of-list">
                {urgent.map((q) => {
                  const reg = state.regions.find((r) => r.id === q.regionId);
                  return (
                    <div key={q.id} className="of-row">
                      <div className="of-row-main">
                        <div className="of-row-title-line">
                          <span className="of-row-title" dir="auto">{q.title}</span>
                          {reg && <span className="of-meta-inline">{reg.name}</span>}
                          <span className="of-date-chip">{formatShortDate(q.dueDate)}</span>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          className={`btn-parchment`}
                          style={{
                            padding: '3px 8px',
                            fontSize: 11.5,
                            background: q.flagged ? '#d93829' : undefined,
                            color: q.flagged ? '#ffffff' : undefined,
                          }}
                          onClick={() => onToggleFlag(q)}
                        >
                          <Flame size={11} /> {q.flagged ? 'Pinned' : 'Today'}
                        </button>
                        <button
                          className="btn-ghost"
                          style={{ fontSize: 11.5, padding: '3px 7px' }}
                          onClick={() => onDefer(q, deferPresetIso(1))}
                        >
                          <Clock size={11} /> Tomorrow
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Newly Unlocked Deferred Items (Three-Date GTD Safety Net) */}
          {newlyUnlocked.length > 0 && (
            <section className="of-section quick-actions" style={{ padding: '10px 12px' }}>
              <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#0d9488', marginBottom: 6 }}>
                Newly Unlocked Today ({newlyUnlocked.length})
              </div>
              <div className="of-list">
                {newlyUnlocked.map((q) => (
                  <div key={q.id} className="of-row">
                    <div className="of-row-main">
                      <span className="of-row-title" dir="auto">{q.title}</span>
                    </div>
                    <button
                      className="btn-parchment"
                      style={{ padding: '3px 8px', fontSize: 11.5 }}
                      onClick={() => onToggleFlag(q)}
                    >
                      <Plus size={11} /> {q.flagged ? 'Pinned' : 'Pin Today'}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Step 3: Curate Today's Belt (3–5 max + 3h budget!) */}
          <section className="of-section">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#70665a' }}>
                3. Today&apos;s Belt ({belt.length}/{state.settings.dailyBeltMax} · {timeSummary.label} / {timeSummary.budgetLabel})
              </span>
              {inboxCount > 0 && (
                <button
                  className="btn-ghost"
                  style={{ fontSize: 12, color: '#d93829' }}
                  onClick={() => {
                    onClose();
                    onOpenClarify();
                  }}
                >
                  <Sparkles size={12} /> {inboxCount} in Inbox
                </button>
              )}
            </div>

            <div className="of-list">
              {suggestions.map((q) => {
                const reg = state.regions.find((r) => r.id === q.regionId);
                return (
                  <div key={q.id} className="of-row">
                    <div className="of-row-main">
                      <div className="of-row-title-line">
                        <span className="of-row-title" dir="auto">{q.title}</span>
                        <span className="of-meta-inline">
                          {reg?.name}
                          {q.estimatedMinutes ? ` · ${q.estimatedMinutes}m` : ''}
                        </span>
                      </div>
                    </div>
                    <button
                      className="btn-parchment"
                      style={{ padding: '3px 8px', fontSize: 11.5 }}
                      onClick={() => onToggleFlag(q)}
                    >
                      <Plus size={11} /> Add to Today
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button className="btn-wax" onClick={onClose}>
              <Check size={14} /> Begin Focused Day
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================
   3. "UNSTICK THIS LOOP" — MICRO-STEP SPLITTER MODAL
   ============================================================ */
interface UnstickModalProps {
  quest: Quest;
  onClose: () => void;
  onConfirm: (steps: string[], newProjectName?: string) => Promise<void>;
}

export const UnstickModal: React.FC<UnstickModalProps> = ({ quest, onClose, onConfirm }) => {
  const [steps, setSteps] = useState<string[]>(() => generateUnstickSteps(quest.title));
  const [projectName, setProjectName] = useState(quest.title);
  const [saving, setSaving] = useState(false);

  const updateStep = (idx: number, val: string) => {
    setSteps((prev) => prev.map((s, i) => (i === idx ? val : s)));
  };

  const removeStep = (idx: number) => {
    setSteps((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = steps.map((s) => s.trim()).filter(Boolean);
    if (cleaned.length === 0 || saving) return;
    setSaving(true);
    try {
      await onConfirm(cleaned, quest.landmarkId ? undefined : projectName.trim());
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="parchment-panel narrow" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Wand2 size={17} color="#7c3aed" />
              <h2 style={{ margin: 0, fontSize: 18.5 }}>Unstick This Loop</h2>
            </div>
            <div style={{ fontSize: 12.5, color: '#61574c', marginTop: 2 }}>
              Break an intimidating or stale loop into tiny, frictionless 5-minute physical steps.
            </div>
          </div>
          <button className="btn-ghost" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <form className="panel-body" onSubmit={handleApply} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ padding: '9px 12px', borderRadius: 6, background: '#f3ede0', fontSize: 13.5 }}>
            <span style={{ color: '#70665a' }}>Stuck loop:</span>{' '}
            <strong dir="auto">{quest.title}</strong>
          </div>

          {!quest.landmarkId && (
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                Promote into Sequential Project
              </label>
              <input
                className="ink-input"
                dir="auto"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
              />
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#474038' }}>
              Sequential Micro-Steps (Step 1 is your only visible Next Action):
            </div>
            {steps.map((s, idx) => (
              <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    background: idx === 0 ? '#7c3aed' : '#d4c7b0',
                    color: '#ffffff',
                    fontSize: 11,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {idx + 1}
                </span>
                <input
                  className="ink-input"
                  dir="auto"
                  value={s}
                  onChange={(e) => updateStep(idx, e.target.value)}
                />
                {steps.length > 1 && (
                  <button
                    type="button"
                    className="of-icon-btn danger"
                    onClick={() => removeStep(idx)}
                    title="Remove step"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              className="btn-ghost"
              style={{ alignSelf: 'flex-start', fontSize: 12.5 }}
              onClick={() => setSteps((prev) => [...prev, ''])}
            >
              <Plus size={13} /> Add another step
            </button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 8, borderTop: '1px solid #cfc4ae' }}>
            <button type="button" className="btn-parchment" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-wax" disabled={saving}>
              <Wand2 size={14} /> Split into Micro-Steps
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export { Undo2, Users };
