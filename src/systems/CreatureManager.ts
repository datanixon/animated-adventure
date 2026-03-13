import {
  CreatureType,
  CreatureState,
  GridCoord,
  RoomType,
  ResourceType,
  EVENTS,
  CreatureDefinition,
  XP_THRESHOLDS,
  MAX_CREATURE_LEVEL,
} from '../types';
import { DungeonGrid } from './DungeonGrid';
import { ResourceManager } from './ResourceManager';
import { manhattanDistance } from '../utils/gridUtils';
import creatureData from '../data/creatures.json';

/** Unique ID counter for creatures */
let nextCreatureId = 0;

/** Needs thresholds */
const HUNGER_THRESHOLD = 60;
const FATIGUE_THRESHOLD = 60;
const HAPPINESS_LEAVE_THRESHOLD = 0;

/** Need rates (per second) */
const HUNGER_RATE = 1;
const FATIGUE_RATE = 0.5;

/** Timing constants (ms) */
const IDLE_DURATION_MIN = 2000;
const IDLE_DURATION_MAX = 3000;
const EATING_DURATION = 2000;
const SLEEPING_DURATION = 4000;
const NEEDS_CHECK_INTERVAL = 3000;
const PAYDAY_INTERVAL = 60000;
const WANDER_RADIUS = 5;
const SPAWN_TIMER_MS = 15000;

/** XP per training tick (every 3 seconds while working in training room) */
const TRAINING_XP_PER_TICK = 15;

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
  happiness: number;
  payOwed: number;
  xp: number;
  level: number;
  /** Current path the creature is following */
  path: GridCoord[];
  /** Index into path array */
  pathIndex: number;
  /** Pixel sub-position for smooth movement (0-1 progress between tiles) */
  moveProgress: number;
  /** Timer used for various state durations (ms) */
  stateTimer: number;
  /** Timer for periodic needs checks while working */
  needsCheckTimer: number;
  /** The combat target hero id, if fighting */
  combatTargetId: string | null;
  /** Which room the creature is assigned to work in */
  assignedRoom: RoomType | null;
}

/**
 * CreatureManager — spawns creatures based on room availability,
 * runs full AI state machine, tracks needs.
 */
export class CreatureManager {
  private creatures: CreatureInstance[];
  private dungeonGrid: DungeonGrid;
  private resourceManager: ResourceManager;
  private eventEmitter: Phaser.Events.EventEmitter;
  private creatureDefinitions: CreatureDefinition[];
  private paydayTimer: number;
  /** Tracks pending spawns: roomType → remaining timer in ms */
  private spawnTimers: Map<string, number>;
  /** Track which creature types we already have spawn timers for */
  private spawnTimerActive: Set<string>;
  /** Active creature buffs: creatureId → {original stats, expiry time} */
  private activeBuffs: Map<string, { origAttack: number; origSpeed: number; expiry: number }> = new Map();

  constructor(
    dungeonGrid: DungeonGrid,
    resourceManager: ResourceManager,
    eventEmitter: Phaser.Events.EventEmitter,
  ) {
    this.creatures = [];
    this.dungeonGrid = dungeonGrid;
    this.resourceManager = resourceManager;
    this.eventEmitter = eventEmitter;
    this.creatureDefinitions = creatureData as CreatureDefinition[];
    this.paydayTimer = PAYDAY_INTERVAL;
    this.spawnTimers = new Map();
    this.spawnTimerActive = new Set();

    // Listen for room placement to trigger spawn timers
    this.eventEmitter.on(EVENTS.ROOM_PLACED, (_coord: GridCoord, roomType: RoomType) => {
      this.checkSpawnForRoom(roomType);
    });

    // Listen for creature buff events (from combo system)
    this.eventEmitter.on('creature:buff', (data: {
      position: GridCoord;
      radius: number;
      damageMultiplier: number;
      speedMultiplier: number;
      duration: number;
    }) => {
      this.applyBuff(data.position, data.radius, data.damageMultiplier, data.speedMultiplier, data.duration);
    });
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
      position: { ...position },
      health: definition.stats.health,
      maxHealth: definition.stats.maxHealth,
      attack: definition.stats.attack,
      defense: definition.stats.defense,
      speed: definition.stats.speed,
      hunger: 0,
      tiredness: 0,
      happiness: 80,
      payOwed: 0,
      xp: 0,
      level: 1,
      path: [],
      pathIndex: 0,
      moveProgress: 0,
      stateTimer: randomRange(IDLE_DURATION_MIN, IDLE_DURATION_MAX),
      needsCheckTimer: 0,
      combatTargetId: null,
      assignedRoom: null,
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

  /** Get definition for a creature type */
  getDefinition(type: CreatureType): CreatureDefinition | undefined {
    return this.creatureDefinitions.find((c) => c.type === type);
  }

  /** Get max creatures allowed (based on number of lair tiles) */
  getMaxCreatures(): number {
    return this.dungeonGrid.findTilesWithRoom(RoomType.LAIR).length;
  }

  /** Put a creature into fighting state */
  enterCombat(creatureId: string, heroId: string): void {
    const creature = this.getCreatureById(creatureId);
    if (!creature) return;
    if (creature.state === CreatureState.DEAD) return;
    creature.state = CreatureState.FIGHTING;
    creature.combatTargetId = heroId;
    creature.path = [];
    creature.pathIndex = 0;
  }

  /** Take damage on a creature, transition to FLEEING or DEAD */
  applyDamage(creatureId: string, damage: number): void {
    const creature = this.getCreatureById(creatureId);
    if (!creature) return;
    creature.health = Math.max(0, creature.health - damage);

    if (creature.health <= 0) {
      creature.state = CreatureState.DEAD;
    } else {
      const def = this.getDefinition(creature.type);
      const fleeThreshold = def?.fleeThreshold ?? 0.25;
      if (creature.health < creature.maxHealth * fleeThreshold) {
        creature.state = CreatureState.FLEEING;
        creature.combatTargetId = null;
        // Pathfind toward heart
        const heartPos = this.dungeonGrid.getHeartPosition();
        creature.path = this.dungeonGrid.pathfind(creature.position, heartPos);
        creature.pathIndex = 0;
        creature.moveProgress = 0;
      }
    }
  }

  /** Apply a temporary buff to creatures near a position */
  applyBuff(
    position: GridCoord,
    radius: number,
    damageMultiplier: number,
    speedMultiplier: number,
    duration: number,
  ): void {
    const now = Date.now();
    const expiry = now + duration * 1000;

    for (const creature of this.creatures) {
      if (creature.state === CreatureState.DEAD) continue;
      const dist = Math.abs(creature.position.col - position.col) + Math.abs(creature.position.row - position.row);
      if (dist > radius) continue;

      // Don't re-buff already buffed creatures
      if (this.activeBuffs.has(creature.id)) continue;

      this.activeBuffs.set(creature.id, {
        origAttack: creature.attack,
        origSpeed: creature.speed,
        expiry,
      });

      creature.attack = Math.floor(creature.attack * damageMultiplier);
      creature.speed = Math.floor(creature.speed * speedMultiplier);
    }
  }

  /** Check and expire active buffs — called from update loop */
  private expireBuffs(): void {
    const now = Date.now();
    for (const [creatureId, buff] of this.activeBuffs) {
      if (now >= buff.expiry) {
        const creature = this.getCreatureById(creatureId);
        if (creature) {
          creature.attack = buff.origAttack;
          creature.speed = buff.origSpeed;
        }
        this.activeBuffs.delete(creatureId);
      }
    }
  }

  /** Award XP to a creature, checking for level-ups */
  awardXP(creatureId: string, amount: number): void {
    const creature = this.getCreatureById(creatureId);
    if (!creature || creature.level >= MAX_CREATURE_LEVEL) return;
    creature.xp += amount;

    while (
      creature.level < MAX_CREATURE_LEVEL &&
      creature.xp >= XP_THRESHOLDS[creature.level]
    ) {
      creature.level++;
      // +10% HP, +5% attack, +5% defense per level
      creature.maxHealth = Math.floor(creature.maxHealth * 1.1);
      creature.health = creature.maxHealth;
      creature.attack = Math.floor(creature.attack * 1.05);
      creature.defense = Math.floor(creature.defense * 1.05);
    }
  }

  /** Load creatures from save data (replaces current creatures) */
  loadCreatures(serialized: Array<{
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
  }>): void {
    this.creatures = serialized.map((c) => ({
      id: c.id,
      type: c.type as CreatureType,
      state: c.state as CreatureState,
      position: { col: c.position.col, row: c.position.row },
      health: c.health,
      maxHealth: c.maxHealth,
      attack: c.attack,
      defense: c.defense,
      speed: c.speed,
      hunger: c.hunger,
      tiredness: c.tiredness,
      happiness: c.happiness,
      payOwed: c.payOwed,
      xp: c.xp,
      level: c.level,
      path: [],
      pathIndex: 0,
      moveProgress: 0,
      stateTimer: 2000,
      needsCheckTimer: 0,
      combatTargetId: null,
      assignedRoom: c.assignedRoom as RoomType | null,
    }));
  }

  /** Displace all creatures that are working in a specific room type at a specific coord */
  displaceFromRoom(coord: GridCoord): void {
    for (const creature of this.creatures) {
      if (
        creature.state === CreatureState.WORKING &&
        creature.position.col === coord.col &&
        creature.position.row === coord.row
      ) {
        creature.state = CreatureState.WANDERING;
        creature.assignedRoom = null;
        this.assignWanderPath(creature);
      }
    }
  }

  /** Update — called each frame. Runs AI state machine for each creature. */
  update(_time: number, delta: number): void {
    // Payday timer
    this.paydayTimer -= delta;
    if (this.paydayTimer <= 0) {
      this.paydayTimer = PAYDAY_INTERVAL;
      this.processPayday();
    }

    // Spawn timers
    for (const [key, remaining] of this.spawnTimers) {
      const newVal = remaining - delta;
      if (newVal <= 0) {
        this.spawnTimers.delete(key);
        this.spawnTimerActive.delete(key);
        this.executeSpawn(key as CreatureType);
      } else {
        this.spawnTimers.set(key, newVal);
      }
    }

    // Expire any temporary creature buffs
    this.expireBuffs();

    // Update needs and AI for each creature
    const toRemove: string[] = [];
    for (const creature of this.creatures) {
      this.updateNeeds(creature, delta);
      this.updateCreatureAI(creature, delta);

      if (creature.state === CreatureState.DEAD) {
        toRemove.push(creature.id);
      }
    }

    for (const id of toRemove) {
      this.removeCreature(id);
    }
  }

  private updateNeeds(creature: CreatureInstance, delta: number): void {
    if (creature.state === CreatureState.DEAD) return;

    const dt = delta / 1000;
    creature.hunger = Math.min(100, creature.hunger + HUNGER_RATE * dt);
    creature.tiredness = Math.min(100, creature.tiredness + FATIGUE_RATE * dt);

    // Happiness modifiers
    const hasLair = this.dungeonGrid.findTilesWithRoom(RoomType.LAIR).length > 0;
    if (!hasLair) {
      creature.happiness = Math.max(0, creature.happiness - 0.5 * dt);
    }
    if (creature.payOwed > 0) {
      creature.happiness = Math.max(0, creature.happiness - 0.3 * dt);
    }
    if (creature.state === CreatureState.FIGHTING) {
      creature.happiness = Math.max(0, creature.happiness - 0.2 * dt);
    }

    // Leave if happiness is zero
    if (creature.happiness <= HAPPINESS_LEAVE_THRESHOLD) {
      creature.state = CreatureState.DEAD;
      this.eventEmitter.emit(EVENTS.CREATURE_LEFT, creature);
    }
  }

  private updateCreatureAI(creature: CreatureInstance, delta: number): void {
    switch (creature.state) {
      case CreatureState.IDLE:
        this.updateIdle(creature, delta);
        break;
      case CreatureState.WANDERING:
        this.updateMoving(creature, delta);
        break;
      case CreatureState.MOVING:
        this.updateMoving(creature, delta);
        break;
      case CreatureState.WORKING:
        this.updateWorking(creature, delta);
        break;
      case CreatureState.EATING:
        this.updateTimedState(creature, delta, CreatureState.IDLE, () => {
          creature.hunger = 0;
          creature.happiness = Math.min(100, creature.happiness + 5);
        });
        break;
      case CreatureState.SLEEPING:
        this.updateTimedState(creature, delta, CreatureState.IDLE, () => {
          creature.tiredness = 0;
          creature.happiness = Math.min(100, creature.happiness + 3);
        });
        break;
      case CreatureState.FIGHTING:
        // Combat is handled by CombatSystem; we just wait here
        break;
      case CreatureState.FLEEING:
        this.updateMoving(creature, delta);
        break;
      case CreatureState.DEAD:
        break;
    }
  }

  private updateIdle(creature: CreatureInstance, delta: number): void {
    creature.stateTimer -= delta;

    // Check urgent needs first
    if (creature.hunger >= HUNGER_THRESHOLD) {
      this.transitionToEating(creature);
      return;
    }
    if (creature.tiredness >= FATIGUE_THRESHOLD) {
      this.transitionToSleeping(creature);
      return;
    }

    if (creature.stateTimer <= 0) {
      // Try to find work, otherwise wander
      if (this.tryAssignWork(creature)) {
        return;
      }
      creature.state = CreatureState.WANDERING;
      this.assignWanderPath(creature);
    }
  }

  private updateMoving(creature: CreatureInstance, delta: number): void {
    if (creature.path.length === 0 || creature.pathIndex >= creature.path.length) {
      // Arrived at destination
      this.onArrival(creature);
      return;
    }

    // Move toward next tile in path
    const tilesPerSecond = creature.speed;
    creature.moveProgress += (tilesPerSecond * delta) / 1000;

    while (creature.moveProgress >= 1 && creature.pathIndex < creature.path.length) {
      creature.moveProgress -= 1;
      creature.position = { ...creature.path[creature.pathIndex] };
      creature.pathIndex++;
    }

    if (creature.pathIndex >= creature.path.length) {
      creature.moveProgress = 0;
      this.onArrival(creature);
    }
  }

  private onArrival(creature: CreatureInstance): void {
    switch (creature.state) {
      case CreatureState.WANDERING:
        creature.state = CreatureState.IDLE;
        creature.stateTimer = randomRange(IDLE_DURATION_MIN, IDLE_DURATION_MAX);
        break;
      case CreatureState.MOVING: {
        // We were moving toward a specific goal
        const tile = this.dungeonGrid.getTile(creature.position);
        if (tile && tile.roomType === RoomType.HATCHERY) {
          creature.state = CreatureState.EATING;
          creature.stateTimer = EATING_DURATION;
        } else if (tile && tile.roomType === RoomType.LAIR) {
          creature.state = CreatureState.SLEEPING;
          creature.stateTimer = SLEEPING_DURATION;
        } else if (tile && creature.assignedRoom && tile.roomType === creature.assignedRoom) {
          creature.state = CreatureState.WORKING;
          creature.stateTimer = 0;
          creature.needsCheckTimer = NEEDS_CHECK_INTERVAL;
        } else {
          creature.state = CreatureState.IDLE;
          creature.stateTimer = randomRange(IDLE_DURATION_MIN, IDLE_DURATION_MAX);
        }
        break;
      }
      case CreatureState.FLEEING:
        // If we're at the heart or threat is gone, go idle
        creature.state = CreatureState.IDLE;
        creature.stateTimer = randomRange(IDLE_DURATION_MIN, IDLE_DURATION_MAX);
        if (creature.health < creature.maxHealth * 0.5) {
          // Rest to recover a bit
          creature.state = CreatureState.SLEEPING;
          creature.stateTimer = SLEEPING_DURATION;
        }
        break;
      default:
        creature.state = CreatureState.IDLE;
        creature.stateTimer = randomRange(IDLE_DURATION_MIN, IDLE_DURATION_MAX);
        break;
    }
  }

  private updateWorking(creature: CreatureInstance, delta: number): void {
    creature.needsCheckTimer -= delta;
    creature.stateTimer += delta;

    // Award XP every 3 seconds in training room
    if (creature.assignedRoom === RoomType.TRAINING_ROOM) {
      if (creature.stateTimer >= NEEDS_CHECK_INTERVAL) {
        creature.stateTimer -= NEEDS_CHECK_INTERVAL;
        this.awardXP(creature.id, TRAINING_XP_PER_TICK);
      }
    }

    // Periodic needs check
    if (creature.needsCheckTimer <= 0) {
      creature.needsCheckTimer = NEEDS_CHECK_INTERVAL;
      if (creature.hunger >= HUNGER_THRESHOLD) {
        this.transitionToEating(creature);
        return;
      }
      if (creature.tiredness >= FATIGUE_THRESHOLD) {
        this.transitionToSleeping(creature);
        return;
      }
    }
  }

  private updateTimedState(
    creature: CreatureInstance,
    delta: number,
    nextState: CreatureState,
    onComplete: () => void,
  ): void {
    creature.stateTimer -= delta;
    if (creature.stateTimer <= 0) {
      onComplete();
      creature.state = nextState;
      creature.stateTimer = randomRange(IDLE_DURATION_MIN, IDLE_DURATION_MAX);
    }
  }

  private transitionToEating(creature: CreatureInstance): void {
    const hatcheryTiles = this.dungeonGrid.findTilesWithRoom(RoomType.HATCHERY);
    if (hatcheryTiles.length === 0) {
      creature.happiness = Math.max(0, creature.happiness - 5);
      creature.state = CreatureState.IDLE;
      creature.stateTimer = randomRange(IDLE_DURATION_MIN, IDLE_DURATION_MAX);
      return;
    }
    const target = findNearest(creature.position, hatcheryTiles);
    if (!target) return;

    const path = this.dungeonGrid.pathfind(creature.position, target);
    if (path.length === 0) {
      creature.state = CreatureState.IDLE;
      creature.stateTimer = randomRange(IDLE_DURATION_MIN, IDLE_DURATION_MAX);
      return;
    }
    creature.state = CreatureState.MOVING;
    creature.path = path;
    creature.pathIndex = 0;
    creature.moveProgress = 0;
    creature.assignedRoom = null;
  }

  private transitionToSleeping(creature: CreatureInstance): void {
    const lairTiles = this.dungeonGrid.findTilesWithRoom(RoomType.LAIR);
    if (lairTiles.length === 0) {
      creature.happiness = Math.max(0, creature.happiness - 5);
      creature.state = CreatureState.IDLE;
      creature.stateTimer = randomRange(IDLE_DURATION_MIN, IDLE_DURATION_MAX);
      return;
    }
    const target = findNearest(creature.position, lairTiles);
    if (!target) return;

    const path = this.dungeonGrid.pathfind(creature.position, target);
    if (path.length === 0) {
      creature.state = CreatureState.IDLE;
      creature.stateTimer = randomRange(IDLE_DURATION_MIN, IDLE_DURATION_MAX);
      return;
    }
    creature.state = CreatureState.MOVING;
    creature.path = path;
    creature.pathIndex = 0;
    creature.moveProgress = 0;
    creature.assignedRoom = null;
  }

  private tryAssignWork(creature: CreatureInstance): boolean {
    // Try to assign creature to an appropriate room
    const workRooms: RoomType[] = [
      RoomType.LIBRARY,
      RoomType.TRAINING_ROOM,
      RoomType.WORKSHOP,
      RoomType.GUARD_ROOM,
    ];

    for (const roomType of workRooms) {
      const tiles = this.dungeonGrid.findTilesWithRoom(roomType);
      if (tiles.length === 0) continue;

      const target = findNearest(creature.position, tiles);
      if (!target) continue;

      const path = this.dungeonGrid.pathfind(creature.position, target);
      if (path.length === 0) continue;

      creature.state = CreatureState.MOVING;
      creature.path = path;
      creature.pathIndex = 0;
      creature.moveProgress = 0;
      creature.assignedRoom = roomType;
      creature.stateTimer = 0;
      return true;
    }
    return false;
  }

  private assignWanderPath(creature: CreatureInstance): void {
    const walkable = this.dungeonGrid.findWalkableTiles();
    const nearby = walkable.filter(
      (t) => manhattanDistance(t, creature.position) <= WANDER_RADIUS && manhattanDistance(t, creature.position) > 0,
    );

    if (nearby.length === 0) {
      creature.state = CreatureState.IDLE;
      creature.stateTimer = randomRange(IDLE_DURATION_MIN, IDLE_DURATION_MAX);
      return;
    }

    const target = nearby[Math.floor(Math.random() * nearby.length)];
    const path = this.dungeonGrid.pathfind(creature.position, target);
    if (path.length === 0) {
      creature.state = CreatureState.IDLE;
      creature.stateTimer = randomRange(IDLE_DURATION_MIN, IDLE_DURATION_MAX);
      return;
    }

    creature.path = path;
    creature.pathIndex = 0;
    creature.moveProgress = 0;
  }

  private processPayday(): void {
    for (const creature of this.creatures) {
      const def = this.getDefinition(creature.type);
      if (!def || def.salary === 0) continue;

      if (this.resourceManager.canAfford(ResourceType.GOLD, def.salary)) {
        this.resourceManager.spend(ResourceType.GOLD, def.salary, `salary:${creature.type}`);
        creature.happiness = Math.min(100, creature.happiness + 10);
        creature.payOwed = 0;
      } else {
        creature.payOwed += def.salary;
        creature.happiness = Math.max(0, creature.happiness - 15);
      }
    }
  }

  private checkSpawnForRoom(roomType: RoomType): void {
    // Find which creature type this room attracts
    for (const def of this.creatureDefinitions) {
      if (def.attractedBy === roomType && !this.spawnTimerActive.has(def.type)) {
        // Check if we have capacity
        const currentCount = this.creatures.filter((c) => c.type === (def.type as CreatureType)).length;
        const maxFromLairs = this.getMaxCreatures();
        if (currentCount < maxFromLairs || def.type === CreatureType.IMP) {
          this.spawnTimers.set(def.type, SPAWN_TIMER_MS);
          this.spawnTimerActive.add(def.type);
        }
      }
    }
  }

  private executeSpawn(creatureType: CreatureType): void {
    const maxCreatures = this.getMaxCreatures();
    const currentCount = this.creatures.length;

    // Imps are free, others limited by lair capacity
    if (creatureType !== CreatureType.IMP && currentCount >= maxCreatures) return;

    // Spawn at top-center of map (dungeon entrance)
    const entryPoint: GridCoord = { col: 25, row: 0 };
    // Find nearest walkable tile from entrance
    const walkable = this.dungeonGrid.findWalkableTiles();
    if (walkable.length === 0) return;

    const nearest = findNearest(entryPoint, walkable);
    if (!nearest) return;

    const creature = this.spawnCreature(creatureType, nearest);

    // Pathfind toward heart to enter the dungeon
    const heartPos = this.dungeonGrid.getHeartPosition();
    const path = this.dungeonGrid.pathfind(creature.position, heartPos);
    if (path.length > 0) {
      creature.state = CreatureState.WANDERING;
      creature.path = path;
      creature.pathIndex = 0;
      creature.moveProgress = 0;
    }
  }
}

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function findNearest(from: GridCoord, candidates: GridCoord[]): GridCoord | null {
  if (candidates.length === 0) return null;
  let best = candidates[0];
  let bestDist = manhattanDistance(from, best);
  for (let i = 1; i < candidates.length; i++) {
    const dist = manhattanDistance(from, candidates[i]);
    if (dist < bestDist) {
      best = candidates[i];
      bestDist = dist;
    }
  }
  return best;
}
