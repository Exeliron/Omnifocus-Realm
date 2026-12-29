import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Compass,
  Download,
  Moon,
  Search,
  Settings,
  Sparkles,
  Stamp,
  Sun,
  Undo2,
  Users,
} from 'lucide-react';
import type { EngageFilter, PlaceholderSlotId, Quest, RealmState, Region } from '../shared/types';
import { CaptureAndEngageBar } from './components/CaptureAndEngageBar';
import { ChronicleModal, SettingsModal } from './components/ChronicleAndSettingsModals';
import { ClearMistModal } from './components/ClearMistModal';
import { OnboardingWizardModal } from './components/OnboardingWizardModal';
import {
  ClarityModal,
  DoNowModal,
  WaitingAndAgendasModal,
} from './components/GtdCockpitModals';
import { ParchmentMap } from './components/ParchmentMap';
import {
  CommandPaletteModal,
  MorningBriefingModal,
  UnstickModal,
} from './components/PowerModals';
import { QuestBelt } from './components/QuestBelt';
import { SomedayModal } from './components/RegionAndSomedayModals';
import { RegionWorkspaceModal } from './components/RegionWorkspaceModal';
import {
  ShutdownRitualModal,
  UpcomingHorizonModal,
} from './components/RitualsAndHorizonModals';
import { WalkRealmModal } from './components/WalkRealmModal';
import { api } from './lib/api';
import {
  computeClarityStatus,
  computeOpenLoopSummary,
  DEFAULT_ENGAGE_FILTER,
  deferPresetIso,
  getLocalTodayDateStr,
  parseSmartCapture,
} from './lib/gtd';
import { playCompletePop, playReviewChime, playUndoTick } from './lib/sound';
import { useAppUpdater } from './lib/updater';

export default function App() {
  const [state, setState] = useState<RealmState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [engageFilter, setEngageFilter] = useState<EngageFilter>(DEFAULT_ENGAGE_FILTER);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);

  const captureInputRef = useRef<HTMLInputElement | null>(null);
  const activeMutationsRef = useRef(0);
  const mutationEpochRef = useRef(0);
  const loadingStateRef = useRef(false);

  // Active modals / overlays
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);
  const [justEmptiedLandmarkId, setJustEmptiedLandmarkId] = useState<string | null>(null);
  const [mistMode, setMistMode] = useState<'closed' | 'all' | 'inbox'>('closed');
  const [walkReviewOpen, setWalkReviewOpen] = useState(false);
  const [reviewHighlightRegionId, setReviewHighlightRegionId] = useState<string | null>(null);
  const [doNowOpen, setDoNowOpen] = useState(false);
  const [waitingAgendasTab, setWaitingAgendasTab] = useState<'closed' | string>('closed');
  const [clarityOpen, setClarityOpen] = useState(false);
  const [somedayOpen, setSomedayOpen] = useState(false);
  const [chronicleOpen, setChronicleOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const updater = useAppUpdater();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [morningOpen, setMorningOpen] = useState(false);
  const [shutdownOpen, setShutdownOpen] = useState(false);
  const [upcomingOpen, setUpcomingOpen] = useState(false);
  const [unstickQuest, setUnstickQuest] = useState<Quest | null>(null);
  const [placementMode, setPlacementMode] = useState(false);

  const [toast, setToast] = useState<{ msg: string; showUndo?: boolean } | null>(null);
  const showToast = useCallback((msg: string, showUndo = false) => {
    setToast({ msg, showUndo });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3600);
  }, []);

  const loadState = useCallback(async (force = false) => {
    if (!force && (activeMutationsRef.current > 0 || loadingStateRef.current)) return;
    loadingStateRef.current = true;
    const epochAtStart = mutationEpochRef.current;
    try {
      const next = await api.getState(force);
      // Ignore stale background poll responses if a mutation ran while this GET was in flight
      if (!force && (activeMutationsRef.current > 0 || mutationEpochRef.current !== epochAtStart)) {
        return;
      }
      setState(next);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Realm state');
    } finally {
      loadingStateRef.current = false;
    }
  }, []);

  useEffect(() => {
    loadState(true);
  }, [loadState]);

  useEffect(() => {
    const onFocus = () => loadState(false);
    window.addEventListener('focus', onFocus);
    const interval = window.setInterval(() => {
      if (state?.omniFocus.mode === 'omnifocus') loadState(false);
    }, 15_000);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.clearInterval(interval);
    };
  }, [loadState, state?.omniFocus.mode]);

  const soundOn = Boolean(state?.settings.soundEnabled);

  const handleUndo = useCallback(async () => {
    try {
      const res = await api.undo();
      setState(res.state);
      playUndoTick(soundOn);
      showToast(`Undid: ${res.undoneLabel}`);
    } catch {
      // Nothing to undo
    }
  }, [showToast, soundOn]);

  // Global Hotkeys: Cmd+K (Palette), Cmd+Z (Undo), N or / (Capture), 1-5 (Direct Region Jump!), Esc (Close)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !inInput) {
        e.preventDefault();
        handleUndo();
        return;
      }

      if (inInput) return;

      // Direct 1-5 instant region jump when no modal is open
      const anyModalOpen =
        Boolean(selectedRegionId) ||
        paletteOpen ||
        morningOpen ||
        shutdownOpen ||
        upcomingOpen ||
        mistMode !== 'closed' ||
        doNowOpen ||
        waitingAgendasTab !== 'closed' ||
        clarityOpen ||
        somedayOpen ||
        chronicleOpen ||
        settingsOpen ||
        Boolean(unstickQuest);

      if (!anyModalOpen && !e.metaKey && !e.ctrlKey && !e.altKey && /^[1-5]$/.test(e.key)) {
        const reg = state?.regions[Number(e.key) - 1];
        if (reg) {
          e.preventDefault();
          setJustEmptiedLandmarkId(null);
          setSelectedRegionId(reg.id);
          return;
        }
      }

      if (e.key === 'n' || e.key === 'N' || e.key === '/') {
        e.preventDefault();
        captureInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        setPlacementMode(false);
        setPaletteOpen(false);
        setMorningOpen(false);
        setShutdownOpen(false);
        setUpcomingOpen(false);
        setUnstickQuest(null);
        setSelectedRegionId(null);
        setMistMode('closed');
        setWalkReviewOpen(false);
        setReviewHighlightRegionId(null);
        setDoNowOpen(false);
        setWaitingAgendasTab('closed');
        setClarityOpen(false);
        setSomedayOpen(false);
        setChronicleOpen(false);
        setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleUndo,
    state?.regions,
    selectedRegionId,
    paletteOpen,
    morningOpen,
    shutdownOpen,
    upcomingOpen,
    mistMode,
    doNowOpen,
    waitingAgendasTab,
    clarityOpen,
    somedayOpen,
    chronicleOpen,
    settingsOpen,
    unstickQuest,
  ]);

  if (!state) {
    return (
      <div
        className="realm-shell"
        style={{ alignItems: 'center', justifyContent: 'center', gap: 12 }}
      >
        <div style={{ fontSize: 18, fontWeight: 600 }}>Loading your map…</div>
        {error && <div style={{ color: '#d93829' }}>{error}</div>}
      </div>
    );
  }

  const openLoops = computeOpenLoopSummary(state);
  const clarity = computeClarityStatus(state);
  const selectedRegion = selectedRegionId
    ? state.regions.find((r) => r.id === selectedRegionId) ?? null
    : null;

  const isLiveOmniFocus = state.omniFocus.mode === 'omnifocus';

  const questMeta = (q: Quest) => {
    const reg = state.regions.find((r) => r.id === q.regionId);
    const lm = state.landmarks.find((l) => l.id === q.landmarkId);
    return {
      title: q.title,
      regionId: reg?.id ?? null,
      regionName: reg?.name,
      landmarkId: lm?.id ?? q.landmarkId ?? null,
      landmarkName: lm?.name,
    };
  };

  const runMutation = async <T,>(
    fn: () => Promise<T>,
    fallbackError: string,
    rethrow = false,
  ): Promise<T | undefined> => {
    activeMutationsRef.current += 1;
    mutationEpochRef.current += 1;
    setPendingSyncCount(activeMutationsRef.current);
    try {
      return await fn();
    } catch (err) {
      showToast(err instanceof Error ? err.message : fallbackError);
      if (rethrow) throw err;
      return undefined;
    } finally {
      activeMutationsRef.current = Math.max(0, activeMutationsRef.current - 1);
      mutationEpochRef.current += 1;
      setPendingSyncCount(activeMutationsRef.current);
    }
  };

  /** Linear-style Optimistic helper: update immediately (<16ms), safe under rapid-fire clicks */
  const runOptimistic = async (
    applyLocal: (prev: RealmState) => RealmState,
    remoteCall: () => Promise<RealmState>,
  ) => {
    activeMutationsRef.current += 1;
    mutationEpochRef.current += 1;
    setPendingSyncCount(activeMutationsRef.current);
    setState((prev) => (prev ? applyLocal(prev) : prev));
    try {
      const confirmed = await remoteCall();
      activeMutationsRef.current = Math.max(0, activeMutationsRef.current - 1);
      mutationEpochRef.current += 1;
      setPendingSyncCount(activeMutationsRef.current);
      if (activeMutationsRef.current === 0) {
        setState(confirmed);
      }
    } catch (err) {
      activeMutationsRef.current = Math.max(0, activeMutationsRef.current - 1);
      mutationEpochRef.current += 1;
      setPendingSyncCount(activeMutationsRef.current);
      showToast(err instanceof Error ? err.message : 'Action failed — synced back');
      if (activeMutationsRef.current === 0) {
        void loadState(true);
      }
    }
  };

  const handleSmartCapture = async (raw: string) => {
    const parsed = parseSmartCapture(raw, state.regions);
    const nowIso = new Date().toISOString();
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    if (parsed.regionId || parsed.hasShorthand) {
      showToast(
        parsed.regionName
          ? `Added to ${parsed.regionName}: "${parsed.cleanTitle}"`
          : `Captured to Inbox: "${parsed.cleanTitle}"`,
      );
      await runOptimistic(
        (prev) => ({
          ...prev,
          quests: [
            ...prev.quests,
            {
              id: tempId,
              landmarkId: null,
              regionId: parsed.regionId,
              title: parsed.cleanTitle,
              status: 'active',
              flagged: Boolean(parsed.flagged),
              waiting: Boolean(parsed.waiting),
              waitingFor: parsed.waitingFor,
              someday: false,
              dueDate: parsed.dueDate ?? null,
              estimatedMinutes: parsed.estimatedMinutes ?? null,
              energy: parsed.energy ?? null,
              tags: parsed.tags,
              order: prev.quests.length,
              createdAt: nowIso,
              updatedAt: nowIso,
            },
          ],
        }),
        () =>
          api.addQuest({
            landmarkId: null,
            regionId: parsed.regionId,
            title: parsed.cleanTitle,
            estimatedMinutes: parsed.estimatedMinutes,
            energy: parsed.energy,
            flagged: parsed.flagged,
            waiting: parsed.waiting,
            waitingFor: parsed.waitingFor,
            dueDate: parsed.dueDate,
            tags: parsed.tags,
          }),
      );
    } else {
      showToast(`Captured to Inbox: "${raw}"`);
      await runOptimistic(
        (prev) => ({
          ...prev,
          quests: [
            ...prev.quests,
            {
              id: tempId,
              landmarkId: null,
              regionId: null,
              title: raw,
              status: 'active',
              flagged: false,
              waiting: false,
              someday: false,
              tags: [],
              order: prev.quests.length,
              createdAt: nowIso,
              updatedAt: nowIso,
            },
          ],
        }),
        () => api.captureInbox(raw),
      );
    }
  };

  const handleCompleteQuest = async (q: Quest, isQuickStrike = false) => {
    activeMutationsRef.current += 1;
    mutationEpochRef.current += 1;
    setPendingSyncCount(activeMutationsRef.current);
    playCompletePop(soundOn);
    setState((prev) =>
      prev
        ? {
            ...prev,
            canUndo: !isLiveOmniFocus,
            quests: prev.quests.map((item) =>
              item.id === q.id
                ? { ...item, status: 'completed', flagged: false, completedAt: new Date().toISOString() }
                : item,
            ),
          }
        : prev,
    );
    showToast(
      isQuickStrike ? `2-Min Quick Strike done: "${q.title}"` : `Completed: "${q.title}"`,
      !isLiveOmniFocus,
    );
    try {
      const res = await api.completeQuest(q.id, { ...questMeta(q), isQuickStrike });
      activeMutationsRef.current = Math.max(0, activeMutationsRef.current - 1);
      mutationEpochRef.current += 1;
      setPendingSyncCount(activeMutationsRef.current);
      if (activeMutationsRef.current === 0) {
        setState(res.state);
      }
      if (res.landmarkNowEmpty && res.landmarkId) {
        setJustEmptiedLandmarkId(res.landmarkId);
        const lm = res.state.landmarks.find((l) => l.id === res.landmarkId);
        if (lm) setSelectedRegionId(lm.regionId);
      }
    } catch (err) {
      activeMutationsRef.current = Math.max(0, activeMutationsRef.current - 1);
      mutationEpochRef.current += 1;
      setPendingSyncCount(activeMutationsRef.current);
      showToast(err instanceof Error ? err.message : 'Complete failed — synced back');
      if (activeMutationsRef.current === 0) {
        void loadState(true);
      }
    }
  };

  const handleDropQuest = async (q: Quest) => {
    showToast(`Released: "${q.title}"`, !isLiveOmniFocus);
    await runOptimistic(
      (prev) => ({
        ...prev,
        canUndo: !isLiveOmniFocus,
        quests: prev.quests.map((item) =>
          item.id === q.id ? { ...item, status: 'dropped', flagged: false } : item,
        ),
      }),
      () => api.dropQuest(q.id, questMeta(q)),
    );
  };

  const handleDeferQuest = async (q: Quest, iso: string) => {
    showToast(`Deferred: "${q.title}"`, !isLiveOmniFocus);
    await runOptimistic(
      (prev) => ({
        ...prev,
        canUndo: !isLiveOmniFocus,
        quests: prev.quests.map((item) =>
          item.id === q.id ? { ...item, deferDate: iso, flagged: false } : item,
        ),
      }),
      () => api.deferQuest(q.id, iso),
    );
  };

  const handleUpdateQuest = async (questId: string, patch: Record<string, unknown>) => {
    await runOptimistic(
      (prev) => ({
        ...prev,
        quests: prev.quests.map((item) =>
          item.id === questId ? ({ ...item, ...patch } as Quest) : item,
        ),
      }),
      () => api.updateQuest(questId, { ...patch, syncForecastTag: state.settings.useForecastTag } as Record<string, unknown>),
    );
  };

  const handleMoveTraveler = async (regionId: string, silent = false) => {
    const target = state.regions.find((r) => r.id === regionId);
    if (!silent && target) showToast(`Focus moved to ${target.name}`);
    await runOptimistic(
      (prev) => ({ ...prev, travelerRegionId: regionId }),
      () => api.moveTraveler(regionId),
    );
  };

  return (
    <div className="realm-shell">
      {/* Top Bar */}
      <header className="top-hud">
        <div className="brand-cluster">
          <div className="brand-crest" title="Life Realm Atlas">
            <Compass size={18} />
          </div>
          <div>
            <h1 className="brand-title">Life Realm Atlas</h1>
            <div className="brand-subtitle">
              <span
                className={`sync-dot ${state.omniFocus.mode === 'omnifocus' ? 'live' : 'local'}`}
              />
              <span>
                {state.omniFocus.mode === 'omnifocus'
                  ? pendingSyncCount > 0
                    ? `Syncing (${pendingSyncCount})…`
                    : 'OmniFocus 4 Pro'
                  : 'Local Mode'}
              </span>
            </div>
          </div>

          <button
            className={`clarity-pill ${clarity.isClear ? 'clear' : ''}`}
            onClick={() => setClarityOpen(true)}
            title="Check the 4 GTD System Trust pillars"
          >
            <CheckCircle2 size={13} color={clarity.isClear ? '#16a34a' : '#d97706'} />
            <span>
              {clarity.isClear ? 'Mind Like Water' : `Clarity ${clarity.score}/${clarity.total}`}
            </span>
          </button>

          {!updater.dismissed &&
            (updater.status === 'available' ||
              updater.status === 'downloading' ||
              updater.status === 'installing') && (
              <button
                className="btn-wax"
                style={{ padding: '4px 10px', fontSize: 12 }}
                disabled={updater.status === 'downloading' || updater.status === 'installing'}
                onClick={() => void updater.installAndRestart()}
                title="Download update in-place and restart Life Realm Atlas"
              >
                <Download size={13} />
                {updater.status === 'downloading'
                  ? `Updating ${updater.progressPct ?? 0}%…`
                  : updater.status === 'installing'
                    ? 'Restarting…'
                    : `Update v${updater.availableVersion}`}
              </button>
            )}
        </div>

        <div className="hud-actions">
          <button
            className="btn-parchment btn-tint-amber"
            onClick={() => setMorningOpen(true)}
            title="60-Second Start My Day morning briefing"
          >
            <Sun size={14} color="#ea580c" /> Start
          </button>

          <button
            className="btn-parchment btn-tint-violet"
            onClick={() => setShutdownOpen(true)}
            title="Evening Shutdown Ritual — roll over loops & close the day"
          >
            <Moon size={13} color="#7c3aed" /> End Day
          </button>

          <button
            className="btn-parchment btn-tint-blue"
            onClick={() => setUpcomingOpen(true)}
            title="7-Day Upcoming Horizon (Due deadlines & deferred unlocks)"
          >
            <Calendar size={13} color="#2563eb" /> 7d
          </button>

          <button
            className="btn-wax"
            onClick={() => setMistMode('all')}
            title="GTD Clarify & Open-Loop Triage"
          >
            <Sparkles size={14} />
            Clarify
            {openLoops.totalOpenLoops > 0 && (
              <span
                className="badge-pill"
                style={{ background: '#ffffff', color: '#d93829' }}
              >
                {openLoops.totalOpenLoops}
              </span>
            )}
          </button>

          <button
            className="btn-parchment btn-tint-teal"
            onClick={() => setWaitingAgendasTab('waiting')}
            title="Waiting For (by person) & Agendas"
          >
            <Users size={14} color="#0d9488" />
            Waiting
            {openLoops.waitingCount > 0 && (
              <span
                className="badge-pill"
                style={{ background: '#0d9488', color: '#ffffff' }}
              >
                {openLoops.waitingCount}
              </span>
            )}
          </button>

          <button
            className="btn-gold"
            onClick={() => setWalkReviewOpen((v) => !v)}
            title="3-Phase GTD Weekly Review with Mind Sweep"
          >
            <Compass size={14} /> Review
          </button>

          <button
            className="btn-parchment"
            onClick={() => setPaletteOpen(true)}
            title="Command Palette (Cmd+K)"
          >
            <Search size={13} /> <kbd style={{ fontSize: 11, opacity: 0.7 }}>⌘K</kbd>
          </button>

          {state.canUndo && (
            <button
              className="btn-parchment"
              onClick={handleUndo}
              title={`Undo: ${state.lastUndoLabel ?? 'Last action'} (Cmd+Z)`}
            >
              <Undo2 size={13} />
            </button>
          )}

          <button
            className="btn-parchment"
            onClick={() => setChronicleOpen(true)}
            title="Chronicle of closed loops"
          >
            <BookOpen size={14} />
          </button>

          <button
            className="btn-parchment"
            onClick={() => setSettingsOpen(true)}
            title="OmniFocus Bridge & Settings"
          >
            <Settings size={14} />
          </button>
        </div>
      </header>

      {/* Always-On Rapid Capture Bar + Combinable 4-Criteria GTD Engage Controls */}
      <CaptureAndEngageBar
        state={state}
        captureInputRef={captureInputRef}
        filter={engageFilter}
        onChangeFilter={setEngageFilter}
        onSmartCapture={handleSmartCapture}
        onOpenDoNow={() => setDoNowOpen(true)}
      />

      {/* Bespoke 10-Realm Tolkien Map + Zoom-to-Cursor + Smart Hover Previews */}
      <main className="map-stage">
        <ParchmentMap
          state={state}
          engageFilter={engageFilter}
          reviewHighlightRegionId={reviewHighlightRegionId}
          placementMode={placementMode}
          onTogglePlacementMode={setPlacementMode}
          onSelectRegion={(reg) => {
            setJustEmptiedLandmarkId(null);
            setSelectedRegionId(reg.id);
          }}
          onMoveTraveler={(regionId) => handleMoveTraveler(regionId)}
          onCreateRegionAtSlot={async (name: string, slotId?: PlaceholderSlotId) => {
            await runMutation(async () => {
              const res = await api.addRegion(name, slotId);
              setState(res.state);
              showToast(`Revealed "${res.created.name}" on the map`, !isLiveOmniFocus);
            }, 'Failed to add area');
          }}
          onOpenInbox={() => setMistMode('inbox')}
          onOpenSomeday={() => setSomedayOpen(true)}
        />
      </main>

      {/* Today's Quest Belt (with 3h Time Budget & Single-Action Click Fix!) */}
      <QuestBelt
        state={state}
        onComplete={(q) => handleCompleteQuest(q)}
        onDefer={handleDeferQuest}
        onUnflag={(q) => handleUpdateQuest(q.id, { flagged: false })}
        onJumpToRegion={(reg) => {
          setJustEmptiedLandmarkId(null);
          setSelectedRegionId(reg.id);
        }}
        onReopenDay={async () => {
          const next = await api.reopenDay();
          setState(next);
          showToast('Day reopened');
        }}
      />

      {/* Feedback Toast with One-Click Undo */}
      {toast && (
        <div className="wax-toast" role="status">
          <Stamp size={15} color="#e5a946" />
          <span>{toast.msg}</span>
          {toast.showUndo && state.canUndo && (
            <button
              type="button"
              onClick={handleUndo}
              style={{
                marginLeft: 4,
                padding: '2px 8px',
                borderRadius: 99,
                border: '1px solid rgba(250, 247, 239, 0.35)',
                background: 'rgba(250, 247, 239, 0.14)',
                color: '#faf7ef',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}

      {/* Unified Region Workspace */}
      {selectedRegion && (
        <RegionWorkspaceModal
          region={selectedRegion}
          state={state}
          engageFilter={engageFilter}
          justEmptiedLandmarkId={justEmptiedLandmarkId}
          onClearFilter={() => setEngageFilter(DEFAULT_ENGAGE_FILTER)}
          onClose={() => {
            setSelectedRegionId(null);
            setJustEmptiedLandmarkId(null);
          }}
          onMoveTraveler={(regionId) => handleMoveTraveler(regionId)}
          onMarkReviewed={async (reg: Region) => {
            await runMutation(async () => {
              const next = await api.markRegionReviewed(reg.id, reg.name);
              setState(next);
              playReviewChime(soundOn);
              showToast(`Marked ${reg.name} reviewed`);
            }, 'Failed to mark reviewed');
          }}
          onCreateLandmark={async (input) => {
            await runMutation(async () => {
              const next = await api.createLandmark(input);
              setState(next);
              showToast(`Created project "${input.name}"`);
            }, 'Failed to create project');
          }}
          onUpdateLandmark={async (landmarkId, patch) => {
            await runMutation(async () => {
              const next = await api.updateLandmark(landmarkId, patch);
              setState(next);
              if (patch.status === 'completed') {
                playReviewChime(soundOn);
                showToast('Project completed!');
              } else if (patch.status === 'someday') showToast('Moved to Someday / Maybe');
              else if (patch.status === 'active') showToast('Activated project');
            }, 'Failed to update project');
          }}
          onAddQuest={async (input) => {
            await runMutation(async () => {
              const next = await api.addQuest(input);
              setState(next);
              setJustEmptiedLandmarkId(null);
              showToast('Added next action');
            }, 'Failed to add next action');
          }}
          onCompleteQuest={(q) => handleCompleteQuest(q)}
          onDropQuest={handleDropQuest}
          onDeferQuest={handleDeferQuest}
          onUpdateQuest={handleUpdateQuest}
          onReorderQuest={async (input) => {
            await runMutation(async () => {
              const next = await api.reorderQuest(input);
              setState(next);
              showToast('Reordered task', !isLiveOmniFocus);
            }, 'Failed to reorder task');
          }}
          onChainQuestAfter={async (questId, afterQuestId) => {
            await runMutation(async () => {
              const res = await api.chainQuestAfter(questId, afterQuestId);
              setState(res.state);
              const msg = res.createdProject
                ? `Created sequential chain "${res.projectName}"`
                : res.switchedToSequential
                  ? `Switched "${res.projectName}" to Sequential & chained action`
                  : `Chained sequentially inside "${res.projectName}"`;
              showToast(msg, !isLiveOmniFocus);
            }, 'Failed to chain action sequentially');
          }}
          onOpenUnstick={(q) => setUnstickQuest(q)}
          onDeleteRegion={async (regionId) => {
            await runMutation(async () => {
              const next = await api.deleteRegion(regionId);
              setState(next);
              setSelectedRegionId(null);
              showToast('Area removed & map spot hidden again', !isLiveOmniFocus);
            }, 'Failed to remove area');
          }}
        />
      )}

      {/* Evening Shutdown Ritual ("End Day") */}
      {shutdownOpen && (
        <ShutdownRitualModal
          state={state}
          onClose={() => setShutdownOpen(false)}
          onCompleteQuest={(q) => handleCompleteQuest(q)}
          onRollTomorrow={(q) => handleDeferQuest(q, deferPresetIso(1))}
          onUnpin={(q) => handleUpdateQuest(q.id, { flagged: false })}
          onFinishShutdown={async (winNote) => {
            const next = await api.completeShutdown(winNote, getLocalTodayDateStr());
            setState(next);
            playReviewChime(soundOn);
            showToast('Day closed peacefully — rest well');
          }}
        />
      )}

      {/* 7-Day Upcoming Horizon ("Forecast") */}
      {upcomingOpen && (
        <UpcomingHorizonModal
          state={state}
          onClose={() => setUpcomingOpen(false)}
          onCompleteQuest={(q) => handleCompleteQuest(q)}
          onToggleFlag={(q) => handleUpdateQuest(q.id, { flagged: !q.flagged })}
          onDefer={handleDeferQuest}
          onOpenRegion={(reg) => setSelectedRegionId(reg.id)}
        />
      )}

      {/* Cmd+K Command Palette */}
      {paletteOpen && (
        <CommandPaletteModal
          state={state}
          onClose={() => setPaletteOpen(false)}
          onSelectRegion={(reg) => setSelectedRegionId(reg.id)}
          onOpenMorning={() => setMorningOpen(true)}
          onOpenClarify={() => setMistMode('all')}
          onOpenDoNow={() => setDoNowOpen(true)}
          onOpenWaiting={() => setWaitingAgendasTab('waiting')}
          onOpenWeeklyReview={() => setWalkReviewOpen(true)}
          onOpenShutdown={() => setShutdownOpen(true)}
          onOpenUpcoming={() => setUpcomingOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenAddArea={() => setPlacementMode(true)}
          onUndo={handleUndo}
          onCompleteQuest={(q) => handleCompleteQuest(q)}
        />
      )}

      {/* Start My Day 60-Second Briefing */}
      {morningOpen && (
        <MorningBriefingModal
          state={state}
          onClose={() => setMorningOpen(false)}
          onToggleFlag={(q) => handleUpdateQuest(q.id, { flagged: !q.flagged })}
          onDefer={handleDeferQuest}
          onMoveTraveler={(regionId) => handleMoveTraveler(regionId, true)}
          onOpenClarify={() => setMistMode('inbox')}
        />
      )}

      {/* Unstick Loop Splitter */}
      {unstickQuest && (
        <UnstickModal
          quest={unstickQuest}
          onClose={() => setUnstickQuest(null)}
          onConfirm={async (steps, newProjectName) => {
            await runMutation(
              async () => {
                const next = await api.unstickQuest(unstickQuest.id, { steps, newProjectName });
                setState(next);
                showToast(`Split into ${steps.length} micro-steps`, !isLiveOmniFocus);
              },
              'Failed to split into micro-steps',
              true,
            );
          }}
        />
      )}

      {/* Do Now Action Picker */}
      {doNowOpen && (
        <DoNowModal
          state={state}
          filter={engageFilter}
          onClose={() => setDoNowOpen(false)}
          onComplete={(q) => handleCompleteQuest(q)}
          onDefer={handleDeferQuest}
          onToggleFlag={(q) => handleUpdateQuest(q.id, { flagged: !q.flagged })}
          onOpenRegion={(reg) => setSelectedRegionId(reg.id)}
        />
      )}

      {/* Waiting For & Agendas Cockpit */}
      {waitingAgendasTab !== 'closed' && (
        <WaitingAndAgendasModal
          state={state}
          initialTab={waitingAgendasTab}
          onClose={() => setWaitingAgendasTab('closed')}
          onComplete={(q) => handleCompleteQuest(q)}
          onAddNextStepAfterWaiting={async (q, nextTitle) => {
            await runMutation(async () => {
              await handleCompleteQuest(q);
              const next = await api.addQuest({
                landmarkId: q.landmarkId,
                regionId: q.regionId,
                title: nextTitle,
              });
              setState(next);
              showToast(`Added next step: "${nextTitle}"`);
            }, 'Failed to add next step');
          }}
          onAddAgendaItem={async (agendaTag, title) => {
            await runMutation(async () => {
              const personName = agendaTag.replace(/^agenda:\s*/i, '').trim().toLowerCase();
              const targetRegion = state.regions.find((r) =>
                r.name.toLowerCase().includes(personName),
              );
              const next = await api.addQuest({
                landmarkId: null,
                regionId: targetRegion?.id ?? state.travelerRegionId ?? state.regions[0]?.id ?? null,
                title,
                tags: [agendaTag],
              });
              setState(next);
              showToast(`Added to ${agendaTag}`);
            }, 'Failed to add agenda item');
          }}
          onAddCustomAgenda={async (personName) => {
            const normalized = /^agenda:\s*/i.test(personName)
              ? `Agenda: ${personName.replace(/^agenda:\s*/i, '').trim()}`
              : `Agenda: ${personName.trim()}`;
            const existing = state.settings.customAgendas ?? [];
            if (!existing.some((t) => t.toLowerCase() === normalized.toLowerCase())) {
              const next = await api.updateSettings({
                customAgendas: [...existing, normalized],
              });
              setState(next);
            }
            showToast(`Added ${normalized}`);
            return normalized;
          }}
          onCopyToast={(m) => showToast(m)}
        />
      )}

      {/* Mind Like Water Clarity Checklist */}
      {clarityOpen && (
        <ClarityModal
          state={state}
          onClose={() => setClarityOpen(false)}
          onFixInbox={() => setMistMode('inbox')}
          onFixOverdue={() => setMistMode('all')}
          onStartWeeklyReview={() => setWalkReviewOpen(true)}
        />
      )}

      {/* Binary GTD Clarify Tree + Verb Coach */}
      {mistMode !== 'closed' && (
        <ClearMistModal
          state={state}
          inboxOnly={mistMode === 'inbox'}
          onClose={() => setMistMode('closed')}
          onQuickStrike={async (q) => {
            await handleCompleteQuest(q, true);
          }}
          onComplete={async (q) => {
            await handleCompleteQuest(q, false);
          }}
          onDrop={handleDropQuest}
          onDefer={handleDeferQuest}
          onClarifyPlace={async (q, payload) => {
            if (!payload.landmarkId && payload.newLandmarkName) {
              await runMutation(
                async () => {
                  const afterCreate = await api.createLandmark({
                    regionId: payload.regionId,
                    name: payload.newLandmarkName!,
                    outcome: payload.newLandmarkOutcome,
                    kind: 'sequential',
                    status: 'active',
                  });
                  const created = afterCreate.landmarks.find(
                    (l) => l.name === payload.newLandmarkName && l.regionId === payload.regionId,
                  );
                  const next = await api.updateQuest(q.id, {
                    title: payload.title,
                    regionId: payload.regionId,
                    landmarkId: created?.id ?? null,
                    estimatedMinutes: payload.estimatedMinutes,
                    energy: payload.energy,
                    waiting: payload.waiting,
                    waitingFor: payload.waitingFor,
                    flagged: payload.flagged,
                    tags: payload.tags,
                  });
                  setState(next);
                  showToast(`Clarified: "${payload.title}"`);
                },
                'Failed to clarify item',
                true,
              );
              return;
            }

            showToast(`Clarified: "${payload.title}"`);
            await runOptimistic(
              (prev) => ({
                ...prev,
                quests: prev.quests.map((item) =>
                  item.id === q.id
                    ? {
                        ...item,
                        title: payload.title,
                        regionId: payload.regionId,
                        landmarkId: payload.landmarkId,
                        estimatedMinutes: payload.estimatedMinutes,
                        energy: payload.energy,
                        waiting: payload.waiting,
                        waitingFor: payload.waitingFor,
                        flagged: payload.flagged,
                        tags: payload.tags,
                        updatedAt: new Date().toISOString(),
                      }
                    : item,
                ),
              }),
              () =>
                api.updateQuest(q.id, {
                  title: payload.title,
                  regionId: payload.regionId,
                  landmarkId: payload.landmarkId,
                  estimatedMinutes: payload.estimatedMinutes,
                  energy: payload.energy,
                  waiting: payload.waiting,
                  waitingFor: payload.waitingFor,
                  flagged: payload.flagged,
                  tags: payload.tags,
                }),
            );
          }}
          onSendSomeday={async (q, regionId, title) => {
            const nowIso = new Date().toISOString();
            const tempLmId = `temp-lm-${Date.now()}`;
            showToast(`Parked "${title}" in Someday / Maybe`);
            await runOptimistic(
              (prev) => ({
                ...prev,
                quests: prev.quests.map((item) =>
                  item.id === q.id ? { ...item, status: 'dropped', flagged: false } : item,
                ),
                landmarks: [
                  ...prev.landmarks,
                  {
                    id: tempLmId,
                    regionId,
                    name: title,
                    icon: 'garden',
                    kind: 'parallel',
                    status: 'someday',
                    x: 1180,
                    y: 700,
                    createdAt: nowIso,
                    updatedAt: nowIso,
                  },
                ],
              }),
              () =>
                api.createLandmark({
                  regionId,
                  name: title,
                  status: 'someday',
                  kind: 'parallel',
                  sourceQuestId: q.id,
                }),
            );
          }}
        />
      )}

      {/* 3-Phase Weekly Review */}
      {walkReviewOpen && (
        <WalkRealmModal
          state={state}
          onClose={() => {
            setWalkReviewOpen(false);
            setReviewHighlightRegionId(null);
          }}
          onHighlightRegion={setReviewHighlightRegionId}
          onMoveTraveler={(regionId) => handleMoveTraveler(regionId, true)}
          onMarkRegionReviewed={async (reg) => {
            await runMutation(async () => {
              const next = await api.markRegionReviewed(reg.id, reg.name);
              setState(next);
              playReviewChime(soundOn);
              showToast(`Reviewed ${reg.name}`);
            }, 'Failed to mark reviewed');
          }}
          onAddNextAction={async (landmarkId, title) => {
            await runMutation(async () => {
              const next = await api.addQuest({ landmarkId, title });
              setState(next);
              showToast(`Added next action: "${title}"`);
            }, 'Failed to add next action');
          }}
          onUpdateLandmark={async (landmarkId, patch) => {
            await runMutation(async () => {
              const next = await api.updateLandmark(landmarkId, patch);
              setState(next);
            }, 'Failed to update project');
          }}
          onCaptureMindSweep={async (title) => {
            await runMutation(async () => {
              const next = await api.captureInbox(title);
              setState(next);
              showToast(`Mind Sweep dumped to Inbox: "${title}"`);
            }, 'Mind Sweep capture failed');
          }}
          onOpenInbox={() => setMistMode('inbox')}
        />
      )}

      {/* Someday / Maybe Modal */}
      {somedayOpen && (
        <SomedayModal
          state={state}
          onClose={() => setSomedayOpen(false)}
          onPromoteLandmark={async (landmarkId) => {
            await runMutation(async () => {
              const next = await api.updateLandmark(landmarkId, { status: 'active' });
              setState(next);
              showToast('Activated project!');
            }, 'Failed to activate project');
          }}
          onCreateSomeday={async (regionId, name, note) => {
            await runMutation(async () => {
              const next = await api.createLandmark({
                regionId,
                name,
                note,
                status: 'someday',
              });
              setState(next);
              showToast(`Parked "${name}" in Someday / Maybe`);
            }, 'Failed to park Someday idea');
          }}
        />
      )}

      {/* Chronicle Modal */}
      {chronicleOpen && (
        <ChronicleModal state={state} onClose={() => setChronicleOpen(false)} />
      )}

      {/* Settings & OmniFocus Bridge Modal */}
      {settingsOpen && (
        <SettingsModal
          state={state}
          onClose={() => setSettingsOpen(false)}
          onUpdateSettings={async (patch) => {
            await runMutation(async () => {
              const next = await api.updateSettings(patch);
              setState(next);
              showToast('Settings saved');
            }, 'Failed to save settings');
          }}
          onInitializeOmniFocus={async () => {
            await runMutation(async () => {
              const res = await api.initializeOmniFocus();
              setState(res.state);
              showToast(
                `Connected OmniFocus! Created ${res.result.createdFolders.length} folders & ${res.result.createdTags.length} tags.`,
              );
            }, 'OmniFocus connection failed');
          }}
          onRenameRegion={async (regionId, name) => {
            await runMutation(async () => {
              const next = await api.renameRegion(regionId, name);
              setState(next);
              showToast(`Renamed region to "${name}"`);
            }, 'Failed to rename region');
          }}
          onAddRegion={async (name) => {
            await runMutation(async () => {
              const res = await api.addRegion(name);
              setState(res.state);
              showToast(`Revealed "${res.created.name}" on the map`, !isLiveOmniFocus);
            }, 'Failed to add region');
          }}
          onDeleteRegion={async (regionId) => {
            await runMutation(async () => {
              const next = await api.deleteRegion(regionId);
              setState(next);
              showToast('Area removed & map spot hidden again', !isLiveOmniFocus);
            }, 'Failed to remove region');
          }}
          onResetDemo={async () => {
            await runMutation(async () => {
              const next = await api.resetDemo();
              setState(next);
              showToast('Demo data restored');
            }, 'Failed to reset demo');
          }}
          onRefresh={async () => {
            await loadState(true);
            showToast('Checked OmniFocus status');
          }}
          onOpenWizard={() => setWizardOpen(true)}
          updater={updater}
        />
      )}

      {/* First-Run OmniFocus Setup Wizard */}
      {(wizardOpen || state.settings.onboardingCompleted === false) && (
        <OnboardingWizardModal
          state={state}
          onRefreshStatus={async () => {
            await loadState(true);
          }}
          onCompleteSetup={async (patch) => {
            await runMutation(async () => {
              const next = await api.updateSettings(patch);
              setState(next);
              setWizardOpen(false);
              showToast('Connected to your live OmniFocus realm!');
            }, 'Failed to save setup');
          }}
          onInitializeStarterFolders={async () => {
            await runMutation(async () => {
              const res = await api.initializeOmniFocus();
              const next = await api.updateSettings({ onboardingCompleted: true });
              setState(next);
              setWizardOpen(false);
              showToast(
                `Created ${res.result.createdFolders.length} folders & ${res.result.createdTags.length} tags in OmniFocus!`,
              );
            }, 'OmniFocus initialization failed');
          }}
          onStartDemoMode={async () => {
            await runMutation(async () => {
              const next = await api.updateSettings({
                mode: 'local',
                onboardingCompleted: true,
              });
              setState(next);
              setWizardOpen(false);
              showToast('Exploring Demo Mode — connect OmniFocus anytime in Settings');
            }, 'Failed to enter Demo Mode');
          }}
        />
      )}
    </div>
  );
}
