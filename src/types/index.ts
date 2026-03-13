/** Grid coordinate — always use col/row, never bare x/y to avoid confusion with pixels */
export interface GridCoord {
  col: number;
  row: number;
}

/** Pixel coordinate for rendering */
export interface PixelCoord {
  x: number;
  y: number;
}

/** Tile states in the dungeon grid */
export enum TileState {
  EARTH = 'EARTH',
  DUG = 'DUG',
  ROOM = 'ROOM',
  REINFORCED = 'REINFORCED',
  DUNGEON_HEART = 'DUNGEON_HEART',
}

/** Room type identifiers */
export enum RoomType {
  TREASURY = 'TREASURY',
  LAIR = 'LAIR',
  HATCHERY = 'HATCHERY',
  LIBRARY = 'LIBRARY',
  TRAINING_ROOM = 'TRAINING_ROOM',
  WORKSHOP = 'WORKSHOP',
  GUARD_ROOM = 'GUARD_ROOM',
  TRAP_ROOM = 'TRAP_ROOM',
}

/** Creature AI states */
export enum CreatureState {
  IDLE = 'IDLE',
  WANDERING = 'WANDERING',
  WORKING = 'WORKING',
  EATING = 'EATING',
  SLEEPING = 'SLEEPING',
  FIGHTING = 'FIGHTING',
  FLEEING = 'FLEEING',
  MOVING = 'MOVING',
  DEAD = 'DEAD',
}

/** Creature type identifiers */
export enum CreatureType {
  IMP = 'IMP',
  GOBLIN = 'GOBLIN',
  TROLL = 'TROLL',
  WARLOCK = 'WARLOCK',
  DARK_ELF = 'DARK_ELF',
  TINKERER = 'TINKERER',
  GHOST = 'GHOST',
}

/** Hero type identifiers */
export enum HeroType {
  PEASANT = 'PEASANT',
  KNIGHT = 'KNIGHT',
  WIZARD = 'WIZARD',
  THIEF = 'THIEF',
  ROGUE = 'ROGUE',
  LORD = 'LORD',
}

/** Hero AI states */
export enum HeroState {
  MOVING = 'MOVING',
  FIGHTING = 'FIGHTING',
  DIGGING = 'DIGGING',
  DISARMING = 'DISARMING',
  DEAD = 'DEAD',
}

/** Trap type identifiers */
export enum TrapType {
  SPIKE = 'SPIKE',
  BOULDER = 'BOULDER',
  LIGHTNING = 'LIGHTNING',
}

/** Stats shared by creatures and heroes */
export interface CombatStats {
  health: number;
  maxHealth: number;
  attack: number;
  defense: number;
  speed: number;
}

/** Creature needs tracked by CreatureManager */
export interface CreatureNeeds {
  hunger: number;
  tiredness: number;
  happiness: number;
}

/** Resource types */
export enum ResourceType {
  GOLD = 'GOLD',
  MANA = 'MANA',
}

/** A tile entry in the dungeon grid */
export interface TileData {
  state: TileState;
  roomType: RoomType | null;
  trapType: TrapType | null;
  explored: boolean;
}

/** Room definition from data file */
export interface RoomDefinition {
  type: RoomType;
  name: string;
  cost: number;
  size: { width: number; height: number };
  minSize: { width: number; height: number };
  attractsCreature: CreatureType | null;
  description: string;
  color: string;
}

/** Creature definition from data file */
export interface CreatureDefinition {
  type: CreatureType;
  name: string;
  stats: CombatStats;
  attractedBy: RoomType | null;
  salary: number;
  fleeThreshold: number;
  description: string;
}

/** Wave definition from data file */
export interface WaveDefinition {
  waveNumber: number;
  heroTypes: HeroType[];
  count: number;
  delaySeconds: number;
  difficultyMultiplier: number;
}

/** Combat result from a fight resolution */
export interface CombatResult {
  attackerId: string;
  defenderId: string;
  damage: number;
  defenderDefeated: boolean;
}

/** An active combat pairing tracked by CombatSystem */
export interface CombatPairing {
  creatureId: string;
  heroId: string;
  attackTimer: number;
}

/** XP level thresholds */
export const XP_THRESHOLDS = [0, 100, 250, 500, 1000, 2000, 3500, 5500, 8000, 11000] as const;

/** Max creature level */
export const MAX_CREATURE_LEVEL = 10;

/** Event names used across the game — pattern: 'system:action' */
export const EVENTS = {
  TILE_DUG: 'grid:tileDug',
  ROOM_PLACED: 'grid:roomPlaced',
  ROOM_SOLD: 'grid:roomSold',
  RESOURCE_EARNED: 'resource:earned',
  RESOURCE_SPENT: 'resource:spent',
  CREATURE_SPAWNED: 'creature:spawned',
  CREATURE_DIED: 'creature:died',
  CREATURE_LEFT: 'creature:left',
  HERO_SPAWNED: 'hero:spawned',
  HERO_DEFEATED: 'hero:defeated',
  RAID_WARNING: 'raid:warning',
  RAID_STARTED: 'raid:started',
  RAID_DEFEATED: 'raid:defeated',
  RAID_BREACHED: 'raid:breached',
  RAID_ENDED: 'raid:ended',
  COMBAT_HIT: 'combat:hit',
  COMBAT_ENDED: 'combat:ended',
  COMBAT_RESOLVED: 'combat:resolved',
  HEART_DAMAGED: 'heart:damaged',
  GAME_LOST: 'game:lost',
  PLACEMENT_MODE: 'ui:placementMode',
  PLACEMENT_CANCEL: 'ui:placementCancel',
  TRAP_PLACEMENT_MODE: 'ui:trapPlacementMode',
  TRAP_PLACEMENT_CANCEL: 'ui:trapPlacementCancel',
  TRAP_DIRECTION_SELECT: 'ui:trapDirectionSelect',
  TOAST: 'ui:toast',
  GRID_CHANGED: 'grid:changed',
  PAUSE_TOGGLE: 'game:pauseToggle',
} as const;
