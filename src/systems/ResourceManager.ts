import { ResourceType, EVENTS } from '../types';

/** Starting gold amount */
const STARTING_GOLD = 500;

/** Starting mana amount */
const STARTING_MANA = 100;

/**
 * ResourceManager — tracks gold, mana, and other resources.
 * Emits events on changes so UI can react without polling.
 */
export class ResourceManager {
  private resources: Map<ResourceType, number>;
  private eventEmitter: Phaser.Events.EventEmitter;

  constructor(eventEmitter: Phaser.Events.EventEmitter) {
    this.eventEmitter = eventEmitter;
    this.resources = new Map();
    this.resources.set(ResourceType.GOLD, STARTING_GOLD);
    this.resources.set(ResourceType.MANA, STARTING_MANA);
  }

  /** Get current amount of a resource */
  getAmount(type: ResourceType): number {
    return this.resources.get(type) ?? 0;
  }

  /** Earn resources from a source (mining, production, etc.) */
  earn(type: ResourceType, amount: number, source: string): void {
    const current = this.getAmount(type);
    this.resources.set(type, current + amount);
    this.eventEmitter.emit(EVENTS.RESOURCE_EARNED, type, amount, source);
  }

  /** Spend resources. Returns false if insufficient funds. */
  spend(type: ResourceType, amount: number, purpose: string): boolean {
    const current = this.getAmount(type);
    if (current < amount) return false;

    this.resources.set(type, current - amount);
    this.eventEmitter.emit(EVENTS.RESOURCE_SPENT, type, amount, purpose);
    return true;
  }

  /** Check if the player can afford a cost */
  canAfford(type: ResourceType, amount: number): boolean {
    return this.getAmount(type) >= amount;
  }

  /** Set resource amount directly (for save/load) */
  setAmount(type: ResourceType, amount: number): void {
    this.resources.set(type, amount);
  }

  // TODO: Add resource generation rates from rooms
  // TODO: Add creature salary deductions on a timer
}
