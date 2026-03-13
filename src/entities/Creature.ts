import { CreatureType, CreatureState, GridCoord, CombatStats, CreatureNeeds } from '../types';

/**
 * Creature entity — data bag representing a dungeon creature.
 * Systems operate on creatures; creatures don't contain game logic.
 */
export class Creature {
  readonly id: string;
  readonly type: CreatureType;
  state: CreatureState;
  position: GridCoord;
  stats: CombatStats;
  needs: CreatureNeeds;
  targetPosition: GridCoord | null;
  currentPath: GridCoord[];

  constructor(id: string, type: CreatureType, position: GridCoord, stats: CombatStats) {
    this.id = id;
    this.type = type;
    this.state = CreatureState.IDLE;
    this.position = position;
    this.stats = { ...stats };
    this.needs = { hunger: 0, tiredness: 0, happiness: 80 };
    this.targetPosition = null;
    this.currentPath = [];
  }

  /** Check if creature is alive */
  isAlive(): boolean {
    return this.stats.health > 0;
  }

  /** Take damage, return true if creature died */
  takeDamage(amount: number): boolean {
    this.stats.health = Math.max(0, this.stats.health - amount);
    return !this.isAlive();
  }

  /** Heal the creature */
  heal(amount: number): void {
    this.stats.health = Math.min(this.stats.maxHealth, this.stats.health + amount);
  }

  // TODO: Add level-up system
  // TODO: Add mood/happiness tracking
}
