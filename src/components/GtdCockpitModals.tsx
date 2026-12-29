import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Flame,
  Hourglass,
  MessageSquare,
  Play,
  Plus,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type { EngageFilter, Quest, RealmState, Region } from '../../shared/types';
import {
  computeClarityStatus,
  daysSince,
  deferPresetIso,
  formatShortDate,
  getAgendaQuests,
  getAgendaTags,
  getEngageCandidates,
  getWaitingForGroups,
  isOverdue,
} from '../lib/gtd';
import { getRegionPalette } from '../lib/colors';

/* ============================================================
   1. GTD "DO NOW" 4-CRITERIA ACTION PICKER
   ============================================================ */
interface DoNowModalProps {
  state: RealmState;
  filter: EngageFilter;
  onClose: () => void;
  onComplete: (q: Quest) => Promise<void>;
  onDefer: (q: Quest, iso: string) => Promise<void>;
  onToggleFlag: (q: Quest) => Promise<void>;
  onOpenRegion: (region: Region) => void;
}

export const DoNowModal: React.FC<DoNowModalProps> = ({
  state,
  filter,
  onClose,
  onComplete,
  onDefer,
  onToggleFlag,
  onOpenRegion,
}) => {
  const candidates = getEngageCandidates(state, filter);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="parchment-panel narrow" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Play size={17} color="#2563eb" />
              <h2 style={{ margin: 0, fontSize: 19 }}>Do Now — Next Available Actions</h2>
            </div>
            <div style={{ fontSize: 12.5, color: '#61574c', marginTop: 3 }}>
              Filtered by your 4-criteria Engage settings · ranked by Priority (Overdue → Today → Focus Region → Quickest)
            </div>
          </div>
          <button className="btn-ghost" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div
          className="panel-body"
          style={{ display: 'flex', flexDirection: 'column', gap: 2, background: '#faf8f3', padding: '12px 18px 18px' }}
        >
          {candidates.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 24, color: '#70665a' }}>
              <div style={{ fontWeight: 600, color: '#1e1b18', marginBottom: 4 }}>
                No available Next Actions match this exact filter.
              </div>
              <div style={{ fontSize: 13 }}>
                Try widening your Time, Energy, or Context filter in the bar above.
              </div>
            </div>
          ) : (
            <div className="of-list">
              {candidates.map((q, idx) => {
                const reg = state.regions.find((r) => r.id === q.regionId);
                const lm = q.landmarkId ? state.landmarks.find((l) => l.id === q.landmarkId) : null;
                const overdue = isOverdue(q);
                const circleClass = `of-circle ${overdue ? 'overdue' : q.flagged ? 'flagged' : idx === 0 ? 'next' : ''}`;

                return (
                  <div key={q.id} className={`of-row ${idx === 0 ? 'is-next' : ''}`}>
                    <button
                      type="button"
                      className={circleClass}
                      title="Complete task"
                      onClick={() => onComplete(q)}
                    >
                      <Check size={11} strokeWidth={2.8} />
                    </button>

                    <div className="of-row-main">
                      <div className="of-row-title-line">
                        <span className="of-row-title" dir="auto">
                          {q.title}
                        </span>
                        <span className="of-meta-inline">
                          {reg && (() => {
                            const rp = getRegionPalette(reg);
                            return (
                              <button
                                type="button"
                                className="of-icon-btn"
                                style={{
                                  height: 18,
                                  padding: '0 5px',
                                  color: rp.accent,
                                  background: rp.soft,
                                  borderRadius: 4,
                                }}
                                onClick={() => {
                                  onClose();
                                  onOpenRegion(reg);
                                }}
                              >
                                {reg.name}
                              </button>
                            );
                          })()}
                          {lm && <span>· {lm.name}</span>}
                          {q.estimatedMinutes && <span>· {q.estimatedMinutes}m</span>}
                        </span>
                      </div>
                      {overdue && (
                        <div className="of-meta-inline">
                          <span className="of-date-chip">{formatShortDate(q.dueDate)}</span>
                        </div>
                      )}
                    </div>

                    <div className="of-row-actions">
                      <button
                        type="button"
                        className={`of-icon-btn ${q.flagged ? 'active-flag' : ''}`}
                        title={q.flagged ? 'Remove from Today Belt' : 'Pin Today'}
                        onClick={() => onToggleFlag(q)}
                      >
                        <Flame size={13} />
                      </button>
                      <button
                        type="button"
                        className="of-icon-btn"
                        title="Defer to tomorrow"
                        onClick={() => onDefer(q, deferPresetIso(1))}
                      >
                        <Clock size={12} /> +1d
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================
   2. DEDICATED "WAITING FOR" (BY PERSON) & "AGENDAS" COCKPIT
   ============================================================ */
interface WaitingAndAgendasModalProps {
  state: RealmState;
  initialTab?: string;
  onClose: () => void;
  onComplete: (q: Quest) => Promise<void>;
  onAddNextStepAfterWaiting: (q: Quest, nextTitle: string) => Promise<void>;
  onAddAgendaItem: (agendaTag: string, title: string) => Promise<void>;
  onAddCustomAgenda: (personName: string) => Promise<string>;
  onCopyToast: (msg: string) => void;
}

export const WaitingAndAgendasModal: React.FC<WaitingAndAgendasModalProps> = ({
  state,
  initialTab = 'waiting',
  onClose,
  onComplete,
  onAddNextStepAfterWaiting,
  onAddAgendaItem,
  onAddCustomAgenda,
  onCopyToast,
}) => {
  const [tab, setTab] = useState<string>(initialTab);
  const [followUpDrafts, setFollowUpDrafts] = useState<Record<string, string>>({});
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [agendaInput, setAgendaInput] = useState('');
  const [addingPerson, setAddingPerson] = useState(false);
  const [newPersonName, setNewPersonName] = useState('');

  const waitingGroups = getWaitingForGroups(state);
  const agendaTags = getAgendaTags(state);

  const copyFollowUp = (person: string, title: string) => {
    const clean = title.replace(/^waiting\s+(?:on|for)\s+[^ ]+\s*(?:for|to|about)?\s*/i, '');
    const msg = `Hey ${person.split(' ')[0]}, quick check-in on: ${clean} — any update when you have a minute?`;
    navigator.clipboard?.writeText(msg).catch(() => {});
    onCopyToast(`Copied follow-up nudge for ${person}`);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="parchment-panel narrow" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Users size={18} color="#0d9488" />
              <h2 style={{ margin: 0, fontSize: 19 }}>Waiting For &amp; Agendas</h2>
            </div>
            <div style={{ fontSize: 12.5, color: '#61574c', marginTop: 2 }}>
              Close interpersonal open loops — track delegated items and discussion lists
            </div>
          </div>
          <button className="btn-ghost" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        {/* Clean Dynamic Tabs */}
        <div
          style={{
            display: 'flex',
            gap: 6,
            flexWrap: 'wrap',
            alignItems: 'center',
            padding: '10px 22px',
            background: '#ece4d3',
            borderBottom: '1px solid #cfc4ae',
          }}
        >
          <button
            className={`lens-chip ${tab === 'waiting' ? 'active' : ''}`}
            onClick={() => setTab('waiting')}
          >
            <Hourglass size={11} style={{ marginRight: 4 }} />
            Waiting For ({waitingGroups.reduce((a, g) => a + g.quests.length, 0)})
          </button>
          {agendaTags.map((tag) => {
            const count = getAgendaQuests(state, tag).length;
            return (
              <button
                key={tag}
                className={`lens-chip ${tab === tag ? 'active' : ''}`}
                onClick={() => setTab(tag)}
              >
                <MessageSquare size={11} style={{ marginRight: 4 }} />
                {tag} ({count})
              </button>
            );
          })}
          {!addingPerson ? (
            <button
              className="lens-chip"
              style={{ borderStyle: 'dashed' }}
              onClick={() => setAddingPerson(true)}
            >
              <Plus size={11} style={{ marginRight: 3 }} />
              Add Agenda
            </button>
          ) : (
            <form
              style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newPersonName.trim()) return;
                const createdTag = await onAddCustomAgenda(newPersonName.trim());
                setNewPersonName('');
                setAddingPerson(false);
                setTab(createdTag);
              }}
            >
              <input
                autoFocus
                className="ink-input"
                style={{ width: 130, padding: '2px 7px', fontSize: 12 }}
                placeholder="Person name…"
                value={newPersonName}
                onChange={(e) => setNewPersonName(e.target.value)}
              />
              <button className="btn-gold" type="submit" style={{ padding: '3px 8px', fontSize: 11.5 }}>
                Add
              </button>
              <button
                type="button"
                className="btn-ghost"
                style={{ padding: '2px 5px', fontSize: 11.5 }}
                onClick={() => {
                  setAddingPerson(false);
                  setNewPersonName('');
                }}
              >
                <X size={12} />
              </button>
            </form>
          )}
        </div>

        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {tab === 'waiting' && (
            <>
              {waitingGroups.length === 0 ? (
                <div className="quest-card">Nothing currently waiting on other people.</div>
              ) : (
                waitingGroups.map((group) => (
                  <div key={group.person} className="project-section">
                    <div className="project-section-header" style={{ padding: '9px 14px' }}>
                      <strong style={{ fontSize: 14.5, color: '#0f766e' }}>
                        {group.person}
                      </strong>
                      <span className="tag-badge waiting">
                        {group.quests.length} item{group.quests.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="project-section-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {group.quests.map((q) => {
                        const waitDays = daysSince(q.waitingSince || q.updatedAt);
                        return (
                          <div key={q.id} className="quest-card waiting-step">
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                              <div>
                                <div style={{ fontWeight: 600, fontSize: 14 }}>{q.title}</div>
                                <div style={{ fontSize: 12, color: '#4c6566', marginTop: 2 }}>
                                  Waiting {waitDays === 0 ? 'since today' : `${waitDays} days`}
                                </div>
                              </div>
                              <button
                                className="btn-wax"
                                style={{ padding: '4px 9px', fontSize: 12, height: 'fit-content' }}
                                onClick={() => onComplete(q)}
                              >
                                <Check size={13} /> Received
                              </button>
                            </div>

                            <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                              <button
                                className="btn-parchment"
                                style={{ fontSize: 12, padding: '3px 8px' }}
                                onClick={() => copyFollowUp(group.person, q.title)}
                              >
                                <Copy size={11} /> Copy Follow-Up Nudge
                              </button>
                              <button
                                className="btn-ghost"
                                style={{ fontSize: 12, padding: '3px 8px' }}
                                onClick={() => setReplyingId(replyingId === q.id ? null : q.id)}
                              >
                                <Plus size={11} /> Received → Add Next Step
                              </button>
                            </div>

                            {replyingId === q.id && (
                              <form
                                style={{ display: 'flex', gap: 6, marginTop: 8 }}
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  const next = (followUpDrafts[q.id] ?? '').trim();
                                  if (!next) return;
                                  await onAddNextStepAfterWaiting(q, next);
                                  setFollowUpDrafts((p) => ({ ...p, [q.id]: '' }));
                                  setReplyingId(null);
                                }}
                              >
                                <input
                                  autoFocus
                                  className="ink-input"
                                  placeholder="What's your next action now that they replied?"
                                  value={followUpDrafts[q.id] ?? ''}
                                  onChange={(e) =>
                                    setFollowUpDrafts((p) => ({ ...p, [q.id]: e.target.value }))
                                  }
                                />
                                <button className="btn-gold" type="submit">
                                  Save
                                </button>
                              </form>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </>
          )}

          {tab !== 'waiting' && (() => {
            const agendaTag = tab;
            const items = getAgendaQuests(state, agendaTag);
            const personLabel = agendaTag.replace(/^agenda:\s*/i, '').trim() || agendaTag;
            return (
              <>
                <div style={{ fontSize: 13.5, color: '#5c5246' }}>
                  Pull this up next time you talk with <strong>{personLabel}</strong> and check off every open loop together.
                </div>

                {items.length === 0 ? (
                  <div className="quest-card">No open agenda items for {personLabel}.</div>
                ) : (
                  items.map((q) => (
                    <div
                      key={q.id}
                      className={`quest-card ${isOverdue(q) ? 'overdue-step' : ''}`}
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}
                    >
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 14.5 }}>{q.title}</div>
                        <div style={{ fontSize: 12, color: '#70665a', marginTop: 2 }}>
                          {q.waiting ? '⏳ Waiting on them · ' : ''}
                          {q.estimatedMinutes ? `${q.estimatedMinutes}m` : 'Discussion point'}
                        </div>
                      </div>
                      <button
                        className="btn-wax"
                        style={{ padding: '5px 10px', fontSize: 12.5 }}
                        onClick={() => onComplete(q)}
                      >
                        <Check size={13} /> Discussed
                      </button>
                    </div>
                  ))
                )}

                <form
                  style={{ display: 'flex', gap: 8, marginTop: 6 }}
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!agendaInput.trim()) return;
                    await onAddAgendaItem(agendaTag, agendaInput.trim());
                    setAgendaInput('');
                  }}
                >
                  <input
                    className="ink-input"
                    placeholder={`+ Add topic to discuss with ${personLabel}…`}
                    value={agendaInput}
                    onChange={(e) => setAgendaInput(e.target.value)}
                  />
                  <button className="btn-gold" type="submit" disabled={!agendaInput.trim()}>
                    <Plus size={14} /> Add
                  </button>
                </form>
              </>
            );
          })()}
        </div>
      </div>
    </div>
  );
};

/* ============================================================
   3. "MIND LIKE WATER" GTD SYSTEM TRUST CHECKLIST MODAL
   ============================================================ */
interface ClarityModalProps {
  state: RealmState;
  onClose: () => void;
  onFixInbox: () => void;
  onFixOverdue: () => void;
  onStartWeeklyReview: () => void;
}

export const ClarityModal: React.FC<ClarityModalProps> = ({
  state,
  onClose,
  onFixInbox,
  onFixOverdue,
  onStartWeeklyReview,
}) => {
  const clarity = computeClarityStatus(state);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="parchment-panel narrow" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <div>
            <h2 style={{ margin: 0, fontSize: 19 }}>
              GTD System Clarity — {clarity.score} / {clarity.total}
            </h2>
            <div style={{ fontSize: 13, color: '#61574c', marginTop: 2 }}>
              Your brain relaxes into &ldquo;Mind Like Water&rdquo; when these 4 pillars are green.
            </div>
          </div>
          <button className="btn-ghost" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {clarity.pillars.map((p) => (
            <div
              key={p.id}
              className="quest-card"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                background: p.ok ? '#f3f8f4' : '#fffaf2',
                borderColor: p.ok ? '#a9cbb1' : '#d8b47d',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <CheckCircle2 size={18} color={p.ok ? '#16a34a' : '#f59e0b'} />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14.5 }}>{p.label}</div>
                  <div style={{ fontSize: 12.5, color: '#61574c' }}>{p.detail}</div>
                </div>
              </div>
              {!p.ok && (
                <button
                  className="btn-parchment"
                  onClick={() => {
                    onClose();
                    if (p.id === 'inbox') onFixInbox();
                    else if (p.id === 'overdue') onFixOverdue();
                    else onStartWeeklyReview();
                  }}
                >
                  Fix Now
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
