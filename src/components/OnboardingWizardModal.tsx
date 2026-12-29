import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  FolderKanban,
  Link2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type { RealmSettings, RealmState } from '../../shared/types';

interface OnboardingWizardModalProps {
  state: RealmState;
  onRefreshStatus: () => Promise<void>;
  onCompleteSetup: (patch: Partial<RealmSettings>) => Promise<void>;
  onInitializeStarterFolders: () => Promise<void>;
  onStartDemoMode: () => Promise<void>;
}

const CORE_TERRITORIES: Array<{ id: string; title: string; subtitle: string }> = [
  { id: 'reg-home', title: 'The Shire (Northwest)', subtitle: 'e.g. Home, Personal, Household' },
  { id: 'reg-family', title: 'Bay of Belfalas (Southwest)', subtitle: 'e.g. Family, Partner, Friends' },
  { id: 'reg-hobbies', title: 'Fangorn Glade (Center)', subtitle: 'e.g. Hobbies, Health, Learning' },
  { id: 'reg-career', title: 'Rhovanion (Northeast)', subtitle: 'e.g. Career, Growth, Side Projects' },
  { id: 'reg-work', title: 'Eastern Keep (Southeast)', subtitle: 'e.g. Work, Clients, Company' },
];

export const OnboardingWizardModal: React.FC<OnboardingWizardModalProps> = ({
  state,
  onRefreshStatus,
  onCompleteSetup,
  onInitializeStarterFolders,
  onStartDemoMode,
}) => {
  const of = state.omniFocus;
  const [step, setStep] = useState<1 | 2>(1);
  const [busy, setBusy] = useState(false);
  const [mapping, setMapping] = useState<Record<string, string>>(
    state.settings.folderMapping ?? {},
  );

  const folders = of.availableFolders ?? [];

  useEffect(() => {
    if (folders.length > 0 && Object.values(mapping).every((v) => !v)) {
      const auto: Record<string, string> = {};
      CORE_TERRITORIES.forEach((slot, idx) => {
        if (folders[idx]) auto[slot.id] = folders[idx];
      });
      setMapping(auto);
    }
  }, [folders.join('|')]);

  const handleAutoPlace = () => {
    const auto: Record<string, string> = {};
    CORE_TERRITORIES.forEach((slot, idx) => {
      if (folders[idx]) auto[slot.id] = folders[idx];
    });
    setMapping(auto);
  };

  return (
    <div className="modal-backdrop">
      <div className="parchment-panel narrow" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Compass size={20} color="#8c5a18" />
            <div>
              <h2 style={{ margin: 0, fontSize: 20 }}>Welcome to Life Realm Atlas</h2>
              <div style={{ fontSize: 12.5, color: '#61574c', marginTop: 2 }}>
                Connect your OmniFocus 4 Pro database or explore Demo Mode first
              </div>
            </div>
          </div>
          <span className="tag-badge context">Step {step} of 2</span>
        </div>

        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {step === 1 && (
            <>
              <div className="quest-card" style={{ padding: 15 }}>
                <div
                  className="font-display"
                  style={{ fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7 }}
                >
                  <Link2 size={16} color="#2563eb" /> OmniFocus 4 Pro Detection
                </div>
                <div style={{ fontSize: 13.5, color: '#4d4339', marginTop: 8, lineHeight: 1.55 }}>
                  <div>
                    App Installed:{' '}
                    <strong>{of.installed ? `Yes (${of.version || 'detected'})` : 'Not found in /Applications'}</strong>
                  </div>
                  <div>
                    Currently Running: <strong>{of.running ? 'Yes' : 'No — please open OmniFocus 4'}</strong>
                  </div>
                  <div>
                    Automation Permission:{' '}
                    <strong style={{ color: of.proAvailable ? '#15803d' : '#9a5a18' }}>
                      {of.proAvailable ? 'Connected & Ready' : 'Waiting for approval'}
                    </strong>
                  </div>
                </div>

                {of.error && (
                  <div
                    style={{
                      marginTop: 10,
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: '#fef2f2',
                      border: '1px solid #fecaca',
                      fontSize: 12.5,
                      color: '#8f2424',
                    }}
                  >
                    <strong>Permission or Pro check needed:</strong> {of.error}
                    <div style={{ marginTop: 4, color: '#6b3a3a' }}>
                      If macOS blocked access, open{' '}
                      <strong>System Settings → Privacy &amp; Security → Automation</strong> and allow{' '}
                      <strong>Life Realm Atlas</strong> to control <strong>OmniFocus</strong>.
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                  <button
                    className="btn-parchment"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await onRefreshStatus();
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <RefreshCw size={14} />{' '}
                    {of.proAvailable ? 'Re-check OmniFocus' : 'Connect & Request macOS Permission'}
                  </button>

                  {of.proAvailable && (
                    <button className="btn-wax" onClick={() => setStep(2)}>
                      Map My Folders <ArrowRight size={14} />
                    </button>
                  )}
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 12.5,
                  color: '#5c5246',
                  padding: '0 4px',
                }}
              >
                <ShieldCheck size={16} color="#15803d" style={{ flexShrink: 0 }} />
                <span>
                  100% local on your Mac. No cloud accounts, no telemetry—talks directly to OmniFocus via macOS
                  Automation.
                </span>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingTop: 10,
                  borderTop: '1px solid #dfd6c3',
                }}
              >
                <span style={{ fontSize: 12.5, color: '#6b5f52' }}>
                  Don&apos;t have OmniFocus open right now?
                </span>
                <button
                  className="btn-parchment"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await onStartDemoMode();
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Explore Demo Mode First
                </button>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="quest-card" style={{ padding: 14 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <div
                    className="font-display"
                    style={{ fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7 }}
                  >
                    <FolderKanban size={16} color="#8c5a18" /> Assign Your OmniFocus Folders to Middle-earth
                  </div>
                  {folders.length > 0 && (
                    <button className="btn-parchment" style={{ fontSize: 12 }} onClick={handleAutoPlace}>
                      <Wand2 size={12} /> Auto-Place My Folders
                    </button>
                  )}
                </div>

                <p style={{ fontSize: 13, color: '#5c5246', margin: '6px 0 12px' }}>
                  {folders.length > 0
                    ? `Found ${folders.length} top-level folder${folders.length === 1 ? '' : 's'} in OmniFocus. Pick up to 5 core territories—any extra folders automatically claim open Middle-earth regions with zero overlap.`
                    : 'No top-level folders found in OmniFocus yet. You can create 5 starter folders & GTD tags in one click below.'}
                </p>

                {folders.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                    {CORE_TERRITORIES.map((slot) => (
                      <div
                        key={slot.id}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '1fr 1fr',
                          gap: 10,
                          alignItems: 'center',
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 600 }}>{slot.title}</div>
                          <div style={{ fontSize: 11.5, color: '#786c5e' }}>{slot.subtitle}</div>
                        </div>
                        <select
                          className="ink-select"
                          dir="auto"
                          value={mapping[slot.id] ?? ''}
                          onChange={(e) =>
                            setMapping((prev) => ({ ...prev, [slot.id]: e.target.value }))
                          }
                        >
                          <option value="">— Auto / Unassigned —</option>
                          {folders.map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                  paddingTop: 6,
                }}
              >
                <button className="btn-ghost" onClick={() => setStep(1)}>
                  ← Back
                </button>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {folders.length === 0 && (
                    <button
                      className="btn-gold"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onInitializeStarterFolders();
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <Sparkles size={14} /> Create 5 Starter Folders &amp; GTD Tags
                    </button>
                  )}

                  {folders.length > 0 && (
                    <button
                      className="btn-wax"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onCompleteSetup({
                            mode: 'omnifocus',
                            folderMapping: mapping,
                            onboardingCompleted: true,
                          });
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <CheckCircle2 size={14} /> Enter My Live Realm
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
