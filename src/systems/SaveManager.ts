import { TileData, EVENTS } from '../types';
import { CreatureInstance } from './CreatureManager';
import { TrapInstance } from '../types/traps';

/** Current save format version */
const SAVE_VERSION = 2;

/** Auto-save interval (ms) — every 60 seconds */
const AUTO_SAVE_INTERVAL = 60000;

/** localStorage key prefix */
const SAVE_KEY_PREFIX = 'dungeon_keeper_save_';

/** Number of save slots available */
export const SAVE_SLOT_COUNT = 3;

/** Serializable game state — no Phaser objects, just data */
export interface SaveData {
  version: number;
  timestamp: number;
  grid: {
    width: number;
    height: number;
    tiles: TileData[];
  };
  resources: {
    gold: number;
    mana: number;
  };
  creatures: SerializedCreature[];
  raid: {
    currentWave: number;
    heartHP: number;
    nextRaidTimer: number;
    raidActive: boolean;
  };
  traps?: {
    placedTraps: SerializedTrap[];
    inventory: Record<string, number>;
    craftingQueue: { trapId: string; remainingTime: number; totalTime: number }[];
    unlocks: {
      unlockedTraps: string[];
      researchQueue: { trapId: string; remainingTime: number; totalTime: number }[];
      heroesDefeated: number;
      highestWave: number;
    };
    comboStats: Record<string, { timesTriggered: number; totalBonusDamage: number }>;
  };
}

/** Serialized trap instance */
interface SerializedTrap {
  id: string;
  definitionId: string;
  position: { col: number; row: number };
  facing: string;
  state: string;
  currentCharges: number;
  cooldownRemaining: number;
  totalDamageDealt: number;
  triggerCount: number;
  killCount: number;
}

/** Creature data stripped of runtime-only fields */
interface SerializedCreature {
  id: string;
  type: string;
  state: string;
  position: { col: number; row: number };
  health: number;
  maxHealth: number;
  attack: number;
  defense: number;
  speed: number;
  hunger: number;
  tiredness: number;
  happiness: number;
  payOwed: number;
  xp: number;
  level: number;
  assignedRoom: string | null;
}

/**
 * SaveManager — handles serialization, deserialization, and localStorage persistence.
 * Auto-saves on a timer. Provides manual save/load with multiple slots.
 */
export class SaveManager {
  private eventEmitter: Phaser.Events.EventEmitter;
  private autoSaveTimer: number;
  private autoSaveEnabled: boolean;

  constructor(eventEmitter: Phaser.Events.EventEmitter) {
    this.eventEmitter = eventEmitter;
    this.autoSaveTimer = AUTO_SAVE_INTERVAL;
    this.autoSaveEnabled = true;
  }

  /** Serialize full game state into a SaveData object */
  serialize(
    tiles: readonly TileData[],
    gridWidth: number,
    gridHeight: number,
    goldAmount: number,
    manaAmount: number,
    creatures: readonly CreatureInstance[],
    currentWave: number,
    heartHP: number,
    nextRaidTimer: number,
    raidActive: boolean,
    trapState?: {
      placedTraps: readonly TrapInstance[];
      inventory: ReadonlyMap<string, number>;
      craftingQueue: readonly { trapId: string; remainingTime: number; totalTime: number }[];
      unlocks: {
        unlockedTraps: string[];
        researchQueue: { trapId: string; remainingTime: number; totalTime: number }[];
        heroesDefeated: number;
        highestWave: number;
      };
      comboStats: ReadonlyMap<string, { timesTriggered: number; totalBonusDamage: number }>;
    },
  ): SaveData {
    const data: SaveData = {
      version: SAVE_VERSION,
      timestamp: Date.now(),
      grid: {
        width: gridWidth,
        height: gridHeight,
        tiles: tiles.map((t) => ({ ...t })),
      },
      resources: {
        gold: goldAmount,
        mana: manaAmount,
      },
      creatures: creatures.map((c) => this.serializeCreature(c)),
      raid: {
        currentWave,
        heartHP,
        nextRaidTimer,
        raidActive,
      },
    };

    if (trapState) {
      data.traps = {
        placedTraps: trapState.placedTraps.map((t) => this.serializeTrap(t)),
        inventory: Object.fromEntries(trapState.inventory),
        craftingQueue: trapState.craftingQueue.map((q) => ({ ...q })),
        unlocks: {
          unlockedTraps: [...trapState.unlocks.unlockedTraps],
          researchQueue: trapState.unlocks.researchQueue.map((r) => ({ ...r })),
          heroesDefeated: trapState.unlocks.heroesDefeated,
          highestWave: trapState.unlocks.highestWave,
        },
        comboStats: Object.fromEntries(trapState.comboStats),
      };
    }

    return data;
  }

  private serializeTrap(trap: TrapInstance): SerializedTrap {
    return {
      id: trap.id,
      definitionId: trap.definitionId,
      position: { col: trap.position.col, row: trap.position.row },
      facing: trap.facing,
      state: trap.state,
      currentCharges: trap.currentCharges,
      cooldownRemaining: trap.cooldownRemaining,
      totalDamageDealt: trap.totalDamageDealt,
      triggerCount: trap.triggerCount,
      killCount: trap.killCount,
    };
  }

  private serializeCreature(creature: CreatureInstance): SerializedCreature {
    return {
      id: creature.id,
      type: creature.type,
      state: creature.state,
      position: { col: creature.position.col, row: creature.position.row },
      health: creature.health,
      maxHealth: creature.maxHealth,
      attack: creature.attack,
      defense: creature.defense,
      speed: creature.speed,
      hunger: creature.hunger,
      tiredness: creature.tiredness,
      happiness: creature.happiness,
      payOwed: creature.payOwed,
      xp: creature.xp,
      level: creature.level,
      assignedRoom: creature.assignedRoom,
    };
  }

  /** Save game state to a localStorage slot */
  saveToSlot(slot: number, saveData: SaveData): boolean {
    if (slot < 0 || slot >= SAVE_SLOT_COUNT) return false;

    try {
      const key = `${SAVE_KEY_PREFIX}${slot}`;
      const json = JSON.stringify(saveData);
      localStorage.setItem(key, json);
      this.eventEmitter.emit(EVENTS.TOAST, `Game saved to slot ${slot + 1}`);
      return true;
    } catch {
      this.eventEmitter.emit(EVENTS.TOAST, 'Save failed — storage may be full');
      return false;
    }
  }

  /** Load game state from a localStorage slot */
  loadFromSlot(slot: number): SaveData | null {
    if (slot < 0 || slot >= SAVE_SLOT_COUNT) return null;

    try {
      const key = `${SAVE_KEY_PREFIX}${slot}`;
      const json = localStorage.getItem(key);
      if (!json) return null;

      const data = JSON.parse(json) as SaveData;

      // Version check — reject incompatible saves
      if (data.version !== SAVE_VERSION) {
        this.eventEmitter.emit(EVENTS.TOAST, 'Save file is from an incompatible version');
        return null;
      }

      return data;
    } catch {
      this.eventEmitter.emit(EVENTS.TOAST, 'Failed to load save file');
      return null;
    }
  }

  /** Check if a save slot has data */
  hasSlotData(slot: number): boolean {
    if (slot < 0 || slot >= SAVE_SLOT_COUNT) return false;
    const key = `${SAVE_KEY_PREFIX}${slot}`;
    return localStorage.getItem(key) !== null;
  }

  /** Get save metadata for a slot (timestamp) without full deserialization */
  getSlotInfo(slot: number): { timestamp: number; wave: number } | null {
    if (slot < 0 || slot >= SAVE_SLOT_COUNT) return null;
    try {
      const key = `${SAVE_KEY_PREFIX}${slot}`;
      const json = localStorage.getItem(key);
      if (!json) return null;
      const data = JSON.parse(json) as SaveData;
      return { timestamp: data.timestamp, wave: data.raid.currentWave };
    } catch {
      return null;
    }
  }

  /** Delete a save slot */
  deleteSlot(slot: number): void {
    if (slot < 0 || slot >= SAVE_SLOT_COUNT) return;
    const key = `${SAVE_KEY_PREFIX}${slot}`;
    localStorage.removeItem(key);
  }

  /** Update auto-save timer — call from GameScene.update() */
  updateAutoSave(delta: number, saveFn: () => SaveData): void {
    if (!this.autoSaveEnabled) return;

    this.autoSaveTimer -= delta;
    if (this.autoSaveTimer <= 0) {
      this.autoSaveTimer = AUTO_SAVE_INTERVAL;
      // Auto-save to slot 0
      const data = saveFn();
      this.saveToSlot(0, data);
    }
  }

  /** Enable or disable auto-save */
  setAutoSave(enabled: boolean): void {
    this.autoSaveEnabled = enabled;
  }

  /** Check if auto-save is enabled */
  isAutoSaveEnabled(): boolean {
    return this.autoSaveEnabled;
  }
}
