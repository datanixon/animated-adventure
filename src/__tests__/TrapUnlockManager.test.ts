import { describe, it, expect, beforeEach } from 'vitest';
import { TrapUnlockManager } from '../systems/TrapUnlockManager';
import { DungeonGrid } from '../systems/DungeonGrid';
import { ResourceManager } from '../systems/ResourceManager';
import { ResourceType, RoomType, EVENTS } from '../types';
import { createMockEventEmitter } from './mockPhaser';

describe('TrapUnlockManager', () => {
  let unlockManager: TrapUnlockManager;
  let grid: DungeonGrid;
  let resources: ResourceManager;
  let emitter: Phaser.Events.EventEmitter;

  beforeEach(() => {
    emitter = createMockEventEmitter();
    grid = new DungeonGrid(emitter, 50, 50);
    resources = new ResourceManager(emitter);
    unlockManager = new TrapUnlockManager(grid, resources, emitter);
  });

  it('unlocks default traps on construction', () => {
    expect(unlockManager.isUnlocked('spike_trap')).toBe(true);
    expect(unlockManager.isUnlocked('alarm_trap')).toBe(true);
  });

  it('research traps start locked', () => {
    expect(unlockManager.isUnlocked('poison_gas_trap')).toBe(false);
    expect(unlockManager.isUnlocked('lightning_pillar')).toBe(false);
  });

  it('queueResearch() fails without Library', () => {
    resources.earn(ResourceType.MANA, 200, 'test');
    const result = unlockManager.queueResearch('poison_gas_trap');
    expect(result).toBe(false);
  });

  it('queueResearch() fails without enough mana', () => {
    // Place a library first (need DUG tiles)
    for (let r = 10; r < 13; r++) {
      for (let c = 10; c < 13; c++) {
        grid.dig({ col: c, row: r });
      }
    }
    // Place library tiles
    for (let r = 10; r < 13; r++) {
      for (let c = 10; c < 13; c++) {
        grid.placeRoom({ col: c, row: r }, RoomType.LIBRARY);
      }
    }

    // Drain mana
    resources.spend(ResourceType.MANA, resources.getAmount(ResourceType.MANA), 'drain');

    const result = unlockManager.queueResearch('poison_gas_trap');
    expect(result).toBe(false);
  });

  it('queueResearch() succeeds with Library and mana', () => {
    // Place a library
    for (let r = 10; r < 13; r++) {
      for (let c = 10; c < 13; c++) {
        grid.dig({ col: c, row: r });
      }
    }
    // Place library tiles
    for (let r = 10; r < 13; r++) {
      for (let c = 10; c < 13; c++) {
        grid.placeRoom({ col: c, row: r }, RoomType.LIBRARY);
      }
    }
    resources.earn(ResourceType.MANA, 200, 'test');

    const result = unlockManager.queueResearch('poison_gas_trap');
    expect(result).toBe(true);
    expect(unlockManager.getResearchQueue().length).toBe(1);
  });

  it('update() completes research and unlocks trap', () => {
    // Place a library
    for (let r = 10; r < 13; r++) {
      for (let c = 10; c < 13; c++) {
        grid.dig({ col: c, row: r });
      }
    }
    // Place library tiles
    for (let r = 10; r < 13; r++) {
      for (let c = 10; c < 13; c++) {
        grid.placeRoom({ col: c, row: r }, RoomType.LIBRARY);
      }
    }
    resources.earn(ResourceType.MANA, 200, 'test');

    unlockManager.queueResearch('poison_gas_trap');
    expect(unlockManager.isUnlocked('poison_gas_trap')).toBe(false);

    // Simulate enough time for research (poison_gas_trap: 30s)
    unlockManager.update(0, 31000);

    expect(unlockManager.isUnlocked('poison_gas_trap')).toBe(true);
    expect(unlockManager.getResearchQueue().length).toBe(0);
  });

  it('condition unlocks trigger on hero defeated', () => {
    // mimic_chest requires 5 heroes defeated
    expect(unlockManager.isUnlocked('mimic_chest')).toBe(false);

    for (let i = 0; i < 5; i++) {
      emitter.emit(EVENTS.HERO_DEFEATED);
    }

    expect(unlockManager.isUnlocked('mimic_chest')).toBe(true);
  });

  it('condition unlock (waveReached) triggers correctly', () => {
    // lava_vent requires wave 3
    expect(unlockManager.isUnlocked('lava_vent')).toBe(false);

    unlockManager.setHighestWave(3);
    // Need to trigger the check - happens on RAID_STARTED
    emitter.emit(EVENTS.RAID_STARTED);

    expect(unlockManager.isUnlocked('lava_vent')).toBe(true);
  });

  it('serialize/load round-trip preserves state', () => {
    // Unlock a trap via condition
    for (let i = 0; i < 5; i++) {
      emitter.emit(EVENTS.HERO_DEFEATED);
    }
    unlockManager.setHighestWave(3);
    emitter.emit(EVENTS.RAID_STARTED);

    const serialized = unlockManager.serialize();

    // Create fresh manager and load
    const fresh = new TrapUnlockManager(grid, resources, emitter);
    fresh.load(serialized);

    expect(fresh.isUnlocked('mimic_chest')).toBe(true);
    expect(fresh.isUnlocked('lava_vent')).toBe(true);
    expect(fresh.getProgressCounters().heroesDefeated).toBe(5);
    expect(fresh.getProgressCounters().highestWave).toBe(3);
  });
});
