import { describe, it, expect, beforeEach } from 'vitest';
import { CraftingSystem } from '../systems/CraftingSystem';
import { DungeonGrid } from '../systems/DungeonGrid';
import { ResourceManager } from '../systems/ResourceManager';
import { ResourceType } from '../types';
import { createMockEventEmitter } from './mockPhaser';

describe('CraftingSystem', () => {
  let crafting: CraftingSystem;
  let resources: ResourceManager;
  let grid: DungeonGrid;
  let emitter: Phaser.Events.EventEmitter;

  beforeEach(() => {
    emitter = createMockEventEmitter();
    grid = new DungeonGrid(emitter, 50, 50);
    resources = new ResourceManager(emitter);
    crafting = new CraftingSystem(resources, grid, emitter);
  });

  it('queueCraft() adds item to queue when affordable', () => {
    // spike_trap costs 300g, starting gold is 500
    const result = crafting.queueCraft('spike_trap');
    expect(result).toBe(true);
    expect(crafting.getQueue().length).toBe(1);
  });

  it('queueCraft() deducts gold cost', () => {
    const before = resources.getAmount(ResourceType.GOLD);
    crafting.queueCraft('spike_trap'); // 300g
    const after = resources.getAmount(ResourceType.GOLD);
    expect(after).toBe(before - 300);
  });

  it('queueCraft() fails when not enough gold', () => {
    resources.spend(ResourceType.GOLD, resources.getAmount(ResourceType.GOLD), 'drain');
    const result = crafting.queueCraft('spike_trap');
    expect(result).toBe(false);
    expect(crafting.getQueue().length).toBe(0);
  });

  it('queueCraft() returns false for unknown trap id', () => {
    expect(crafting.queueCraft('nonexistent')).toBe(false);
  });

  it('cancelCraft() removes item and refunds 50%', () => {
    crafting.queueCraft('spike_trap'); // 300g
    const goldAfterCraft = resources.getAmount(ResourceType.GOLD);

    const result = crafting.cancelCraft(0);
    expect(result).toBe(true);
    expect(crafting.getQueue().length).toBe(0);
    // Should refund 150g (50% of 300)
    expect(resources.getAmount(ResourceType.GOLD)).toBe(goldAfterCraft + 150);
  });

  it('cancelCraft() returns false for invalid index', () => {
    expect(crafting.cancelCraft(0)).toBe(false);
    expect(crafting.cancelCraft(-1)).toBe(false);
  });

  it('update() progresses crafting time', () => {
    crafting.queueCraft('spike_trap');
    const initialTime = crafting.getQueue()[0].remainingTime;

    // Simulate 1 second (1000ms delta)
    crafting.update(0, 1000);

    expect(crafting.getQueue()[0].remainingTime).toBeLessThan(initialTime);
  });

  it('update() completes crafting and removes from queue', () => {
    crafting.queueCraft('spike_trap');
    const totalTime = crafting.getQueue()[0].totalTime;

    // Simulate enough time to complete
    crafting.update(0, (totalTime + 1) * 1000);

    expect(crafting.getQueue().length).toBe(0);
  });

  it('getMaxQueueSize() returns capacity based on workshops', () => {
    // Without workshop, still allows MAX_QUEUE_PER_WORKSHOP (5)
    expect(crafting.getMaxQueueSize()).toBe(5);
  });

  it('loadQueue() restores queue from save data', () => {
    crafting.loadQueue([
      { trapId: 'spike_trap', remainingTime: 3, totalTime: 5 },
      { trapId: 'freeze_trap', remainingTime: 6, totalTime: 8 },
    ]);

    expect(crafting.getQueue().length).toBe(2);
    expect(crafting.getQueue()[0].trapId).toBe('spike_trap');
    expect(crafting.getQueue()[1].remainingTime).toBe(6);
  });
});
