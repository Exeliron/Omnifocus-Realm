import type {
  ChronicleEntry,
  EnergyLevel,
  EngageFilter,
  Landmark,
  OpenLoopSummary,
  Quest,
  RealmSettings,
  RealmState,
  Region,
} from '../../shared/types';

const DAY_MS = 86400_000;

export const DEFAULT_ENGAGE_FILTER: EngageFilter = {
  context: 'all',
  maxMinutes: null,
  energy: null,
};

export const BASE_ENGAGE_CONTEXTS = [
  { id: 'all', label: 'All Contexts' },
  { id: '@Home', label: '@Home' },
  { id: '@Computer', label: '@Computer' },
  { id: '@Phone', label: '@Phone' },
  { id: '@Errands', label: '@Errands' },
  { id: 'Waiting', label: 'Waiting For' },
];

export function getAgendaTags(state: RealmState): string[] {
  const seen = new Map<string, string>();
  const add = (tag: string) => {
    const trimmed = tag.trim();
    if (!trimmed) return;
    const normalized = /^agenda:\s*/i.test(trimmed)
      ? `Agenda: ${trimmed.replace(/^agenda:\s*/i, '').trim()}`
      : `Agenda: ${trimmed}`;
    const key = normalized.toLowerCase();
    if (!seen.has(key)) seen.set(key, normalized);
  };

  for (const tag of state.settings.customAgendas ?? []) {
    add(tag);
  }
  for (const q of state.quests) {
    if (q.status === 'dropped') continue;
    for (const tag of q.tags) {
      if (/^agenda:\s*\S/i.test(tag)) {
        add(tag);
      }
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
}

export function getEngageContexts(state: RealmState): Array<{ id: string; label: string }> {
  const agendas = getAgendaTags(state).map((tag) => ({ id: tag, label: tag }));
  return [
    ...BASE_ENGAGE_CONTEXTS.slice(0, 5),
    ...agendas,
    BASE_ENGAGE_CONTEXTS[5],
  ];
}

export function isEngageFilterActive(filter: EngageFilter): boolean {
  return filter.context !== 'all' || filter.maxMinutes !== null || filter.energy !== null;
}

export function daysSince(iso?: string | null): number {
  if (!iso) return 999;
  const diff = Date.now() - new Date(iso).getTime();
  return Math.max(0, Math.floor(diff / DAY_MS));
}

export function isInboxQuest(quest: Quest): boolean {
  return quest.status === 'active' && quest.landmarkId === null && quest.regionId === null;
}

export function isSingleActionQuest(quest: Quest): boolean {
  return quest.status === 'active' && quest.landmarkId === null && quest.regionId !== null;
}

export function isDeferredFuture(quest: Quest): boolean {
  if (!quest.deferDate) return false;
  return new Date(quest.deferDate).getTime() > Date.now();
}

export function isOverdue(quest: Quest): boolean {
  if (quest.status !== 'active' || !quest.dueDate || isDeferredFuture(quest)) return false;
  return new Date(quest.dueDate).getTime() < Date.now();
}

export function isDueToday(quest: Quest): boolean {
  if (quest.status !== 'active' || !quest.dueDate) return false;
  const due = new Date(quest.dueDate);
  const now = new Date();
  return (
    due.getFullYear() === now.getFullYear() &&
    due.getMonth() === now.getMonth() &&
    due.getDate() === now.getDate()
  );
}

export function isStaleQuest(quest: Quest, settings: RealmSettings): boolean {
  if (quest.status !== 'active' || quest.someday || isDeferredFuture(quest)) return false;
  return daysSince(quest.updatedAt) >= settings.staleDays;
}

export function getLandmarkQuests(landmarkId: string, quests: Quest[]): Quest[] {
  return quests
    .filter((q) => q.landmarkId === landmarkId)
    .sort((a, b) => a.order - b.order);
}

export function getRegionSingleActions(regionId: string, quests: Quest[]): Quest[] {
  return quests
    .filter((q) => q.regionId === regionId && q.landmarkId === null)
    .sort((a, b) => a.order - b.order);
}

export function getAvailableQuestsForLandmark(landmark: Landmark, quests: Quest[]): Quest[] {
  if (landmark.status !== 'active') return [];
  const active = getLandmarkQuests(landmark.id, quests).filter(
    (q) => q.status === 'active' && !isDeferredFuture(q),
  );
  if (landmark.kind === 'sequential') {
    return active.length > 0 ? [active[0]] : [];
  }
  return active;
}

export function getFirstAvailableQuestId(landmark: Landmark, quests: Quest[]): string | null {
  const avail = getAvailableQuestsForLandmark(landmark, quests);
  return avail[0]?.id ?? null;
}

export interface LandmarkSignals {
  activeCount: number;
  availableCount: number;
  overdueCount: number;
  staleCount: number;
  waitingCount: number;
  isStalled: boolean;
  hasFog: boolean;
  hasBeacon: boolean;
  isFlourishing: boolean;
  nextAction?: Quest;
}

export function getLandmarkSignals(
  landmark: Landmark,
  quests: Quest[],
  settings: RealmSettings,
): LandmarkSignals {
  if (landmark.status !== 'active') {
    return {
      activeCount: 0,
      availableCount: 0,
      overdueCount: 0,
      staleCount: 0,
      waitingCount: 0,
      isStalled: false,
      hasFog: false,
      hasBeacon: false,
      isFlourishing: false,
    };
  }

  const lmQuests = getLandmarkQuests(landmark.id, quests).filter((q) => q.status === 'active');
  const available = getAvailableQuestsForLandmark(landmark, quests);
  const overdueCount = lmQuests.filter((q) => isOverdue(q)).length;
  const staleCount = lmQuests.filter((q) => isStaleQuest(q, settings)).length;
  const waitingCount = lmQuests.filter((q) => q.waiting && !isDeferredFuture(q)).length;
  const isStalled = lmQuests.length === 0;

  const lastTouched = Math.min(daysSince(landmark.lastReviewedAt), daysSince(landmark.updatedAt));
  const hasFog = lastTouched >= settings.fogDays || isStalled;
  const hasBeacon = overdueCount > 0 || staleCount > 0 || isStalled;
  const isFlourishing = daysSince(landmark.lastFlourishedAt) <= 3;

  return {
    activeCount: lmQuests.length,
    availableCount: available.length,
    overdueCount,
    staleCount,
    waitingCount,
    isStalled,
    hasFog,
    hasBeacon,
    isFlourishing,
    nextAction: available[0],
  };
}

export function matchesEngageFilter(quest: Quest, filter: EngageFilter): boolean {
  if (quest.status !== 'active' || isDeferredFuture(quest)) return false;

  // Context filter
  if (filter.context !== 'all') {
    const lowerTags = quest.tags.map((t) => t.toLowerCase());
    if (filter.context === 'Waiting') {
      if (!quest.waiting && !lowerTags.includes('waiting')) return false;
    } else if (!lowerTags.includes(filter.context.toLowerCase())) {
      return false;
    }
  }

  // Max Time Available filter
  if (filter.maxMinutes !== null) {
    if (typeof quest.estimatedMinutes === 'number') {
      if (quest.estimatedMinutes > filter.maxMinutes) return false;
    } else if (filter.maxMinutes <= 15) {
      // Allow untimed tasks only if tagged Quick Win
      if (!quest.tags.some((t) => t.toLowerCase() === 'quick win')) return false;
    }
  }

  // Energy Available filter
  if (filter.energy !== null) {
    const lowerTags = quest.tags.map((t) => t.toLowerCase());
    if (filter.energy === 'low') {
      if (quest.energy !== 'low' && !lowerTags.includes('low energy')) return false;
    } else if (filter.energy === 'high') {
      if (quest.energy !== 'high' && !lowerTags.includes('deep focus')) return false;
    } else if (filter.energy === 'medium') {
      if (quest.energy === 'high') return false;
    }
  }

  return true;
}

/**
 * Returns ALL currently actionable Next Actions across the entire Realm
 * (both Region Single-Actions and First-Available Project steps),
 * filtered by the 4-Criteria GTD Engage Filter and ranked by priority!
 */
export function getEngageCandidates(state: RealmState, filter: EngageFilter): Quest[] {
  const available: Quest[] = [];

  // 1. All active Region Single-Actions
  for (const q of state.quests) {
    if (isSingleActionQuest(q) && !isDeferredFuture(q)) {
      available.push(q);
    }
  }

  // 2. Available tasks from active Projects (respecting Sequential First-Available!)
  for (const lm of state.landmarks) {
    if (lm.status !== 'active') continue;
    available.push(...getAvailableQuestsForLandmark(lm, state.quests));
  }

  const filtered = available.filter((q) => {
    // Unless user explicitly asks for Waiting, exclude Waiting items from "Do Now" action list
    if (filter.context !== 'Waiting' && q.waiting) return false;
    return matchesEngageFilter(q, filter);
  });

  // Sort by GTD Priority: Overdue -> Flagged/Due Today -> Traveler's focused region -> Quickest win
  return filtered.sort((a, b) => {
    const score = (q: Quest) => {
      let s = 0;
      if (isOverdue(q)) s += 100;
      if (q.flagged || isDueToday(q)) s += 50;
      if (q.regionId === state.travelerRegionId) s += 20;
      if (typeof q.estimatedMinutes === 'number' && q.estimatedMinutes <= 15) s += 10;
      return s;
    };
    const diff = score(b) - score(a);
    if (diff !== 0) return diff;
    return (a.estimatedMinutes ?? 30) - (b.estimatedMinutes ?? 30);
  });
}

export interface RegionSignals {
  activeProjectCount: number;
  singleActionCount: number;
  activeQuestCount: number;
  availableQuestCount: number;
  overdueCount: number;
  staleCount: number;
  stalledProjectCount: number;
  waitingCount: number;
  lensMatchCount: number;
  hasFog: boolean;
  hasAlert: boolean;
  isFlourishing: boolean;
}

export function getRegionSignals(
  region: Region,
  state: RealmState,
  filter: EngageFilter,
): RegionSignals {
  const activeProjects = state.landmarks.filter(
    (l) => l.regionId === region.id && l.status === 'active',
  );
  const singleActions = getRegionSingleActions(region.id, state.quests).filter(
    (q) => q.status === 'active',
  );

  let activeQuestCount = singleActions.length;
  let availableQuestCount = singleActions.filter((q) => !isDeferredFuture(q)).length;
  let overdueCount = singleActions.filter((q) => isOverdue(q)).length;
  let staleCount = singleActions.filter((q) => isStaleQuest(q, state.settings)).length;
  let stalledProjectCount = 0;
  let waitingCount = singleActions.filter((q) => q.waiting && !isDeferredFuture(q)).length;
  let lensMatchCount = singleActions.filter((q) => matchesEngageFilter(q, filter)).length;
  let isFlourishing = false;

  for (const lm of activeProjects) {
    const sig = getLandmarkSignals(lm, state.quests, state.settings);
    activeQuestCount += sig.activeCount;
    availableQuestCount += sig.availableCount;
    overdueCount += sig.overdueCount;
    staleCount += sig.staleCount;
    waitingCount += sig.waitingCount;
    if (sig.isStalled) stalledProjectCount += 1;
    if (sig.isFlourishing) isFlourishing = true;
    const avail = getAvailableQuestsForLandmark(lm, state.quests);
    lensMatchCount += avail.filter((q) => matchesEngageFilter(q, filter)).length;
  }

  const hasFog =
    daysSince(region.lastReviewedAt) >= state.settings.fogDays || stalledProjectCount > 0;
  const hasAlert = overdueCount > 0 || staleCount > 0 || stalledProjectCount > 0;

  return {
    activeProjectCount: activeProjects.length,
    singleActionCount: singleActions.length,
    activeQuestCount,
    availableQuestCount,
    overdueCount,
    staleCount,
    stalledProjectCount,
    waitingCount,
    lensMatchCount,
    hasFog,
    hasAlert,
    isFlourishing,
  };
}

export function computeOpenLoopSummary(state: RealmState): OpenLoopSummary {
  const activeQuests = state.quests.filter(
    (q) => q.status === 'active' && !q.someday && !isDeferredFuture(q),
  );
  const inboxCount = activeQuests.filter((q) => isInboxQuest(q)).length;
  const overdueCount = activeQuests.filter((q) => !isInboxQuest(q) && isOverdue(q)).length;
  const staleCount = activeQuests.filter(
    (q) => !isInboxQuest(q) && !isOverdue(q) && isStaleQuest(q, state.settings),
  ).length;
  const waitingCount = activeQuests.filter((q) => q.waiting).length;
  const stalledLandmarkCount = state.landmarks.filter((lm) => {
    if (lm.status !== 'active') return false;
    return state.quests.filter((q) => q.landmarkId === lm.id && q.status === 'active').length === 0;
  }).length;

  return {
    overdueCount,
    staleCount,
    stalledLandmarkCount,
    waitingCount,
    inboxCount,
    totalOpenLoops: inboxCount + overdueCount + staleCount + stalledLandmarkCount,
  };
}

export interface ClarityPillar {
  id: 'inbox' | 'stalled' | 'overdue' | 'review';
  label: string;
  ok: boolean;
  detail: string;
}

export function computeClarityStatus(state: RealmState): {
  score: number;
  total: number;
  isClear: boolean;
  pillars: ClarityPillar[];
} {
  const summary = computeOpenLoopSummary(state);
  const regionsDueReview = state.regions.filter(
    (r) => daysSince(r.lastReviewedAt) >= state.settings.fogDays,
  ).length;

  const pillars: ClarityPillar[] = [
    {
      id: 'inbox',
      label: 'Inbox Zero',
      ok: summary.inboxCount === 0,
      detail: summary.inboxCount === 0 ? 'Inbox clear' : `${summary.inboxCount} to clarify`,
    },
    {
      id: 'stalled',
      label: 'No Stalled Projects',
      ok: summary.stalledLandmarkCount === 0,
      detail:
        summary.stalledLandmarkCount === 0
          ? 'All projects moving'
          : `${summary.stalledLandmarkCount} stalled`,
    },
    {
      id: 'overdue',
      label: 'No Overdue Loops',
      ok: summary.overdueCount === 0,
      detail: summary.overdueCount === 0 ? 'On track' : `${summary.overdueCount} overdue`,
    },
    {
      id: 'review',
      label: 'Weekly Review Fresh',
      ok: regionsDueReview === 0,
      detail:
        regionsDueReview === 0 ? 'All regions walked' : `${regionsDueReview} region(s) misty`,
    },
  ];

  const score = pillars.filter((p) => p.ok).length;
  return {
    score,
    total: pillars.length,
    isClear: score === pillars.length,
    pillars,
  };
}

export interface MistItem {
  kind: 'inbox' | 'overdue' | 'stale' | 'waiting';
  quest: Quest;
  reason: string;
}

export function buildClearTheMistQueue(state: RealmState): MistItem[] {
  const items: MistItem[] = [];
  const active = state.quests.filter(
    (q) => q.status === 'active' && !q.someday && !isDeferredFuture(q),
  );

  for (const q of active.filter((x) => isInboxQuest(x))) {
    const age = daysSince(q.createdAt);
    items.push({
      kind: 'inbox',
      quest: q,
      reason: age === 0 ? 'Captured to Inbox today' : `Sitting in Inbox for ${age}d`,
    });
  }

  for (const q of active.filter((x) => !isInboxQuest(x) && isOverdue(x))) {
    const days = daysSince(q.dueDate);
    items.push({
      kind: 'overdue',
      quest: q,
      reason: days <= 1 ? 'Due date passed yesterday' : `Overdue by ${days} days`,
    });
  }

  for (const q of active.filter(
    (x) => !isInboxQuest(x) && !isOverdue(x) && isStaleQuest(x, state.settings),
  )) {
    items.push({
      kind: q.waiting ? 'waiting' : 'stale',
      quest: q,
      reason: q.waiting
        ? `Waiting on ${q.waitingFor || 'someone'} for ${daysSince(q.waitingSince || q.updatedAt)}d`
        : `Untouched for ${daysSince(q.updatedAt)} days`,
    });
  }

  return items;
}

export function getTodaysBeltQuests(state: RealmState): Quest[] {
  return state.quests
    .filter(
      (q) =>
        q.status === 'active' &&
        !isInboxQuest(q) &&
        !isDeferredFuture(q) &&
        (q.flagged || isDueToday(q)),
    )
    .sort((a, b) => Number(b.flagged) - Number(a.flagged) || a.order - b.order);
}

export function getWaitingForGroups(
  state: RealmState,
): Array<{ person: string; quests: Quest[] }> {
  const waiting = state.quests.filter((q) => q.status === 'active' && q.waiting);
  const map = new Map<string, Quest[]>();
  for (const q of waiting) {
    const agendaTag = q.tags.find((t) => /^agenda:\s*\S/i.test(t));
    const person =
      q.waitingFor?.trim() ||
      (agendaTag ? agendaTag.replace(/^agenda:\s*/i, '').trim() : 'Unassigned / Other');
    const list = map.get(person) ?? [];
    list.push(q);
    map.set(person, list);
  }
  return Array.from(map.entries())
    .map(([person, quests]) => ({
      person,
      quests: quests.sort(
        (a, b) =>
          daysSince(b.waitingSince || b.updatedAt) - daysSince(a.waitingSince || a.updatedAt),
      ),
    }))
    .sort((a, b) => b.quests.length - a.quests.length);
}

export function getAgendaQuests(state: RealmState, agendaTag: string): Quest[] {
  return state.quests
    .filter(
      (q) =>
        q.status === 'active' &&
        q.tags.some((t) => t.toLowerCase() === agendaTag.toLowerCase()),
    )
    .sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a)) || a.order - b.order);
}

/* ============================================================
   SMART SHORTHAND CAPTURE PARSER (Zero-Friction GTD Capture!)
   ============================================================ */
export interface ParsedCapture {
  cleanTitle: string;
  regionId: string | null;
  regionName?: string;
  estimatedMinutes: number | null;
  energy: EnergyLevel | null;
  flagged: boolean;
  waiting: boolean;
  waitingFor?: string;
  dueDate: string | null;
  tags: string[];
  hasShorthand: boolean;
}

export function parseSmartCapture(raw: string, regions: Region[]): ParsedCapture {
  let text = raw.trim();
  let regionId: string | null = null;
  let regionName: string | undefined;
  let estimatedMinutes: number | null = null;
  let energy: EnergyLevel | null = null;
  let flagged = false;
  let waiting = false;
  let waitingFor: string | undefined;
  let dueDate: string | null = null;
  const tags: string[] = [];

  // 1. Flag shorthand (!)
  if (/(?:^|\s)!(?:\s|$)/.test(text)) {
    flagged = true;
    text = text.replace(/(?:^|\s)!(?=\s|$)/g, ' ');
  }

  // 2. #region shorthand (English & Hebrew, dynamically matched against user's regions)
  const hebrewRegionAliases: Record<string, string> = {
    בית: 'home',
    הבית: 'home',
    משפחה: 'family',
    זוגיות: 'family',
    תחביבים: 'hobbies',
    תחביב: 'hobbies',
    קריירה: 'career',
    לימודים: 'career',
    עבודה: 'work',
    פרויקטים: 'work',
  };

  text = text.replace(/#([\p{L}\p{N}_-]+)/gu, (match, token: string) => {
    const lower = token.toLowerCase();
    const mapped = hebrewRegionAliases[lower] ?? lower;
    const found = regions.find((r) => {
      const rn = r.name.toLowerCase();
      return rn === lower || rn === mapped || rn.includes(lower) || rn.includes(mapped);
    });
    if (found) {
      regionId = found.id;
      regionName = found.name;
      return ' ';
    }
    return match;
  });

  // 3. @context & @agenda:Name shorthand (English & Hebrew)
  text = text.replace(/@agenda:([\p{L}\p{N}_-]+)/giu, (_match, person: string) => {
    const cleaned = person.replace(/[_-]+/g, ' ').trim();
    if (cleaned) {
      const formatted = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
      tags.push(`Agenda: ${formatted}`);
    }
    return ' ';
  });

  text = text.replace(/@([\p{L}]+)/gu, (match, token: string) => {
    const lower = token.toLowerCase();
    if (lower === 'home' || lower === 'בית') {
      tags.push('@Home');
      return ' ';
    }
    if (lower === 'computer' || lower === 'pc' || lower === 'mac' || lower === 'מחשב') {
      tags.push('@Computer');
      return ' ';
    }
    if (lower === 'phone' || lower === 'call' || lower === 'טלפון') {
      tags.push('@Phone');
      return ' ';
    }
    if (lower === 'errands' || lower === 'out' || lower === 'סידורים') {
      tags.push('@Errands');
      return ' ';
    }
    return match;
  });

  // 4. Time estimate shorthand (English 5m/1h & Hebrew 10ד/1ש)
  text = text.replace(/(?:^|\s)(\d{1,2})(m|min|h|hr|ד|דק|ש)(?=\s|$)/giu, (match, numStr: string, unit: string) => {
    const n = Number(numStr);
    const u = unit.toLowerCase();
    const mins = u.startsWith('h') || u === 'ש' ? n * 60 : n;
    if (mins > 0 && mins <= 240) {
      estimatedMinutes = mins;
      if (mins <= 15) tags.push('Quick Win');
      return ' ';
    }
    return match;
  });

  // 5. Energy shorthand (~low, ~deep, /low, /deep)
  text = text.replace(/(?:^|\s)[~/](low|easy|deep|high)\b/gi, (_m, lvl: string) => {
    const l = lvl.toLowerCase();
    if (l === 'low' || l === 'easy') {
      energy = 'low';
      tags.push('Low Energy');
    } else {
      energy = 'high';
      tags.push('Deep Focus');
    }
    return ' ';
  });

  // 6. Due shorthand (English & Hebrew: today/היום, tomorrow/מחר, next week/שבוע הבא)
  if (/\btomorrow\b/i.test(text) || /(?:^|\s)מחר(?=\s|$)/.test(text)) {
    dueDate = deferPresetIso(1);
    text = text.replace(/\btomorrow\b/gi, ' ').replace(/(?:^|\s)מחר(?=\s|$)/g, ' ');
  } else if (/\btoday\b/i.test(text) || /(?:^|\s)היום(?=\s|$)/.test(text)) {
    dueDate = deferPresetIso(0);
    text = text.replace(/\btoday\b/gi, ' ').replace(/(?:^|\s)היום(?=\s|$)/g, ' ');
  } else if (/\bnext week\b/i.test(text) || /שבוע הבא/.test(text)) {
    dueDate = deferPresetIso(7);
    text = text.replace(/\bnext week\b/gi, ' ').replace(/שבוע הבא/g, ' ');
  }

  // 7. Waiting On detection (English "waiting on Alex" & Hebrew "מחכה לאלכס")
  const waitMatch =
    text.match(/^(?:waiting\s+(?:on|for)|w:)\s+([A-Za-z][A-Za-z0-9 .'-]{1,24})/i) ??
    text.match(/^(?:מחכה\s+ל)([\p{L}0-9 .'-]{1,20})/u);
  if (waitMatch) {
    waiting = true;
    waitingFor = waitMatch[1].split(/\s+(?:for|to|about|on|לגבי|על|ש|ב)(?=\s|$)/i)[0].trim();
    tags.push('Waiting');
  }

  const cleanTitle = text.replace(/\s+/g, ' ').trim();
  const hasShorthand = Boolean(
    regionId || estimatedMinutes || energy || flagged || waiting || dueDate || tags.length > 0,
  );

  return {
    cleanTitle: cleanTitle || raw.trim(),
    regionId,
    regionName,
    estimatedMinutes,
    energy,
    flagged,
    waiting,
    waitingFor,
    dueDate,
    tags: Array.from(new Set(tags)),
    hasShorthand,
  };
}

/* ============================================================
   GTD VERB COACH (Turns vague open-loop blobs into physical Next Actions!)
   ============================================================ */
const PHYSICAL_VERBS = new Set([
  'add', 'apply', 'ask', 'book', 'bring', 'build', 'buy', 'call', 'cancel', 'check',
  'clarify', 'clean', 'clear', 'close', 'collect', 'compare', 'complete', 'confirm',
  'contact', 'cook', 'copy', 'create', 'cut', 'decide', 'delete', 'deliver', 'design',
  'download', 'draft', 'drop', 'edit', 'email', 'export', 'file', 'fill', 'find',
  'finish', 'fix', 'follow', 'gather', 'get', 'give', 'go', 'install', 'invite',
  'list', 'look', 'mail', 'make', 'measure', 'meet', 'message', 'move', 'open',
  'order', 'organize', 'outline', 'pack', 'paint', 'pay', 'pick', 'ping', 'plan',
  'post', 'prep', 'prepare', 'print', 'pull', 'put', 'read', 'record', 'refactor',
  'register', 'remove', 'renew', 'repair', 'reply', 'request', 'research', 'reserve',
  'return', 'review', 'rewrite', 'sand', 'save', 'scan', 'schedule', 'search', 'send',
  'set', 'share', 'ship', 'sign', 'sketch', 'sort', 'start', 'submit', 'swap', 'take',
  'talk', 'test', 'text', 'trim', 'update', 'upload', 'verify', 'visit', 'wait',
  'waiting', 'walk', 'watch', 'write',
]);

const HEBREW_VERBS = new Set([
  'לקנות', 'להתקשר', 'לכתוב', 'לשלוח', 'לתקן', 'להזמין', 'לסדר', 'לבדוק',
  'לעשות', 'לדבר', 'לתאם', 'למצוא', 'לסיים', 'לפתוח', 'לנקות', 'לשלם',
  'לעדכן', 'לקרוא', 'לצלם', 'להכין', 'להחזיר', 'לברר', 'לבקש', 'להעלות',
]);

export function checkVerbCoach(title: string): {
  isConcrete: boolean;
  suggestions: string[];
} {
  const cleaned = title.trim();
  if (!cleaned) return { isConcrete: true, suggestions: [] };
  const isHebrew = /[\u0590-\u05FF]/.test(cleaned);
  const firstRaw = cleaned.split(/\s+/)[0];
  if (isHebrew) {
    const heb = firstRaw.replace(/[^\u0590-\u05FF]/g, '');
    if (HEBREW_VERBS.has(heb)) return { isConcrete: true, suggestions: [] };
    return {
      isConcrete: false,
      suggestions: ['לשלוח הודעה', 'להתקשר', 'לקנות', 'לכתוב', 'לבדוק', 'להזמין'],
    };
  }
  const firstWord = firstRaw.replace(/[^a-zA-Z]/g, '').toLowerCase();
  if (PHYSICAL_VERBS.has(firstWord)) {
    return { isConcrete: true, suggestions: [] };
  }
  return {
    isConcrete: false,
    suggestions: ['Text', 'Call', 'Email', 'Draft', 'Buy', 'Book', 'Review', 'Open'],
  };
}

/* ============================================================
   "UNSTICK THIS LOOP" — MICRO-STEP SPLITTER (5-min starter moves)
   ============================================================ */
export function generateUnstickSteps(title: string): string[] {
  const t = title.trim();
  const lower = t.toLowerCase();
  const isHebrew = /[\u0590-\u05FF]/.test(t);

  if (isHebrew) {
    if (lower.includes('לקנות') || lower.includes('מנורה') || lower.includes('מתנה')) {
      return [
        `למדוד או להגדיר דרישות בסיסיות עבור: ${t} (5 דק׳)`,
        `לחפש 2–3 אפשרויות אונליין ולשמור לינקים (10 דק׳)`,
        `להחליט ולהזמין / לקנות את האפשרות הנבחרת (5 דק׳)`,
      ];
    }
    return [
      `לפתוח דף/הודעה ולרשום ב-3 שורות מה בדיוק צריך עבור: ${t} (5 דק׳)`,
      `לבצע את הצעד הפיזי הקטן ביותר האפשרי עכשיו (10 דק׳)`,
      `לבדוק שהלולאה נסגרה או להגדיר את הצעד הבא (5 דק׳)`,
    ];
  }

  if (/(write|blog|post|doc|article|email|letter|resume|case study)/i.test(lower)) {
    return [
      `Open a blank doc and brain-dump 5 messy bullets for "${t}" (5m)`,
      `Draft the rough first version without editing anything (15m)`,
      `Do one quick 5-minute polish pass and publish/send`,
    ];
  }
  if (/(fix|repair|install|clean|organize|return|replace|sink|home)/i.test(lower)) {
    return [
      `Snap a photo or gather the exact tool/part needed for "${t}" (5m)`,
      `Complete the core 15-minute physical fix or send the photo for a quote`,
      `Verify everything works cleanly and put tools away`,
    ];
  }
  if (/(book|plan|trip|getaway|reserve|schedule|date|dinner)/i.test(lower)) {
    return [
      `Check calendar and pick 2 open dates for "${t}" (5m)`,
      `Shortlist 2 great options and confirm choice (10m)`,
      `Book reservation and add confirmation to calendar`,
    ];
  }
  if (/(interview|job|apply|recruiter|outreach|portfolio|linkedin)/i.test(lower)) {
    return [
      `Open the target role/contact and jot 3 key talking points for "${t}" (5m)`,
      `Send the concise message or finish the core prep block (15m)`,
      `Log follow-up date in Waiting For if expecting a reply`,
    ];
  }

  return [
    `Open the relevant file/chat and list the 2 unknowns for "${t}" (5m)`,
    `Complete the single smallest physical step to move "${t}" forward (10m)`,
    `Review result and either close the loop or note who you're waiting on`,
  ];
}

/* ============================================================
   TAILORED GTD MIND SWEEP TRIGGER LIST (for Weekly Review)
   ============================================================ */
export const MIND_SWEEP_TRIGGERS: Array<{ area: string; prompts: string[] }> = [
  {
    area: 'Home',
    prompts: [
      'Anything broken, leaking, or needing batteries/bulbs?',
      'Returns, deliveries, or errands waiting to be run?',
      'Bills, insurance, leases, or paperwork left unfiled?',
    ],
  },
  {
    area: 'Family & Relationships',
    prompts: [
      'Any promises, favors, or plans you mentioned recently?',
      'Upcoming dates, birthdays, trips, or small surprises?',
      'Decisions you need to talk through together this week?',
    ],
  },
  {
    area: 'Career & Growth',
    prompts: [
      'Contacts, mentors, or recruiters you haven’t heard back from?',
      'Warm intros or thank-you notes to send?',
      'Resume, portfolio, or learning steps left half-done?',
    ],
  },
  {
    area: 'Work & Projects',
    prompts: [
      'Deliverables, PRs, or specs teammates are waiting on from you?',
      'Decisions or questions to put on your upcoming 1:1 agendas?',
      'Anything you are waiting on someone else to review or approve?',
    ],
  },
  {
    area: 'Hobbies',
    prompts: [
      'Supplies, tools, or books needed for your current project?',
      'Unfinished craft or hobby loops that deserve 30 minutes?',
    ],
  },
];

export function computeBalanceRose(
  regions: Region[],
  chronicle: ChronicleEntry[],
  windowDays = 14,
): Array<{ region: Region; count: number; ratio: number }> {
  const cutoff = Date.now() - windowDays * DAY_MS;
  const counts = new Map<string, number>();

  for (const entry of chronicle) {
    if (
      entry.regionId &&
      (entry.type === 'quest_completed' ||
        entry.type === 'quick_strike' ||
        entry.type === 'landmark_completed') &&
      new Date(entry.timestamp).getTime() >= cutoff
    ) {
      counts.set(entry.regionId, (counts.get(entry.regionId) ?? 0) + 1);
    }
  }

  const maxCount = Math.max(1, ...regions.map((r) => counts.get(r.id) ?? 0));
  return regions.map((region) => {
    const count = counts.get(region.id) ?? 0;
    return {
      region,
      count,
      ratio: count === 0 ? 0.14 : 0.25 + (count / maxCount) * 0.75,
    };
  });
}

export function omniFocusTaskLink(quest: Quest): string {
  return quest.omniFocusId
    ? `omnifocus:///task/${encodeURIComponent(quest.omniFocusId)}`
    : `omnifocus:///search?q=${encodeURIComponent(quest.title)}`;
}

export function omniFocusProjectLink(landmark: Landmark): string {
  return landmark.omniFocusId
    ? `omnifocus:///project/${encodeURIComponent(landmark.omniFocusId)}`
    : `omnifocus:///search?q=${encodeURIComponent(landmark.name)}`;
}

export function deferPresetIso(daysFromNow: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(9, 0, 0, 0);
  return d.toISOString();
}

export function formatShortDate(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function getLocalTodayDateStr(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatMinutesCompact(mins: number): string {
  if (mins <= 0) return '0m';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function getBeltTimeSummary(
  beltQuests: Quest[],
  budgetMinutes: number,
): {
  totalMinutes: number;
  unestimatedCount: number;
  overBudget: boolean;
  label: string;
  budgetLabel: string;
} {
  let totalMinutes = 0;
  let unestimatedCount = 0;
  for (const q of beltQuests) {
    if (typeof q.estimatedMinutes === 'number' && q.estimatedMinutes > 0) {
      totalMinutes += q.estimatedMinutes;
    } else {
      unestimatedCount += 1;
    }
  }
  return {
    totalMinutes,
    unestimatedCount,
    overBudget: totalMinutes > budgetMinutes,
    label: formatMinutesCompact(totalMinutes),
    budgetLabel: formatMinutesCompact(budgetMinutes),
  };
}

/** Top immediate Next Actions for a Region's Smart Hover Preview Card */
export function getRegionPreviewNextActions(
  regionId: string,
  state: RealmState,
  limit = 3,
): Quest[] {
  const candidates: Quest[] = [];
  for (const q of getRegionSingleActions(regionId, state.quests)) {
    if (q.status === 'active' && !isDeferredFuture(q)) {
      candidates.push(q);
    }
  }
  for (const lm of state.landmarks) {
    if (lm.regionId === regionId && lm.status === 'active') {
      candidates.push(...getAvailableQuestsForLandmark(lm, state.quests));
    }
  }
  return candidates
    .sort((a, b) => {
      const score = (q: Quest) =>
        (isOverdue(q) ? 100 : 0) +
        (q.flagged || isDueToday(q) ? 50 : 0) +
        (q.waiting ? -10 : 0) +
        (q.estimatedMinutes && q.estimatedMinutes <= 15 ? 10 : 0);
      return score(b) - score(a);
    })
    .slice(0, limit);
}

/** Tasks whose deferDate arrived within the last 24h (or today) and are newly actionable */
export function getNewlyAvailableDeferredQuests(state: RealmState, nowMs = Date.now()): Quest[] {
  return state.quests.filter((q) => {
    if (q.status !== 'active' || !q.deferDate || isInboxQuest(q)) return false;
    const deferMs = new Date(q.deferDate).getTime();
    return deferMs <= nowMs && nowMs - deferMs <= DAY_MS * 2;
  });
}

export interface ForecastDayItem {
  quest: Quest;
  kind: 'overdue' | 'due' | 'unlocking';
  dateIso: string;
}

export interface ForecastDayGroup {
  key: string;
  label: string;
  items: ForecastDayItem[];
}

/** 7-Day Upcoming Horizon grouping both Due deadlines and Deferred unlock dates */
export function getUpcomingForecastGroups(
  state: RealmState,
  days = 7,
  nowDate: Date = new Date(),
): ForecastDayGroup[] {
  const startOfToday = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const overdueItems: ForecastDayItem[] = [];
  const buckets = new Map<string, ForecastDayGroup>();

  for (let i = 0; i < days; i++) {
    const d = new Date(startOfToday.getTime() + i * DAY_MS);
    const key = getLocalTodayDateStr(d);
    const label =
      i === 0
        ? 'Today'
        : i === 1
          ? 'Tomorrow'
          : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    buckets.set(key, { key, label, items: [] });
  }

  for (const q of state.quests) {
    if (q.status !== 'active' || q.someday) continue;

    if (q.dueDate) {
      const due = new Date(q.dueDate);
      const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate());
      if (dueDay.getTime() < startOfToday.getTime()) {
        if (!isDeferredFuture(q)) {
          overdueItems.push({ quest: q, kind: 'overdue', dateIso: q.dueDate });
        }
      } else {
        const key = getLocalTodayDateStr(dueDay);
        const bucket = buckets.get(key);
        if (bucket) bucket.items.push({ quest: q, kind: 'due', dateIso: q.dueDate });
      }
    }

    if (q.deferDate) {
      const def = new Date(q.deferDate);
      const defDay = new Date(def.getFullYear(), def.getMonth(), def.getDate());
      const key = getLocalTodayDateStr(defDay);
      const bucket = buckets.get(key);
      if (bucket && !bucket.items.some((x) => x.quest.id === q.id)) {
        bucket.items.push({ quest: q, kind: 'unlocking', dateIso: q.deferDate });
      }
    }
  }

  const groups: ForecastDayGroup[] = [];
  if (overdueItems.length > 0) {
    groups.push({ key: 'overdue', label: 'Overdue', items: overdueItems });
  }
  for (const g of buckets.values()) {
    if (g.items.length > 0 || g.key === getLocalTodayDateStr(startOfToday)) {
      groups.push(g);
    }
  }
  return groups;
}
