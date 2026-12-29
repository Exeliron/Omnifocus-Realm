import React from 'react';
import { Check, Clock, Flame, MapPin, Moon, X } from 'lucide-react';
import type { Quest, RealmState, Region } from '../../shared/types';
import {
  deferPresetIso,
  getBeltTimeSummary,
  getLocalTodayDateStr,
  getTodaysBeltQuests,
} from '../lib/gtd';
import { getRegionPalette } from '../lib/colors';

interface QuestBeltProps {
  state: RealmState;
  onComplete: (quest: Quest) => void;
  onDefer: (quest: Quest, iso: string) => void;
  onUnflag: (quest: Quest) => void;
  onJumpToRegion: (region: Region) => void;
  onReopenDay: () => void;
}

export const QuestBelt: React.FC<QuestBeltProps> = ({
  state,
  onComplete,
  onDefer,
  onUnflag,
  onJumpToRegion,
  onReopenDay,
}) => {
  const beltQuests = getTodaysBeltQuests(state);
  const maxRecommended = state.settings.dailyBeltMax;
  const overloaded = beltQuests.length > maxRecommended;
  const timeSummary = getBeltTimeSummary(beltQuests, state.settings.dailyMinutesBudget ?? 180);
  const isDayClosed = state.shutdownCompletedDate === getLocalTodayDateStr();

  return (
    <div className="quest-belt" role="region" aria-label="Today's Quest Belt">
      <div className="belt-header">
        <div className="belt-title">
          {isDayClosed ? (
            <>
              <Moon size={14} color="#c5b4e3" />
              <span>Day Closed</span>
            </>
          ) : (
            <>
              <Flame size={14} color="#f5b856" />
              <span>Today&apos;s Quest Belt</span>
            </>
          )}
        </div>
        <div className="belt-sub">
          {isDayClosed ? (
            <button
              type="button"
              onClick={onReopenDay}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                color: '#d8c9a8',
                fontSize: 11.5,
                cursor: 'pointer',
                textDecoration: 'underline',
              }}
            >
              Rest well · Reopen
            </button>
          ) : (
            <>
              {beltQuests.length}/{maxRecommended} ·{' '}
              <span
                style={{
                  color: timeSummary.overBudget || overloaded ? '#f5a67f' : '#d8c9a8',
                  fontWeight: timeSummary.overBudget ? 700 : 500,
                }}
                title={`Planned time vs your ${timeSummary.budgetLabel} daily focus budget`}
              >
                {timeSummary.label} / {timeSummary.budgetLabel}
              </span>
            </>
          )}
        </div>
      </div>

      <div className="belt-cards">
        {isDayClosed ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              color: '#d8cfe8',
              fontSize: 13.5,
              padding: '0 8px',
            }}
          >
            You completed your Evening Shutdown Ritual. Close the lid and enjoy your evening — your map will hold everything for tomorrow.
          </div>
        ) : beltQuests.length === 0 ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              color: '#ccb999',
              fontStyle: 'italic',
              fontSize: 13.5,
              padding: '0 8px',
            }}
          >
            Belt is clear — click any Region or Start Day to pin 3–5 quests for today.
          </div>
        ) : (
          beltQuests.map((q) => {
            const region = state.regions.find((r) => r.id === q.regionId);
            const palette = region ? getRegionPalette(region) : null;
            return (
              <div
                key={q.id}
                className="belt-card"
                style={{ borderLeftColor: palette?.tint ?? '#2563eb' }}
              >
                <button
                  className="belt-stamp-btn"
                  title="Complete task"
                  onClick={() => onComplete(q)}
                >
                  <Check size={14} strokeWidth={2.6} />
                </button>
                <div
                  style={{ flex: 1, minWidth: 0, cursor: region ? 'pointer' : 'default' }}
                  onClick={() => region && onJumpToRegion(region)}
                >
                  <div
                    dir="auto"
                    style={{
                      fontSize: 13.5,
                      fontWeight: 600,
                      lineHeight: 1.25,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                    title={q.title}
                  >
                    {q.title}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 11.5,
                      color: '#6e6459',
                      marginTop: 2,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {region && palette && (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 3,
                          fontWeight: 700,
                          color: palette.accent,
                          background: palette.soft,
                          padding: '0 5px',
                          borderRadius: 4,
                        }}
                      >
                        <MapPin size={10} />
                        {region.name}
                      </span>
                    )}
                    {q.estimatedMinutes ? <span>· {q.estimatedMinutes}m</span> : null}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <button
                    className="btn-ghost"
                    style={{ padding: 3 }}
                    title="Snooze to tomorrow"
                    onClick={() => onDefer(q, deferPresetIso(1))}
                  >
                    <Clock size={12} />
                  </button>
                  <button
                    className="btn-ghost"
                    style={{ padding: 3 }}
                    title="Remove from Today's Belt"
                    onClick={() => onUnflag(q)}
                  >
                    <X size={12} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
