// ---
// UserBonuses interface and related types
// Centralises pre-computed per-user bonus values derived from:
//   - Player level:      levelMultiplier = 1.15^(level - 1)
//   - Bridge commanders: commanderMultipliers via Commander.calculateBonuses()
//   - Tech-tree research: getResearchEffectFromTree() / weapon modifier functions
//   - Active ship model:  shipMultipliers via getShipMultipliers() (src/shared/ships.ts)
// ---

import type { CommanderStatKey } from '../inventory/Commander';
import type { ShipStatKey } from '@/shared/ships';

/** Factors applied to the maximum hull, armor and shield values. */
export interface DefenseMultipliers {
  hull: number;
  armor: number;
  shield: number;
}

export const NO_DEFENSE_MULTIPLIERS: Readonly<DefenseMultipliers> = { hull: 1, armor: 1, shield: 1 };

/** Base regeneration rate per second used only when bonus data is unavailable. */
export const BASE_REGEN_RATE = 0.1;

/**
 * Pre-computed per-user bonus values.
 *
 * Layout:
 *  1. Raw multipliers — kept for mid-tick recalculation and debugging.
 *  2. Pre-computed final values — iron economy, defense regen, ship speed.
 *  3. Pre-computed weapon factors — combined multipliers for the battle system.
 */
export interface UserBonuses {
  // ─── Raw multipliers ────────────────────────────────────────────────────────

  /** 1.15^(level − 1).  Level 1 → 1.0, level 2 → 1.15, level 3 → 1.3225, … */
  levelMultiplier: number;

  /**
   * Per-stat commander multipliers (all keys always present).
   * Value 1.0 means no commander bonus for that stat.
   * Derived from Commander.calculateBonuses() bonus percentages: multiplier = 1 + bonusPercent/100.
   */
  commanderMultipliers: Record<CommanderStatKey, number>;

  /** Picture id of the ship model whose bonuses apply, or null (no ship, NPC, unknown). */
  activeShipId: number | null;

  /**
   * Per-stat multipliers of the active ship model (all keys always present, 1.0 = no bonus).
   * multiplier = 1 + bonusPercent/100.
   */
  shipMultipliers: Record<ShipStatKey, number>;

  // ─── Pre-computed final values ───────────────────────────────────────────────

  /** getResearchEffect(IronCapacity) × levelMultiplier */
  ironStorageCapacity: number;

  /** getResearchEffect(IronHarvesting) × levelMultiplier */
  ironRechargeRate: number;

  /** getResearchEffect(RepairSpeed) × levelMultiplier */
  repairRate: number;

  /** getResearchEffect(ShieldRechargeRate) × levelMultiplier */
  shieldRechargeRate: number;

  /**
   * Factors for the maximum hull, armor and shield values:
   * levelMultiplier × shipMultipliers.hullStrength / armorStrength / shieldStrength.
   */
  defenseMultipliers: DefenseMultipliers;

  /**
   * getResearchEffect(ShipSpeed) × levelMultiplier × commanderMultipliers.shipSpeed × shipMultipliers.shipSpeed
   * Note: afterburner speed boost is applied dynamically at activation time, not here.
   */
  maxShipSpeed: number;

  /** Construction speed factor after applying research and player-level bonuses. */
  constructionSpeedFactor: number;

  /** Research speed factor after applying research and player-level bonuses. */
  researchSpeedFactor: number;

  // ─── Pre-computed weapon factors ─────────────────────────────────────────────

  /** researchDamageMod(projectile) × levelMultiplier × commanderMultipliers.projectileWeaponDamage × shipMultipliers.projectileWeaponDamage */
  projectileWeaponDamageFactor: number;

  /** researchReloadSpeedMod(projectile) × levelMultiplier × commanderMultipliers.projectileWeaponReloadRate × shipMultipliers.projectileWeaponReloadRate */
  projectileWeaponReloadFactor: number;

  /** researchAccuracyMod(projectile) × levelMultiplier × commanderMultipliers.projectileWeaponAccuracy × shipMultipliers.projectileWeaponAccuracy */
  projectileWeaponAccuracyFactor: number;

  /** researchDamageMod(energy) × levelMultiplier × commanderMultipliers.energyWeaponDamage × shipMultipliers.energyWeaponDamage */
  energyWeaponDamageFactor: number;

  /** researchReloadSpeedMod(energy) × levelMultiplier × commanderMultipliers.energyWeaponReloadRate × shipMultipliers.energyWeaponReloadRate */
  energyWeaponReloadFactor: number;

  /** researchAccuracyMod(energy) × levelMultiplier × commanderMultipliers.energyWeaponAccuracy × shipMultipliers.energyWeaponAccuracy */
  energyWeaponAccuracyFactor: number;
}
