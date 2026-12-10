// ---
// UserBonusCache — singleton that lazily computes and caches per-user bonus values.
//
// Dependencies (injected via configureDependencies()):
//   - UserCache        — reads User from in-memory cache (LOCK_4 held by caller)
//   - InventoryService — reads bridge grid via getBridgeWithContext (extends LOCK_4 context to LOCK_5; order 4→5 is valid)
//   - activeShipProvider (optional) — picture id of the active ship model (extends LOCK_4 to LOCK_6;
//     order 4→6 is valid). Without it no ship bonus applies.
//
// Lock usage:
//   - getBonuses / updateBonuses require the caller to hold USER_LOCK (LOCK_4).
//   - invalidateBonuses / discardAllBonuses are synchronous and require no lock.
// ---

import { HasLock4Context, IronLocks, LockContext, LocksAtMostAndHas4 } from '@markdrei/ironguard-typescript-locks';
import { UserCache } from '../user/userCache';
import { InventoryService } from '../inventory/InventoryService';
import { Commander, COMMANDER_STAT_KEYS, CommanderStatKey, CommanderData } from '../inventory/Commander';
import {
  getResearchEffectFromTree,
  getTimeSpeedFactorFromTree,
  getWeaponDamageModifierFromTree,
  getWeaponAccuracyModifierFromTree,
  getWeaponReloadTimeModifierFromTree,
  ResearchType,
} from '../techs/techtree';
import { UserBonuses } from './userBonusTypes';
import { getShipMultipliers } from '@/shared/ships';

// Representative weapon keys used when querying per-weapon-category research.
const PROJECTILE_WEAPON_KEY = 'auto_turret';
const ENERGY_WEAPON_KEY = 'pulse_laser';

/** Returns the picture id of the user's active ship model, or null when no ship bonus applies. */
export type ActiveShipProvider = (ctx: LockContext<LocksAtMostAndHas4>, userId: number) => Promise<number | null>;

type UserBonusCacheDependencies = {
  userCache: UserCache;
  inventoryService: InventoryService;
  activeShipProvider?: ActiveShipProvider;
};

declare global {
  var userBonusCacheInstance: UserBonusCache | null;  // required for globalThis augmentation
}

/**
 * Singleton cache of pre-computed per-user bonus values.
 *
 * Lifecycle:
 *  - Lazily computed on first `getBonuses()` call per user.
 *  - Invalidated (deleted from map) via `invalidateBonuses()` / `discardAllBonuses()`.
 *  - Not persisted to DB: lost on server restart and rebuilt on next access.
 */
export class UserBonusCache {
  private static dependencies: UserBonusCacheDependencies | null = null;

  private readonly bonusMap: Map<number, UserBonuses> = new Map();

  private constructor() {}

  // ─── Singleton management ──────────────────────────────────────────────────

  private static get instance(): UserBonusCache | null {
    return globalThis.userBonusCacheInstance ?? null;
  }

  private static set instance(value: UserBonusCache | null) {
    globalThis.userBonusCacheInstance = value;
  }

  /** Configure required dependencies before calling getInstance(). */
  static configureDependencies(deps: UserBonusCacheDependencies): void {
    UserBonusCache.dependencies = deps;
  }

  /** Get or create the singleton instance. */
  static getInstance(): UserBonusCache {
    if (!UserBonusCache.instance) {
      UserBonusCache.instance = new UserBonusCache();
    }
    return UserBonusCache.instance;
  }

  /** Destroy the singleton and clear dependencies (use in tests for isolation). */
  static resetInstance(): void {
    UserBonusCache.instance = null;
    UserBonusCache.dependencies = null;
  }

  // ─── Public API ────────────────────────────────────────────────────────────

  /**
   * Return cached bonuses for the user, computing them on first access.
   * Caller must hold USER_LOCK (LOCK_4).
   */
  async getBonuses<THeld extends IronLocks>(
    ctx: HasLock4Context<THeld>,
    userId: number
  ): Promise<UserBonuses> {
    const cached = this.bonusMap.get(userId);
    if (cached !== undefined) {
      return cached;
    }
    return this.updateBonuses(ctx, userId);
  }

  /**
   * Force recomputation of bonuses for the user, bypassing the cache.
   * Caller must hold USER_LOCK (LOCK_4).
   */
  async updateBonuses<THeld extends IronLocks>(
    ctx: HasLock4Context<THeld>,
    userId: number
  ): Promise<UserBonuses> {
    const deps = this.getDeps();

    // 1. Read User from UserCache (synchronous, LOCK_4 held by caller).
    const user = deps.userCache.getUserByIdFromCache(ctx, userId);
    if (!user) {
      throw new Error(`UserBonusCache: user ${userId} not found in cache`);
    }

    // 2. Level multiplier.
    const levelMultiplier = Math.pow(1.15, user.getLevel() - 1);

    // 3. Read bridge grid — extend the existing LOCK_4 context to also acquire LOCK_5,
    // keeping the full lock chain intact (order 4→5 is valid).
    // Safe cast: all callers of updateBonuses hold USER_LOCK (LOCK_4) and no higher locks,
    // so ctx is always compatible with LockContext<LocksAtMostAndHas4>.
    const maxBridgeSlots = Math.floor(
      getResearchEffectFromTree(user.techTree, ResearchType.BridgeSlots)
    );
    const bridgeGrid = await deps.inventoryService.getBridgeWithContext(
      ctx as unknown as LockContext<LocksAtMostAndHas4>,
      userId,
      maxBridgeSlots
    );

    // 4. Collect commanders from the bridge grid.
    const commanders: CommanderData[] = bridgeGrid.flatMap(row =>
      row.filter((slot): slot is CommanderData => slot !== null && slot.itemType === 'commander')
    );

    // 5. Compute raw commander bonus percentages, then convert to multipliers.
    const bonusPercentages = Commander.calculateBonuses(commanders);
    const commanderMultipliers = buildCommanderMultipliers(bonusPercentages);

    // 5b. Active ship model (same lock-context extension as for the bridge, order 4→6).
    const activeShipId = deps.activeShipProvider
      ? await deps.activeShipProvider(ctx as unknown as LockContext<LocksAtMostAndHas4>, userId)
      : null;
    const shipMultipliers = getShipMultipliers(activeShipId);

    // 6. Read research effects from the tech tree.
    const tree = user.techTree;

    const ironCapacity = getResearchEffectFromTree(tree, ResearchType.IronCapacity);
    const ironHarvesting = getResearchEffectFromTree(tree, ResearchType.IronHarvesting);
    const shipSpeedEffect = getResearchEffectFromTree(tree, ResearchType.ShipSpeed);
    const repairSpeedEffect = getResearchEffectFromTree(tree, ResearchType.RepairSpeed);
    const shieldRechargeEffect = getResearchEffectFromTree(tree, ResearchType.ShieldRechargeRate);

    const projDamageMod = getWeaponDamageModifierFromTree(tree, PROJECTILE_WEAPON_KEY);
    const projReloadMod = getWeaponReloadTimeModifierFromTree(tree, PROJECTILE_WEAPON_KEY);
    const projAccuracyMod = getWeaponAccuracyModifierFromTree(tree, PROJECTILE_WEAPON_KEY);

    const energyDamageMod = getWeaponDamageModifierFromTree(tree, ENERGY_WEAPON_KEY);
    const energyReloadMod = getWeaponReloadTimeModifierFromTree(tree, ENERGY_WEAPON_KEY);
    const energyAccuracyMod = getWeaponAccuracyModifierFromTree(tree, ENERGY_WEAPON_KEY);

    // 7. Combine: finalValue = researchEffect × levelMultiplier × commanderMultiplier × shipMultiplier (where applicable).
    const repairRate = repairSpeedEffect * levelMultiplier;
    const bonuses: UserBonuses = {
      levelMultiplier,
      commanderMultipliers,
      activeShipId,
      shipMultipliers,

      ironStorageCapacity: ironCapacity * levelMultiplier,
      ironRechargeRate: ironHarvesting * levelMultiplier,

      repairRate,
      shieldRechargeRate: shieldRechargeEffect * levelMultiplier,

      defenseMultipliers: {
        hull: levelMultiplier * shipMultipliers.hullStrength,
        armor: levelMultiplier * shipMultipliers.armorStrength,
        shield: levelMultiplier * shipMultipliers.shieldStrength,
      },

      maxShipSpeed:
        shipSpeedEffect * levelMultiplier * commanderMultipliers.shipSpeed * shipMultipliers.shipSpeed,
      constructionSpeedFactor:
        getTimeSpeedFactorFromTree(tree, ResearchType.ConstructionSpeed, levelMultiplier),
      researchSpeedFactor:
        getTimeSpeedFactorFromTree(tree, ResearchType.ArtificialIntelligence, levelMultiplier),

      projectileWeaponDamageFactor:
        projDamageMod * levelMultiplier * commanderMultipliers.projectileWeaponDamage * shipMultipliers.projectileWeaponDamage,
      projectileWeaponReloadFactor:
        projReloadMod * levelMultiplier * commanderMultipliers.projectileWeaponReloadRate * shipMultipliers.projectileWeaponReloadRate,
      projectileWeaponAccuracyFactor:
        projAccuracyMod * levelMultiplier * commanderMultipliers.projectileWeaponAccuracy * shipMultipliers.projectileWeaponAccuracy,

      energyWeaponDamageFactor:
        energyDamageMod * levelMultiplier * commanderMultipliers.energyWeaponDamage * shipMultipliers.energyWeaponDamage,
      energyWeaponReloadFactor:
        energyReloadMod * levelMultiplier * commanderMultipliers.energyWeaponReloadRate * shipMultipliers.energyWeaponReloadRate,
      energyWeaponAccuracyFactor:
        energyAccuracyMod * levelMultiplier * commanderMultipliers.energyWeaponAccuracy * shipMultipliers.energyWeaponAccuracy,
    };

    // 8. Store in map and return.
    this.bonusMap.set(userId, bonuses);
    return bonuses;
  }

  /**
   * Mark the bonuses for the user as stale (removes them from the cache).
   * The next call to getBonuses() will trigger recalculation.
   * Synchronous — no lock needed.
   */
  invalidateBonuses(userId: number): void {
    this.bonusMap.delete(userId);
  }

  /**
   * Clear the entire bonus cache.
   * Synchronous — no lock needed.
   */
  discardAllBonuses(): void {
    this.bonusMap.clear();
  }

  // ─── Private helpers ───────────────────────────────────────────────────────

  private getDeps(): UserBonusCacheDependencies {
    if (!UserBonusCache.dependencies) {
      throw new Error('UserBonusCache: dependencies not configured. Call configureDependencies() first.');
    }
    return UserBonusCache.dependencies;
  }
}

// ---------------------------------------------------------------------------
// Module-private utility
// ---------------------------------------------------------------------------

/**
 * Convert Commander.calculateBonuses() bonus-percentages into a full multiplier
 * record (all CommanderStatKey keys present, value 1.0 when no commander bonus).
 */
function buildCommanderMultipliers(
  bonusPercentages: Partial<Record<CommanderStatKey, number>>
): Record<CommanderStatKey, number> {
  const multipliers = {} as Record<CommanderStatKey, number>;
  for (const key of COMMANDER_STAT_KEYS) {
    const bonusPct = bonusPercentages[key];
    multipliers[key] = bonusPct !== undefined ? 1 + bonusPct / 100 : 1.0;
  }
  return multipliers;
}
