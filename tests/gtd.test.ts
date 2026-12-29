import { describe, expect, it } from 'vitest';
import {
  checkVerbCoach,
  computeClarityStatus,
  DEFAULT_ENGAGE_FILTER,
  generateUnstickSteps,
  getAgendaTags,
  getBeltTimeSummary,
  getEngageCandidates,
  getNewlyAvailableDeferredQuests,
  getUpcomingForecastGroups,
  parseSmartCapture,
} from '../src/lib/gtd';
import type { RealmState, Region } from '../shared/types';

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86400_000).toISOString();
}

function makeDefaultRegions(): Region[] {
  return [
    { id: 'reg-home', name: 'Home', theme: 'hearth', cx: 355, cy: 255, tint: '#f97316', accent: '#c2410c', order: 0, lastReviewedAt: daysAgo(2) },
    { id: 'reg-family', name: 'Family', theme: 'haven', cx: 385, cy: 555, tint: '#e11d48', accent: '#be123c', order: 1, lastReviewedAt: daysAgo(1) },
    { id: 'reg-hobbies', name: 'Hobbies', theme: 'woods', cx: 705, cy: 565, tint: '#16a34a', accent: '#15803d', order: 2, lastReviewedAt: daysAgo(11) },
    { id: 'reg-career', name: 'Career', theme: 'frontier', cx: 760, cy: 235, tint: '#2563eb', accent: '#1d4ed8', order: 3, lastReviewedAt: daysAgo(3) },
    { id: 'reg-work', name: 'Work', theme: 'keep', cx: 1085, cy: 390, tint: '#7c3aed', accent: '#6d28d9', order: 4, lastReviewedAt: daysAgo(9) },
  ];
}

function makeMockRealm(): RealmState {
  const regions = makeDefaultRegions();
  return {
    regions,
    landmarks: [
      {
        id: 'lm-home-kitchen',
        regionId: 'reg-home',
        name: 'Kitchen & Pantry Refresh',
        icon: 'hearth',
        kind: 'sequential',
        status: 'active',
        x: 285,
        y: 225,
        createdAt: daysAgo(18),
        updatedAt: daysAgo(1),
        lastReviewedAt: daysAgo(2),
      },
      {
        id: 'lm-hobby-reading',
        regionId: 'reg-hobbies',
        name: 'Evening Reading Stack',
        icon: 'library',
        kind: 'parallel',
        status: 'active',
        x: 775,
        y: 595,
        createdAt: daysAgo(19),
        updatedAt: daysAgo(9),
        lastReviewedAt: daysAgo(9),
      },
    ],
    quests: [
      {
        id: 'q-home-2',
        landmarkId: 'lm-home-kitchen',
        regionId: 'reg-home',
        title: 'Text plumber the sink photo for a quote',
        status: 'active',
        flagged: true,
        waiting: false,
        someday: false,
        dueDate: daysAgo(1),
        estimatedMinutes: 5,
        energy: 'low',
        tags: ['@Home', 'Quick Win', 'Low Energy'],
        order: 0,
        createdAt: daysAgo(5),
        updatedAt: daysAgo(1),
      },
      {
        id: 'q-home-3',
        landmarkId: 'lm-home-kitchen',
        regionId: 'reg-home',
        title: 'Clear shelf under sink before plumber visits',
        status: 'active',
        flagged: false,
        waiting: false,
        someday: false,
        estimatedMinutes: 15,
        energy: 'low',
        tags: ['@Home', 'Low Energy'],
        order: 1,
        createdAt: daysAgo(5),
        updatedAt: daysAgo(5),
      },
      {
        id: 'q-work-1',
        landmarkId: null,
        regionId: 'reg-work',
        title: 'Share sprint milestones with Alex',
        status: 'active',
        flagged: false,
        waiting: false,
        someday: false,
        estimatedMinutes: 10,
        energy: 'low',
        tags: ['@Computer', 'Agenda: Alex'],
        order: 0,
        createdAt: daysAgo(2),
        updatedAt: daysAgo(1),
      },
      {
        id: 'q-inbox-1',
        landmarkId: null,
        regionId: null,
        title: 'Buy birthday card next week',
        status: 'active',
        flagged: false,
        waiting: false,
        someday: false,
        tags: [],
        order: 0,
        createdAt: daysAgo(3),
        updatedAt: daysAgo(3),
      },
    ],
    chronicle: [],
    travelerRegionId: 'reg-home',
    settings: {
      mode: 'local',
      mapStyle: 'illustrated',
      staleDays: 7,
      fogDays: 7,
      inboxAlertDays: 2,
      dailyBeltMax: 5,
      dailyMinutesBudget: 180,
      soundEnabled: false,
      useForecastTag: true,
      autoDetectOmniFocus: true,
      onboardingCompleted: true,
      customAgendas: ['Agenda: Partner'],
      folderMapping: {},
    },
    omniFocus: { installed: false, running: false, proAvailable: false, mode: 'local' },
    canUndo: false,
  };
}

describe('Smart Shorthand Capture Parser (English & Hebrew)', () => {
  const regions = makeDefaultRegions();

  it('parses English shorthand (#region, @context, @agenda:Name, time, energy, due, flag)', () => {
    const parsed = parseSmartCapture(
      'Call dentist tomorrow 10m ~low #home @phone @agenda:Alex !',
      regions,
    );
    expect(parsed.cleanTitle).toBe('Call dentist');
    expect(parsed.regionId).toBe('reg-home');
    expect(parsed.estimatedMinutes).toBe(10);
    expect(parsed.energy).toBe('low');
    expect(parsed.flagged).toBe(true);
    expect(parsed.dueDate).toBeTruthy();
    expect(parsed.tags).toContain('@Phone');
    expect(parsed.tags).toContain('Agenda: Alex');
    expect(parsed.tags).toContain('Quick Win');
    expect(parsed.tags).toContain('Low Energy');
  });

  it('parses Hebrew shorthand (#בית, @סידורים, 15ד, מחר, !)', () => {
    const parsed = parseSmartCapture('לקנות מנורה לסלון מחר 15ד #בית @סידורים !', regions);
    expect(parsed.cleanTitle).toBe('לקנות מנורה לסלון');
    expect(parsed.regionId).toBe('reg-home');
    expect(parsed.estimatedMinutes).toBe(15);
    expect(parsed.flagged).toBe(true);
    expect(parsed.dueDate).toBeTruthy();
    expect(parsed.tags).toContain('@Errands');
  });

  it('parses Hebrew Waiting For and Work region (#עבודה)', () => {
    const parsed = parseSmartCapture('מחכה לאלכס על עיצוב ה-API #עבודה', regions);
    expect(parsed.waiting).toBe(true);
    expect(parsed.waitingFor).toBe('אלכס');
    expect(parsed.regionId).toBe('reg-work');
    expect(parsed.tags).toContain('Waiting');
  });

  it('drops plain text without shorthand cleanly into Inbox', () => {
    const parsed = parseSmartCapture('Write a short design note', regions);
    expect(parsed.regionId).toBeNull();
    expect(parsed.hasShorthand).toBe(false);
    expect(parsed.cleanTitle).toBe('Write a short design note');
  });

  it('routes shorthand automatically to newly revealed custom areas (#health)', () => {
    const customRegions = [
      ...regions,
      {
        id: 'reg-health',
        name: 'Health',
        theme: 'custom' as const,
        slotId: 'slot-1' as const,
        cx: 248,
        cy: 292,
        tint: '#b5925b',
        accent: '#6e4e1f',
        order: 5,
      },
    ];
    const parsed = parseSmartCapture('Book annual blood test 5m #health', customRegions);
    expect(parsed.regionId).toBe('reg-health');
    expect(parsed.cleanTitle).toBe('Book annual blood test');
  });
});

describe('Dynamic Agendas Discovery', () => {
  it('merges custom agendas and Agenda: * tags found in quests', () => {
    const state = makeMockRealm();
    const agendas = getAgendaTags(state);
    expect(agendas).toContain('Agenda: Alex');
    expect(agendas).toContain('Agenda: Partner');
  });
});

describe('GTD Verb Coach (English & Hebrew)', () => {
  it('detects vague English nouns and suggests starter verbs', () => {
    const res = checkVerbCoach('Kitchen sink');
    expect(res.isConcrete).toBe(false);
    expect(res.suggestions).toContain('Text');
  });

  it('accepts concrete English physical verbs', () => {
    expect(checkVerbCoach('Text plumber the photo').isConcrete).toBe(true);
  });

  it('supports Hebrew action verbs and Hebrew suggestions for vague nouns', () => {
    expect(checkVerbCoach('לקנות מנורה לסלון').isConcrete).toBe(true);
    const vague = checkVerbCoach('מנורה לסלון');
    expect(vague.isConcrete).toBe(false);
    expect(vague.suggestions).toContain('לקנות');
  });
});

describe('4-Criteria GTD Engage Engine & Clarity Score', () => {
  it('respects Sequential First-Available and filters by combined Time + Energy', () => {
    const state = makeMockRealm();
    const allCandidates = getEngageCandidates(state, DEFAULT_ENGAGE_FILTER);
    expect(allCandidates.some((q) => q.id === 'q-home-3')).toBe(false);
    expect(allCandidates.some((q) => q.id === 'q-home-2')).toBe(true);

    const quickLow = getEngageCandidates(state, {
      context: 'all',
      maxMinutes: 15,
      energy: 'low',
    });
    expect(quickLow.length).toBeGreaterThan(0);
    for (const q of quickLow) {
      expect((q.estimatedMinutes ?? 15) <= 15).toBe(true);
    }
  });

  it('computes 4-pillar Mind Like Water clarity status accurately', () => {
    const state = makeMockRealm();
    const clarity = computeClarityStatus(state);
    expect(clarity.total).toBe(4);
    expect(clarity.isClear).toBe(false);
    expect(clarity.pillars.find((p) => p.id === 'inbox')?.ok).toBe(false);
    expect(clarity.pillars.find((p) => p.id === 'stalled')?.ok).toBe(false);
  });
});

describe('Unstick Micro-Step Splitter', () => {
  it('generates tailored 3-step micro actions for writing and Hebrew tasks', () => {
    const blogSteps = generateUnstickSteps('Write a short design article');
    expect(blogSteps).toHaveLength(3);
    expect(blogSteps[0]).toMatch(/blank doc|5m/i);

    const hebSteps = generateUnstickSteps('לקנות מנורה לסלון');
    expect(hebSteps).toHaveLength(3);
    expect(hebSteps[0]).toMatch(/5 דק/);
  });
});

describe('Daily Time Budget, Newly Unlocked Deferred & 7-Day Horizon', () => {
  it('calculates Today Quest Belt total minutes & 3h budget overflow cleanly', () => {
    const state = makeMockRealm();
    const sample = state.quests.slice(0, 3).map((q, i) => ({
      ...q,
      estimatedMinutes: i === 2 ? null : 100,
    }));
    const summary = getBeltTimeSummary(sample, 180);
    expect(summary.totalMinutes).toBe(200);
    expect(summary.unestimatedCount).toBe(1);
    expect(summary.overBudget).toBe(true);
    expect(summary.label).toBe('3h 20m');
    expect(summary.budgetLabel).toBe('3h');
  });

  it('groups overdue, due, and unlocking deferred items across a 7-day horizon', () => {
    const state = makeMockRealm();
    const tomorrow = new Date(Date.now() + 86400_000).toISOString();
    state.quests[0].deferDate = tomorrow;
    state.quests[0].status = 'active';
    const groups = getUpcomingForecastGroups(state, 7);
    expect(groups.some((g) => g.label === 'Tomorrow')).toBe(true);
  });

  it('surfaces deferred tasks that unlocked within the last 24h', () => {
    const state = makeMockRealm();
    const twoHoursAgo = new Date(Date.now() - 2 * 3600_000).toISOString();
    state.quests[1].deferDate = twoHoursAgo;
    state.quests[1].status = 'active';
    const unlocked = getNewlyAvailableDeferredQuests(state);
    expect(unlocked.some((q) => q.id === state.quests[1].id)).toBe(true);
  });
});
