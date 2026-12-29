import React, { useEffect, useState } from 'react';
import {
  Anchor,
  ArrowRight,
  Check,
  Clock,
  Flame,
  Hourglass,
  Sparkles,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import type { EnergyLevel, Quest, RealmState } from '../../shared/types';
import { buildClearTheMistQueue, checkVerbCoach, deferPresetIso, getAgendaTags } from '../lib/gtd';

interface ClearMistModalProps {
  state: RealmState;
  inboxOnly?: boolean;
  onClose: () => void;
  onQuickStrike: (quest: Quest) => Promise<void>;
  onComplete: (quest: Quest) => Promise<void>;
  onDrop: (quest: Quest) => Promise<void>;
  onDefer: (quest: Quest, iso: string) => Promise<void>;
  onClarifyPlace: (
    quest: Quest,
    payload: {
      title: string;
      regionId: string;
      /** null => Region Single-Action ("Quick Next Actions") */
      landmarkId: string | null;
      newLandmarkName?: string;
      newLandmarkOutcome?: string;
      estimatedMinutes: number | null;
      energy: EnergyLevel | null;
      waiting: boolean;
      waitingFor?: string;
      flagged: boolean;
      tags: string[];
    },
  ) => Promise<void>;
  onSendSomeday: (quest: Quest, regionId: string, title: string) => Promise<void>;
}

const BASE_CONTEXT_TAGS = ['@Home', '@Computer', '@Phone', '@Errands'];

export const ClearMistModal: React.FC<ClearMistModalProps> = ({
  state,
  inboxOnly,
  onClose,
  onQuickStrike,
  onComplete,
  onDrop,
  onDefer,
  onClarifyPlace,
  onSendSomeday,
}) => {
  const CONTEXT_TAGS = [...BASE_CONTEXT_TAGS, ...getAgendaTags(state)];
  const fullQueue = buildClearTheMistQueue(state);
  const queue = inboxOnly ? fullQueue.filter((item) => item.kind === 'inbox') : fullQueue;
  const current = queue[0];

  // Binary GTD Clarify step: 'gate' (Is it actionable?) -> 'route' (Next Action + 2-Min + Destination)
  const [step, setStep] = useState<'gate' | 'route'>('gate');
  const [destKind, setDestKind] = useState<'single' | 'waiting' | 'project'>('single');

  const [title, setTitle] = useState(current?.quest.title ?? '');
  const [regionId, setRegionId] = useState(state.regions[0]?.id ?? '');
  const [landmarkId, setLandmarkId] = useState<string>('__new__');
  const [newLandmarkName, setNewLandmarkName] = useState('');
  const [newLandmarkOutcome, setNewLandmarkOutcome] = useState('');
  const [waitingFor, setWaitingFor] = useState('');
  const [minutes, setMinutes] = useState<number | null>(15);
  const [energy, setEnergy] = useState<EnergyLevel | null>('low');
  const [flagged, setFlagged] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [strikeSeconds, setStrikeSeconds] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runModalAction = async (fn: () => Promise<void>) => {
    if (submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await fn();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (!current) return;
    setStep(current.kind === 'inbox' ? 'gate' : 'route');
    setDestKind(current.quest.waiting ? 'waiting' : 'single');
    setTitle(current.quest.title);
    const defaultRegion = current.quest.regionId ?? state.regions[0]?.id ?? '';
    setRegionId(defaultRegion);
    const firstLm = state.landmarks.find(
      (l) => l.regionId === defaultRegion && l.status === 'active',
    );
    setLandmarkId(firstLm?.id ?? '__new__');
    setNewLandmarkName('');
    setNewLandmarkOutcome('');
    setWaitingFor(current.quest.waitingFor ?? '');
    setMinutes(current.quest.estimatedMinutes ?? 15);
    setEnergy(current.quest.energy ?? 'low');
    setFlagged(current.quest.flagged);
    setTags(current.quest.tags);
    setStrikeSeconds(null);
    setSubmitting(false);
    setErrorMsg(null);
  }, [current?.quest.id]);

  useEffect(() => {
    if (strikeSeconds === null || strikeSeconds <= 0) return;
    const t = window.setInterval(() => {
      setStrikeSeconds((s) => (s !== null && s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(t);
  }, [strikeSeconds]);

  const regionLandmarks = state.landmarks.filter(
    (l) => l.regionId === regionId && l.status === 'active',
  );
  const verbCheck = checkVerbCoach(title);

  const handleRegionChange = (nextRegionId: string) => {
    setRegionId(nextRegionId);
    const firstLm = state.landmarks.find(
      (l) => l.regionId === nextRegionId && l.status === 'active',
    );
    setLandmarkId(firstLm?.id ?? '__new__');
  };

  const toggleTag = (tag: string) => {
    setTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  const prependVerb = (verb: string) => {
    const trimmed = title.trim();
    const lowered = trimmed ? trimmed[0].toLowerCase() + trimmed.slice(1) : '';
    setTitle(`${verb} ${lowered}`);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="parchment-panel narrow" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={17} color="#d93829" />
              <h2 style={{ margin: 0, fontSize: 19 }}>
                {inboxOnly ? 'GTD Clarify — Inbox Zero' : 'Clear the Mist — GTD Loop Triage'}
              </h2>
            </div>
            <div style={{ fontSize: 12.5, color: '#61574c', marginTop: 2 }}>
              {queue.length > 0
                ? `${queue.length} open item${queue.length === 1 ? '' : 's'} remaining · one decision at a time`
                : 'Inbox zero and no stale or overdue open loops'}
            </div>
          </div>
          <button className="btn-ghost" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="panel-body">
          {!current ? (
            <div style={{ textAlign: 'center', padding: '26px 10px' }}>
              <h3 style={{ margin: '0 0 6px', fontSize: 19 }}>Mind Like Water</h3>
              <p style={{ margin: '0 0 16px', color: '#5c5246', fontSize: 14.5 }}>
                Your Inbox is empty and zero overdue or stale loops are lingering on the map.
              </p>
              <button className="btn-gold" onClick={onClose}>
                Return to Map
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Item Header Banner */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '8px 12px',
                  borderRadius: 7,
                  background:
                    current.kind === 'overdue'
                      ? 'rgba(159, 53, 38, 0.1)'
                      : current.kind === 'waiting'
                        ? 'rgba(36, 95, 99, 0.12)'
                        : '#f3ede0',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                <span>{current.reason}</span>
                <span className="tag-badge" style={{ textTransform: 'uppercase', fontSize: 10.5 }}>
                  {current.kind}
                </span>
              </div>

              {/* ============================================================
                  INBOX STEP 1: BINARY GTD GATE ("Is it actionable?")
                 ============================================================ */}
              {current.kind === 'inbox' && step === 'gate' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div
                    style={{
                      padding: '16px 18px',
                      borderRadius: 8,
                      background: '#ffffff',
                      border: '1.5px solid #cfc4ae',
                      fontSize: 17,
                      fontWeight: 600,
                    }}
                  >
                    {current.quest.title}
                    {current.quest.note && (
                      <div style={{ fontSize: 13, fontWeight: 400, color: '#61574c', marginTop: 6 }}>
                        {current.quest.note}
                      </div>
                    )}
                  </div>

                  <div style={{ fontSize: 14.5, fontWeight: 700 }}>
                    Step 1 of 2 — Is this actionable right now?
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <button
                      className="btn-wax"
                      style={{ justifyContent: 'center', padding: '12px 14px', fontSize: 14 }}
                      onClick={() => setStep('route')}
                    >
                      Yes — Clarify Next Action <ArrowRight size={15} />
                    </button>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <select
                          className="ink-select"
                          style={{ width: 'auto', fontSize: 12.5 }}
                          value={regionId}
                          onChange={(e) => handleRegionChange(e.target.value)}
                        >
                          {state.regions.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                        <button
                          className="btn-parchment"
                          style={{ flex: 1, justifyContent: 'center' }}
                          disabled={submitting}
                          onClick={() =>
                            void runModalAction(() => onSendSomeday(current.quest, regionId, title))
                          }
                        >
                          <Anchor size={13} /> {submitting ? 'Saving…' : 'No → Someday'}
                        </button>
                      </div>
                      <button
                        className="btn-ghost"
                        style={{ color: '#d93829', justifyContent: 'center' }}
                        disabled={submitting}
                        onClick={() => void runModalAction(() => onDrop(current.quest))}
                      >
                        <Trash2 size={13} /> No → Trash / Release Loop
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ============================================================
                  INBOX STEP 2: VERB COACH + 2-MIN RULE + GTD DESTINATION
                 ============================================================ */}
              {current.kind === 'inbox' && step === 'route' && (
                <>
                  {/* Next Physical Action + Verb Coach */}
                  <div>
                    <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 5 }}>
                      What is the very next physical, visible action?
                    </label>
                    <input
                      autoFocus
                      className="ink-input"
                      style={{ fontSize: 15.5, fontWeight: 600 }}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />

                    {!verbCheck.isConcrete && (
                      <div
                        style={{
                          marginTop: 7,
                          padding: '7px 10px',
                          borderRadius: 6,
                          background: '#fdf6e7',
                          border: '1px solid #dec08b',
                          fontSize: 12.5,
                        }}
                      >
                        <div style={{ fontWeight: 600, color: '#6b4710', marginBottom: 5 }}>
                          GTD Verb Coach: vague nouns stall brains. Try starting with a physical verb:
                        </div>
                        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                          {verbCheck.suggestions.map((v) => (
                            <button
                              key={v}
                              type="button"
                              className="lens-chip"
                              onClick={() => prependVerb(v)}
                            >
                              + {v}…
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 2-Minute Rule Quick Strike */}
                  <div
                    style={{
                      padding: '10px 13px',
                      borderRadius: 8,
                      background: '#faf4e6',
                      border: '1px solid #d7be91',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13.5 }}>Under 2 minutes? Do it now!</div>
                      <div style={{ fontSize: 12, color: '#61574c' }}>
                        David Allen&apos;s 2-Minute Rule: never file what you can finish right now.
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {strikeSeconds === null ? (
                        <button className="btn-gold" onClick={() => setStrikeSeconds(120)}>
                          <Timer size={13} /> 2:00 Quick Strike
                        </button>
                      ) : (
                        <>
                          <span style={{ fontSize: 15, fontWeight: 700, color: '#d93829', minWidth: 44 }}>
                            {Math.floor(strikeSeconds / 60)}:
                            {String(strikeSeconds % 60).padStart(2, '0')}
                          </span>
                          <button
                            className="btn-wax"
                            disabled={submitting}
                            onClick={() => void runModalAction(() => onQuickStrike(current.quest))}
                          >
                            <Check size={14} /> Done!
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Choose GTD Outcome Type */}
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
                      Takes longer than 2 min — where does it belong?
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className={`lens-chip ${destKind === 'single' ? 'active' : ''}`}
                        onClick={() => setDestKind('single')}
                      >
                        1-Step Single Action
                      </button>
                      <button
                        type="button"
                        className={`lens-chip ${destKind === 'waiting' ? 'active' : ''}`}
                        onClick={() => setDestKind('waiting')}
                      >
                        <Hourglass size={11} style={{ marginRight: 3 }} /> Delegate / Waiting For
                      </button>
                      <button
                        type="button"
                        className={`lens-chip ${destKind === 'project' ? 'active' : ''}`}
                        onClick={() => setDestKind('project')}
                      >
                        Multi-Step Project
                      </button>
                    </div>
                  </div>

                  {/* Region + Conditional Fields */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                        Region (Area of Focus)
                      </label>
                      <select
                        className="ink-select"
                        value={regionId}
                        onChange={(e) => handleRegionChange(e.target.value)}
                      >
                        {state.regions.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {destKind === 'waiting' && (
                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                          Waiting on whom?
                        </label>
                        <input
                          className="ink-input"
                          placeholder="e.g. Alex, Manager, Plumber…"
                          value={waitingFor}
                          onChange={(e) => setWaitingFor(e.target.value)}
                        />
                      </div>
                    )}

                    {destKind === 'project' && (
                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                          Project
                        </label>
                        <select
                          className="ink-select"
                          value={landmarkId}
                          onChange={(e) => setLandmarkId(e.target.value)}
                        >
                          {regionLandmarks.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.name}
                            </option>
                          ))}
                          <option value="__new__">+ New Multi-Step Project…</option>
                        </select>
                      </div>
                    )}
                  </div>

                  {destKind === 'project' && landmarkId === '__new__' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                      <input
                        className="ink-input"
                        placeholder="New Project name…"
                        value={newLandmarkName}
                        onChange={(e) => setNewLandmarkName(e.target.value)}
                      />
                      <input
                        className="ink-input"
                        placeholder="Desired Outcome: What does 'Done' look like? (GTD secret weapon)"
                        value={newLandmarkOutcome}
                        onChange={(e) => setNewLandmarkOutcome(e.target.value)}
                      />
                    </div>
                  )}

                  {/* Context, Time & Energy */}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    <select
                      className="ink-select"
                      style={{ width: 'auto', fontSize: 12.5, padding: '4px 8px' }}
                      value={minutes ?? ''}
                      onChange={(e) => setMinutes(e.target.value ? Number(e.target.value) : null)}
                    >
                      <option value="5">5m</option>
                      <option value="15">15m</option>
                      <option value="30">30m</option>
                      <option value="60">60m</option>
                    </select>
                    <select
                      className="ink-select"
                      style={{ width: 'auto', fontSize: 12.5, padding: '4px 8px' }}
                      value={energy ?? ''}
                      onChange={(e) => setEnergy((e.target.value || null) as EnergyLevel | null)}
                    >
                      <option value="low">Low Energy</option>
                      <option value="medium">Medium</option>
                      <option value="high">Deep Focus</option>
                    </select>
                    <button
                      type="button"
                      className={`lens-chip ${flagged ? 'active' : ''}`}
                      onClick={() => setFlagged((v) => !v)}
                    >
                      <Flame size={11} style={{ marginRight: 3 }} /> Pin Today
                    </button>
                    {CONTEXT_TAGS.map((t) => (
                      <button
                        key={t}
                        type="button"
                        className={`lens-chip ${tags.includes(t) ? 'active' : ''}`}
                        onClick={() => toggleTag(t)}
                      >
                        {t}
                      </button>
                    ))}
                  </div>

                  {errorMsg && (
                    <div
                      style={{
                        padding: '8px 11px',
                        borderRadius: 6,
                        background: 'rgba(159, 53, 38, 0.1)',
                        border: '1px solid rgba(159, 53, 38, 0.35)',
                        color: '#7d2418',
                        fontSize: 12.5,
                        fontWeight: 600,
                      }}
                    >
                      {errorMsg}
                    </div>
                  )}

                  {/* Footer */}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      paddingTop: 10,
                      borderTop: '1px solid #cfc4ae',
                    }}
                  >
                    <button
                      className="btn-ghost"
                      disabled={submitting}
                      onClick={() => setStep('gate')}
                    >
                      ← Back
                    </button>
                    <button
                      className="btn-wax"
                      disabled={
                        submitting ||
                        !title.trim() ||
                        (destKind === 'project' && landmarkId === '__new__' && !newLandmarkName.trim())
                      }
                      onClick={() => {
                        const finalTags = [...tags];
                        if (minutes && minutes <= 15 && !finalTags.includes('Quick Win')) {
                          finalTags.push('Quick Win');
                        }
                        if (energy === 'low' && !finalTags.includes('Low Energy')) {
                          finalTags.push('Low Energy');
                        }
                        if (energy === 'high' && !finalTags.includes('Deep Focus')) {
                          finalTags.push('Deep Focus');
                        }
                        if (
                          destKind === 'waiting' &&
                          !finalTags.some((t) => t.toLowerCase() === 'waiting')
                        ) {
                          finalTags.push('Waiting');
                        }
                        void runModalAction(() =>
                          onClarifyPlace(current.quest, {
                            title: title.trim(),
                            regionId,
                            landmarkId:
                              destKind === 'project'
                                ? landmarkId === '__new__'
                                  ? null
                                  : landmarkId
                                : null,
                            newLandmarkName:
                              destKind === 'project' && landmarkId === '__new__'
                                ? newLandmarkName.trim()
                                : undefined,
                            newLandmarkOutcome:
                              destKind === 'project' && landmarkId === '__new__'
                                ? newLandmarkOutcome.trim() || undefined
                                : undefined,
                            estimatedMinutes: minutes,
                            energy,
                            waiting: destKind === 'waiting',
                            waitingFor:
                              destKind === 'waiting' ? waitingFor.trim() || undefined : undefined,
                            flagged,
                            tags: finalTags,
                          }),
                        );
                      }}
                    >
                      {submitting
                        ? 'Saving to OmniFocus…'
                        : destKind === 'single'
                          ? 'Add to Region Quick Next Actions'
                          : destKind === 'waiting'
                            ? 'Track in Waiting For'
                            : 'Place into Project'}
                    </button>
                  </div>
                </>
              )}

              {/* ============================================================
                  OVERDUE / STALE / WAITING LOOP 3-WAY CLOSURE
                 ============================================================ */}
              {current.kind !== 'inbox' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div
                    style={{
                      padding: '13px 15px',
                      borderRadius: 8,
                      background: '#ffffff',
                      border: '1px solid #cfc4ae',
                      fontSize: 16,
                      fontWeight: 600,
                    }}
                  >
                    {current.quest.title}
                  </div>
                  <div style={{ fontSize: 13.5, color: '#5c5246' }}>
                    Resolve this open loop cleanly so your brain stops carrying it:
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button className="btn-wax" onClick={() => onComplete(current.quest)}>
                      <Check size={14} /> Done
                    </button>
                    <button className="btn-gold" onClick={() => onDefer(current.quest, deferPresetIso(1))}>
                      <Clock size={14} /> Defer Tomorrow
                    </button>
                    <button
                      className="btn-parchment"
                      onClick={() => onDefer(current.quest, deferPresetIso(7))}
                    >
                      <Clock size={14} /> Defer Next Week
                    </button>
                    <button
                      className="btn-ghost"
                      style={{ color: '#d93829' }}
                      onClick={() => onDrop(current.quest)}
                    >
                      <Trash2 size={14} /> Release / Drop
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
