import React, { useState } from 'react';
import {
  BatteryLow,
  Clock,
  Feather,
  HelpCircle,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { EnergyLevel, EngageFilter, RealmState } from '../../shared/types';
import {
  DEFAULT_ENGAGE_FILTER,
  getEngageCandidates,
  getEngageContexts,
  isEngageFilterActive,
  parseSmartCapture,
} from '../lib/gtd';
import { getTagColorClass } from '../lib/colors';

interface CaptureAndEngageBarProps {
  state: RealmState;
  captureInputRef: React.RefObject<HTMLInputElement | null>;
  filter: EngageFilter;
  onChangeFilter: (next: EngageFilter) => void;
  onSmartCapture: (raw: string) => Promise<void>;
  onOpenDoNow: () => void;
}

export const CaptureAndEngageBar: React.FC<CaptureAndEngageBarProps> = ({
  state,
  captureInputRef,
  filter,
  onChangeFilter,
  onSmartCapture,
  onOpenDoNow,
}) => {
  const [raw, setRaw] = useState('');
  const [saving, setSaving] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  const parsed = raw.trim() ? parseSmartCapture(raw, state.regions) : null;
  const candidates = getEngageCandidates(state, filter);
  const engageContexts = getEngageContexts(state);
  const filterActive = isEngageFilterActive(filter);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!raw.trim() || saving) return;
    setSaving(true);
    try {
      await onSmartCapture(raw.trim());
      setRaw('');
      // Keep focus for rapid-fire GTD Mind Sweep!
      captureInputRef.current?.focus();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="gtd-command-strip">
      <div className="gtd-command-row">
        {/* Always-On Rapid Capture Input */}
        <form className="rapid-capture-form" onSubmit={handleSubmit}>
          <Feather size={14} color="#2563eb" style={{ flexShrink: 0 }} />
          <input
            ref={captureInputRef}
            className="rapid-capture-input"
            placeholder="Quick capture… press Enter to dump to Inbox, or add #home @phone 10m !"
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
          />
          <button
            type="button"
            className="btn-ghost"
            style={{ padding: '2px 5px' }}
            title="Show optional shorthand tips"
            onClick={() => setShowHelp((v) => !v)}
          >
            <HelpCircle size={14} />
          </button>
          <button
            type="submit"
            className="btn-wax"
            style={{ padding: '4px 10px', fontSize: 12.5 }}
            disabled={!raw.trim() || saving}
          >
            {parsed?.regionName ? `→ ${parsed.regionName}` : 'Add'}
          </button>
        </form>

        {/* Combinable 4-Criteria GTD Engage Controls */}
        <div className="engage-controls" role="region" aria-label="GTD 4-Criteria Engage Filter">
          <select
            className="engage-select"
            aria-label="Context filter"
            value={filter.context}
            onChange={(e) => onChangeFilter({ ...filter, context: e.target.value })}
          >
            {engageContexts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>

          <div className="engage-group" title="Time Available">
            <Clock size={12} color="#70665a" style={{ marginLeft: 4 }} />
            {[
              { val: null, label: 'Any' },
              { val: 5, label: '≤5m' },
              { val: 15, label: '≤15m' },
              { val: 30, label: '≤30m' },
            ].map((opt) => (
              <button
                key={String(opt.val)}
                type="button"
                className={`engage-pill ${filter.maxMinutes === opt.val ? 'active' : ''}`}
                onClick={() => onChangeFilter({ ...filter, maxMinutes: opt.val })}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="engage-group" title="Energy Available">
            <BatteryLow size={13} color="#70665a" style={{ marginLeft: 4 }} />
            {(
              [
                { val: null, label: 'Any' },
                { val: 'low', label: 'Low' },
                { val: 'medium', label: 'Med' },
                { val: 'high', label: 'Deep' },
              ] as Array<{ val: EnergyLevel | null; label: string }>
            ).map((opt) => (
              <button
                key={String(opt.val)}
                type="button"
                className={`engage-pill ${filter.energy === opt.val ? 'active' : ''}`}
                onClick={() => onChangeFilter({ ...filter, energy: opt.val })}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {filterActive && (
            <button
              type="button"
              className="btn-ghost"
              style={{ padding: '4px 6px', fontSize: 12 }}
              title="Reset Engage filters"
              onClick={() => onChangeFilter(DEFAULT_ENGAGE_FILTER)}
            >
              <RotateCcw size={13} />
            </button>
          )}

          <button
            type="button"
            className="btn-cobalt"
            style={{ padding: '5px 11px', fontSize: 12.5 }}
            onClick={onOpenDoNow}
            title="Show the exact Next Actions you can do right now"
          >
            <Play size={12} /> Do Now ({candidates.length})
          </button>
        </div>
      </div>

      {/* Live Shorthand Preview Strip (only appears while typing!) */}
      {parsed && (
        <div className="capture-preview-strip">
          <Sparkles size={12} color="#2563eb" />
          <span style={{ fontWeight: 600, color: '#1b1917' }}>&ldquo;{parsed.cleanTitle}&rdquo;</span>
          <span className={`tag-badge ${parsed.regionName ? 'deep-focus' : 'next'}`}>
            {parsed.regionName ? `→ ${parsed.regionName} (Quick Next Action)` : '→ Inbox (Clarify later)'}
          </span>
          {parsed.estimatedMinutes && <span className="tag-badge quick-win">{parsed.estimatedMinutes}m</span>}
          {parsed.energy && (
            <span className={`tag-badge ${parsed.energy === 'high' ? 'deep-focus' : parsed.energy === 'low' ? 'low-energy' : 'context'}`}>
              {parsed.energy} energy
            </span>
          )}
          {parsed.flagged && <span className="tag-badge next">Today&apos;s Belt</span>}
          {parsed.waiting && (
            <span className="tag-badge waiting">
              Waiting{parsed.waitingFor ? ` on ${parsed.waitingFor}` : ''}
            </span>
          )}
          {parsed.dueDate && <span className="tag-badge overdue">Due set</span>}
          {parsed.tags
            .filter((t) => t !== 'Waiting')
            .map((t) => (
              <span key={t} className={`tag-badge ${getTagColorClass(t)}`}>
                {t}
              </span>
            ))}
        </div>
      )}

      {/* Optional 1-line Shorthand Cheat Sheet (English & Hebrew) */}
      {showHelp && (
        <div className="capture-preview-strip" style={{ color: '#474038' }}>
          <strong>Shorthand (EN / HE):</strong>
          <span><code>#home #family #work / #בית #משפחה #עבודה</code></span>
          <span>· <code>@home @computer @phone @errands @agenda:Name</code></span>
          <span>· <code>15m / 15ד</code></span>
          <span>· <code>tomorrow / מחר</code></span>
          <span>· <code>!</code> Today</span>
          <span>· <code>waiting on Name / מחכה לשם</code></span>
        </div>
      )}
    </div>
  );
};
