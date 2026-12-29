export type SyncMode = 'local' | 'omnifocus';

export type EnergyLevel = 'low' | 'medium' | 'high';

export type ProjectKind = 'sequential' | 'parallel';

export type MapVisualStyle = 'illustrated' | 'vector';

export type LandmarkIcon =
  | 'cottage'
  | 'garden'
  | 'workshop'
  | 'signpost'
  | 'keep'
  | 'lighthouse'
  | 'hearth'
  | 'bridge'
  | 'gazebo'
  | 'library'
  | 'forge'
  | 'watchtower';

export type RegionTheme = 'hearth' | 'haven' | 'woods' | 'frontier' | 'keep' | 'custom';

export type PlaceholderSlotId = 'slot-1' | 'slot-2' | 'slot-3' | 'slot-4' | 'slot-5';

export interface Region {
  id: string;
  name: string;
  omniFocusId?: string;
  theme: RegionTheme;
  /** Which of the 5 hidden placeholder slots this custom region claimed */
  slotId?: PlaceholderSlotId;
  cx: number;
  cy: number;
  tint: string;
  accent: string;
  order: number;
  lastReviewedAt?: string;
}

export interface Landmark {
  id: string;
  omniFocusId?: string;
  regionId: string;
  name: string;
  /** GTD Desired Outcome: "What does Done look like?" */
  outcome?: string;
  note?: string;
  icon: LandmarkIcon;
  kind: ProjectKind;
  status: 'active' | 'someday' | 'completed' | 'dropped';
  x: number;
  y: number;
  createdAt: string;
  updatedAt: string;
  lastReviewedAt?: string;
  completedAt?: string;
  lastFlourishedAt?: string;
}

export interface Quest {
  id: string;
  omniFocusId?: string;
  /**
   * - landmarkId === null && regionId === null  => Inbox item
   * - landmarkId === null && regionId !== null  => Single-Action (loose next action in that Region)
   * - landmarkId !== null && regionId !== null  => Task inside a Project (Landmark)
   */
  landmarkId: string | null;
  regionId: string | null;
  title: string;
  note?: string;
  status: 'active' | 'completed' | 'dropped';
  flagged: boolean;
  waiting: boolean;
  waitingFor?: string;
  waitingSince?: string | null;
  someday: boolean;
  repeating?: boolean;
  repeatSummary?: string | null;
  dueDate?: string | null;
  deferDate?: string | null;
  estimatedMinutes?: number | null;
  energy?: EnergyLevel | null;
  tags: string[];
  order: number;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
}

export interface ChronicleEntry {
  id: string;
  type:
    | 'quest_completed'
    | 'quick_strike'
    | 'landmark_completed'
    | 'loop_released'
    | 'region_reviewed'
    | 'daily_shutdown';
  title: string;
  regionId?: string | null;
  regionName?: string;
  landmarkName?: string;
  timestamp: string;
}

export interface RealmSettings {
  mode: SyncMode;
  mapStyle: MapVisualStyle;
  staleDays: number;
  fogDays: number;
  inboxAlertDays: number;
  dailyBeltMax: number;
  dailyMinutesBudget: number;
  soundEnabled: boolean;
  useForecastTag: boolean;
  autoDetectOmniFocus: boolean;
  /** Whether the user has completed or dismissed the first-run setup wizard */
  onboardingCompleted?: boolean;
  /** User-defined Agenda tags (e.g. ["Agenda: Alex", "Agenda: Manager"]) */
  customAgendas?: string[];
  /** Map custom/existing OmniFocus folder names to our Region IDs */
  folderMapping: Record<string, string>;
}

export interface OmniFocusStatus {
  installed: boolean;
  running: boolean;
  proAvailable: boolean;
  appPath?: string;
  version?: string;
  mode: SyncMode;
  lastSyncedAt?: string;
  availableFolders?: string[];
  error?: string;
}

export interface RealmState {
  regions: Region[];
  landmarks: Landmark[];
  quests: Quest[];
  chronicle: ChronicleEntry[];
  travelerRegionId: string;
  settings: RealmSettings;
  omniFocus: OmniFocusStatus;
  canUndo: boolean;
  lastUndoLabel?: string;
  shutdownCompletedDate?: string | null;
}

export interface EngageFilter {
  context: string;
  maxMinutes: number | null;
  energy: EnergyLevel | null;
}

export interface OpenLoopSummary {
  overdueCount: number;
  staleCount: number;
  stalledLandmarkCount: number;
  waitingCount: number;
  inboxCount: number;
  totalOpenLoops: number;
}
