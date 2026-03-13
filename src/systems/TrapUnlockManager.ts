import { RoomType, EVENTS } from '../types';
import { DungeonGrid } from './DungeonGrid';
import { ResourceManager } from './ResourceManager';
import { ResourceType } from '../types';
import unlockData from '../data/unlocks.json';

/** Unlock requirement types */
type UnlockType = 'default' | 'research' | 'condition';

/** Condition types for condition-based unlocks */
type ConditionType = 'heroesDefeated' | 'waveReached';

/** Unlock definition from data file */
interface UnlockDefinition {
  trapId: string;
  type: UnlockType;
  researchTime?: number;
  manaCost?: number;
  condition?: ConditionType;
  threshold?: number;
  description: string;
}

/** Research queue entry */
interface ResearchItem {
  trapId: string;
  remainingTime: number;
  totalTime: number;
}

/**
 * TrapUnlockManager — tracks which traps are unlocked.
 * Supports default (start unlocked), research (Library), and condition (gameplay) unlocks.
 */
export class TrapUnlockManager {
  private definitions: UnlockDefinition[];
  private unlockedTraps: Set<string>;
  private researchQueue: ResearchItem[];
  private heroesDefeatedCount: number;
  private highestWaveReached: number;

  private dungeonGrid: DungeonGrid;
  private resourceManager: ResourceManager;
  private eventEmitter: Phaser.Events.EventEmitter;

  constructor(
    dungeonGrid: DungeonGrid,
    resourceManager: ResourceManager,
    eventEmitter: Phaser.Events.EventEmitter,
  ) {
    this.definitions = unlockData as UnlockDefinition[];
    this.unlockedTraps = new Set();
    this.researchQueue = [];
    this.heroesDefeatedCount = 0;
    this.highestWaveReached = 0;
    this.dungeonGrid = dungeonGrid;
    this.resourceManager = resourceManager;
    this.eventEmitter = eventEmitter;

    // Unlock default traps
    for (const def of this.definitions) {
      if (def.type === 'default') {
        this.unlockedTraps.add(def.trapId);
      }
    }

    // Listen for condition-triggering events
    this.eventEmitter.on(EVENTS.HERO_DEFEATED, () => {
      this.heroesDefeatedCount++;
      this.checkConditionUnlocks();
    });

    this.eventEmitter.on(EVENTS.RAID_STARTED, () => {
      // Wave number increments on raid start
      this.checkConditionUnlocks();
    });
  }

  /** Check if a trap is unlocked */
  isUnlocked(trapId: string): boolean {
    return this.unlockedTraps.has(trapId);
  }

  /** Get all unlocked trap IDs */
  getUnlockedTraps(): ReadonlySet<string> {
    return this.unlockedTraps;
  }

  /** Get unlock definition for a trap */
  getUnlockDef(trapId: string): UnlockDefinition | undefined {
    return this.definitions.find((d) => d.trapId === trapId);
  }

  /** Get all unlock definitions */
  getAllDefinitions(): UnlockDefinition[] {
    return this.definitions;
  }

  /** Get research queue */
  getResearchQueue(): readonly ResearchItem[] {
    return this.researchQueue;
  }

  /** Get progress counters for save/load */
  getProgressCounters(): { heroesDefeated: number; highestWave: number } {
    return {
      heroesDefeated: this.heroesDefeatedCount,
      highestWave: this.highestWaveReached,
    };
  }

  /** Set highest wave (called from HeroRaidSystem or save/load) */
  setHighestWave(wave: number): void {
    this.highestWaveReached = Math.max(this.highestWaveReached, wave);
  }

  /** Queue a trap for research (requires Library) */
  queueResearch(trapId: string): boolean {
    if (this.isUnlocked(trapId)) return false;

    const def = this.definitions.find((d) => d.trapId === trapId);
    if (!def || def.type !== 'research') return false;

    // Already researching?
    if (this.researchQueue.some((r) => r.trapId === trapId)) {
      this.eventEmitter.emit(EVENTS.TOAST, 'Already researching this trap!');
      return false;
    }

    // Check Library exists
    const libraryTiles = this.dungeonGrid.findTilesWithRoom(RoomType.LIBRARY);
    if (libraryTiles.length === 0) {
      this.eventEmitter.emit(EVENTS.TOAST, 'Build a Library first!');
      return false;
    }

    // Check mana cost
    const manaCost = def.manaCost ?? 0;
    if (!this.resourceManager.canAfford(ResourceType.MANA, manaCost)) {
      this.eventEmitter.emit(EVENTS.TOAST, 'Not enough mana!');
      return false;
    }

    // Deduct mana
    this.resourceManager.spend(ResourceType.MANA, manaCost, `research:${trapId}`);

    const researchTime = def.researchTime ?? 30;
    this.researchQueue.push({
      trapId,
      remainingTime: researchTime,
      totalTime: researchTime,
    });

    this.eventEmitter.emit(EVENTS.TOAST, `Researching: ${trapId}`);
    return true;
  }

  /** Update — process research queue each frame */
  update(_time: number, delta: number): void {
    if (this.researchQueue.length === 0) return;

    // Check Library still exists
    const libraryTiles = this.dungeonGrid.findTilesWithRoom(RoomType.LIBRARY);
    if (libraryTiles.length === 0) return; // Research pauses without Library

    const dt = delta / 1000;

    // Process first item in queue (FIFO)
    const item = this.researchQueue[0];
    item.remainingTime -= dt;

    if (item.remainingTime <= 0) {
      this.researchQueue.shift();
      this.unlockedTraps.add(item.trapId);
      this.eventEmitter.emit(EVENTS.TOAST, `Research complete: ${item.trapId} unlocked!`);
      this.eventEmitter.emit('research:complete', item.trapId);
    }
  }

  /** Check condition-based unlocks */
  private checkConditionUnlocks(): void {
    for (const def of this.definitions) {
      if (def.type !== 'condition') continue;
      if (this.isUnlocked(def.trapId)) continue;

      let met = false;
      switch (def.condition) {
        case 'heroesDefeated':
          met = this.heroesDefeatedCount >= (def.threshold ?? 0);
          break;
        case 'waveReached':
          met = this.highestWaveReached >= (def.threshold ?? 0);
          break;
      }

      if (met) {
        this.unlockedTraps.add(def.trapId);
        this.eventEmitter.emit(EVENTS.TOAST, `Trap unlocked: ${def.trapId}!`);
        this.eventEmitter.emit('research:complete', def.trapId);
      }
    }
  }

  // ==================== SAVE/LOAD ====================

  /** Serialize unlock state */
  serialize(): {
    unlockedTraps: string[];
    researchQueue: ResearchItem[];
    heroesDefeated: number;
    highestWave: number;
  } {
    return {
      unlockedTraps: [...this.unlockedTraps],
      researchQueue: this.researchQueue.map((r) => ({ ...r })),
      heroesDefeated: this.heroesDefeatedCount,
      highestWave: this.highestWaveReached,
    };
  }

  /** Load unlock state */
  load(data: {
    unlockedTraps: string[];
    researchQueue: ResearchItem[];
    heroesDefeated: number;
    highestWave: number;
  }): void {
    this.unlockedTraps = new Set(data.unlockedTraps);
    this.researchQueue = data.researchQueue.map((r) => ({ ...r }));
    this.heroesDefeatedCount = data.heroesDefeated;
    this.highestWaveReached = data.highestWave;
  }
}
