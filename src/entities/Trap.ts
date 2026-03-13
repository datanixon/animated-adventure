import { TrapType, GridCoord } from '../types';

/** Trap costs by type */
const TRAP_COSTS: Record<TrapType, number> = {
  [TrapType.SPIKE]: 100,
  [TrapType.BOULDER]: 250,
  [TrapType.LIGHTNING]: 400,
};

/** Trap damage by type */
const TRAP_DAMAGE: Record<TrapType, number> = {
  [TrapType.SPIKE]: 15,
  [TrapType.BOULDER]: 40,
  [TrapType.LIGHTNING]: 60,
};

/**
 * Trap entity — data bag representing a placed trap.
 * CombatSystem checks trap triggers when heroes walk over them.
 */
export class Trap {
  readonly id: string;
  readonly type: TrapType;
  readonly position: GridCoord;
  readonly damage: number;
  readonly cost: number;
  active: boolean;
  cooldownRemaining: number;

  constructor(id: string, type: TrapType, position: GridCoord) {
    this.id = id;
    this.type = type;
    this.position = position;
    this.damage = TRAP_DAMAGE[type];
    this.cost = TRAP_COSTS[type];
    this.active = true;
    this.cooldownRemaining = 0;
  }

  /** Trigger the trap, applying damage. Returns damage dealt, 0 if on cooldown. */
  trigger(): number {
    if (!this.active || this.cooldownRemaining > 0) return 0;

    // TODO: Set cooldown based on trap type
    this.cooldownRemaining = 5000; // 5 second cooldown
    return this.damage;
  }

  /** Update cooldown timer */
  updateCooldown(delta: number): void {
    if (this.cooldownRemaining > 0) {
      this.cooldownRemaining = Math.max(0, this.cooldownRemaining - delta);
    }
  }

  /** Get the cost for a trap type */
  static getCost(type: TrapType): number {
    return TRAP_COSTS[type];
  }
}
