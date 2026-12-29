import React, { useEffect, useRef, useState } from 'react';
import { Calendar, Hourglass, Maximize2, Minus, Plus, X } from 'lucide-react';
import type { EngageFilter, PlaceholderSlotId, RealmState, Region } from '../../shared/types';
import {
  computeBalanceRose,
  daysSince,
  formatShortDate,
  getRegionPreviewNextActions,
  getRegionSignals,
  isEngageFilterActive,
  isInboxQuest,
  isOverdue,
} from '../lib/gtd';
import { getRegionPalette } from '../lib/colors';

interface ParchmentMapProps {
  state: RealmState;
  engageFilter: EngageFilter;
  reviewHighlightRegionId?: string | null;
  placementMode: boolean;
  onTogglePlacementMode: (next: boolean) => void;
  onSelectRegion: (region: Region) => void;
  onMoveTraveler: (regionId: string) => void;
  onCreateRegionAtSlot: (name: string, slotId?: PlaceholderSlotId) => Promise<void>;
  onOpenInbox: () => void;
  onOpenSomeday: () => void;
}

/**
 * Pixel-calibrated anchors matching the 5 core Middle-earth realms on /tolkien-map.jpg (1400x788)
 */
const CORE_ANCHORS: Record<
  string,
  { x: number; y: number; hitPath: string; compassShort: string }
> = {
  hearth: {
    // HOME — Eriador / The Shire Crossroads
    x: 468,
    y: 258,
    hitPath:
      'M 378 168 C 448 148, 565 158, 596 218 C 610 278, 578 338, 495 348 C 412 356, 365 318, 358 255 C 354 210, 360 180, 378 168 Z',
    compassShort: 'Home',
  },
  haven: {
    // FAMILY — Gondor / Sunlit Bay of Belfalas
    x: 605,
    y: 578,
    hitPath:
      'M 465 512 C 545 488, 700 498, 738 552 C 752 606, 712 652, 618 660 C 522 666, 458 632, 448 575 C 442 540, 448 522, 465 512 Z',
    compassShort: 'Family',
  },
  woods: {
    // HOBBIES — Rohan / Fangorn Glade
    x: 762,
    y: 444,
    hitPath:
      'M 664 382 C 724 364, 836 374, 864 422 C 876 470, 842 512, 768 518 C 698 524, 654 488, 650 438 C 648 406, 653 390, 664 382 Z',
    compassShort: 'Hobbies',
  },
  frontier: {
    // CAREER — Northern Rhovanion / Iron Hills Plains
    x: 1055,
    y: 245,
    hitPath:
      'M 942 162 C 1020 142, 1148 152, 1182 212 C 1196 268, 1158 322, 1068 330 C 982 338, 932 298, 926 240 C 922 198, 928 172, 942 162 Z',
    compassShort: 'Career',
  },
  keep: {
    // WORK — Mountain-Ringed Eastern Plateau
    x: 1098,
    y: 558,
    hitPath:
      'M 968 478 C 1045 458, 1205 468, 1242 532 C 1256 595, 1212 645, 1108 652 C 1005 658, 955 615, 950 552 C 948 510, 954 488, 968 478 Z',
    compassShort: 'Work',
  },
};

/**
 * 5 Dedicated Middle-Earth Extra Realms — built directly into the continent's real geography!
 * Completely unnamed & invisible while unclaimed; reveal their dynamic title & pill when added.
 */
export const HIDDEN_PLACEHOLDER_SLOTS: Array<{
  slotId: PlaceholderSlotId;
  x: number;
  y: number;
  hitPath: string;
}> = [
  {
    // Forlindon — Northwest Coastal Peninsula
    slotId: 'slot-1',
    x: 248,
    y: 178,
    hitPath: 'M 176 124 C 222 108, 308 116, 326 164 C 334 208, 300 242, 240 242 C 188 242, 166 208, 170 164 Z',
  },
  {
    // Enedwaith / Dunland — Central-West River Valley
    slotId: 'slot-2',
    x: 548,
    y: 422,
    hitPath: 'M 468 370 C 518 354, 608 362, 626 408 C 634 452, 600 480, 540 480 C 484 480, 456 450, 460 408 Z',
  },
  {
    // Brown Lands / Sea of Rhûn Valley — East-Central Plains
    slotId: 'slot-3',
    x: 1020,
    y: 405,
    hitPath: 'M 928 352 C 986 334, 1088 344, 1108 390 C 1118 434, 1082 462, 1012 462 C 952 462, 918 432, 922 390 Z',
  },
  {
    // South Gondor / Haradwaith Border — Southern Coastal Reach
    slotId: 'slot-4',
    x: 888,
    y: 682,
    hitPath: 'M 798 630 C 854 614, 956 622, 976 668 C 984 712, 950 740, 882 740 C 822 740, 788 710, 792 668 Z',
  },
  {
    // Harlindon — Southwest Coastal Peninsula (cleanly inside landmass!)
    slotId: 'slot-5',
    x: 295,
    y: 384,
    hitPath: 'M 216 334 C 266 318, 356 326, 374 372 C 382 414, 348 442, 288 442 C 234 442, 206 414, 210 372 Z',
  },
];

function VectorMountain({ x, y, w = 24, h = 22 }: { x: number; y: number; w?: number; h?: number }) {
  const left = x - w / 2;
  const right = x + w / 2;
  const peakY = y - h;
  return (
    <g>
      <polygon points={`${left},${y} ${x},${peakY} ${right},${y}`} fill="#f3ede0" />
      <path d={`M ${x} ${peakY} L ${right} ${y} L ${x + w * 0.14} ${y} L ${x} ${y - h * 0.4} Z`} fill="#231f1b" />
      <path d={`M ${left} ${y} L ${x} ${peakY} L ${right} ${y}`} fill="none" stroke="#1e1b18" strokeWidth="1.2" strokeLinejoin="round" />
    </g>
  );
}

export const ParchmentMap: React.FC<ParchmentMapProps> = ({
  state,
  engageFilter,
  reviewHighlightRegionId,
  placementMode,
  onTogglePlacementMode,
  onSelectRegion,
  onMoveTraveler,
  onCreateRegionAtSlot,
  onOpenInbox,
  onOpenSomeday,
}) => {
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<{ startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);

  // Smart Hover Preview Card state (180ms intent delay so passing the cursor doesn't flash cards)
  const [hoverPreview, setHoverPreview] = useState<{ region: Region; clientX: number; clientY: number } | null>(null);
  const hoverTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    };
  }, []);

  const scheduleHoverPreview = (region: Region, e: React.MouseEvent) => {
    if (placementMode || draggingRef.current) return;
    if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    const { clientX, clientY } = e;
    hoverTimerRef.current = window.setTimeout(() => {
      setHoverPreview({ region, clientX, clientY });
    }, 180);
  };

  const clearHoverPreview = () => {
    if (hoverTimerRef.current) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setHoverPreview(null);
  };

  // Placement UI state for claiming one of the 5 hidden slots
  const [chosenSlotId, setChosenSlotId] = useState<PlaceholderSlotId | null>(null);
  const [newAreaName, setNewAreaName] = useState('');
  const [creating, setCreating] = useState(false);

  const inboxCount = state.quests.filter((q) => isInboxQuest(q)).length;
  const somedayCount = state.landmarks.filter((l) => l.status === 'someday').length;
  const balanceRose = computeBalanceRose(state.regions, state.chronicle, 14);
  const focusedRegionId = reviewHighlightRegionId ?? state.travelerRegionId;
  const filterActive = isEngageFilterActive(engageFilter);
  const useIllustrated = state.settings.mapStyle !== 'vector';

  const claimedSlots = new Set(
    state.regions.map((r) => r.slotId).filter((s): s is PlaceholderSlotId => Boolean(s)),
  );
  const availableSlots = HIDDEN_PLACEHOLDER_SLOTS.filter((s) => !claimedSlots.has(s.slotId));

  const getRegionPos = (region: Region) => {
    const core = CORE_ANCHORS[region.theme];
    if (core) return { ...core, slotId: undefined as PlaceholderSlotId | undefined };
    const slot =
      HIDDEN_PLACEHOLDER_SLOTS.find((s) => s.slotId === region.slotId) ??
      HIDDEN_PLACEHOLDER_SLOTS[0];
    return {
      x: slot.x,
      y: slot.y,
      hitPath: slot.hitPath,
      compassShort: region.name.slice(0, 7),
      slotId: slot.slotId,
    };
  };

  const travelerRegion =
    state.regions.find((r) => r.id === state.travelerRegionId) ?? state.regions[0];
  const travelerAnchor = travelerRegion ? getRegionPos(travelerRegion) : null;

  const clampScale = (next: number) => Math.max(0.85, Math.min(2.2, Number(next.toFixed(2))));

  // Zelda / Leaflet-style Cursor-Anchored Wheel Zoom!
  const handleWheel = (e: React.WheelEvent) => {
    if (Math.abs(e.deltaY) < 2) return;
    clearHoverPreview();
    const rect = wrapRef.current?.getBoundingClientRect();
    const factor = e.deltaY > 0 ? -0.12 : 0.12;
    const nextScale = clampScale(scale + factor);
    if (nextScale === scale) return;

    if (nextScale <= 1) {
      setScale(nextScale);
      setPan({ x: 0, y: 0 });
      return;
    }

    if (rect) {
      const cx = e.clientX - rect.left - rect.width / 2;
      const cy = e.clientY - rect.top - rect.height / 2;
      const ratio = nextScale / scale;
      const nextX = cx - (cx - pan.x) * ratio;
      const nextY = cy - (cy - pan.y) * ratio;
      setPan({
        x: Math.max(-440, Math.min(440, nextX)),
        y: Math.max(-300, Math.min(300, nextY)),
      });
    }
    setScale(nextScale);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[role="button"]') || (e.target as HTMLElement).closest('form')) return;
    draggingRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const d = draggingRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) d.moved = true;
    setPan({
      x: Math.max(-420, Math.min(420, d.origX + dx)),
      y: Math.max(-280, Math.min(280, d.origY + dy)),
    });
  };

  const handlePointerUp = () => {
    draggingRef.current = null;
  };

  const resetView = () => {
    setScale(1);
    setPan({ x: 0, y: 0 });
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAreaName.trim() || creating || availableSlots.length === 0) return;
    setCreating(true);
    try {
      const targetSlot = chosenSlotId ?? availableSlots[0].slotId;
      await onCreateRegionAtSlot(newAreaName.trim(), targetSlot);
      setNewAreaName('');
      setChosenSlotId(null);
      onTogglePlacementMode(false);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      ref={wrapRef}
      className="parchment-svg-wrap"
      style={{ position: 'relative', cursor: draggingRef.current ? 'grabbing' : scale > 1 ? 'grab' : 'default' }}
      onWheel={handleWheel}
      onPointerDown={(e) => {
        clearHoverPreview();
        handlePointerDown(e);
      }}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={() => {
        clearHoverPreview();
        handlePointerUp();
      }}
    >
      {/* Floating Placement Bar (only visible when adding a new Area onto one of the 5 hidden spots!) */}
      {placementMode && (
        <form
          onSubmit={handleCreateSubmit}
          style={{
            position: 'absolute',
            top: 10,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 35,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 12px',
            borderRadius: 9,
            background: '#fcfaf4',
            border: '1.5px solid #2563eb',
            boxShadow: '0 8px 24px rgba(15, 23, 42, 0.22)',
            maxWidth: 'calc(100% - 28px)',
          }}
        >
          <span style={{ fontSize: 12.5, fontWeight: 700, color: '#1d4ed8', whiteSpace: 'nowrap' }}>
            {availableSlots.length > 0
              ? `Pick a + spot (${availableSlots.length} left):`
              : 'All 5 extra spots are used'}
          </span>
          {availableSlots.length > 0 && (
            <>
              <input
                autoFocus
                dir="auto"
                className="ink-input"
                style={{ width: 255, padding: '5px 9px', fontSize: 13 }}
                placeholder="Area name (Health, Finance, משפחה)…"
                value={newAreaName}
                onChange={(e) => setNewAreaName(e.target.value)}
              />
              <button
                type="submit"
                className="btn-wax"
                style={{ padding: '5px 11px', fontSize: 12.5 }}
                disabled={!newAreaName.trim() || creating}
              >
                Reveal on Map
              </button>
            </>
          )}
          <button
            type="button"
            className="btn-ghost"
            style={{ padding: 4 }}
            aria-label="Cancel placing new area"
            onClick={() => {
              onTogglePlacementMode(false);
              setChosenSlotId(null);
              setNewAreaName('');
            }}
          >
            <X size={16} />
          </button>
        </form>
      )}

      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
          transition: draggingRef.current ? 'none' : 'transform 0.18s ease-out',
        }}
      >
        <svg
          className="parchment-svg"
          viewBox="0 0 1400 788"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label="Hand-drawn Tolkien archival map of your life regions"
        >
          <defs>
            <filter id="softMist" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="12" />
            </filter>
          </defs>

          {/* LAYER 1: BESPOKE HAND-DRAWN TOLKIEN CARTOGRAPHY (ZERO HARDCODED TEXT!) */}
          {useIllustrated ? (
            <image
              href="/tolkien-map.jpg"
              x="0"
              y="0"
              width="1400"
              height="788"
              preserveAspectRatio="xMidYMid slice"
            />
          ) : (
            <g>
              <rect x="10" y="10" width="1380" height="768" fill="#f3ede0" stroke="#2a2520" strokeWidth="1.6" />
              <rect x="17" y="17" width="1366" height="754" fill="none" stroke="#7b7163" strokeWidth="0.75" />
              <path
                d="M 215 90 C 250 75, 340 96, 410 88 C 520 75, 680 95, 860 90 C 1040 85, 1240 100, 1340 135 L 1345 585 C 1255 605, 1140 578, 1060 615 C 990 648, 935 710, 860 725 C 795 738, 750 665, 705 645 C 655 622, 575 655, 480 645 C 395 636, 335 580, 315 535 C 292 480, 345 430, 290 400 C 235 372, 168 358, 175 292 C 182 232, 232 212, 215 90 Z"
                fill="#f3ede0"
                stroke="#1e1b18"
                strokeWidth="1.9"
              />
              {[150, 185, 220, 255, 290, 325, 360].map((my, i) => (
                <VectorMountain key={i} x={625 + (i % 2) * 14} y={my} w={28} h={26} />
              ))}
              {[1015, 1055, 1095, 1135, 1175].map((mx, i) => (
                <VectorMountain key={`em-${i}`} x={mx} y={295} w={26} h={22} />
              ))}
            </g>
          )}

          {/* INBOX HARBOR — Western Sea Bay (Nautical Cobalt + Vermilion Alert) */}
          <g
            className="territory-group"
            style={
              {
                '--region-tint': inboxCount > 0 ? '#ef4444' : '#0284c7',
                '--region-accent': inboxCount > 0 ? '#dc2626' : '#0369a1',
              } as React.CSSProperties
            }
            transform="translate(148, 478)"
            onClick={onOpenInbox}
            role="button"
            aria-label={`Inbox Harbor (${inboxCount} to clarify)`}
          >
            <rect x="-74" y="-36" width="148" height="78" rx="10" className="territory-outline" strokeDasharray="4 4" />
            <rect x="-48" y="-22" width="96" height="24" rx="6" fill="#fcfaf4" fillOpacity="0.93" />
            <text y="-4" textAnchor="middle" className="font-map-serif territory-title" fontSize="16" fontWeight="700" letterSpacing="0.14em" fill={inboxCount > 0 ? '#dc2626' : '#0369a1'}>
              INBOX
            </text>
            <g transform="translate(0, 17)" className="territory-pill">
              <rect
                x="-52"
                y="-11"
                width="104"
                height="22"
                rx="11"
                fill={inboxCount > 0 ? '#d93829' : '#dcfce7'}
                stroke={inboxCount > 0 ? '#b8291c' : '#16a34a'}
                strokeWidth="1.25"
              />
              <text y="3.5" textAnchor="middle" fontSize="11.5" fontWeight="700" fill={inboxCount > 0 ? '#ffffff' : '#15803d'}>
                {inboxCount > 0 ? `${inboxCount} to clarify` : 'Inbox Zero ✓'}
              </text>
            </g>
          </g>

          {/* SOMEDAY / MAYBE — SOUTHERN ARCHIPELAGO (Vibrant Sea-Teal) */}
          <g
            className="territory-group"
            style={
              {
                '--region-tint': '#0d9488',
                '--region-accent': '#0f766e',
              } as React.CSSProperties
            }
            transform="translate(1235, 708)"
            onClick={onOpenSomeday}
            role="button"
            aria-label={`Someday / Maybe (${somedayCount} parked ideas)`}
          >
            <rect x="-118" y="-36" width="236" height="76" rx="10" className="territory-outline" strokeDasharray="4 4" />
            <rect x="-104" y="-22" width="208" height="23" rx="6" fill="#fcfaf4" fillOpacity="0.93" />
            <text y="-5" textAnchor="middle" className="font-map-serif territory-title" fontSize="15" fontWeight="700" letterSpacing="0.13em" fill="#0f766e">
              SOMEDAY / MAYBE
            </text>
            <g transform="translate(0, 17)" className="territory-pill">
              <rect x="-70" y="-11" width="140" height="22" rx="11" fill="#f0fdfa" stroke="#0d9488" strokeWidth="1.2" />
              <text y="3.5" textAnchor="middle" fontSize="11.5" fontWeight="600" fill="#0f766e">
                {somedayCount} parked idea{somedayCount === 1 ? '' : 's'}
              </text>
            </g>
          </g>

          {/* ============================================================
              5 DEDICATED REALMS — INVISIBLE AT REST, ONLY SHOW + PIN IN PLACEMENT MODE!
              Each spot sits inside an actual geographic land drawn on the Tolkien map.
             ============================================================ */}
          {placementMode &&
            availableSlots.map((slot, idx) => {
              const isSelected = (chosenSlotId ?? availableSlots[0]?.slotId) === slot.slotId;
              return (
                <g
                  key={slot.slotId}
                  style={{ cursor: 'pointer' }}
                  role="button"
                  aria-label={`Select map realm ${idx + 1}`}
                  onClick={() => setChosenSlotId(slot.slotId)}
                >
                  {/* Soft dotted territory boundary highlighting the real land */}
                  <path
                    d={slot.hitPath}
                    fill={isSelected ? 'rgba(37, 99, 235, 0.16)' : 'rgba(37, 99, 235, 0.06)'}
                    stroke="#2563eb"
                    strokeOpacity={isSelected ? 0.85 : 0.45}
                    strokeWidth={isSelected ? 2 : 1.3}
                    strokeDasharray="5 4"
                  />
                  <g transform={`translate(${slot.x}, ${slot.y})`}>
                    <circle
                      r={isSelected ? 22 : 18}
                      fill={isSelected ? '#2563eb' : '#fcfaf4'}
                      fillOpacity={0.96}
                      stroke="#2563eb"
                      strokeWidth={isSelected ? 2 : 1.5}
                      strokeDasharray={isSelected ? undefined : '4 3'}
                    />
                    <line
                      x1="-6"
                      y1="0"
                      x2="6"
                      y2="0"
                      stroke={isSelected ? '#ffffff' : '#2563eb'}
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                    <line
                      x1="0"
                      y1="-6"
                      x2="0"
                      y2="6"
                      stroke={isSelected ? '#ffffff' : '#2563eb'}
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                  </g>
                </g>
              );
            })}

          {/* ============================================================
              ACTIVE REGIONS (5 Core + Up to 5 Revealed Hidden-Placeholder Areas)
             ============================================================ */}
          {state.regions.map((region) => {
            const anchor = getRegionPos(region);
            const palette = getRegionPalette(region);
            const sig = getRegionSignals(region, state, engageFilter);
            const isFocused = focusedRegionId === region.id;
            const isDimmedByLens = filterActive && sig.lensMatchCount === 0;

            const statusParts: string[] = [];
            if (filterActive) {
              statusParts.push(
                sig.lensMatchCount > 0 ? `${sig.lensMatchCount} matching` : 'No matches',
              );
            } else {
              statusParts.push(`${sig.activeProjectCount} proj · ${sig.activeQuestCount} open`);
              if (sig.overdueCount > 0) statusParts.push(`${sig.overdueCount} overdue`);
              else if (sig.stalledProjectCount > 0) statusParts.push(`${sig.stalledProjectCount} stalled`);
              else if (sig.waitingCount > 0) statusParts.push(`${sig.waitingCount} waiting`);
            }
            const pillText = statusParts.join(' · ');
            const pillWidth = Math.max(134, pillText.length * 6.8 + 26);
            const bannerWidth = Math.max(136, region.name.length * 16.4);

            return (
              <g
                key={region.id}
                className={`territory-group ${isFocused ? 'focused' : ''}`}
                style={
                  {
                    opacity: isDimmedByLens ? 0.3 : 1,
                    '--region-tint': palette.tint,
                    '--region-accent': palette.accent,
                  } as React.CSSProperties
                }
                onClick={() => {
                  clearHoverPreview();
                  onSelectRegion(region);
                }}
                onMouseEnter={(e) => scheduleHoverPreview(region, e)}
                onMouseLeave={clearHoverPreview}
                role="button"
                aria-label={`Open ${region.name} (${pillText})`}
              >
                <path
                  d={anchor.hitPath}
                  className="territory-outline"
                />

                {sig.hasFog && !isDimmedByLens && (
                  <g className="fog-drift" pointerEvents="none">
                    <ellipse
                      cx={anchor.x - 10}
                      cy={anchor.y - 6}
                      rx="66"
                      ry="23"
                      fill="#f8f5ec"
                      fillOpacity="0.6"
                      filter="url(#softMist)"
                    />
                  </g>
                )}

                <rect
                  x={anchor.x - bannerWidth / 2}
                  y={anchor.y - 24}
                  width={bannerWidth}
                  height="31"
                  rx="8"
                  fill="#fcfaf4"
                  fillOpacity="0.92"
                  stroke={palette.tint}
                  strokeOpacity="0.4"
                  strokeWidth="1"
                />

                <text
                  x={anchor.x}
                  y={anchor.y}
                  textAnchor="middle"
                  className="font-map-serif territory-title"
                  fontSize="20"
                  fontWeight="700"
                  letterSpacing="0.14em"
                  fill={palette.accent}
                >
                  {region.name.toUpperCase()}
                </text>

                <g transform={`translate(${anchor.x}, ${anchor.y + 24})`} className="territory-pill">
                  <rect
                    x={-pillWidth / 2}
                    y="-12"
                    width={pillWidth}
                    height="24"
                    rx="12"
                    fill={
                      filterActive && sig.lensMatchCount > 0
                        ? palette.accent
                        : sig.overdueCount > 0
                          ? '#fef2f2'
                          : palette.soft
                    }
                    stroke={
                      filterActive && sig.lensMatchCount > 0
                        ? palette.accent
                        : sig.overdueCount > 0
                          ? '#dc2626'
                          : sig.stalledProjectCount > 0
                            ? '#f59e0b'
                            : palette.tint
                    }
                    strokeWidth={sig.overdueCount > 0 || (filterActive && sig.lensMatchCount > 0) ? '1.5' : '1.25'}
                  />

                  {!filterActive && (
                    <circle
                      cx={-pillWidth / 2 + 12}
                      cy="0"
                      r="3.8"
                      fill={
                        sig.overdueCount > 0
                          ? '#dc2626'
                          : sig.stalledProjectCount > 0
                            ? '#f59e0b'
                            : sig.waitingCount > 0
                              ? '#0d9488'
                              : '#16a34a'
                      }
                    />
                  )}

                  <text
                    x={!filterActive ? 4 : 0}
                    y="4"
                    textAnchor="middle"
                    fontSize="12"
                    fontWeight="600"
                    fill={
                      filterActive && sig.lensMatchCount > 0
                        ? '#ffffff'
                        : sig.overdueCount > 0
                          ? '#b91c1c'
                          : '#1b1917'
                    }
                  >
                    {pillText}
                  </text>
                </g>

                {!isFocused && (
                  <g
                    transform={`translate(${anchor.x - pillWidth / 2 - 22}, ${anchor.y + 24})`}
                    style={{ opacity: 0.7 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onMoveTraveler(region.id);
                    }}
                  >
                    <circle r="8.5" fill="#fcfaf4" stroke={palette.tint} strokeWidth="1.2" strokeDasharray="2 2" />
                    <circle r="3" fill={palette.tint} />
                    <title>Move Traveler focus to {region.name}</title>
                  </g>
                )}
              </g>
            );
          })}

          {/* TRAVELER FOCUS MARKER */}
          {travelerAnchor && travelerRegion && (() => {
            const tp = getRegionPalette(travelerRegion);
            return (
              <g
                className="traveler-pawn"
                transform={`translate(${travelerAnchor.x}, ${travelerAnchor.y - 38})`}
                pointerEvents="none"
              >
                <circle r="13.5" fill="none" stroke={tp.tint} strokeWidth="2" className="beacon-ring" />
                <circle r="10.5" fill="#fcfaf4" stroke={tp.accent} strokeWidth="1.8" />
                <polygon points="0,-6.8 5,0 0,6.8 -5,0" fill={tp.tint} stroke={tp.accent} strokeWidth="0.9" />
                <circle r="1.8" fill="#ffffff" />
              </g>
            );
          })()}

          {/* 14-DAY CLOSED LOOPS + SCALE BAR (scales cleanly for 5–10 regions!) */}
          <g transform={`translate(56, ${balanceRose.length > 5 ? 626 : 658})`}>
            <rect
              x="-12"
              y="-18"
              width="342"
              height={balanceRose.length > 5 ? 128 : 94}
              rx="8"
              fill="#fcfaf4"
              fillOpacity="0.92"
              stroke="#d4c7b0"
              strokeWidth="1"
            />
            <text x="0" y="0" fontSize="11" fontWeight="700" fill="#3a342c" fontStyle="italic">
              14-Day Closed Loops
            </text>
            <g transform="translate(0, 12)">
              {balanceRose.map((item, idx) => {
                const col = idx % 5;
                const row = Math.floor(idx / 5);
                const bx = col * 62;
                const by = row * 40;
                const barW = Math.min(48, 8 + item.count * 8);
                const core = CORE_ANCHORS[item.region.theme];
                const label = core ? core.compassShort : item.region.name.slice(0, 7);
                const rp = getRegionPalette(item.region);
                return (
                  <g key={item.region.id} transform={`translate(${bx}, ${by})`}>
                    <text y="10" fontSize="11" fontWeight="700" fill={rp.accent}>
                      {label}
                    </text>
                    <rect x="0" y="16" width="48" height="6" rx="3" fill="#e8dfd0" />
                    <rect x="0" y="16" width={item.count === 0 ? 0 : barW} height="6" rx="3" fill={rp.tint} />
                    <text y="34" fontSize="10" fill="#6e6459">
                      {item.count} sealed
                    </text>
                  </g>
                );
              })}
            </g>
            <g transform={`translate(0, ${balanceRose.length > 5 ? 96 : 60})`} opacity="0.75">
              <line x1="0" y1="0" x2="150" y2="0" stroke="#1e1b18" strokeWidth="1.3" />
              <line x1="0" y1="4" x2="150" y2="4" stroke="#1e1b18" strokeWidth="0.8" />
              {[0, 30, 60, 90, 120, 150].map((tx, i) => (
                <g key={tx}>
                  <line x1={tx} y1="-3" x2={tx} y2="6" stroke="#1e1b18" strokeWidth="1" />
                  {i % 2 === 0 && <rect x={tx} y="0" width="30" height="4" fill="#1e1b18" />}
                </g>
              ))}
              <text x="158" y="4.5" fontSize="10" fontStyle="italic" fill="#534c42">
                Scroll to zoom · click any region
              </text>
            </g>
          </g>
        </svg>
      </div>

      {/* Edge-Aware Smart Hover Preview Card (Progressive Disclosure — 0 permanent clutter!) */}
      {hoverPreview && !placementMode && (() => {
        const { region, clientX, clientY } = hoverPreview;
        const wrapRect = wrapRef.current?.getBoundingClientRect();
        const relX = wrapRect ? clientX - wrapRect.left : clientX;
        const relY = wrapRect ? clientY - wrapRect.top : clientY;
        const cardW = 276;
        const flipLeft = wrapRect ? relX + cardW + 28 > wrapRect.width : false;
        const flipUp = wrapRect ? relY + 150 > wrapRect.height : false;
        const left = Math.max(12, flipLeft ? relX - cardW - 18 : relX + 18);
        const top = Math.max(12, flipUp ? relY - 142 : relY + 14);
        const nextActions = getRegionPreviewNextActions(region.id, state, 3);
        const revDays = daysSince(region.lastReviewedAt);
        const shortcutNum = state.regions.findIndex((r) => r.id === region.id) + 1;
        const hp = getRegionPalette(region);

        return (
          <div
            className="map-hover-card"
            style={{ left, top, width: cardW, borderLeft: `4px solid ${hp.tint}` }}
            role="tooltip"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 6, marginBottom: 6 }}>
              <strong className="font-map-serif" style={{ fontSize: 15, color: hp.accent }}>
                {region.name}
              </strong>
              <span style={{ fontSize: 11, color: '#70665a' }}>
                {revDays === 0 ? 'Reviewed today' : `Reviewed ${revDays}d ago`}
              </span>
            </div>

            {nextActions.length === 0 ? (
              <div style={{ fontSize: 12.5, color: '#70665a', fontStyle: 'italic' }}>
                No open Next Actions — click to add one.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {nextActions.map((q) => (
                  <div
                    key={q.id}
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      justifyContent: 'space-between',
                      gap: 6,
                      fontSize: 12.5,
                      color: '#1e1b18',
                    }}
                  >
                    <span
                      dir="auto"
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        flex: 1,
                      }}
                    >
                      • {q.title}
                    </span>
                    {isOverdue(q) ? (
                      <span className="of-date-chip" style={{ flexShrink: 0 }}>
                        <Calendar size={9} /> {formatShortDate(q.dueDate)}
                      </span>
                    ) : q.waiting ? (
                      <span className="of-wait-chip" style={{ flexShrink: 0 }}>
                        <Hourglass size={9} /> Wait
                      </span>
                    ) : q.estimatedMinutes ? (
                      <span style={{ fontSize: 11, color: '#70665a', flexShrink: 0 }}>
                        {q.estimatedMinutes}m
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
            )}

            <div style={{ fontSize: 11, color: '#8a8072', marginTop: 7, paddingTop: 5, borderTop: '1px solid #e5dcc9' }}>
              Click to open{shortcutNum >= 1 && shortcutNum <= 5 ? ` · or press ${shortcutNum}` : ''}
            </div>
          </div>
        );
      })()}

      {/* Bottom-Right Floating Map Controls: "+ Area" + Zoom Controls */}
      <div
        style={{
          position: 'absolute',
          right: 16,
          bottom: 10,
          zIndex: 20,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
        }}
      >
        {availableSlots.length > 0 && (
          <button
            type="button"
            className={placementMode ? 'btn-wax' : 'btn-parchment'}
            style={{ padding: '4px 10px', fontSize: 12 }}
            onClick={() => onTogglePlacementMode(!placementMode)}
            title={`Reveal one of the ${availableSlots.length} hidden map placeholders to add a new area`}
          >
            <Plus size={13} /> {placementMode ? 'Cancel' : `Add Area (${availableSlots.length})`}
          </button>
        )}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 3,
            padding: 3,
            borderRadius: 7,
            background: 'rgba(250, 247, 239, 0.92)',
            border: '1px solid #cfc4ae',
            boxShadow: '0 2px 8px rgba(30, 27, 24, 0.1)',
          }}
        >
          <button
            type="button"
            className="of-icon-btn"
            title="Zoom out"
            onClick={() => setScale((s) => clampScale(s - 0.2))}
          >
            <Minus size={13} />
          </button>
          <span style={{ fontSize: 11, fontWeight: 600, color: '#474038', minWidth: 34, textAlign: 'center' }}>
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            className="of-icon-btn"
            title="Zoom in"
            onClick={() => setScale((s) => clampScale(s + 0.2))}
          >
            <Plus size={13} />
          </button>
          {(scale !== 1 || pan.x !== 0 || pan.y !== 0) && (
            <button
              type="button"
              className="of-icon-btn"
              title="Reset map view"
              onClick={resetView}
            >
              <Maximize2 size={12} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
