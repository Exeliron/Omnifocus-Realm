import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Download,
  Link2,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import type { RealmSettings, RealmState } from '../../shared/types';
import type { AppUpdaterController } from '../lib/updater';
import { computeBalanceRose, formatShortDate } from '../lib/gtd';
import { getRegionPalette } from '../lib/colors';

/* ============================================================
   TRAVELER'S CHRONICLE (Warm Log of Closed Loops)
   ============================================================ */
interface ChronicleModalProps {
  state: RealmState;
  onClose: () => void;
}

export const ChronicleModal: React.FC<ChronicleModalProps> = ({ state, onClose }) => {
  const balance = computeBalanceRose(state.regions, state.chronicle, 14);
  const total14d = balance.reduce((acc, b) => acc + b.count, 0);

  const badgeText = (type: string) => {
    switch (type) {
      case 'quick_strike':
        return '2-Min Quick Strike';
      case 'landmark_completed':
        return 'Landmark Finished';
      case 'loop_released':
        return 'Consciously Released';
      case 'region_reviewed':
        return 'Mist Cleared';
      case 'daily_shutdown':
        return 'Day Closed · Win';
      default:
        return 'Wax Seal Stamped';
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="parchment-panel" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <BookOpen size={19} color="#8f3928" />
              <h2 style={{ margin: 0, fontSize: 22 }}>Traveler&apos;s Chronicle</h2>
            </div>
            <div style={{ fontSize: 13.5, color: '#6b5136', marginTop: 2 }}>
              {total14d} loop{total14d === 1 ? '' : 's'} closed in the last 14 days · zero streak pressure, just proof of momentum
            </div>
          </div>
          <button className="btn-ghost" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* 14-Day Horizon Balance Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
            {balance.map(({ region, count }) => {
              const rp = getRegionPalette(region);
              return (
                <div
                  key={region.id}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: rp.soft,
                    border: `1.5px solid ${rp.tint}77`,
                    borderTop: `3.5px solid ${rp.tint}`,
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: rp.accent }}>
                    {region.name}
                  </div>
                  <div className="font-display" style={{ fontSize: 22, fontWeight: 700, marginTop: 2 }}>
                    {count}
                  </div>
                  <div style={{ fontSize: 11.5, color: '#6e6459' }}>closed (14d)</div>
                </div>
              );
            })}
          </div>

          {/* Chronicle Entries */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {state.chronicle.length === 0 ? (
              <div className="quest-card">Your Chronicle awaits its first sealed loop.</div>
            ) : (
              state.chronicle.map((entry) => (
                <div
                  key={entry.id}
                  className="quest-card"
                  style={{
                    padding: '10px 14px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span
                        className={`tag-badge ${
                          entry.type === 'landmark_completed'
                            ? 'next'
                            : entry.type === 'loop_released'
                              ? 'deferred'
                              : ''
                        }`}
                      >
                        {badgeText(entry.type)}
                      </span>
                      {entry.regionName && <span className="tag-badge">{entry.regionName}</span>}
                      {entry.landmarkName && (
                        <span style={{ fontSize: 12, color: '#6b5136' }}>· {entry.landmarkName}</span>
                      )}
                    </div>
                    <div style={{ fontWeight: 600, fontSize: 15.5, marginTop: 4 }}>{entry.title}</div>
                  </div>
                  <div style={{ fontSize: 12.5, color: '#6b5136', whiteSpace: 'nowrap' }}>
                    {formatShortDate(entry.timestamp)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================
   SETTINGS & OMNIFOCUS 4 PRO BRIDGE MODAL
   ============================================================ */
interface SettingsModalProps {
  state: RealmState;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<RealmSettings>) => Promise<void>;
  onInitializeOmniFocus: () => Promise<void>;
  onRenameRegion: (regionId: string, name: string) => Promise<void>;
  onAddRegion: (name: string) => Promise<void>;
  onDeleteRegion?: (regionId: string) => Promise<void>;
  onResetDemo: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onOpenWizard?: () => void;
  updater?: AppUpdaterController;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  state,
  onClose,
  onUpdateSettings,
  onInitializeOmniFocus,
  onRenameRegion,
  onAddRegion,
  onDeleteRegion,
  onResetDemo,
  onRefresh,
  onOpenWizard,
  updater,
}) => {
  const [staleDays, setStaleDays] = useState(state.settings.staleDays);
  const [fogDays, setFogDays] = useState(state.settings.fogDays);
  const [dailyBeltMax, setDailyBeltMax] = useState(state.settings.dailyBeltMax);
  const [dailyMinutesBudget, setDailyMinutesBudget] = useState(
    state.settings.dailyMinutesBudget ?? 180,
  );
  const [folderMapping, setFolderMapping] = useState<Record<string, string>>(
    state.settings.folderMapping ?? {},
  );
  const [regionDrafts, setRegionDrafts] = useState<Record<string, string>>(
    Object.fromEntries(state.regions.map((r) => [r.id, r.name])),
  );
  const [newRegionName, setNewRegionName] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setRegionDrafts(Object.fromEntries(state.regions.map((r) => [r.id, r.name])));
  }, [state.regions]);

  const CORE_MAP_SLOTS: Array<{ id: string; label: string }> = [
    { id: 'reg-home', label: 'The Shire (Northwest)' },
    { id: 'reg-family', label: 'Bay of Belfalas (Southwest)' },
    { id: 'reg-hobbies', label: 'Fangorn (Center)' },
    { id: 'reg-career', label: 'Rhovanion (Northeast)' },
    { id: 'reg-work', label: 'Eastern Keep (Southeast)' },
  ];

  const of = state.omniFocus;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="parchment-panel" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Settings size={19} color="#5b432c" />
            <h2 style={{ margin: 0, fontSize: 21 }}>OmniFocus Bridge &amp; Realm Settings</h2>
          </div>
          <button className="btn-ghost" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* OmniFocus 4 Pro Live Status */}
          <div className="quest-card" style={{ padding: 15 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <div className="font-display" style={{ fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Link2 size={16} /> OmniFocus 4 Pro Mac Bridge
                </div>
                <div style={{ fontSize: 13.5, color: '#5c4632', marginTop: 4 }}>
                  Active Mode:{' '}
                  <strong>{of.mode === 'omnifocus' ? 'Live OmniFocus Sync' : 'Local / Demo Mode'}</strong>
                  {' · '}
                  App Installed: <strong>{of.installed ? `Yes (${of.version || 'found'})` : 'Not detected in /Applications'}</strong>
                  {' · '}
                  Running: <strong>{of.running ? 'Yes' : 'No'}</strong>
                  {' · '}
                  Pro Automation: <strong>{of.proAvailable ? 'Ready' : 'Waiting'}</strong>
                </div>
                {of.error && (
                  <div style={{ fontSize: 12.5, color: '#8f2424', marginTop: 4 }}>{of.error}</div>
                )}
              </div>

              <button className="btn-parchment" onClick={onRefresh}>
                <RefreshCw size={14} /> Check Again
              </button>
              {onOpenWizard && (
                <button
                  className="btn-parchment"
                  onClick={() => {
                    onClose();
                    onOpenWizard();
                  }}
                >
                  <Sparkles size={14} /> Setup Wizard
                </button>
              )}
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <button
                className="btn-wax"
                disabled={busy || !of.installed || !of.running}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onInitializeOmniFocus();
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Sparkles size={14} /> Initialize 5 Folders &amp; GTD Tags in OmniFocus
              </button>

              <button
                className="btn-parchment"
                onClick={() =>
                  onUpdateSettings({
                    mode: state.settings.mode === 'local' ? 'omnifocus' : 'local',
                  })
                }
              >
                Switch to {state.settings.mode === 'local' ? 'OmniFocus Mode' : 'Local / Demo Mode'}
              </button>

              <a
                href="/LifeRealmAtlas.omnijs"
                download="LifeRealmAtlas.omnijs"
                className="btn-parchment"
                style={{ textDecoration: 'none' }}
              >
                Download Open-Map .omnijs
              </a>

              <a
                href="/SyncForecastTag.omnifocusjs"
                download="SyncForecastTag.omnifocusjs"
                className="btn-parchment"
                style={{ textDecoration: 'none' }}
                title="OmniFocus 4 plug-in: auto-syncs arrived Defer dates with your native Forecast Tag"
              >
                Download SyncForecastTag.omnifocusjs
              </a>
            </div>
            {!of.installed && (
              <div style={{ fontSize: 12.5, color: '#6b5136', marginTop: 8 }}>
                Once OmniFocus 4 Pro is installed and open on this Mac, click <strong>Check Again</strong> and then{' '}
                <strong>Initialize 5 Folders &amp; GTD Tags in OmniFocus</strong> (or map your existing folders below).
              </div>
            )}

            {/* Existing OmniFocus Folder Mapper (English or Hebrew folders!) */}
            <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid #dfd6c3' }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
                Map Existing OmniFocus Folders to the 5 Core Realms (Optional — supports Hebrew &amp; English folder names)
              </div>
              {of.availableFolders && of.availableFolders.length > 0 && (
                <datalist id="of-folder-options">
                  {of.availableFolders.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 8 }}>
                {CORE_MAP_SLOTS.map((slot) => (
                  <label key={`map-${slot.id}`} style={{ fontSize: 12 }}>
                    {slot.label} → OmniFocus Folder
                    <input
                      className="ink-input"
                      dir="auto"
                      list="of-folder-options"
                      style={{ marginTop: 3, fontSize: 12.5, padding: '5px 8px' }}
                      placeholder={slot.label.split(' (')[0]}
                      value={folderMapping[slot.id] ?? ''}
                      onChange={(e) =>
                        setFolderMapping((prev) => ({ ...prev, [slot.id]: e.target.value }))
                      }
                    />
                  </label>
                ))}
              </div>
              <button
                className="btn-parchment"
                style={{ marginTop: 8, fontSize: 12 }}
                onClick={() => onUpdateSettings({ folderMapping })}
              >
                Save Folder Mapping
              </button>
            </div>
          </div>

          {/* Smart In-App Auto-Updater */}
          {updater && (
            <div className="quest-card" style={{ padding: 15 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <div className="font-display" style={{ fontSize: 14.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7 }}>
                    <Download size={15} color="#2563eb" /> Smart App Updater
                  </div>
                  <div style={{ fontSize: 12.5, color: '#5c4632', marginTop: 3 }}>
                    {updater.status === 'checking' && 'Checking GitHub Releases for updates…'}
                    {updater.status === 'up-to-date' && 'You are on the latest version.'}
                    {updater.status === 'idle' && 'Checks automatically on launch — installs in-place with 1 click.'}
                    {updater.status === 'available' && (
                      <span>
                        <strong>v{updater.availableVersion}</strong> is ready to install!
                      </span>
                    )}
                    {updater.status === 'downloading' && `Downloading update (${updater.progressPct ?? 0}%)…`}
                    {updater.status === 'installing' && 'Installing update & restarting…'}
                    {updater.status === 'error' && (
                      <span style={{ color: '#8f2424' }}>{updater.error || 'Update check failed'}</span>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  {updater.status === 'available' ? (
                    <button
                      className="btn-wax"
                      onClick={() => void updater.installAndRestart()}
                    >
                      <Download size={14} /> Update &amp; Restart
                    </button>
                  ) : (
                    <button
                      className="btn-parchment"
                      disabled={
                        updater.status === 'checking' ||
                        updater.status === 'downloading' ||
                        updater.status === 'installing'
                      }
                      onClick={() => void updater.checkForUpdates(true)}
                    >
                      <RefreshCw size={14} /> Check for Updates
                    </button>
                  )}
                </div>
              </div>
              {updater.status === 'downloading' && (
                <div
                  style={{
                    marginTop: 10,
                    height: 6,
                    borderRadius: 99,
                    background: '#e5dccb',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${updater.progressPct ?? 0}%`,
                      height: '100%',
                      background: '#2563eb',
                      transition: 'width 150ms ease',
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Map Artwork Style Toggle */}
          <div className="quest-card" style={{ padding: 15, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div>
              <div className="font-display" style={{ fontSize: 14, fontWeight: 700 }}>
                Map Cartography Style
              </div>
              <div style={{ fontSize: 12.5, color: '#61574c' }}>
                Switch between the bespoke hand-drawn Tolkien illustration and pure crisp SVG vector ink.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                className={`lens-chip ${state.settings.mapStyle === 'illustrated' ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ mapStyle: 'illustrated' })}
              >
                Illustrated Tolkien Canvas
              </button>
              <button
                className={`lens-chip ${state.settings.mapStyle === 'vector' ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ mapStyle: 'vector' })}
              >
                Crisp Vector Ink
              </button>
            </div>
          </div>

          {/* Open Loop & Fog Thresholds */}
          <div className="quest-card" style={{ padding: 15 }}>
            <div className="font-display" style={{ fontSize: 14, fontWeight: 700, marginBottom: 10 }}>
              Open-Loop &amp; Fog of War Thresholds
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
              <label style={{ fontSize: 13.5 }}>
                Stale Loop Beacon (days)
                <input
                  type="number"
                  min={1}
                  max={30}
                  className="ink-input"
                  style={{ marginTop: 4 }}
                  value={staleDays}
                  onChange={(e) => setStaleDays(Number(e.target.value))}
                />
              </label>
              <label style={{ fontSize: 13.5 }}>
                Drifting Fog Threshold (days)
                <input
                  type="number"
                  min={1}
                  max={30}
                  className="ink-input"
                  style={{ marginTop: 4 }}
                  value={fogDays}
                  onChange={(e) => setFogDays(Number(e.target.value))}
                />
              </label>
              <label style={{ fontSize: 13.5 }}>
                Today&apos;s Quest Belt Target
                <input
                  type="number"
                  min={1}
                  max={10}
                  className="ink-input"
                  style={{ marginTop: 4 }}
                  value={dailyBeltMax}
                  onChange={(e) => setDailyBeltMax(Number(e.target.value))}
                />
              </label>
              <label style={{ fontSize: 13.5 }}>
                Daily Focus Budget (minutes)
                <input
                  type="number"
                  min={30}
                  max={600}
                  step={15}
                  className="ink-input"
                  style={{ marginTop: 4 }}
                  value={dailyMinutesBudget}
                  onChange={(e) => setDailyMinutesBudget(Number(e.target.value))}
                />
              </label>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 12, flexWrap: 'wrap' }}>
              <button
                className="btn-gold"
                onClick={() =>
                  onUpdateSettings({ staleDays, fogDays, dailyBeltMax, dailyMinutesBudget })
                }
              >
                <CheckCircle2 size={14} /> Save Thresholds
              </button>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={Boolean(state.settings.soundEnabled)}
                  onChange={(e) => onUpdateSettings({ soundEnabled: e.target.checked })}
                />
                Subtle Tactile Sound Effects (opt-in)
              </label>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={state.settings.useForecastTag !== false}
                  onChange={(e) => onUpdateSettings({ useForecastTag: e.target.checked })}
                />
                Sync Today Belt with OmniFocus Forecast Tag
              </label>
            </div>
          </div>

          {/* Manage Regions (Rename or Add Region) */}
          <div className="quest-card" style={{ padding: 15 }}>
            <div className="font-display" style={{ fontSize: 14, fontWeight: 700, marginBottom: 10 }}>
              Manage Regions (Areas of Focus)
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {state.regions.map((r) => {
                const rp = getRegionPalette(r);
                return (
                <div key={r.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: '50%',
                      background: rp.tint,
                      border: `1.5px solid ${rp.accent}`,
                      flexShrink: 0,
                    }}
                  />
                  <input
                    className="ink-input"
                    value={regionDrafts[r.id] ?? r.name}
                    onChange={(e) =>
                      setRegionDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))
                    }
                  />
                  <button
                    className="btn-parchment"
                    disabled={!regionDrafts[r.id]?.trim() || regionDrafts[r.id] === r.name}
                    onClick={() => onRenameRegion(r.id, regionDrafts[r.id].trim())}
                  >
                    Rename
                  </button>
                  {r.theme === 'custom' && onDeleteRegion && (
                    <button
                      className="btn-ghost"
                      style={{ color: '#dc2626', fontSize: 12 }}
                      onClick={() => onDeleteRegion(r.id)}
                      title="Remove area and hide its map slot again"
                    >
                      Hide
                    </button>
                  )}
                </div>
                );
              })}
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newRegionName.trim()) return;
                await onAddRegion(newRegionName.trim());
                setNewRegionName('');
              }}
              style={{ display: 'flex', gap: 8, marginTop: 12 }}
            >
              <input
                className="ink-input"
                dir="auto"
                placeholder={`Reveal a hidden map spot (${Math.max(0, 5 - state.regions.filter((r) => r.theme === 'custom').length)} of 5 left)…`}
                value={newRegionName}
                onChange={(e) => setNewRegionName(e.target.value)}
              />
              <button
                className="btn-parchment"
                type="submit"
                disabled={!newRegionName.trim() || state.regions.filter((r) => r.theme === 'custom').length >= 5}
              >
                <Plus size={14} /> Add Area
              </button>
            </form>
          </div>

          {/* Local Demo Reset */}
          {state.settings.mode === 'local' && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13.5, color: '#6b5136' }}>
                Local Mode saves everything automatically to <code>data/realm-state.json</code>.
              </span>
              <button className="btn-ghost" style={{ color: '#8f2424' }} onClick={onResetDemo}>
                <RotateCcw size={14} /> Reset Demo Realm
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
