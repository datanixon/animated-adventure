import { HeroType, GridCoord, CombatStats } from '../types';

/**
 * Hero entity — data bag representing an invading hero.
 * HeroRaidSystem and CombatSystem operate on heroes.
 */
export class Hero {
  readonly id: string;
  readonly type: HeroType;
  position: GridCoord;
  stats: CombatStats;
  path: GridCoord[];
  pathIndex: number;

  constructor(id: string, type: HeroType, position: GridCoord, stats: CombatStats) {
    this.id = id;
    this.type = type;
    this.position = position;
    this.stats = { ...stats };
    this.path = [];
    this.pathIndex = 0;
  }

  /** Check if hero is alive */
  isAlive(): boolean {
    return this.stats.health > 0;
  }

  /** Take damage, return true if hero died */
  takeDamage(amount: number): boolean {
    this.stats.health = Math.max(0, this.stats.health - amount);
    return !this.isAlive();
  }

  /** Check if hero has reached the end of their path */
  hasReachedTarget(): boolean {
    return this.pathIndex >= this.path.length;
  }

  // TODO: Add hero special abilities
  // TODO: Add loot drops on defeat
}
