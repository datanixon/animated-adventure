import { GridCoord } from './index';

/** Trap categories determine placement rules */
export type TrapCategory = 'floor' | 'wall' | 'deployable' | 'special';

/** How a trap is activated */
export type TrapTriggerType = 'STEP' | 'PROXIMITY' | 'TIMED' | 'MANUAL' | 'INTERACT' | 'PASSIVE';

/** Trap lifecycle states */
export enum TrapState {
  CRAFTING = 'CRAFTING',
  READY = 'READY',
  TRIGGERED = 'TRIGGERED',
  COOLDOWN = 'COOLDOWN',
  DEPLETED = 'DEPLETED',
  DESTROYED = 'DESTROYED',
}

/** Direction for wall traps / boulders */
export type FacingDirection = 'north' | 'south' | 'east' | 'west';

/** Effect type identifiers */
export type TrapEffectType =
  | 'slow'
  | 'dot'
  | 'fear'
  | 'freeze'
  | 'teleport'
  | 'chain'
  | 'alert'
  | 'attract'
  | 'vulnerability'
  | 'spawn'
  | 'resourceGain';

/** Effect definition from data file — union of possible effect shapes */
export interface TrapEffect {
  type: TrapEffectType;
  /** Slow: speed multiplier reduction (0-1) */
  value?: number;
  /** Duration in seconds */
  duration?: number;
  /** DOT damage per second */
  damagePerSecond?: number;
  /** Fear: how many tiles the target flees */
  fleeTiles?: number;
  /** Fear: heroes above this level are immune */
  immuneAboveLevel?: number;
  /** Chain: number of additional targets */
  chainCount?: number;
  /** Chain: range to find additional targets */
  chainRange?: number;
  /** Chain: damage multiplier per chain hop (e.g. 0.7 = 70%) */
  chainDamageFalloff?: number;
  /** Alert: radius to notify friendly creatures */
  alertRadius?: number;
  /** ResourceGain: resource type */
  resourceType?: string;
  /** ResourceGain: amount earned */
  amount?: number;
  /** Spawn: kills required within window */
  spawnThreshold?: number;
  /** Spawn: time window in seconds */
  spawnWindow?: number;
}

/** Trap definition loaded from traps.json */
export interface TrapDefinition {
  id: string;
  name: string;
  category: TrapCategory;
  cost: number;
  rechargeCost: number;
  craftTime: number;
  maxCharges: number; // -1 = unlimited
  size: [number, number];
  triggerType: TrapTriggerType;
  triggerRange: number;
  damage: number;
  damageType: string;
  aoeRadius: number;
  cooldown: number;
  effects: TrapEffect[];
  friendlyFire: boolean;
  description: string;
  unlockRequirement: string | null;
}

/** Runtime trap instance placed on the grid */
export interface TrapInstance {
  id: string;
  definitionId: string;
  position: GridCoord;
  facing: FacingDirection;
  state: TrapState;
  currentCharges: number;
  cooldownRemaining: number;
  /** For TIMED traps: tracks eruption cycle */
  timedAccumulator: number;
  /** Stats tracking */
  totalDamageDealt: number;
  triggerCount: number;
  killCount: number;
}

/** Runtime active effect applied to an entity */
export interface ActiveEffect {
  id: number;
  effectType: TrapEffectType;
  targetEntityId: string;
  remainingDuration: number;
  /** Per-tick value (e.g. DOT damage/sec, slow multiplier) */
  tickValue: number;
  /** Source trap instance id */
  sourceTrapId: string;
}

/** Trap event names */
export const TRAP_EVENTS = {
  TRAP_TRIGGERED: 'trap:triggered',
  TRAP_CRAFTED: 'trap:crafted',
  TRAP_PLACED: 'trap:placed',
  TRAP_DEPLETED: 'trap:depleted',
  TRAP_DESTROYED: 'trap:destroyed',
  TRAP_RECHARGED: 'trap:recharged',
  TRAP_ALARM: 'trap:alarm',
  COMBO_TRIGGERED: 'combo:triggered',
} as const;
