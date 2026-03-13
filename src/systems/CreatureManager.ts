import { CreatureType, CreatureState, GridCoord, EVENTS, CreatureDefinition } from '../types';
import { DungeonGrid } from './DungeonGrid';
import creatureData from '../data/creatures.json';

/** Unique ID counter for creatures */
let nextCreatureId = 0;

/** Runtime creature instance */
export interface CreatureInstance {
  id: string;
  type: CreatureType;
  state: CreatureState;
  position: GridCoord;
  health: number;
  maxHealth: number;
  attack: number;
  defense: number;
  speed: number;
  hunger: number;
  tiredness: number;
  payOwed: number;
}

/**
 * CreatureManager — spawns creatures based on room availability,
 * runs simple AI state machine, tracks needs.
 */
export class CreatureManager {
  private creatures: CreatureInstance[];
  private dungeonGrid: DungeonGrid;
  private eventEmitter: Phaser.Events.EventEmitter;
  private creatureDefinitions: CreatureDefinition[];

  constructor(dungeonGrid: DungeonGrid, eventEmitter: Phaser.Events.EventEmitter) {
    this.creatures = [];
    this.dungeonGrid = dungeonGrid;
    this.eventEmitter = eventEmitter;
    this.creatureDefinitions = creatureData as CreatureDefinition[];
  }

  /** Spawn a creature at a given position */
  spawnCreature(type: CreatureType, position: GridCoord): CreatureInstance {
    const definition = this.creatureDefinitions.find((c) => c.type === type);
    if (!definition) {
      throw new Error(`Unknown creature type: ${type}`);
    }

    const creature: CreatureInstance = {
      id: `creature-${nextCreatureId++}`,
      type,
      state: CreatureState.IDLE,
      position,
      health: definition.stats.health,
      maxHealth: definition.stats.maxHealth,
      attack: definition.stats.attack,
      defense: definition.stats.defense,
      speed: definition.stats.speed,
      hunger: 0,
      tiredness: 0,
      payOwed: 0,
    };

    this.creatures.push(creature);
    this.eventEmitter.emit(EVENTS.CREATURE_SPAWNED, creature);
    return creature;
  }

  /** Get all living creatures */
  getCreatures(): readonly CreatureInstance[] {
    return this.creatures;
  }

  /** Get a creature by ID */
  getCreatureById(id: string): CreatureInstance | undefined {
    return this.creatures.find((c) => c.id === id);
  }

  /** Remove a defeated creature */
  removeCreature(id: string): void {
    const index = this.creatures.findIndex((c) => c.id === id);
    if (index !== -1) {
      const creature = this.creatures[index];
      this.creatures.splice(index, 1);
      this.eventEmitter.emit(EVENTS.CREATURE_DIED, creature);
    }
  }

  /** Update — called each frame. Runs AI state machine for each creature. */
  update(_time: number, _delta: number): void {
    for (const creature of this.creatures) {
      this.updateCreatureAI(creature, _delta);
    }
  }

  private updateCreatureAI(_creature: CreatureInstance, _delta: number): void {
    // TODO: Implement state machine transitions
    // IDLE → check for work → WORKING
    // IDLE → hunger high → find hatchery → EATING
    // IDLE → tiredness high → find lair → SLEEPING
    // Any state → enemy nearby → FIGHTING
    // Transitions require pathfinding to target tile
  }
}
