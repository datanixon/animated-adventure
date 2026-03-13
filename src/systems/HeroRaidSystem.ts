import { HeroType, HeroState, GridCoord, CombatStats, TileState, EVENTS, WaveDefinition } from '../types';
import { DungeonGrid } from './DungeonGrid';
import { TrapManager } from './TrapManager';
import { TrapState } from '../types/traps';
import { manhattanDistance } from '../utils/gridUtils';
import waveData from '../data/waves.json';

/** Unique ID counter for heroes */
let nextHeroId = 0;

/** Hero stats by type */
const HERO_STATS: Record<HeroType, CombatStats> = {
  [HeroType.PEASANT]: { health: 25, maxHealth: 25, attack: 3, defense: 1, speed: 2 },
  [HeroType.KNIGHT]: { health: 80, maxHealth: 80, attack: 10, defense: 8, speed: 1 },
  [HeroType.WIZARD]: { health: 35, maxHealth: 35, attack: 15, defense: 2, speed: 2 },
  [HeroType.THIEF]: { health: 40, maxHealth: 40, attack: 6, defense: 3, speed: 4 },
  [HeroType.ROGUE]: { health: 55, maxHealth: 55, attack: 8, defense: 5, speed: 3 },
  [HeroType.LORD]: { health: 120, maxHealth: 120, attack: 14, defense: 10, speed: 1 },
};

/** Trap detection range per hero type */
const HERO_DETECTION_RANGE: Record<HeroType, number> = {
  [HeroType.PEASANT]: 0,
  [HeroType.KNIGHT]: 1,
  [HeroType.WIZARD]: 3,
  [HeroType.THIEF]: 2,
  [HeroType.ROGUE]: 4,
  [HeroType.LORD]: 2,
};

/** Disarm duration for rogues (ms) */
const DISARM_DURATION = 3000;

/** Wave-based detection range bonus per wave */
const DETECTION_RANGE_PER_WAVE = 0.5;

/** Time before first raid (ms) */
const FIRST_RAID_DELAY = 180000;
/** Min time between raids (ms) */
const RAID_INTERVAL_MIN = 120000;
/** Max time between raids (ms) */
const RAID_INTERVAL_MAX = 240000;
/** Warning time before raid (ms) */
const RAID_WARNING_TIME = 30000;
/** Time for hero to dig through one earth tile (ms) */
const DIG_DURATION = 3000;
/** Dungeon heart starting HP */
const HEART_MAX_HP = 100;
/** Scaling per wave beyond defined waves */
const LATE_GAME_SCALING = 0.15;

/** Runtime hero instance */
export interface HeroInstance {
  id: string;
  type: HeroType;
  state: HeroState;
  position: GridCoord;
  stats: CombatStats;
  path: GridCoord[];
  pathIndex: number;
  moveProgress: number;
  digTimer: number;
  disarmTimer: number;
  disarmTarget: string | null;
  xp: number;
}

/**
 * HeroRaidSystem — spawns hero waves on a timer,
 * heroes pathfind to dungeon heart, escalating difficulty.
 */
export class HeroRaidSystem {
  private heroes: HeroInstance[];
  private dungeonGrid: DungeonGrid;
  private eventEmitter: Phaser.Events.EventEmitter;
  private trapManager: TrapManager | null = null;
  private waveDefinitions: WaveDefinition[];
  private currentWave: number;
  private nextRaidTimer: number;
  private raidActive: boolean;
  private warningEmitted: boolean;
  private heartHP: number;
  private heartMaxHP: number;
  private gameOver: boolean;

  constructor(dungeonGrid: DungeonGrid, eventEmitter: Phaser.Events.EventEmitter) {
    this.heroes = [];
    this.dungeonGrid = dungeonGrid;
    this.eventEmitter = eventEmitter;
    this.waveDefinitions = waveData as WaveDefinition[];
    this.currentWave = 0;
    this.nextRaidTimer = FIRST_RAID_DELAY;
    this.raidActive = false;
    this.warningEmitted = false;
    this.heartHP = HEART_MAX_HP;
    this.heartMaxHP = HEART_MAX_HP;
    this.gameOver = false;
  }

  /** Set trap manager reference */
  setTrapManager(trapManager: TrapManager): void {
    this.trapManager = trapManager;
  }

  /** Get hero detection range (base + wave scaling) */
  getDetectionRange(hero: HeroInstance): number {
    const base = HERO_DETECTION_RANGE[hero.type] ?? 0;
    return base + Math.floor(this.currentWave * DETECTION_RANGE_PER_WAVE);
  }

  /** Get heart HP */
  getHeartHP(): number {
    return this.heartHP;
  }

  /** Get heart max HP */
  getHeartMaxHP(): number {
    return this.heartMaxHP;
  }

  /** Get current wave number (0-indexed internally, display as +1) */
  getCurrentWave(): number {
    return this.currentWave;
  }

  /** Is a raid currently active? */
  isRaidActive(): boolean {
    return this.raidActive;
  }

  /** Load state from save data */
  loadState(currentWave: number, heartHP: number, raidActive: boolean): void {
    this.currentWave = currentWave;
    this.heartHP = heartHP;
    this.raidActive = raidActive;
    this.heroes = [];
    this.warningEmitted = false;
    this.gameOver = heartHP <= 0;
  }

  /** Spawn a hero at a position */
  spawnHero(type: HeroType, entryPoint: GridCoord, difficultyMult: number): HeroInstance {
    const baseStats = HERO_STATS[type];
    const scaledStats: CombatStats = {
      health: Math.floor(baseStats.health * difficultyMult),
      maxHealth: Math.floor(baseStats.maxHealth * difficultyMult),
      attack: Math.floor(baseStats.attack * difficultyMult),
      defense: Math.floor(baseStats.defense * difficultyMult),
      speed: baseStats.speed,
    };

    const hero: HeroInstance = {
      id: `hero-${nextHeroId++}`,
      type,
      state: HeroState.MOVING,
      position: { ...entryPoint },
      stats: scaledStats,
      path: [],
      pathIndex: 0,
      moveProgress: 0,
      digTimer: 0,
      disarmTimer: 0,
      disarmTarget: null,
      xp: 0,
    };

    // Pathfind toward dungeon heart
    const heartPos = this.dungeonGrid.getHeartPosition();
    hero.path = this.dungeonGrid.pathfind(entryPoint, heartPos);
    if (hero.path.length === 0) {
      // No walkable path — hero will dig
      hero.path = [heartPos];
    }

    this.heroes.push(hero);
    this.eventEmitter.emit(EVENTS.HERO_SPAWNED, hero);
    return hero;
  }

  /** Get all active heroes */
  getHeroes(): readonly HeroInstance[] {
    return this.heroes;
  }

  /** Get a hero by ID */
  getHeroById(id: string): HeroInstance | undefined {
    return this.heroes.find((h) => h.id === id);
  }

  /** Put a hero into fighting state */
  enterCombat(heroId: string): void {
    const hero = this.getHeroById(heroId);
    if (!hero || hero.state === HeroState.DEAD) return;
    hero.state = HeroState.FIGHTING;
  }

  /** Return hero to moving state after combat */
  exitCombat(heroId: string): void {
    const hero = this.getHeroById(heroId);
    if (!hero || hero.state === HeroState.DEAD) return;
    hero.state = HeroState.MOVING;
    // Re-pathfind to heart
    const heartPos = this.dungeonGrid.getHeartPosition();
    hero.path = this.dungeonGrid.pathfind(hero.position, heartPos);
    hero.pathIndex = 0;
    hero.moveProgress = 0;
  }

  /** Apply damage to a hero */
  applyDamage(heroId: string, damage: number): void {
    const hero = this.getHeroById(heroId);
    if (!hero) return;
    hero.stats.health = Math.max(0, hero.stats.health - damage);
  }

  /** Kill a hero (set to DEAD state) */
  killHero(heroId: string): void {
    const hero = this.getHeroById(heroId);
    if (!hero) return;
    hero.state = HeroState.DEAD;
    this.eventEmitter.emit(EVENTS.HERO_DEFEATED, hero);
  }

  /** Award XP to a hero (not used for much, but tracks it) */
  awardXP(heroId: string, amount: number): void {
    const hero = this.getHeroById(heroId);
    if (hero) hero.xp += amount;
  }

  /** Remove a dead hero */
  private removeHero(id: string): void {
    const index = this.heroes.findIndex((h) => h.id === id);
    if (index !== -1) {
      this.heroes.splice(index, 1);
    }
  }

  /** Update — called each frame */
  update(_time: number, delta: number): void {
    if (this.gameOver) return;

    // Wave timer
    if (!this.raidActive) {
      this.nextRaidTimer -= delta;

      // Emit warning
      if (!this.warningEmitted && this.nextRaidTimer <= RAID_WARNING_TIME) {
        this.warningEmitted = true;
        this.eventEmitter.emit(EVENTS.RAID_WARNING, this.currentWave + 1);
      }

      if (this.nextRaidTimer <= 0) {
        this.startWave();
      }
    }

    // Update hero movement
    const toRemove: string[] = [];
    for (const hero of this.heroes) {
      if (hero.state === HeroState.DEAD) {
        toRemove.push(hero.id);
        continue;
      }
      if (hero.state === HeroState.FIGHTING) {
        continue;
      }
      if (hero.state === HeroState.DISARMING) {
        this.updateDisarming(hero, delta);
        continue;
      }
      this.updateHeroMovement(hero, delta);
    }

    for (const id of toRemove) {
      this.removeHero(id);
    }

    // Check if wave is cleared
    if (this.raidActive && this.heroes.length === 0) {
      this.raidActive = false;
      this.eventEmitter.emit(EVENTS.RAID_DEFEATED, this.currentWave);
      this.eventEmitter.emit(EVENTS.TOAST, `Wave ${this.currentWave} Defeated!`);
      // Set timer for next wave
      this.nextRaidTimer = randomRange(RAID_INTERVAL_MIN, RAID_INTERVAL_MAX);
      this.warningEmitted = false;
    }
  }

  private startWave(): void {
    this.currentWave++;
    this.raidActive = true;
    this.warningEmitted = false;

    // Get wave definition (or generate one for late game)
    const waveDef = this.getWaveDefinition(this.currentWave);

    this.eventEmitter.emit(EVENTS.RAID_STARTED, this.currentWave);
    this.eventEmitter.emit(EVENTS.TOAST, `Wave ${this.currentWave} incoming!`);

    // Find entry point — top edge walkable tile, or just top-center
    const entryBase: GridCoord = { col: 25, row: 0 };
    const walkable = this.dungeonGrid.findWalkableTiles();
    const topWalkable = walkable.filter((t) => t.row <= 5);
    const entryPoint = topWalkable.length > 0
      ? topWalkable.reduce((closest, t) => manhattanDistance(t, entryBase) < manhattanDistance(closest, entryBase) ? t : closest)
      : entryBase;

    // Spawn heroes
    for (let i = 0; i < waveDef.count; i++) {
      const heroType = waveDef.heroTypes[i % waveDef.heroTypes.length] as HeroType;
      // Every 5th wave, last hero is a LORD with 3x stats
      let mult = waveDef.difficultyMultiplier;
      if (this.currentWave % 5 === 0 && i === waveDef.count - 1) {
        mult *= 3;
      }
      // Stagger spawn positions slightly
      const offset = { col: entryPoint.col + (i % 3) - 1, row: entryPoint.row };
      const tile = this.dungeonGrid.getTile(offset);
      const spawnPos = tile &&
        (tile.state === TileState.DUG || tile.state === TileState.ROOM || tile.state === TileState.DUNGEON_HEART)
        ? offset
        : entryPoint;
      this.spawnHero(heroType, spawnPos, mult);
    }
  }

  private getWaveDefinition(waveNum: number): WaveDefinition {
    // Use defined waves, or scale from the last defined wave
    const defined = this.waveDefinitions.find((w) => w.waveNumber === waveNum);
    if (defined) return defined;

    // Generate scaled wave
    const lastDefined = this.waveDefinitions[this.waveDefinitions.length - 1];
    const wavesBeyond = waveNum - lastDefined.waveNumber;
    return {
      waveNumber: waveNum,
      heroTypes: lastDefined.heroTypes,
      count: lastDefined.count + wavesBeyond,
      delaySeconds: lastDefined.delaySeconds,
      difficultyMultiplier: lastDefined.difficultyMultiplier * (1 + LATE_GAME_SCALING * wavesBeyond),
    };
  }

  /** Rogue disarming logic */
  private updateDisarming(hero: HeroInstance, delta: number): void {
    hero.disarmTimer -= delta;
    if (hero.disarmTimer <= 0) {
      // Disarm complete — remove the trap
      if (hero.disarmTarget && this.trapManager) {
        this.trapManager.removeTrap(hero.disarmTarget);
        this.eventEmitter.emit(EVENTS.TOAST, 'A rogue disarmed a trap!');
      }
      hero.state = HeroState.MOVING;
      hero.disarmTarget = null;
      // Re-pathfind
      const heartPos = this.dungeonGrid.getHeartPosition();
      hero.path = this.dungeonGrid.pathfind(hero.position, heartPos);
      hero.pathIndex = 0;
      hero.moveProgress = 0;
    }
  }

  /** Check for nearby traps and react */
  private checkTrapAwareness(hero: HeroInstance): boolean {
    if (!this.trapManager) return false;

    const detectionRange = this.getDetectionRange(hero);
    if (detectionRange <= 0) return false;

    // Find traps in detection range
    const traps = this.trapManager.getTraps();
    for (const trap of traps) {
      if (trap.state !== TrapState.READY) continue;
      const dist = manhattanDistance(hero.position, trap.position);
      if (dist > detectionRange) continue;

      // Rogue: attempt to disarm
      if (hero.type === HeroType.ROGUE && dist <= 1) {
        hero.state = HeroState.DISARMING;
        hero.disarmTimer = DISARM_DURATION;
        hero.disarmTarget = trap.id;
        return true;
      }

      // Other heroes: try to avoid trap by re-pathfinding
      // We mark the path as needing recalculation to avoid trapped tiles
      if (this.isOnPath(hero, trap.position)) {
        // Re-pathfind avoiding this trap tile
        const heartPos = this.dungeonGrid.getHeartPosition();
        hero.path = this.dungeonGrid.pathfind(hero.position, heartPos);
        hero.pathIndex = 0;
        hero.moveProgress = 0;
        return false; // Continue moving on new path
      }
    }

    // INTERACT traps: greedy heroes (THIEF/ROGUE) are attracted to them (e.g. mimic chest)
    if (hero.type === HeroType.THIEF || hero.type === HeroType.ROGUE) {
      for (const trap of traps) {
        if (trap.state !== TrapState.READY) continue;
        const def = this.trapManager.getDefinition(trap.definitionId);
        if (!def || def.triggerType !== 'INTERACT') continue;
        const dist = manhattanDistance(hero.position, trap.position);
        if (dist > detectionRange) continue;
        // Pathfind to the trap instead of the heart
        hero.path = this.dungeonGrid.pathfind(hero.position, trap.position);
        hero.pathIndex = 0;
        hero.moveProgress = 0;
        return false; // Continue moving toward trap
      }
    }

    return false;
  }

  /** Check if a position is on the hero's current path ahead */
  private isOnPath(hero: HeroInstance, pos: GridCoord): boolean {
    for (let i = hero.pathIndex; i < hero.path.length; i++) {
      if (hero.path[i].col === pos.col && hero.path[i].row === pos.row) {
        return true;
      }
    }
    return false;
  }

  private updateHeroMovement(hero: HeroInstance, delta: number): void {
    if (hero.state === HeroState.DIGGING) {
      hero.digTimer -= delta;
      if (hero.digTimer <= 0) {
        // Dig complete — advance
        if (hero.pathIndex < hero.path.length) {
          const nextTile = hero.path[hero.pathIndex];
          this.dungeonGrid.dig(nextTile);
          hero.position = { ...nextTile };
          hero.pathIndex++;
          hero.state = HeroState.MOVING;
        }
      }
      return;
    }

    // Check if at dungeon heart
    const heartPos = this.dungeonGrid.getHeartPosition();
    if (hero.position.col === heartPos.col && hero.position.row === heartPos.row) {
      this.damageHeart(hero);
      hero.state = HeroState.DEAD;
      this.eventEmitter.emit(EVENTS.HERO_DEFEATED, hero);
      return;
    }

    // Check trap awareness (may switch to DISARMING for rogues)
    if (this.checkTrapAwareness(hero)) return;

    if (hero.path.length === 0 || hero.pathIndex >= hero.path.length) {
      // Re-pathfind to heart
      hero.path = this.dungeonGrid.pathfind(hero.position, heartPos);
      hero.pathIndex = 0;
      hero.moveProgress = 0;

      if (hero.path.length === 0) {
        // Can't reach heart — try to dig toward it
        this.heroDigToward(hero, heartPos);
        return;
      }
    }

    // Move along path
    const tilesPerSecond = hero.stats.speed;
    hero.moveProgress += (tilesPerSecond * delta) / 1000;

    while (hero.moveProgress >= 1 && hero.pathIndex < hero.path.length) {
      const nextCoord = hero.path[hero.pathIndex];
      const tile = this.dungeonGrid.getTile(nextCoord);

      if (tile && tile.state === TileState.EARTH) {
        // Need to dig
        hero.state = HeroState.DIGGING;
        hero.digTimer = DIG_DURATION;
        hero.moveProgress = 0;
        return;
      }

      hero.moveProgress -= 1;
      hero.position = { ...nextCoord };
      hero.pathIndex++;
    }

    if (hero.pathIndex >= hero.path.length) {
      hero.moveProgress = 0;
    }
  }

  private heroDigToward(hero: HeroInstance, target: GridCoord): void {
    // Find adjacent earth tile closest to target
    const neighbors = this.dungeonGrid.getNeighbors(hero.position);
    let bestTile: GridCoord | null = null;
    let bestDist = Infinity;

    for (const n of neighbors) {
      const tile = this.dungeonGrid.getTile(n);
      if (tile && tile.state === TileState.EARTH) {
        const dist = manhattanDistance(n, target);
        if (dist < bestDist) {
          bestDist = dist;
          bestTile = n;
        }
      }
    }

    if (bestTile) {
      hero.state = HeroState.DIGGING;
      hero.digTimer = DIG_DURATION;
      hero.path = [bestTile];
      hero.pathIndex = 0;
      hero.moveProgress = 0;
    }
  }

  private damageHeart(hero: HeroInstance): void {
    const damage = hero.stats.attack;
    this.heartHP = Math.max(0, this.heartHP - damage);
    this.eventEmitter.emit(EVENTS.HEART_DAMAGED, damage, this.heartHP);
    this.eventEmitter.emit(EVENTS.RAID_BREACHED, this.currentWave);
    this.eventEmitter.emit(EVENTS.TOAST, `Dungeon Breached! Heart took ${damage} damage!`);

    if (this.heartHP <= 0) {
      this.gameOver = true;
      this.eventEmitter.emit(EVENTS.GAME_LOST);
      this.eventEmitter.emit(EVENTS.TOAST, 'GAME OVER — Your dungeon heart has been destroyed!');
    }
  }
}

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}
