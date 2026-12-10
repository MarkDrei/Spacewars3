import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { GET as leaderboardGET } from '@/app/api/leaderboard/route';
import { createRequest, createMockSessionCookie } from '../../helpers/apiTestHelpers';
import { StatisticsCache } from '@/lib/server/statistics/StatisticsCache';
import { createInitialTechTree } from '@/lib/server/techs/techtree';
import type { GlobalStatAggregates } from '@/lib/server/statistics/statisticsTypes';

const { getDatabase } = vi.hoisted(() => ({ getDatabase: vi.fn() }));
vi.mock('@/lib/server/database', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/database')>()),
  getDatabase,
}));

const authed = async (url: string, method: string, body?: unknown) =>
  createRequest(url, method, body, await createMockSessionCookie(1));

const userRow = (id: number, username: string, overrides: Record<string, unknown> = {}) => ({
  id,
  username,
  score: 0,
  xp: 0,
  pulse_laser: 0,
  auto_turret: 0,
  plasma_lance: 0,
  gauss_rifle: 0,
  photon_torpedo: 0,
  rocket_launcher: 0,
  ship_hull: 0,
  kinetic_armor: 0,
  energy_shield: 0,
  tech_tree: JSON.stringify(createInitialTechTree()),
  ...overrides,
});

const TOP5_KEYS = [
  'battlesWon', 'battlesLost', 'totalDamageDealt', 'totalDamageReceived', 'totalIronTransferred',
  'totalXpAwarded', 'asteroidsCollected', 'shipwrecksCollected', 'escapePodsCollected',
  'totalIronFromCollection', 'totalIronSpentOnResearch', 'researchCount', 'totalIronSpentOnBuilds',
  'totalBuildsCompleted',
] as const;

const emptyTop5 = (): GlobalStatAggregates['top5'] =>
  Object.fromEntries(TOP5_KEYS.map((key) => [key, []])) as unknown as GlobalStatAggregates['top5'];

describe('GET /api/leaderboard', () => {
  const query = vi.fn();

  beforeEach(() => {
    query.mockReset();
    getDatabase.mockResolvedValue({ query });
    const top5 = emptyTop5();
    vi.spyOn(StatisticsCache, 'getInstance').mockReturnValue({
      getGlobalStats: () => ({ top5: { ...top5, battlesWon: [{ userId: 2, username: 'bob', value: 3 }] } }),
    } as unknown as StatisticsCache);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('leaderboard_notAuthenticated_returns401', async () => {
    const response = await leaderboardGET(createRequest('http://localhost/api/leaderboard', 'GET'));
    expect(response.status).toBe(401);
    expect(getDatabase).not.toHaveBeenCalled();
  });

  test('leaderboard_rowsSortedByScore_ranksAndMarksCurrentUser', async () => {
    query.mockResolvedValue({ rows: [userRow(2, 'bob', { score: 50 }), userRow(1, 'alice', { score: 10 })] });

    const response = await leaderboardGET(await authed('http://localhost/api/leaderboard', 'GET'));
    const data = await response.json();

    expect(data.leaderboard).toEqual([
      { rank: 1, userId: 2, username: 'bob', score: 50, isCurrentUser: false },
      { rank: 2, userId: 1, username: 'alice', score: 10, isCurrentUser: true },
    ]);
    expect(query.mock.calls[0][0]).toContain('WHERE id < $1');
  });

  test('leaderboard_bestIn_combinesStatisticsAndUserRows', async () => {
    const fastTree = { ...createInitialTechTree(), shipSpeed: 10 };
    query.mockResolvedValue({
      rows: [
        userRow(1, 'alice', { xp: 500, pulse_laser: 2 }),
        userRow(2, 'bob', { xp: 100, tech_tree: JSON.stringify(fastTree) }),
        userRow(3, 'broken', { tech_tree: '{not json' }),
      ],
    });

    const data = await (await leaderboardGET(await authed('http://localhost/api/leaderboard', 'GET'))).json();

    expect(data.bestIn).toMatchObject({
      battlesWon: 'bob',
      battlesLost: null,
      xp: 'alice',
      pulseLaser: 'alice',
      autoTurret: null,
      shipSpeed: 'bob',
    });
  });

  test('leaderboard_noUsers_returnsEmptyBoardAndNullBestIn', async () => {
    query.mockResolvedValue({ rows: [] });

    const data = await (await leaderboardGET(await authed('http://localhost/api/leaderboard', 'GET'))).json();

    expect(data.leaderboard).toEqual([]);
    expect(data.bestIn.xp).toBeNull();
    expect(data.bestIn.shipSpeed).toBeNull();
  });
});
