import { HeroType, GridCoord, CombatStats, EVENTS, WaveDefinition } from '../types';
import { DungeonGrid } from './DungeonGrid';
import waveData from '../data/waves.json';

/** Unique ID counter for heroes */
let nextHeroId = 0;

/** Hero stats by type */
const HERO_STATS: Record<HeroType, CombatStats> = {
  [HeroType.PEASANT]: { health: 25, maxHealth: 25, attack: 3, defense: 1, speed: 2 },
  [HeroType.KNIGHT]: { health: 80, maxHealth: 80, attack: 10, defense: 8, speed: 1 },
  [HeroType.WIZARD]: { health: 35, maxHealth: 35, attack: 15, defense: 2, speed: 2 },
  [HeroType.THIEF]: { health: 40, maxHealth: 40, attack: 6, defense: 3, speed: 4 },
  [HeroType.LORD]: { health: 120, maxHealth: 120, attack: 14, defense: 10, speed: 1 },
};

/** Runtime hero instance */
export interface HeroInstance {
  id: string;
  type: HeroType;
  position: GridCoord;
  stats: CombatStats;
  path: GridCoord[];
  pathIndex: number;
}

/**
 * HeroRaidSystem — spawns hero waves on a timer,
 * heroes pathfind to dungeon heart, escalating difficulty.
 */
export class HeroRaidSystem {
  private heroes: HeroInstance[];
  private dungeonGrid: DungeonGrid;
  private eventEmitter: Phaser.Events.EventEmitter;
  private waveDefinitions: WaveDefinition[];
  private currentWave: number;
  private timeSinceLastWave: number;
  private raidActive: boolean;

  constructor(dungeonGrid: DungeonGrid, eventEmitter: Phaser.Events.EventEmitter) {
    this.heroes = [];
    this.dungeonGrid = dungeonGrid;
    this.eventEmitter = eventEmitter;
    this.waveDefinitions = waveData as WaveDefinition[];
    this.currentWave = 0;
    this.timeSinceLastWave = 0;
    this.raidActive = false;
  }

  /** Spawn a hero at the map edge */
  spawnHero(type: HeroType, entryPoint: GridCoord): HeroInstance {
    const baseStats = HERO_STATS[type];
    const hero: HeroInstance = {
      id: `hero-${nextHeroId++}`,
      type,
      position: entryPoint,
      stats: { ...baseStats },
      path: [],
      pathIndex: 0,
    };

    this.heroes.push(hero);
    this.eventEmitter.emit(EVENTS.HERO_SPAWNED, hero);
    return hero;
  }

  /** Get all active heroes */
  getHeroes(): readonly HeroInstance[] {
    return this.heroes;
  }

  /** Remove a defeated hero */
  removeHero(id: string): void {
    const index = this.heroes.findIndex((h) => h.id === id);
    if (index !== -1) {
      const hero = this.heroes[index];
      this.heroes.splice(index, 1);
      this.eventEmitter.emit(EVENTS.HERO_DEFEATED, hero);
    }
  }

  /** Check if all heroes in current wave are defeated */
  isWaveCleared(): boolean {
    return this.raidActive && this.heroes.length === 0;
  }

  /** Update — called each frame */
  update(_time: number, delta: number): void {
    this.timeSinceLastWave += delta;

    // TODO: Check wave timer and spawn next wave
    // TODO: Move heroes along their paths toward dungeon heart
    // TODO: Check if heroes reached the heart (lose condition)
    // TODO: Clean up defeated heroes

    if (this.isWaveCleared()) {
      this.raidActive = false;
      this.eventEmitter.emit(EVENTS.RAID_ENDED, this.currentWave);
    }
  }
}
