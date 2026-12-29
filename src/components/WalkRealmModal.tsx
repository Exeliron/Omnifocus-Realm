import React, { useEffect, useState } from 'react';
import {
  Anchor,
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  Feather,
  Hourglass,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import type { Landmark, RealmState, Region } from '../../shared/types';
import { daysSince, getLandmarkSignals, isInboxQuest, MIND_SWEEP_TRIGGERS } from '../lib/gtd';
import { getRegionPalette } from '../lib/colors';

interface WalkRealmModalProps {
  state: RealmState;
  onClose: () => void;
  onHighlightRegion: (regionId: string | null) => void;
  onMoveTraveler: (regionId: string) => void;
  onMarkRegionReviewed: (region: Region) => Promise<void>;
  onAddNextAction: (landmarkId: string, title: string) => Promise<void>;
  onUpdateLandmark: (landmarkId: string, patch: Partial<Landmark>) => Promise<void>;
  onCaptureMindSweep: (title: string) => Promise<void>;
  onOpenInbox: () => void;
}

type Stop =
  | { kind: 'mindsweep'; phase: '1. Get Clear' }
  | { kind: 'region'; region: Region; phase: '2. Get Current' }
  | { kind: 'horizon'; phase: '3. Get Creative' };

export const WalkRealmModal: React.FC<WalkRealmModalProps> = ({
  state,
  onClose,
  onHighlightRegion,
  onMoveTraveler,
  onMarkRegionReviewed,
  onAddNextAction,
  onUpdateLandmark,
  onCaptureMindSweep,
  onOpenInbox,
}) => {
  const stops: Stop[] = [
    { kind: 'mindsweep', phase: '1. Get Clear' },
    ...state.regions.map((region): Stop => ({ kind: 'region', region, phase: '2. Get Current' })),
    { kind: 'horizon', phase: '3. Get Creative' },
  ];

  const [stepIdx, setStepIdx] = useState(0);
  const [quickInputs, setQuickInputs] = useState<Record<string, string>>({});
  const [sweepDraft, setSweepDraft] = useState('');
  const safeStepIdx = Math.min(stepIdx, Math.max(0, stops.length - 1));
  const current = stops[safeStepIdx];

  useEffect(() => {
    if (stepIdx !== safeStepIdx) setStepIdx(safeStepIdx);
  }, [stepIdx, safeStepIdx]);

  useEffect(() => {
    if (current?.kind === 'region') {
      onHighlightRegion(current.region.id);
      onMoveTraveler(current.region.id);
    } else {
      onHighlightRegion(null);
    }
    return () => {
      onHighlightRegion(null);
    };
  }, [safeStepIdx]);

  const inboxCount = state.quests.filter((q) => isInboxQuest(q)).length;
  const waitingQuests = state.quests.filter((q) => q.status === 'active' && q.waiting);
  const somedayLandmarks = state.landmarks.filter((l) => l.status === 'someday');

  return (
    <div
      style={{
        position: 'fixed',
        right: 18,
        top: 122,
        bottom: 104,
        width: 430,
        maxWidth: 'calc(100vw - 36px)',
        zIndex: 55,
        display: 'flex',
      }}
    >
      <div className="parchment-panel" style={{ maxHeight: '100%', height: '100%' }}>
        <div className="panel-header" style={{ padding: '14px 18px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Compass size={17} color="#d97706" />
              <h2 style={{ margin: 0, fontSize: 17 }}>GTD Weekly Review — Walk the Realm</h2>
            </div>
            <div style={{ fontSize: 12, color: '#61574c', marginTop: 2 }}>
              Phase {current.phase} · Stop {stepIdx + 1} of {stops.length}
            </div>
          </div>
          <button className="btn-ghost" onClick={onClose} aria-label="Close Weekly Review">
            <X size={19} />
          </button>
        </div>

        {/* Progress Bar */}
        <div
          style={{
            display: 'flex',
            gap: 4,
            padding: '8px 18px',
            background: '#ece4d3',
            borderBottom: '1px solid #cfc4ae',
          }}
        >
          {stops.map((_, i) => (
            <button
              key={i}
              onClick={() => setStepIdx(i)}
              style={{
                flex: 1,
                height: 5,
                borderRadius: 99,
                border: 'none',
                cursor: 'pointer',
                background: i === stepIdx ? '#d97706' : i < stepIdx ? '#16a34a' : '#d4c7b0',
              }}
            />
          ))}
        </div>

        <div className="panel-body" style={{ padding: '15px 18px' }}>
          {/* PHASE 1: GET CLEAR — MIND SWEEP TRIGGER LIST + INBOX ZERO */}
          {current.kind === 'mindsweep' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <h3 style={{ margin: '0 0 4px', fontSize: 17 }}>Phase 1: Get Clear (Mind Sweep)</h3>
                <p style={{ margin: 0, fontSize: 13.5, color: '#5c5246' }}>
                  Scan these triggers and dump any lurking open loop straight to your Inbox—don&apos;t organize yet!
                </p>
              </div>

              <form
                style={{ display: 'flex', gap: 6 }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!sweepDraft.trim()) return;
                  await onCaptureMindSweep(sweepDraft.trim());
                  setSweepDraft('');
                }}
              >
                <input
                  className="ink-input"
                  placeholder="Dump a hidden open loop to Inbox…"
                  value={sweepDraft}
                  onChange={(e) => setSweepDraft(e.target.value)}
                />
                <button className="btn-wax" type="submit" disabled={!sweepDraft.trim()}>
                  <Feather size={13} /> Dump
                </button>
              </form>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {MIND_SWEEP_TRIGGERS.map((group) => (
                  <div key={group.area} className="quest-card" style={{ padding: '9px 11px' }}>
                    <div style={{ fontWeight: 700, fontSize: 12.5, color: '#2563eb', marginBottom: 4 }}>
                      {group.area}
                    </div>
                    <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12.5, color: '#474038', display: 'flex', flexDirection: 'column', gap: 3 }}>
                      {group.prompts.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              <div
                style={{
                  padding: 12,
                  borderRadius: 8,
                  background: '#ffffff',
                  border: '1px solid #cfc4ae',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                  {inboxCount === 0 ? '✓ Inbox is at Zero!' : `${inboxCount} item(s) in Inbox`}
                </div>
                {inboxCount > 0 && (
                  <button className="btn-wax" style={{ fontSize: 12.5 }} onClick={onOpenInbox}>
                    <Sparkles size={13} /> Clarify to Zero
                  </button>
                )}
              </div>
            </div>
          )}

          {/* PHASE 2: GET CURRENT — WALK EACH REGION */}
          {current.kind === 'region' && (() => {
            const region = current.region;
            const lms = state.landmarks.filter(
              (l) => l.regionId === region.id && l.status === 'active',
            );
            const reviewAge = daysSince(region.lastReviewedAt);
            const rp = getRegionPalette(region);
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 className="font-map-serif" style={{ margin: 0, fontSize: 20, color: rp.accent }}>
                    {region.name}
                  </h3>
                  <span className="tag-badge">
                    {reviewAge === 0 ? 'Reviewed today' : `Reviewed ${reviewAge}d ago`}
                  </span>
                </div>

                <p style={{ margin: 0, fontSize: 13, color: '#5c5246' }}>
                  Verify every active project has a clear Next Action, or move quiet ones to Someday/Maybe.
                </p>

                {lms.length === 0 ? (
                  <div className="quest-card">No active projects in {region.name}.</div>
                ) : (
                  lms.map((lm) => {
                    const sig = getLandmarkSignals(lm, state.quests, state.settings);
                    return (
                      <div
                        key={lm.id}
                        className={`quest-card ${sig.isStalled ? 'overdue-step' : ''}`}
                        style={{ padding: 11 }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                          <strong style={{ fontSize: 14 }}>{lm.name}</strong>
                          <span className={`tag-badge ${sig.isStalled ? 'overdue' : ''}`}>
                            {sig.isStalled ? 'Stalled!' : `${sig.activeCount} open`}
                          </span>
                        </div>
                        {sig.nextAction ? (
                          <div style={{ fontSize: 12.5, color: '#474038', marginTop: 4 }}>
                            Next: <em>{sig.nextAction.title}</em>
                          </div>
                        ) : (
                          <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
                            <input
                              className="ink-input"
                              style={{ fontSize: 12.5, padding: '5px 8px' }}
                              placeholder="Lay the next physical step…"
                              value={quickInputs[lm.id] ?? ''}
                              onChange={(e) =>
                                setQuickInputs((p) => ({ ...p, [lm.id]: e.target.value }))
                              }
                            />
                            <button
                              className="btn-gold"
                              style={{ padding: '4px 9px', fontSize: 12 }}
                              disabled={!quickInputs[lm.id]?.trim()}
                              onClick={async () => {
                                await onAddNextAction(lm.id, quickInputs[lm.id].trim());
                                setQuickInputs((p) => ({ ...p, [lm.id]: '' }));
                              }}
                            >
                              <Plus size={13} />
                            </button>
                          </div>
                        )}
                        <div style={{ display: 'flex', gap: 6, marginTop: 7 }}>
                          <button
                            className="btn-ghost"
                            style={{ fontSize: 11.5, padding: '2px 6px' }}
                            onClick={() => onUpdateLandmark(lm.id, { status: 'someday' })}
                          >
                            <Anchor size={11} /> Park Someday
                          </button>
                          <button
                            className="btn-ghost"
                            style={{ fontSize: 11.5, padding: '2px 6px', color: '#16a34a' }}
                            onClick={() => onUpdateLandmark(lm.id, { status: 'completed' })}
                          >
                            <Check size={11} /> Finish Project
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}

                <button
                  className="btn-wax"
                  style={{ marginTop: 4, justifyContent: 'center' }}
                  onClick={async () => {
                    await onMarkRegionReviewed(region);
                    if (stepIdx < stops.length - 1) setStepIdx(stepIdx + 1);
                  }}
                >
                  <Sparkles size={14} /> Mark {region.name} Reviewed &amp; Continue
                </button>
              </div>
            );
          })()}

          {/* PHASE 3: GET CREATIVE — WAITING FOR & SOMEDAY / MAYBE */}
          {current.kind === 'horizon' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <h3 style={{ margin: 0, fontSize: 17 }}>Phase 3: Get Creative &amp; Waiting Check</h3>

              <div>
                <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
                  Waiting For ({waitingQuests.length}) — Need to Follow Up?
                </div>
                {waitingQuests.length === 0 ? (
                  <div style={{ fontSize: 13, color: '#70665a' }}>Nothing waiting on others.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {waitingQuests.map((q) => (
                      <div key={q.id} className="quest-card waiting-step" style={{ padding: 9 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                          <Hourglass size={12} color="#0d9488" />
                          <strong>{q.title}</strong>
                        </div>
                        <div style={{ fontSize: 11.5, color: '#4c6566', marginTop: 2 }}>
                          Waiting {daysSince(q.waitingSince || q.updatedAt)}d
                          {q.waitingFor ? ` · ${q.waitingFor}` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
                  Someday / Maybe ({somedayLandmarks.length}) — Anything Ready Now?
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {somedayLandmarks.map((lm) => (
                    <div
                      key={lm.id}
                      className="quest-card"
                      style={{
                        padding: 9,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 13.5 }}>{lm.name}</div>
                        <div style={{ fontSize: 11.5, color: '#70665a' }}>
                          {state.regions.find((r) => r.id === lm.regionId)?.name}
                        </div>
                      </div>
                      <button
                        className="btn-parchment"
                        style={{ fontSize: 11.5, padding: '3px 8px' }}
                        onClick={() => onUpdateLandmark(lm.id, { status: 'active' })}
                      >
                        Activate
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <button className="btn-gold" style={{ justifyContent: 'center' }} onClick={onClose}>
                <Check size={14} /> Complete Weekly Review
              </button>
            </div>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            padding: '10px 18px',
            borderTop: '1px solid #cfc4ae',
            background: '#f3ede0',
          }}
        >
          <button
            className="btn-parchment"
            disabled={stepIdx === 0}
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
          >
            <ArrowLeft size={13} /> Previous
          </button>
          <button
            className="btn-parchment"
            disabled={stepIdx >= stops.length - 1}
            onClick={() => setStepIdx((i) => Math.min(stops.length - 1, i + 1))}
          >
            Next Stop <ArrowRight size={13} />
          </button>
        </div>
      </div>
    </div>
  );
};
