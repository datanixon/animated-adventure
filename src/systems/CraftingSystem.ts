import { ResourceType, RoomType, CreatureType, CreatureState, EVENTS } from '../types';
import { TrapDefinition, TRAP_EVENTS } from '../types/traps';
import { TrapManager } from './TrapManager';
import { ResourceManager } from './ResourceManager';
import { CreatureManager } from './CreatureManager';
import { DungeonGrid } from './DungeonGrid';
import trapData from '../data/traps.json';

/** Max items in crafting queue per Workshop */
const MAX_QUEUE_PER_WORKSHOP = 5;

/** Penalty multiplier when no workshop exists */
const NO_WORKSHOP_PENALTY = 3;

/** Tinkerer craft time reduction factor */
const TINKERER_REDUCTION = 0.3;

/** Crafting queue entry */
interface CraftQueueItem {
  trapId: string;
  remainingTime: number;
  totalTime: number;
}

/**
 * CraftingSystem — manages the trap crafting queue.
 * Tinkerers in Workshops process the queue. More tinkerers = faster crafting.
 */
export class CraftingSystem {
  private craftQueue: CraftQueueItem[];
  private trapDefinitions: TrapDefinition[];
  private trapManager!: TrapManager;
  private resourceManager: ResourceManager;
  private creatureManager!: CreatureManager;
  private dungeonGrid: DungeonGrid;
  private eventEmitter: Phaser.Events.EventEmitter;

  constructor(
    resourceManager: ResourceManager,
    dungeonGrid: DungeonGrid,
    eventEmitter: Phaser.Events.EventEmitter,
  ) {
    this.craftQueue = [];
    this.trapDefinitions = trapData as TrapDefinition[];
    this.resourceManager = resourceManager;
    this.dungeonGrid = dungeonGrid;
    this.eventEmitter = eventEmitter;
  }

  /** Set references to other systems */
  setSystems(trapManager: TrapManager, creatureManager: CreatureManager): void {
    this.trapManager = trapManager;
    this.creatureManager = creatureManager;
  }

  /** Get the crafting queue */
  getQueue(): readonly CraftQueueItem[] {
    return this.craftQueue;
  }

  /** Get the max allowed queue size based on Workshop count */
  getMaxQueueSize(): number {
    const workshopTiles = this.dungeonGrid.findTilesWithRoom(RoomType.WORKSHOP);
    if (workshopTiles.length === 0) return MAX_QUEUE_PER_WORKSHOP; // Allow crafting without workshop
    // Each workshop allows MAX_QUEUE_PER_WORKSHOP items
    const workshopCount = Math.ceil(workshopTiles.length / 9); // ~9 tiles per 3x3 workshop
    return workshopCount * MAX_QUEUE_PER_WORKSHOP;
  }

  /** Queue a trap for crafting */
  queueCraft(trapId: string): boolean {
    const def = this.trapDefinitions.find((d) => d.id === trapId);
    if (!def) return false;

    // Check queue capacity
    if (this.craftQueue.length >= this.getMaxQueueSize()) {
      this.eventEmitter.emit(EVENTS.TOAST, 'Crafting queue is full!');
      return false;
    }

    // Check if player can afford
    if (!this.resourceManager.canAfford(ResourceType.GOLD, def.cost)) {
      this.eventEmitter.emit(EVENTS.TOAST, 'Not enough gold!');
      return false;
    }

    // Deduct cost
    this.resourceManager.spend(ResourceType.GOLD, def.cost, `craft:${trapId}`);

    // Calculate craft time
    const craftTime = this.calculateCraftTime(def.craftTime);

    this.craftQueue.push({
      trapId,
      remainingTime: craftTime,
      totalTime: craftTime,
    });

    return true;
  }

  /** Cancel a crafting item (refund 50% of cost) */
  cancelCraft(index: number): boolean {
    if (index < 0 || index >= this.craftQueue.length) return false;

    const item = this.craftQueue[index];
    const def = this.trapDefinitions.find((d) => d.id === item.trapId);
    if (def) {
      const refund = Math.floor(def.cost * 0.5);
      this.resourceManager.earn(ResourceType.GOLD, refund, `cancelCraft:${item.trapId}`);
    }

    this.craftQueue.splice(index, 1);
    return true;
  }

  /** Calculate effective craft time based on active tinkerers */
  private calculateCraftTime(baseCraftTime: number): number {
    const workshopTiles = this.dungeonGrid.findTilesWithRoom(RoomType.WORKSHOP);
    if (workshopTiles.length === 0) {
      // No workshop penalty
      return baseCraftTime * NO_WORKSHOP_PENALTY;
    }

    const activeTinkerers = this.getActiveTinkererCount();
    // Formula: effectiveCraftTime = baseCraftTime / (1 + 0.3 * activeTinkererCount)
    const speedMultiplier = 1 + TINKERER_REDUCTION * activeTinkerers;
    return baseCraftTime / speedMultiplier;
  }

  /** Count tinkerers currently working in workshops */
  private getActiveTinkererCount(): number {
    if (!this.creatureManager) return 0;

    let count = 0;
    for (const creature of this.creatureManager.getCreatures()) {
      if (
        creature.type === CreatureType.TINKERER &&
        creature.state === CreatureState.WORKING &&
        creature.assignedRoom === RoomType.WORKSHOP
      ) {
        count++;
      }
    }
    return count;
  }

  /** Update — process crafting queue each frame */
  update(_time: number, delta: number): void {
    if (this.craftQueue.length === 0) return;

    const dt = delta / 1000;

    // Only process first item in queue (FIFO)
    const item = this.craftQueue[0];
    item.remainingTime -= dt;

    if (item.remainingTime <= 0) {
      // Craft complete
      this.craftQueue.shift();

      // Add to trap inventory
      if (this.trapManager) {
        this.trapManager.addToInventory(item.trapId);
      }

      const def = this.trapDefinitions.find((d) => d.id === item.trapId);
      const name = def ? def.name : item.trapId;
      this.eventEmitter.emit(EVENTS.TOAST, `${name} crafted!`);
      this.eventEmitter.emit(TRAP_EVENTS.TRAP_CRAFTED, item.trapId);
    }
  }

  /** Get trap definition by ID */
  getDefinition(trapId: string): TrapDefinition | undefined {
    return this.trapDefinitions.find((d) => d.id === trapId);
  }

  /** Get all trap definitions */
  getAllDefinitions(): TrapDefinition[] {
    return this.trapDefinitions;
  }

  /** Load crafting queue from save data */
  loadQueue(queue: { trapId: string; remainingTime: number; totalTime: number }[]): void {
    this.craftQueue = queue.map((q) => ({ ...q }));
  }
}
