import { invoke } from '@tauri-apps/api/core';
import type {
  EnergyLevel,
  Landmark,
  LandmarkIcon,
  OmniFocusStatus,
  ProjectKind,
  RealmSettings,
  RealmState,
} from '../../shared/types';

export const api = {
  getState: (force = false) => invoke<RealmState>('get_state', { force }),

  getOmniFocusStatus: () => invoke<OmniFocusStatus>('get_omnifocus_status'),

  initializeOmniFocus: () =>
    invoke<{ result: { createdFolders: string[]; createdTags: string[] }; state: RealmState }>(
      'initialize_omnifocus',
    ),

  updateSettings: (patch: Partial<RealmSettings>) =>
    invoke<RealmState>('update_settings', { patch }),

  resetDemo: () => invoke<RealmState>('reset_demo'),

  undo: () => invoke<{ undoneLabel: string; state: RealmState }>('undo'),

  completeShutdown: (winNote: string, dateStr: string) =>
    invoke<RealmState>('complete_shutdown', { winNote, dateStr }),

  reopenDay: () => invoke<RealmState>('reopen_day'),

  reorderQuest: (input: {
    questId: string;
    targetRegionId: string | null;
    targetLandmarkId: string | null;
    targetIndex: number;
  }) => invoke<RealmState>('reorder_quest', { input }),

  chainQuestAfter: (questId: string, afterQuestId: string) =>
    invoke<{
      state: RealmState;
      projectName: string;
      createdProject: boolean;
      switchedToSequential: boolean;
    }>('chain_quest_after', { questId, afterQuestId }),

  unstickQuest: (
    questId: string,
    input: { steps: string[]; newProjectName?: string; outcome?: string },
  ) => invoke<RealmState>('unstick_quest', { questId, input }),

  moveTraveler: (regionId: string) => invoke<RealmState>('move_traveler', { regionId }),

  captureInbox: (title: string, note?: string) =>
    invoke<RealmState>('capture_inbox', { title, note }),

  addQuest: (input: {
    landmarkId?: string | null;
    regionId?: string | null;
    title: string;
    note?: string;
    flagged?: boolean;
    waiting?: boolean;
    waitingFor?: string;
    dueDate?: string | null;
    estimatedMinutes?: number | null;
    energy?: EnergyLevel | null;
    tags?: string[];
  }) => invoke<RealmState>('add_quest', { input }),

  completeQuest: (
    questId: string,
    meta?: {
      isQuickStrike?: boolean;
      title?: string;
      regionId?: string | null;
      regionName?: string;
      landmarkId?: string | null;
      landmarkName?: string;
    },
  ) =>
    invoke<{ state: RealmState; landmarkNowEmpty: boolean; landmarkId?: string }>(
      'complete_quest',
      { questId, meta: meta ?? {} },
    ),

  dropQuest: (
    questId: string,
    meta?: {
      title?: string;
      regionId?: string | null;
      regionName?: string;
      landmarkName?: string;
    },
  ) => invoke<RealmState>('drop_quest', { questId, meta: meta ?? {} }),

  deferQuest: (questId: string, deferDate: string) =>
    invoke<RealmState>('defer_quest', { questId, deferDate }),

  updateQuest: (
    questId: string,
    patch: Partial<{
      title: string;
      note: string;
      flagged: boolean;
      waiting: boolean;
      waitingFor: string;
      dueDate: string | null;
      deferDate: string | null;
      estimatedMinutes: number | null;
      energy: EnergyLevel | null;
      tags: string[];
      landmarkId: string | null;
      regionId: string | null;
      someday: boolean;
    }>,
  ) => invoke<RealmState>('update_quest', { questId, patch }),

  createLandmark: (input: {
    regionId: string;
    name: string;
    outcome?: string;
    note?: string;
    icon?: LandmarkIcon;
    kind?: ProjectKind;
    status?: 'active' | 'someday';
    sourceQuestId?: string;
  }) => invoke<RealmState>('create_landmark', { input }),

  updateLandmark: (
    landmarkId: string,
    patch: Partial<{
      name: string;
      outcome: string;
      note: string;
      icon: LandmarkIcon;
      kind: ProjectKind;
      status: Landmark['status'];
      x: number;
      y: number;
      regionId: string;
    }>,
  ) => invoke<RealmState>('update_landmark', { landmarkId, patch }),

  markRegionReviewed: (regionId: string, name?: string) =>
    invoke<RealmState>('mark_region_reviewed', { regionId, name }),

  renameRegion: (regionId: string, name: string) =>
    invoke<RealmState>('rename_region', { regionId, name }),

  addRegion: (name: string, slotId?: 'slot-1' | 'slot-2' | 'slot-3' | 'slot-4' | 'slot-5') =>
    invoke<{ created: RealmState['regions'][number]; state: RealmState }>('add_region', {
      name,
      slotId,
    }),

  deleteRegion: (regionId: string) => invoke<RealmState>('delete_region', { regionId }),
};
