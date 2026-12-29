import React, { useState } from 'react';
import {
  Calendar,
  Check,
  Clock,
  Flame,
  Moon,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';
import type { Quest, RealmState, Region } from '../../shared/types';
import {
  deferPresetIso,
  formatShortDate,
  getLocalTodayDateStr,
  getTodaysBeltQuests,
  getUpcomingForecastGroups,
} from '../lib/gtd';
import { getRegionPalette } from '../lib/colors';

/* ============================================================
   1. SUNSAMA-STYLE "END DAY" EVENING SHUTDOWN RITUAL
   ============================================================ */
interface ShutdownRitualModalProps {
  state: RealmState;
  onClose: () => void;
  onCompleteQuest: (q: Quest) => Promise<void>;
  onRollTomorrow: (q: Quest) => Promise<void>;
  onUnpin: (q: Quest) => Promise<void>;
  onFinishShutdown: (winNote: string) => Promise<void>;
}

export const ShutdownRitualModal: React.FC<ShutdownRitualModalProps> = ({
  state,
  onClose,
  onCompleteQuest,
  onRollTomorrow,
  onUnpin,
  onFinishShutdown,
}) => {
  const [winNote, setWinNote] = useState('');
  const [saving, setSaving] = useState(false);

  const remainingBelt = getTodaysBeltQuests(state);
  const todayStr = getLocalTodayDateStr();
  const closedToday = state.chronicle.filter(
    (c) =>
      (c.type === 'quest_completed' ||
        c.type === 'quick_strike' ||
        c.type === 'landmark_completed') &&
      getLocalTodayDateStr(new Date(c.timestamp)) === todayStr,
  );

  const handleCloseDay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await onFinishShutdown(winNote.trim());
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
              <Moon size={18} color="#4d3d68" />
              <h2 style={{ margin: 0, fontSize: 19 }}>End Day — Evening Shutdown Ritual</h2>
            </div>
            <div style={{ fontSize: 12.5, color: '#61574c', marginTop: 2 }}>
              Close or roll over remaining Today items so your mind can truly switch off tonight.
            </div>
          </div>
          <button className="btn-ghost" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <form
          className="panel-body"
          onSubmit={handleCloseDay}
          style={{ display: 'flex', flexDirection: 'column', gap: 14, background: '#f2ece0' }}
        >
          {/* Step 1: Triage Unfinished Today's Belt Items */}
          <section className="of-section">
            <div className="of-section-header">
              <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#5c5246' }}>
                1. Unfinished Today&apos;s Belt ({remainingBelt.length})
              </span>
            </div>
            <div className="of-section-body">
              {remainingBelt.length === 0 ? (
                <div style={{ padding: '8px 10px', fontSize: 13.5, color: '#16a34a', fontWeight: 600 }}>
                  ✓ Today&apos;s Quest Belt is completely clear!
                </div>
              ) : (
                <div className="of-list">
                  {remainingBelt.map((q) => {
                    const reg = state.regions.find((r) => r.id === q.regionId);
                    return (
                      <div key={q.id} className="of-row">
                        <div className="of-row-main">
                          <div className="of-row-title-line">
                            <span className="of-row-title" dir="auto">{q.title}</span>
                            {reg && <span className="of-meta-inline">{reg.name}</span>}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                          <button
                            type="button"
                            className="btn-parchment"
                            style={{ padding: '3px 8px', fontSize: 11.5 }}
                            onClick={() => onCompleteQuest(q)}
                          >
                            <Check size={11} /> Done
                          </button>
                          <button
                            type="button"
                            className="btn-parchment"
                            style={{ padding: '3px 8px', fontSize: 11.5 }}
                            onClick={() => onRollTomorrow(q)}
                          >
                            <Clock size={11} /> Tomorrow
                          </button>
                          <button
                            type="button"
                            className="btn-ghost"
                            style={{ padding: '3px 6px', fontSize: 11.5 }}
                            onClick={() => onUnpin(q)}
                          >
                            Unpin
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Step 2: Loops Closed Today */}
          <section className="of-section quick-actions">
            <div className="of-section-header">
              <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#16a34a' }}>
                2. Loops You Closed Today ({closedToday.length})
              </span>
            </div>
            <div className="of-section-body">
              {closedToday.length === 0 ? (
                <div style={{ padding: '6px 8px', fontSize: 13, color: '#70665a' }}>
                  No stamped completions logged yet today — and that&apos;s okay. Capture any win below.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '2px 8px' }}>
                  {closedToday.slice(0, 6).map((c) => (
                    <div key={c.id} style={{ fontSize: 13, color: '#2c2722' }} dir="auto">
                      ✓ {c.title}
                      {c.regionName && (
                        <span style={{ fontSize: 11.5, color: '#70665a', marginLeft: 6 }}>
                          ({c.regionName})
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Step 3: 1-Line Reflection & Emotional Full Stop */}
          <section className="of-section">
            <div className="of-section-header">
              <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#5c5246' }}>
                3. One-Line Win (Saved to Traveler&apos;s Chronicle)
              </span>
            </div>
            <div className="of-section-body" style={{ padding: 10 }}>
              <input
                className="ink-input"
                dir="auto"
                placeholder="What felt good or moved forward today? (optional)…"
                value={winNote}
                onChange={(e) => setWinNote(e.target.value)}
              />
            </div>
          </section>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 12.5, color: '#61574c' }}>
              Everything else stays safely held in your map until tomorrow.
            </span>
            <button type="submit" className="btn-gold" disabled={saving}>
              <Moon size={14} /> Close Day &amp; Rest
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ============================================================
   2. 7-DAY UPCOMING HORIZON (OMNIFOCUS FORECAST / HEPTABASE)
   ============================================================ */
interface UpcomingHorizonModalProps {
  state: RealmState;
  onClose: () => void;
  onCompleteQuest: (q: Quest) => Promise<void>;
  onToggleFlag: (q: Quest) => Promise<void>;
  onDefer: (q: Quest, iso: string) => Promise<void>;
  onOpenRegion: (reg: Region) => void;
}

export const UpcomingHorizonModal: React.FC<UpcomingHorizonModalProps> = ({
  state,
  onClose,
  onCompleteQuest,
  onToggleFlag,
  onDefer,
  onOpenRegion,
}) => {
  const groups = getUpcomingForecastGroups(state, 7);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="parchment-panel narrow" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Calendar size={18} color="#2563eb" />
              <h2 style={{ margin: 0, fontSize: 19 }}>7-Day Upcoming Horizon</h2>
            </div>
            <div style={{ fontSize: 12.5, color: '#61574c', marginTop: 2 }}>
              Due deadlines &amp; deferred items unlocking over the next 7 days — nothing hiding out of sight.
            </div>
          </div>
          <button className="btn-ghost" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div
          className="panel-body"
          style={{ display: 'flex', flexDirection: 'column', gap: 12, background: '#f2ece0' }}
        >
          {groups.every((g) => g.items.length === 0) ? (
            <div className="of-section quick-actions">
              <div className="of-section-body" style={{ padding: 18, textAlign: 'center', color: '#70665a' }}>
                <Sparkles size={18} style={{ marginBottom: 4 }} />
                <div>Clear horizon — no due deadlines or deferred unlocks scheduled in the next 7 days.</div>
              </div>
            </div>
          ) : (
            groups.map((group) => (
              <section
                key={group.key}
                className={`of-section ${group.key === 'overdue' ? 'stalled-section' : group.key === getLocalTodayDateStr() ? '' : 'quick-actions'}`}
              >
                <div className="of-section-header">
                  <strong
                    style={{
                      fontSize: 13,
                      color: group.key === 'overdue' ? '#dc2626' : '#1b1917',
                    }}
                  >
                    {group.label}
                  </strong>
                  <span style={{ fontSize: 11.5, color: '#70665a' }}>
                    {group.items.length} item{group.items.length === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="of-section-body">
                  {group.items.length === 0 ? (
                    <div style={{ padding: '4px 8px', fontSize: 12.5, color: '#8a8072', fontStyle: 'italic' }}>
                      Nothing due or unlocking today.
                    </div>
                  ) : (
                    <div className="of-list">
                      {group.items.map(({ quest: q, kind, dateIso }) => {
                        const reg = state.regions.find((r) => r.id === q.regionId);
                        return (
                          <div key={`${group.key}-${q.id}`} className="of-row">
                            <button
                              type="button"
                              className={`of-circle ${kind === 'overdue' ? 'overdue' : q.flagged ? 'flagged' : ''}`}
                              title="Complete task"
                              onClick={() => onCompleteQuest(q)}
                            >
                              <Check size={11} strokeWidth={2.8} />
                            </button>

                            <div className="of-row-main">
                              <div className="of-row-title-line">
                                <span className="of-row-title" dir="auto">{q.title}</span>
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
                                {kind === 'unlocking' ? (
                                  <span className="of-wait-chip">
                                    <Unlock size={9} /> Unlocks {formatShortDate(dateIso)}
                                  </span>
                                ) : kind === 'overdue' ? (
                                  <span className="of-date-chip">
                                    Due {formatShortDate(dateIso)}
                                  </span>
                                ) : null}
                              </div>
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
                                title="Defer +1d"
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
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
