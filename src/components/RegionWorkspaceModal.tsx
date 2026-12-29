import React, { useEffect, useMemo, useState } from 'react';
import {
  Anchor,
  ArrowRight,
  Calendar,
  Check,
  Clock,
  Compass,
  ExternalLink,
  Flame,
  GripVertical,
  Hourglass,
  Plus,
  Repeat,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  EnergyLevel,
  EngageFilter,
  Landmark,
  ProjectKind,
  Quest,
  RealmState,
  Region,
} from '../../shared/types';
import {
  deferPresetIso,
  formatShortDate,
  getAgendaTags,
  getFirstAvailableQuestId,
  getLandmarkQuests,
  getLocalTodayDateStr,
  getRegionSingleActions,
  isDeferredFuture,
  isEngageFilterActive,
  isOverdue,
  matchesEngageFilter,
  omniFocusProjectLink,
  omniFocusTaskLink,
} from '../lib/gtd';
import { getRegionPalette, getTagColorClass } from '../lib/colors';

interface RegionWorkspaceModalProps {
  region: Region;
  state: RealmState;
  engageFilter: EngageFilter;
  justEmptiedLandmarkId: string | null;
  onClearFilter: () => void;
  onClose: () => void;
  onMoveTraveler: (regionId: string) => void;
  onMarkReviewed: (region: Region) => Promise<void>;
  onCreateLandmark: (input: {
    regionId: string;
    name: string;
    outcome?: string;
    note?: string;
    kind: ProjectKind;
    status: 'active' | 'someday';
  }) => Promise<void>;
  onUpdateLandmark: (landmarkId: string, patch: Partial<Landmark>) => Promise<void>;
  onAddQuest: (input: {
    landmarkId?: string | null;
    regionId?: string | null;
    title: string;
    flagged?: boolean;
    waiting?: boolean;
    estimatedMinutes?: number | null;
    energy?: EnergyLevel | null;
    tags?: string[];
  }) => Promise<void>;
  onCompleteQuest: (quest: Quest) => Promise<void>;
  onDropQuest: (quest: Quest) => Promise<void>;
  onDeferQuest: (quest: Quest, iso: string) => Promise<void>;
  onUpdateQuest: (questId: string, patch: Record<string, unknown>) => Promise<void>;
  onReorderQuest: (input: {
    questId: string;
    targetRegionId: string | null;
    targetLandmarkId: string | null;
    targetIndex: number;
  }) => Promise<void>;
  onChainQuestAfter: (questId: string, afterQuestId: string) => Promise<void>;
  onOpenUnstick: (quest: Quest) => void;
  onDeleteRegion?: (regionId: string) => Promise<void>;
}

const BASE_EDIT_TAGS = ['@Home', '@Computer', '@Phone', '@Errands'];

export const RegionWorkspaceModal: React.FC<RegionWorkspaceModalProps> = ({
  region,
  state,
  engageFilter,
  justEmptiedLandmarkId,
  onClearFilter,
  onClose,
  onMoveTraveler,
  onMarkReviewed,
  onCreateLandmark,
  onUpdateLandmark,
  onAddQuest,
  onCompleteQuest,
  onDropQuest,
  onDeferQuest,
  onUpdateQuest,
  onReorderQuest,
  onChainQuestAfter,
  onOpenUnstick,
  onDeleteRegion,
}) => {
  const EDIT_TAGS = [...BASE_EDIT_TAGS, ...getAgendaTags(state)];
  const activeProjects = state.landmarks.filter(
    (l) => l.regionId === region.id && l.status === 'active',
  );
  const somedayProjects = state.landmarks.filter(
    (l) => l.regionId === region.id && l.status === 'someday',
  );
  const singleActions = getRegionSingleActions(region.id, state.quests).filter(
    (q) => q.status === 'active',
  );
  const filterActive = isEngageFilterActive(engageFilter);
  const visibleSingleActions = filterActive
    ? singleActions.filter((q) => matchesEngageFilter(q, engageFilter))
    : singleActions;

  const isTravelerHere = state.travelerRegionId === region.id;
  const palette = getRegionPalette(region);

  const [singleTitle, setSingleTitle] = useState('');
  const [showNewProject, setShowNewProject] = useState(false);
  const [projName, setProjName] = useState('');
  const [projOutcome, setProjOutcome] = useState('');
  const [projKind, setProjKind] = useState<ProjectKind>('sequential');
  const [draftTitles, setDraftTitles] = useState<Record<string, string>>({});

  // Inline row editor state (click any task title to expand lightweight editor!)
  const [editingQuestId, setEditingQuestId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editMinutes, setEditMinutes] = useState<number | null>(null);
  const [editEnergy, setEditEnergy] = useState<EnergyLevel | null>(null);
  const [editDue, setEditDue] = useState('');
  const [editWaitingFor, setEditWaitingFor] = useState('');
  const [editTags, setEditTags] = useState<string[]>([]);
  const [editLandmarkId, setEditLandmarkId] = useState<string>('');

  // Drag-and-drop state
  const [dragQuestId, setDragQuestId] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [dragOverMode, setDragOverMode] = useState<'before' | 'chain'>('before');

  // Things-3 tactile checkmark micro-animation & keyboard focus navigation
  const [completingIds, setCompletingIds] = useState<Set<string>>(new Set());
  const [focusedQuestId, setFocusedQuestId] = useState<string | null>(null);

  const flatVisibleActiveQuests = useMemo<Quest[]>(() => {
    const list: Quest[] = [...visibleSingleActions];
    for (const lm of activeProjects) {
      const activeTasks = getLandmarkQuests(lm.id, state.quests).filter((q) => q.status === 'active');
      const visible = filterActive
        ? activeTasks.filter((q) => matchesEngageFilter(q, engageFilter))
        : activeTasks;
      list.push(...visible);
    }
    return list;
  }, [visibleSingleActions, activeProjects, state.quests, filterActive, engageFilter]);

  const triggerTactileComplete = (q: Quest) => {
    if (completingIds.has(q.id)) return;
    setCompletingIds((prev) => new Set(prev).add(q.id));
    window.setTimeout(() => {
      onCompleteQuest(q);
      setCompletingIds((prev) => {
        const next = new Set(prev);
        next.delete(q.id);
        return next;
      });
    }, 180);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (flatVisibleActiveQuests.length === 0) return;

      const idx = focusedQuestId
        ? flatVisibleActiveQuests.findIndex((q) => q.id === focusedQuestId)
        : -1;

      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        const nextIdx = idx < flatVisibleActiveQuests.length - 1 ? idx + 1 : 0;
        setFocusedQuestId(flatVisibleActiveQuests[nextIdx].id);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        const prevIdx = idx > 0 ? idx - 1 : flatVisibleActiveQuests.length - 1;
        setFocusedQuestId(flatVisibleActiveQuests[prevIdx].id);
      } else if (idx >= 0) {
        const target = flatVisibleActiveQuests[idx];
        if (e.key === ' ') {
          e.preventDefault();
          triggerTactileComplete(target);
        } else if (e.key.toLowerCase() === 'e') {
          e.preventDefault();
          openEditor(target);
        } else if (e.key.toLowerCase() === 'f') {
          e.preventDefault();
          onUpdateQuest(target.id, { flagged: !target.flagged });
        } else if (e.key.toLowerCase() === 'd') {
          e.preventDefault();
          onDeferQuest(target, deferPresetIso(1));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [flatVisibleActiveQuests, focusedQuestId, completingIds]);

  const openEditor = (q: Quest) => {
    if (editingQuestId === q.id) {
      setEditingQuestId(null);
      return;
    }
    setEditingQuestId(q.id);
    setEditTitle(q.title);
    setEditNote(q.note ?? '');
    setEditMinutes(q.estimatedMinutes ?? null);
    setEditEnergy(q.energy ?? null);
    setEditDue(q.dueDate ? getLocalTodayDateStr(new Date(q.dueDate)) : '');
    setEditWaitingFor(q.waitingFor ?? '');
    setEditTags(q.tags);
    setEditLandmarkId(q.landmarkId ?? '__single__');
  };

  const saveEditor = async (q: Quest) => {
    if (!editTitle.trim()) return;
    const syncedTags = editTags.filter((t) => {
      const l = t.toLowerCase();
      return l !== 'low energy' && l !== 'deep focus' && l !== 'high energy';
    });
    if (editEnergy === 'low') syncedTags.push('Low Energy');
    else if (editEnergy === 'high') syncedTags.push('Deep Focus');

    await onUpdateQuest(q.id, {
      title: editTitle.trim(),
      note: editNote.trim(),
      estimatedMinutes: editMinutes,
      energy: editEnergy,
      dueDate: editDue ? new Date(`${editDue}T17:00:00`).toISOString() : null,
      waitingFor: editWaitingFor.trim() || undefined,
      tags: Array.from(new Set(syncedTags)),
      landmarkId: editLandmarkId === '__single__' ? null : editLandmarkId,
      regionId: region.id,
    });
    setEditingQuestId(null);
  };

  const handleAddSingleAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!singleTitle.trim()) return;
    await onAddQuest({
      landmarkId: null,
      regionId: region.id,
      title: singleTitle.trim(),
    });
    setSingleTitle('');
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim()) return;
    await onCreateLandmark({
      regionId: region.id,
      name: projName.trim(),
      outcome: projOutcome.trim() || undefined,
      kind: projKind,
      status: 'active',
    });
    setProjName('');
    setProjOutcome('');
    setShowNewProject(false);
  };

  const handleAddTask = async (lmId: string, e: React.FormEvent) => {
    e.preventDefault();
    const title = (draftTitles[lmId] ?? '').trim();
    if (!title) return;
    await onAddQuest({ landmarkId: lmId, title });
    setDraftTitles((prev) => ({ ...prev, [lmId]: '' }));
  };

  const handleDropOnRow = async (
    targetLandmarkId: string | null,
    targetIndex: number,
    targetQuestId?: string,
  ) => {
    if (!dragQuestId) return;
    const id = dragQuestId;
    const mode = dragOverMode;
    setDragQuestId(null);
    setDragOverKey(null);
    setDragOverMode('before');
    if (mode === 'chain' && targetQuestId && targetQuestId !== id) {
      await onChainQuestAfter(id, targetQuestId);
      return;
    }
    await onReorderQuest({
      questId: id,
      targetRegionId: region.id,
      targetLandmarkId,
      targetIndex,
    });
  };

  const totalOpenTasks =
    singleActions.length +
    activeProjects.reduce(
      (sum, lm) =>
        sum + state.quests.filter((q) => q.landmarkId === lm.id && q.status === 'active').length,
      0,
    );

  const renderCompactRow = (
    q: Quest,
    idx: number,
    isSequential: boolean,
    firstAvailId: string | null,
    containerLandmarkId: string | null,
  ) => {
    const isNext = isSequential && q.status === 'active' && q.id === firstAvailId;
    const isFuture = isSequential && q.status === 'active' && q.id !== firstAvailId;
    const deferred = isDeferredFuture(q);
    const overdue = isOverdue(q);
    const isEditing = editingQuestId === q.id;
    const dropKey = `${containerLandmarkId ?? 'single'}-${idx}`;

    const circleClass = [
      'of-circle',
      q.status === 'completed'
        ? 'done'
        : overdue
          ? 'overdue'
          : q.waiting
            ? 'waiting'
            : q.flagged
              ? 'flagged'
              : isNext
                ? 'next'
                : '',
    ]
      .filter(Boolean)
      .join(' ');

    const contextTag = q.tags.find((t) => t.startsWith('@') || t.startsWith('Agenda:'));
    const energyTag = q.tags.find((t) => {
      const l = t.toLowerCase();
      return l === 'quick win' || l === 'deep focus' || l === 'low energy';
    });

    const isDragBefore = dragOverKey === dropKey && dragOverMode === 'before';
    const isDragChain = dragOverKey === dropKey && dragOverMode === 'chain';

    return (
      <div
        key={q.id}
        draggable={q.status === 'active' && !isEditing}
        onDragStart={() => setDragQuestId(q.id)}
        onDragEnd={() => {
          setDragQuestId(null);
          setDragOverKey(null);
          setDragOverMode('before');
        }}
        onDragOver={(e) => {
          if (!dragQuestId || dragQuestId === q.id || q.status !== 'active') return;
          e.preventDefault();
          const rect = e.currentTarget.getBoundingClientRect();
          const offsetY = e.clientY - rect.top;
          setDragOverKey(dropKey);
          setDragOverMode(offsetY < rect.height * 0.32 ? 'before' : 'chain');
        }}
        onDrop={(e) => {
          e.preventDefault();
          handleDropOnRow(containerLandmarkId, idx, q.id);
        }}
        style={{
          borderTop: isDragBefore ? `2px solid ${palette.tint}` : undefined,
          borderRadius: isDragChain ? 8 : undefined,
          outline: isDragChain ? `1.5px dashed ${palette.tint}` : undefined,
          background: isDragChain ? 'rgba(217, 119, 6, 0.08)' : undefined,
        }}
      >
        <div
          className={`of-row ${isNext ? 'is-next' : ''} ${isFuture ? 'future-step' : ''} ${
            q.status === 'completed' ? 'completed-step' : ''
          } ${focusedQuestId === q.id ? 'kb-focused' : ''} ${
            completingIds.has(q.id) ? 'completing' : ''
          }`}
          onMouseEnter={() => q.status === 'active' && setFocusedQuestId(q.id)}
        >
          {/* Subtle Drag Handle (appears on hover) */}
          {q.status === 'active' && (
            <span
              className="of-row-actions"
              style={{ cursor: 'grab', marginLeft: -4, marginRight: -4, color: '#a59b8c' }}
              title="Drag top edge to reorder, or drop onto a task to chain sequentially"
            >
              <GripVertical size={13} />
            </span>
          )}

          {/* OmniFocus Circular Status Checkbox */}
          <button
            type="button"
            className={circleClass}
            title={q.status === 'completed' ? 'Completed' : 'Complete task (Space)'}
            disabled={q.status === 'completed'}
            onClick={() => triggerTactileComplete(q)}
          >
            <Check size={11} strokeWidth={2.8} />
          </button>

          {/* Clickable Clean Title + Quiet Inline Metadata */}
          <div
            className="of-row-main"
            style={{ cursor: q.status === 'active' ? 'pointer' : 'default' }}
            onClick={() => q.status === 'active' && openEditor(q)}
            title={q.status === 'active' ? 'Click to inline-edit' : undefined}
          >
            <div className="of-row-title-line">
              <span className="of-row-title" dir="auto">
                {q.title}
              </span>
              {isDragChain && (
                <span className="tag-badge next" style={{ fontSize: 11 }}>
                  ↳ Chain sequentially after this
                </span>
              )}
              {q.estimatedMinutes && (
                <span className="of-meta-inline">{q.estimatedMinutes}m</span>
              )}
              {contextTag && (
                <span
                  className={`tag-badge ${getTagColorClass(contextTag)}`}
                  style={{ fontSize: 10.5, padding: '0 5px', lineHeight: 1.5 }}
                >
                  {contextTag}
                </span>
              )}
              {energyTag && (
                <span
                  className={`tag-badge ${getTagColorClass(energyTag)}`}
                  style={{ fontSize: 10.5, padding: '0 5px', lineHeight: 1.5 }}
                >
                  {energyTag}
                </span>
              )}
              {q.repeating && (
                <span className="of-meta-inline" title={q.repeatSummary || 'Repeating task'}>
                  <Repeat size={11} />
                </span>
              )}
            </div>

            {(overdue || q.waiting || deferred || (q.dueDate && !overdue && q.status === 'active')) && (
              <div className="of-meta-inline">
                {overdue && (
                  <span className="of-date-chip">
                    <Calendar size={10} /> {formatShortDate(q.dueDate)}
                  </span>
                )}
                {!overdue && q.dueDate && q.status === 'active' && (
                  <span>
                    <Calendar size={10} style={{ verticalAlign: '-1px', marginRight: 2 }} />
                    {formatShortDate(q.dueDate)}
                  </span>
                )}
                {q.waiting && q.status === 'active' && (
                  <span className="of-wait-chip">
                    <Hourglass size={10} /> Waiting{q.waitingFor ? ` · ${q.waitingFor}` : ''}
                  </span>
                )}
                {deferred && <span>Deferred until {formatShortDate(q.deferDate)}</span>}
              </div>
            )}
          </div>

          {/* Hover-Reveal Compact Actions */}
          {q.status === 'active' && (
            <div className="of-row-actions">
              <button
                type="button"
                className="of-icon-btn"
                title="Unstick: split into tiny 5-minute steps"
                onClick={() => onOpenUnstick(q)}
              >
                <Wand2 size={12} />
              </button>
              <button
                type="button"
                className={`of-icon-btn ${q.flagged ? 'active-flag' : ''}`}
                title={q.flagged ? 'Remove from Today Belt' : 'Pin to Today Belt'}
                onClick={() => onUpdateQuest(q.id, { flagged: !q.flagged })}
              >
                <Flame size={13} />
              </button>
              <button
                type="button"
                className={`of-icon-btn ${q.waiting ? 'active-wait' : ''}`}
                title={q.waiting ? 'Clear Waiting' : 'Mark Waiting For'}
                onClick={() => onUpdateQuest(q.id, { waiting: !q.waiting })}
              >
                <Hourglass size={13} />
              </button>
              <button
                type="button"
                className="of-icon-btn"
                title="Defer to tomorrow"
                onClick={() => onDeferQuest(q, deferPresetIso(1))}
              >
                <Clock size={12} /> +1d
              </button>
              <a href={omniFocusTaskLink(q)} className="of-icon-btn" title="Open in OmniFocus">
                <ExternalLink size={12} />
              </a>
              <button
                type="button"
                className="of-icon-btn danger"
                title="Release / drop open loop"
                onClick={() => onDropQuest(q)}
              >
                <Trash2 size={12} />
              </button>
            </div>
          )}
        </div>

        {/* Compact Inline Inspector (only opens when you click a row!) */}
        {isEditing && (
          <div
            style={{
              margin: '4px 8px 8px 34px',
              padding: '10px 12px',
              borderRadius: 7,
              background: '#ffffff',
              border: '1px solid #cfc4ae',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <input
              autoFocus
              className="ink-input"
              dir="auto"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && saveEditor(q)}
            />
            <textarea
              className="ink-textarea"
              dir="auto"
              rows={2}
              placeholder="Notes or links…"
              value={editNote}
              onChange={(e) => setEditNote(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                className="ink-select"
                style={{ width: 'auto', fontSize: 12, padding: '3px 7px' }}
                value={editLandmarkId}
                onChange={(e) => setEditLandmarkId(e.target.value)}
              >
                <option value="__single__">Quick Next Actions</option>
                {activeProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    Project: {p.name}
                  </option>
                ))}
              </select>
              <select
                className="ink-select"
                style={{ width: 'auto', fontSize: 12, padding: '3px 7px' }}
                value={editMinutes ?? ''}
                onChange={(e) => setEditMinutes(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">Time…</option>
                <option value="5">5m</option>
                <option value="15">15m</option>
                <option value="30">30m</option>
                <option value="60">60m</option>
              </select>
              <select
                className="ink-select"
                style={{ width: 'auto', fontSize: 12, padding: '3px 7px' }}
                value={editEnergy ?? ''}
                onChange={(e) => setEditEnergy((e.target.value || null) as EnergyLevel | null)}
              >
                <option value="">Energy…</option>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">Deep</option>
              </select>
              <input
                type="date"
                className="ink-input"
                style={{ width: 'auto', fontSize: 12, padding: '3px 7px' }}
                value={editDue}
                onChange={(e) => setEditDue(e.target.value)}
              />
              {q.waiting && (
                <input
                  className="ink-input"
                  style={{ width: 140, fontSize: 12, padding: '3px 7px' }}
                  placeholder="Waiting on…"
                  value={editWaitingFor}
                  onChange={(e) => setEditWaitingFor(e.target.value)}
                />
              )}
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {EDIT_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className={`lens-chip ${editTags.includes(tag) ? 'active' : ''}`}
                  style={{ fontSize: 11.5, padding: '2px 7px' }}
                  onClick={() =>
                    setEditTags((prev) =>
                      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
                    )
                  }
                >
                  {tag}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
              <button type="button" className="btn-ghost" onClick={() => setEditingQuestId(null)}>
                Cancel
              </button>
              <button type="button" className="btn-wax" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => saveEditor(q)}>
                Save
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="parchment-panel"
        style={
          {
            maxWidth: 740,
            borderTop: `4px solid ${palette.tint}`,
            '--section-accent': palette.tint,
          } as React.CSSProperties
        }
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="panel-header"
          style={{
            padding: '14px 20px',
            background: `linear-gradient(90deg, ${palette.soft} 0%, #f5efe2 70%)`,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
              <h2
                className="font-map-serif"
                style={{ margin: 0, fontSize: 22, color: palette.accent, letterSpacing: '0.03em' }}
              >
                {region.name}
              </h2>
              <span style={{ fontSize: 12.5, color: '#6e6459' }}>
                {activeProjects.length} projects · {totalOpenTasks} open
              </span>
              {isTravelerHere && (
                <span
                  className="tag-badge"
                  style={{ background: palette.tint, color: '#ffffff' }}
                >
                  <Compass size={11} /> Focus
                </span>
              )}
            </div>
            {filterActive && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                <span className="tag-badge" style={{ background: '#2563eb', color: '#ffffff' }}>
                  Engage Filter Active
                </span>
                <button
                  className="btn-ghost"
                  style={{ fontSize: 12, padding: '1px 6px' }}
                  onClick={onClearFilter}
                >
                  Show all
                </button>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            {!isTravelerHere && (
              <button
                className="btn-parchment"
                style={{ padding: '5px 9px', fontSize: 12.5 }}
                onClick={() => onMoveTraveler(region.id)}
              >
                <Compass size={13} /> Focus
              </button>
            )}
            <button
              className="btn-parchment"
              style={{ padding: '5px 9px', fontSize: 12.5 }}
              onClick={() => setShowNewProject((v) => !v)}
            >
              <Plus size={13} /> Project
            </button>
            <button
              className="btn-parchment"
              style={{ padding: '5px 9px', fontSize: 12.5 }}
              onClick={() => onMarkReviewed(region)}
            >
              <Sparkles size={13} /> Reviewed
            </button>
            {region.theme === 'custom' && onDeleteRegion && (
              <button
                className="btn-ghost"
                style={{ padding: '5px 8px', fontSize: 12, color: '#dc2626' }}
                title="Hide this custom area on the map (moves any active tasks to Inbox)"
                onClick={() => onDeleteRegion(region.id)}
              >
                <Trash2 size={13} />
              </button>
            )}
            <button className="btn-ghost" onClick={onClose} aria-label="Close">
              <X size={19} />
            </button>
          </div>
        </div>

        <div
          className="panel-body"
          style={{
            padding: '14px 20px 20px',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            background: '#f2ece0',
          }}
        >
          {showNewProject && (
            <form
              onSubmit={handleCreateProject}
              style={{
                padding: '11px 13px',
                borderRadius: 8,
                background: '#f3ede0',
                border: '1px solid #cfc4ae',
                display: 'flex',
                flexDirection: 'column',
                gap: 7,
              }}
            >
              <input
                autoFocus
                className="ink-input"
                dir="auto"
                placeholder={`New project in ${region.name}…`}
                value={projName}
                onChange={(e) => setProjName(e.target.value)}
              />
              <input
                className="ink-input"
                dir="auto"
                placeholder="Done looks like… (optional GTD outcome)"
                value={projOutcome}
                onChange={(e) => setProjOutcome(e.target.value)}
              />
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <select
                  className="ink-select"
                  style={{ width: 'auto', fontSize: 12.5, padding: '5px 8px' }}
                  value={projKind}
                  onChange={(e) => setProjKind(e.target.value as ProjectKind)}
                >
                  <option value="sequential">Sequential</option>
                  <option value="parallel">Parallel</option>
                </select>
                <button className="btn-wax" type="submit" disabled={!projName.trim()}>
                  Create
                </button>
                <button type="button" className="btn-ghost" onClick={() => setShowNewProject(false)}>
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* 1. Quick Next Actions (Single-Action List — droppable target!) */}
          <section
            className="of-section quick-actions"
            onDragOver={(e) => dragQuestId && e.preventDefault()}
            onDrop={(e) => {
              if (e.target === e.currentTarget && dragQuestId) {
                handleDropOnRow(null, visibleSingleActions.length);
              }
            }}
          >
            <div className="of-section-header">
              <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#5c5246' }}>
                Quick Next Actions
              </span>
              <span style={{ fontSize: 11, color: '#8f8474' }}>
                ↑↓ navigate · Space done · E edit · F today · D defer
              </span>
            </div>

            <div className="of-section-body">
              <div className="of-list">
                {visibleSingleActions.map((q, idx) => renderCompactRow(q, idx, false, null, null))}
              </div>

              <form className="of-inline-add" onSubmit={handleAddSingleAction}>
                <Plus size={14} color="#9a8f80" style={{ flexShrink: 0, marginLeft: 2 }} />
                <input
                  className="of-inline-input"
                  dir="auto"
                  placeholder={`New quick action in ${region.name}… (Enter to save)`}
                  value={singleTitle}
                  onChange={(e) => setSingleTitle(e.target.value)}
                />
              </form>
            </div>
          </section>

          {/* 2. Active Projects */}
          {activeProjects.map((lm) => {
            const allTasks = getLandmarkQuests(lm.id, state.quests);
            const activeTasks = allTasks.filter((q) => q.status === 'active');
            const completedTasks = allTasks.filter((q) => q.status === 'completed');
            const visibleTasks = filterActive
              ? activeTasks.filter((q) => matchesEngageFilter(q, engageFilter))
              : activeTasks;
            const firstAvailId = getFirstAvailableQuestId(lm, state.quests);
            const isStalled = activeTasks.length === 0;
            const wasJustEmptied = justEmptiedLandmarkId === lm.id;

            return (
              <section
                key={lm.id}
                className={`of-section ${isStalled ? 'stalled-section' : ''}`}
                onDragOver={(e) => dragQuestId && e.preventDefault()}
                onDrop={(e) => {
                  if (dragQuestId && visibleTasks.length === 0) {
                    e.preventDefault();
                    handleDropOnRow(lm.id, 0);
                  }
                }}
              >
                <div className="of-section-header">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                      <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }} dir="auto">
                        {lm.name}
                      </h3>
                      <button
                        type="button"
                        className="of-icon-btn"
                        style={{ height: 20, fontSize: 11, color: '#70665a' }}
                        onClick={() =>
                          onUpdateLandmark(lm.id, {
                            kind: lm.kind === 'sequential' ? 'parallel' : 'sequential',
                          })
                        }
                      >
                        {lm.kind === 'sequential' ? 'Sequential' : 'Parallel'}
                      </button>
                      {isStalled && (
                        <span className="of-date-chip" style={{ background: '#fae8c8', color: '#8a530a' }}>
                          Stalled
                        </span>
                      )}
                    </div>
                    {lm.outcome && (
                      <div style={{ fontSize: 12, color: '#70665a', marginTop: 1 }} dir="auto">
                        Done: {lm.outcome}
                      </div>
                    )}
                  </div>

                  <div className="of-section-actions">
                    <a href={omniFocusProjectLink(lm)} className="of-icon-btn" title="Open in OmniFocus">
                      <ExternalLink size={12} />
                    </a>
                    <button
                      type="button"
                      className="of-icon-btn"
                      onClick={() => onUpdateLandmark(lm.id, { status: 'someday' })}
                    >
                      <Anchor size={12} /> Someday
                    </button>
                    <button
                      type="button"
                      className="of-icon-btn"
                      style={{ color: '#16a34a' }}
                      onClick={() => onUpdateLandmark(lm.id, { status: 'completed' })}
                    >
                      <Check size={12} /> Done
                    </button>
                  </div>
                </div>

                <div className="of-section-body">
                  {(isStalled || wasJustEmptied) && (
                    <div
                      style={{
                        margin: '4px 6px 6px',
                        padding: '7px 10px',
                        borderRadius: 6,
                        background: '#fdf5e3',
                        border: '1px solid #dfc084',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        fontSize: 12.5,
                        flexWrap: 'wrap',
                      }}
                    >
                      <span>
                        {wasJustEmptied ? 'Final step done!' : 'No active next step.'} Finish, park, or type the next action below.
                      </span>
                      <div style={{ display: 'flex', gap: 5 }}>
                        <button
                          className="btn-wax"
                          style={{ padding: '3px 8px', fontSize: 11.5 }}
                          onClick={() => onUpdateLandmark(lm.id, { status: 'completed' })}
                        >
                          Finish Project
                        </button>
                        <button
                          className="btn-parchment"
                          style={{ padding: '3px 8px', fontSize: 11.5 }}
                          onClick={() => onUpdateLandmark(lm.id, { status: 'someday' })}
                        >
                          Someday
                        </button>
                      </div>
                    </div>
                  )}

                  {visibleTasks.length > 0 && (
                    <div className={`of-list ${lm.kind === 'sequential' ? 'sequential' : ''}`}>
                      {visibleTasks.map((q, idx) =>
                        renderCompactRow(q, idx, lm.kind === 'sequential', firstAvailId, lm.id),
                      )}
                    </div>
                  )}

                  <form className="of-inline-add" onSubmit={(e) => handleAddTask(lm.id, e)}>
                    <Plus size={14} color="#9a8f80" style={{ flexShrink: 0, marginLeft: 2 }} />
                    <input
                      className="of-inline-input"
                      dir="auto"
                      placeholder="Add next step… (Enter to save)"
                      value={draftTitles[lm.id] ?? ''}
                      onChange={(e) =>
                        setDraftTitles((prev) => ({ ...prev, [lm.id]: e.target.value }))
                      }
                    />
                  </form>

                  {completedTasks.length > 0 && (
                    <details style={{ marginTop: 4, paddingLeft: 8 }}>
                      <summary style={{ cursor: 'pointer', fontSize: 11.5, color: '#8a8072' }}>
                        {completedTasks.length} completed
                      </summary>
                      <div className="of-list" style={{ marginTop: 2 }}>
                        {completedTasks.map((q, idx) => renderCompactRow(q, idx, false, null, lm.id))}
                      </div>
                    </details>
                  )}
                </div>
              </section>
            );
          })}

          {somedayProjects.length > 0 && (
            <details style={{ marginTop: 2 }}>
              <summary style={{ cursor: 'pointer', fontSize: 12.5, fontWeight: 600, color: '#70665a' }}>
                Someday / Maybe in {region.name} ({somedayProjects.length})
              </summary>
              <div className="of-list" style={{ marginTop: 4 }}>
                {somedayProjects.map((lm) => (
                  <div key={lm.id} className="of-row" style={{ justifyContent: 'space-between' }}>
                    <span className="of-row-title" style={{ color: '#5c5246' }} dir="auto">
                      {lm.name}
                    </span>
                    <button
                      className="btn-parchment"
                      style={{ padding: '3px 8px', fontSize: 12 }}
                      onClick={() => onUpdateLandmark(lm.id, { status: 'active' })}
                    >
                      Activate <ArrowRight size={12} />
                    </button>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      </div>
    </div>
  );
};
