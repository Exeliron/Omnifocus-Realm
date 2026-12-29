import React, { useState } from 'react';
import { Anchor, ArrowRight, Compass, Feather, Plus, Sparkles, X } from 'lucide-react';
import type { Landmark, LandmarkIcon, ProjectKind, RealmState, Region } from '../../shared/types';
import { getLandmarkSignals } from '../lib/gtd';
import { getRegionPalette } from '../lib/colors';

/* ============================================================
   REGION OVERVIEW & NEW LANDMARK MODAL
   ============================================================ */
interface RegionModalProps {
  region: Region;
  state: RealmState;
  onClose: () => void;
  onMoveTraveler: (regionId: string) => void;
  onSelectLandmark: (lm: Landmark) => void;
  onCreateLandmark: (input: {
    regionId: string;
    name: string;
    note?: string;
    icon: LandmarkIcon;
    kind: ProjectKind;
    status: 'active' | 'someday';
  }) => Promise<void>;
  onMarkReviewed: (region: Region) => Promise<void>;
}

const ICONS: LandmarkIcon[] = [
  'cottage',
  'hearth',
  'gazebo',
  'garden',
  'workshop',
  'library',
  'signpost',
  'watchtower',
  'keep',
  'bridge',
  'forge',
  'lighthouse',
];

export const RegionModal: React.FC<RegionModalProps> = ({
  region,
  state,
  onClose,
  onMoveTraveler,
  onSelectLandmark,
  onCreateLandmark,
  onMarkReviewed,
}) => {
  const activeLandmarks = state.landmarks.filter(
    (l) => l.regionId === region.id && l.status === 'active',
  );
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [kind, setKind] = useState<ProjectKind>('sequential');
  const [icon, setIcon] = useState<LandmarkIcon>('cottage');
  const isTravelerHere = state.travelerRegionId === region.id;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onCreateLandmark({
      regionId: region.id,
      name: name.trim(),
      note: note.trim() || undefined,
      icon,
      kind,
      status: 'active',
    });
    setName('');
    setNote('');
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="parchment-panel narrow" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <div>
            <h2 style={{ margin: 0, fontSize: 23, color: region.accent }}>{region.name}</h2>
            <div style={{ fontSize: 13.5, color: '#6b5136', marginTop: 2 }}>
              {activeLandmarks.length} active Landmark{activeLandmarks.length === 1 ? '' : 's'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {!isTravelerHere && (
              <button
                className="btn-gold"
                onClick={() => {
                  onMoveTraveler(region.id);
                  onClose();
                }}
              >
                <Compass size={14} /> Move Traveler Here
              </button>
            )}
            <button className="btn-ghost" onClick={onClose} aria-label="Close">
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {activeLandmarks.map((lm) => {
              const sig = getLandmarkSignals(lm, state.quests, state.settings);
              return (
                <div
                  key={lm.id}
                  className={`quest-card ${sig.isStalled ? 'overdue-step' : ''}`}
                  style={{
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                  }}
                  onClick={() => {
                    onClose();
                    onSelectLandmark(lm);
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 16 }}>{lm.name}</div>
                    <div style={{ fontSize: 13, color: '#6b5136' }}>
                      {sig.nextAction
                        ? `Next: ${sig.nextAction.title}`
                        : 'Stalled — click to lay a Next Action'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                    {sig.waitingCount > 0 && <span className="tag-badge waiting">⏳ {sig.waitingCount}</span>}
                    {sig.overdueCount > 0 && <span className="tag-badge overdue">! {sig.overdueCount}</span>}
                    <ArrowRight size={15} color="#6b5136" />
                  </div>
                </div>
              );
            })}
          </div>

          <form
            onSubmit={handleCreate}
            style={{
              padding: 14,
              borderRadius: 9,
              background: 'rgba(235, 220, 189, 0.55)',
              border: '1.5px dashed rgba(83, 62, 43, 0.4)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div className="font-display" style={{ fontSize: 12.5, fontWeight: 700 }}>
              Build a New Landmark (Project) in {region.name}
            </div>
            <input
              className="ink-input"
              placeholder="Project outcome name (e.g. Renovate Closet, Prep System Design)…"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <input
              className="ink-input"
              placeholder="Short vision / note (optional)…"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                className="ink-select"
                style={{ width: 'auto', fontSize: 13 }}
                value={kind}
                onChange={(e) => setKind(e.target.value as ProjectKind)}
              >
                <option value="sequential">Sequential Trail (steps in order)</option>
                <option value="parallel">Parallel Quest Board (any order)</option>
              </select>
              <select
                className="ink-select"
                style={{ width: 'auto', fontSize: 13 }}
                value={icon}
                onChange={(e) => setIcon(e.target.value as LandmarkIcon)}
              >
                {ICONS.map((ic) => (
                  <option key={ic} value={ic}>
                    Icon: {ic}
                  </option>
                ))}
              </select>
              <button className="btn-wax" type="submit" disabled={!name.trim()}>
                <Plus size={14} /> Build Landmark
              </button>
            </div>
          </form>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              className="btn-parchment"
              onClick={async () => {
                await onMarkReviewed(region);
                onClose();
              }}
            >
              <Sparkles size={14} /> Mark {region.name} Reviewed &amp; Clear Mist
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================
   DISTANT ISLES — SOMEDAY / MAYBE MODAL
   ============================================================ */
interface SomedayModalProps {
  state: RealmState;
  onClose: () => void;
  onPromoteLandmark: (landmarkId: string) => Promise<void>;
  onCreateSomeday: (regionId: string, name: string, note?: string) => Promise<void>;
}

export const SomedayModal: React.FC<SomedayModalProps> = ({
  state,
  onClose,
  onPromoteLandmark,
  onCreateSomeday,
}) => {
  const somedayLandmarks = state.landmarks.filter((l) => l.status === 'someday');
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [regionId, setRegionId] = useState(state.regions[0]?.id ?? '');

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="parchment-panel narrow" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Anchor size={18} color="#544432" />
              <h2 style={{ margin: 0, fontSize: 21 }}>Someday / Maybe — Distant Isles</h2>
            </div>
            <div style={{ fontSize: 13.5, color: '#6b5136', marginTop: 2 }}>
              Ideas parked safely off the coast (OmniFocus On Hold). Zero fog, zero guilt.
            </div>
          </div>
          <button className="btn-ghost" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {somedayLandmarks.length === 0 ? (
            <div className="quest-card">No ideas parked on the Distant Isles yet.</div>
          ) : (
            somedayLandmarks.map((lm) => {
              const reg = state.regions.find((r) => r.id === lm.regionId);
              return (
                <div
                  key={lm.id}
                  className="quest-card"
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 16 }}>{lm.name}</div>
                    {lm.note && <div style={{ fontSize: 13.5, color: '#5c4632' }}>{lm.note}</div>}
                    {reg && (() => {
                      const rp = getRegionPalette(reg);
                      return (
                        <span
                          className="tag-badge"
                          style={{ marginTop: 5, background: rp.soft, color: rp.accent, border: `1px solid ${rp.tint}55` }}
                        >
                          {reg.name}
                        </span>
                      );
                    })()}
                  </div>
                  <button
                    className="btn-gold"
                    onClick={() => onPromoteLandmark(lm.id)}
                  >
                    Activate <ArrowRight size={14} />
                  </button>
                </div>
              );
            })
          )}

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!name.trim()) return;
              await onCreateSomeday(regionId, name.trim(), note.trim() || undefined);
              setName('');
              setNote('');
            }}
            style={{
              padding: 13,
              borderRadius: 9,
              background: 'rgba(235, 220, 189, 0.55)',
              border: '1.5px dashed rgba(83, 62, 43, 0.36)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div className="font-display" style={{ fontSize: 12, fontWeight: 700 }}>
              Park a Future Idea on the Distant Isles
            </div>
            <input
              className="ink-input"
              placeholder="Someday idea (e.g. Build backyard pizza oven)…"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <select
                className="ink-select"
                style={{ width: 'auto' }}
                value={regionId}
                onChange={(e) => setRegionId(e.target.value)}
              >
                {state.regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <input
                className="ink-input"
                placeholder="Optional note…"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <button className="btn-parchment" type="submit" disabled={!name.trim()}>
                <Plus size={14} /> Park
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

/* ============================================================
   INSTANT GTD CAPTURE MODAL (Press "N" anywhere!)
   ============================================================ */
interface QuickCaptureModalProps {
  onClose: () => void;
  onCapture: (title: string, note?: string) => Promise<void>;
}

export const QuickCaptureModal: React.FC<QuickCaptureModalProps> = ({ onClose, onCapture }) => {
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      await onCapture(title.trim(), note.trim() || undefined);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="parchment-panel narrow" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Feather size={18} color="#9b2c2c" />
            <h2 style={{ margin: 0, fontSize: 19 }}>Quick Capture to Inbox Pier</h2>
          </div>
          <button className="btn-ghost" onClick={onClose}>
            <X size={19} />
          </button>
        </div>
        <form className="panel-body" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 14, color: '#5c4632' }}>
            Get the open loop out of your head immediately. Clarify it later in <strong>Clear the Mist</strong>.
          </div>
          <input
            autoFocus
            className="ink-input"
            style={{ fontSize: 17 }}
            placeholder="What's on your mind?…"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <textarea
            className="ink-textarea"
            rows={2}
            placeholder="Optional context or link…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
            <button type="button" className="btn-parchment" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-wax" disabled={!title.trim() || saving}>
              Drop Scroll at Inbox Pier
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
