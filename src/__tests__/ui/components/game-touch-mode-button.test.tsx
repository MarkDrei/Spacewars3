import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

vi.mock('@/components/Layout/AuthenticatedLayout', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/components/DataAgeIndicator/DataAgeIndicator', () => ({
  __esModule: true,
  default: () => null,
}));

vi.mock('@/lib/client/game/Game', () => ({
  initGame: vi.fn(),
  Game: vi.fn(),
}));

vi.mock('@/lib/client/hooks/useWorldData', () => ({
  useWorldData: vi.fn(() => ({
    worldData: null,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
    lastUpdateTime: 0,
  })),
}));

vi.mock('@/lib/client/services/userStatsService', () => ({
  userStatsService: {
    getUserStats: vi.fn(),
  },
}));

vi.mock('@/lib/client/services/navigationService', () => ({
  navigateShip: vi.fn(),
  setShipDirection: vi.fn(),
  interceptTarget: vi.fn(),
}));

vi.mock('@/lib/client/services/shipStatsService', () => ({
  getShipStats: vi.fn(),
}));

vi.mock('next/navigation', () => {
  // Stable router like the real hook
  const router = { push: vi.fn() };
  return { useRouter: vi.fn(() => router) };
});

// Mock next-intl so components using useTranslations work without a provider
vi.mock('next-intl', async () => {
  const { default: en } = await import('../../../locales/en.json');
  // One stable function per namespace, like the real hook (a new function per render would re-run effects)
  const cache = new Map<string, unknown>();
  return {
    useTranslations: (namespace: string) => {
      if (cache.has(namespace)) return cache.get(namespace);
      const t = (key: string, params?: Record<string, string | number>) => {
        const ns = (en as unknown as Record<string, Record<string, string>>)[namespace] ?? {};
        let value: string = ns[key] ?? key;
        if (params) {
          for (const [k, v] of Object.entries(params)) {
            value = value.replace(`{${k}}`, String(v));
          }
        }
        return value;
      };
      t.raw = (key: string) => {
        const ns = (en as unknown as Record<string, Record<string, string>>)[namespace] ?? {};
        return ns[key] ?? key;
      };
      cache.set(namespace, t);
      return t;
    },
    useLocale: () => 'en',
  };
});

import { initGame } from '@/lib/client/game/Game';
import { useWorldData } from '@/lib/client/hooks/useWorldData';
import type { WorldData } from '@shared/types/gameTypes';
import { getShipStats } from '@/lib/client/services/shipStatsService';
import { userStatsService, UserStatsResponse } from '@/lib/client/services/userStatsService';
import type { ShipStatsResponse } from '@/lib/client/services/shipStatsService';
import GamePageClient from '@/app/game/GamePageClient';

const defaultAuth = { userId: 1, username: 'testuser', shipId: 42 };

const makeUserStats = (overrides: Partial<UserStatsResponse> = {}): UserStatsResponse => ({
  iron: 100,
  last_updated: 1000,
  ironPerSecond: 1,
  maxIronCapacity: 1000,
  xp: 50,
  level: 1,
  xpForNextLevel: 100,
  timeMultiplier: 1,
  teleportCharges: 0,
  teleportMaxCharges: 0,
  teleportRechargeTimeSec: 86400,
  teleportRechargeSpeed: 1,
  ...overrides,
});

const makeShipStats = (): ShipStatsResponse => ({
  x: 100,
  y: 200,
  speed: 10,
  angle: 45,
  maxSpeed: 25,
  last_position_update_ms: Date.now(),
  defenseValues: {
    hull: { name: 'Hull', current: 100, max: 100, regenRate: 0 },
    armor: { name: 'Armor', current: 50, max: 100, regenRate: 1 },
    shield: { name: 'Shield', current: 50, max: 100, regenRate: 2 },
  },
});

const makeMockGame = () => ({
  setDebugDrawingsEnabled: vi.fn(),
  setZoom: vi.fn(),
  setSafeAreaBottom: vi.fn(),
  setTeleportClickMode: vi.fn(),
  setAttackClickMode: vi.fn(),
  setPlayerLevel: vi.fn(),
  setAfterburnerActive: vi.fn(),
  setMobileInteractionMode: vi.fn(),
  setMobileInfoMode: vi.fn(),
  updateCanvasStrings: vi.fn(),
  stop: vi.fn(),
});

const setMatchMedia = (matches: boolean) => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation(() => ({
      matches,
      media: '',
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
};

describe('GamePageClient mobile tap mode button', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(userStatsService.getUserStats).mockResolvedValue(makeUserStats());
    vi.mocked(getShipStats).mockResolvedValue(makeShipStats());
    setMatchMedia(false);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('touchModeButton_desktop_buttonNotRendered', async () => {
    const mockGame = makeMockGame();
    vi.mocked(initGame).mockReturnValue(mockGame as never);

    render(<GamePageClient auth={defaultAuth} />);

    await waitFor(() => {
      expect(initGame).toHaveBeenCalled();
    });

    expect(screen.queryByTitle(/Tap mode:/i)).toBeNull();
    expect(mockGame.setMobileInteractionMode).toHaveBeenCalledWith(false);
  });

  it('touchModeButton_mobile_toggleEnablesInfoMode', async () => {
    const mockGame = makeMockGame();
    vi.mocked(initGame).mockReturnValue(mockGame as never);
    setMatchMedia(true);

    render(<GamePageClient auth={defaultAuth} />);

    await waitFor(() => {
      expect(screen.getByTitle('Tap mode: direct')).toBeDefined();
      expect(screen.getByTitle('Tap mode: direct').textContent).toContain('ℹ');
      expect(mockGame.setMobileInteractionMode).toHaveBeenCalledWith(true);
    });

    fireEvent.click(screen.getByTitle('Tap mode: direct'));

    await waitFor(() => {
      expect(screen.getByTitle('Tap mode: info')).toBeDefined();
      expect(mockGame.setMobileInfoMode).toHaveBeenLastCalledWith(true);
    });
  });

  it('zoomChange_doesNotReinitializeGame', async () => {
    const mockGame = makeMockGame();
    vi.mocked(initGame).mockReturnValue(mockGame as never);

    render(<GamePageClient auth={defaultAuth} />);

    await waitFor(() => {
      expect(initGame).toHaveBeenCalledTimes(1);
    });

    fireEvent.click(screen.getByTitle('Navigation (angle, speed, zoom)'));
    fireEvent.change(screen.getByRole('slider', { name: /zoom/i }), { target: { value: '1.25' } });

    await waitFor(() => {
      expect(mockGame.setZoom).toHaveBeenLastCalledWith(1.25);
    });

    expect(initGame).toHaveBeenCalledTimes(1);
    expect(mockGame.stop).not.toHaveBeenCalled();
  });

  it('touchModeButton_mobile_savedPreference_restoresInfoModeAfterRemount', async () => {
    const firstGame = makeMockGame();
    const secondGame = makeMockGame();
    vi.mocked(initGame)
      .mockReturnValueOnce(firstGame as never)
      .mockReturnValueOnce(secondGame as never);
    setMatchMedia(true);

    const firstRender = render(<GamePageClient auth={defaultAuth} />);

    await waitFor(() => {
      expect(screen.getByTitle('Tap mode: direct')).toBeDefined();
    });

    fireEvent.click(screen.getByTitle('Tap mode: direct'));

    await waitFor(() => {
      expect(screen.getByTitle('Tap mode: info')).toBeDefined();
      expect(JSON.parse(localStorage.getItem('game-ui-preferences') ?? '{}')).toMatchObject({
        mobileTapInfoMode: true,
      });
    });

    firstRender.unmount();

    render(<GamePageClient auth={defaultAuth} />);

    await waitFor(() => {
      expect(screen.getByTitle('Tap mode: info')).toBeDefined();
    });
  });
  it('gameInit_worldAlreadyLoaded_handsWorldToGameWithoutWaitingForNextPoll', async () => {
    // The world arrives before the game exists (the game is created in the next animation frame).
    // It must still reach the game at once, not only with the next world poll seconds later.
    const worldData = { worldSize: { width: 5000, height: 5000 }, spaceObjects: [], currentTime: 0 } as unknown as WorldData;
    vi.mocked(useWorldData).mockReturnValue({ worldData, isLoading: false, error: null, refetch: vi.fn(), lastUpdateTime: 0 });
    const mockGame = {
      ...makeMockGame(),
      updateWorldData: vi.fn(),
      setRefetchFunction: vi.fn(),
      setNavigationCallback: vi.fn(),
      setAttackSuccessCallback: vi.fn(),
      setAttackFailedCallback: vi.fn(),
      setHarvestCallback: vi.fn(),
      setTeleportClickCallback: vi.fn(),
      setStarbaseEntryCallback: vi.fn(),
      setContactHailCallback: vi.fn(),
      getWorld: vi.fn(() => ({ getShip: () => null })),
    };
    vi.mocked(initGame).mockReturnValue(mockGame as never);

    render(<GamePageClient auth={defaultAuth} />);

    await waitFor(() => {
      expect(mockGame.updateWorldData).toHaveBeenCalledWith(worldData, defaultAuth.shipId);
    });
    expect(mockGame.setStarbaseEntryCallback).toHaveBeenCalled();
  });
});
