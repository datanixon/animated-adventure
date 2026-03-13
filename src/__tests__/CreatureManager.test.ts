import { describe, it, expect, beforeEach } from 'vitest';
import { CreatureManager } from '../systems/CreatureManager';
import { DungeonGrid } from '../systems/DungeonGrid';
import { ResourceManager } from '../systems/ResourceManager';
import { CreatureType, CreatureState, RoomType } from '../types';
import { createMockEventEmitter } from './mockPhaser';

describe('CreatureManager', () => {
  let cm: CreatureManager;
  let grid: DungeonGrid;
  let rm: ResourceManager;
  let emitter: Phaser.Events.EventEmitter;

  beforeEach(() => {
    emitter = createMockEventEmitter();
    grid = new DungeonGrid(emitter, 50, 50);
    rm = new ResourceManager(emitter);
    cm = new CreatureManager(grid, rm, emitter);
  });

  it('spawns a creature at a given position', () => {
    const creature = cm.spawnCreature(CreatureType.IMP, { col: 25, row: 25 });
    expect(creature).toBeDefined();
    expect(creature.type).toBe(CreatureType.IMP);
    expect(creature.state).toBe(CreatureState.IDLE);
    expect(creature.position).toEqual({ col: 25, row: 25 });
  });

  it('getCreatures() returns all living creatures', () => {
    cm.spawnCreature(CreatureType.IMP, { col: 25, row: 25 });
    cm.spawnCreature(CreatureType.GOBLIN, { col: 24, row: 25 });
    expect(cm.getCreatures().length).toBe(2);
  });

  it('removeCreature() removes a creature by ID', () => {
    const creature = cm.spawnCreature(CreatureType.IMP, { col: 25, row: 25 });
    cm.removeCreature(creature.id);
    expect(cm.getCreatures().length).toBe(0);
  });

  it('applyDamage() reduces creature health', () => {
    const creature = cm.spawnCreature(CreatureType.GOBLIN, { col: 24, row: 25 });
    const initialHealth = creature.health;
    cm.applyDamage(creature.id, 10);
    expect(creature.health).toBe(initialHealth - 10);
  });

  it('applyDamage() transitions to DEAD when health reaches 0', () => {
    const creature = cm.spawnCreature(CreatureType.IMP, { col: 25, row: 25 });
    cm.applyDamage(creature.id, creature.health);
    expect(creature.state).toBe(CreatureState.DEAD);
  });

  it('awardXP() adds XP and levels up the creature', () => {
    const creature = cm.spawnCreature(CreatureType.GOBLIN, { col: 24, row: 25 });
    expect(creature.level).toBe(1);
    cm.awardXP(creature.id, 100); // Should trigger level 2
    expect(creature.level).toBe(2);
  });

  it('getMaxCreatures() returns lair tile count', () => {
    // No lairs placed
    expect(cm.getMaxCreatures()).toBe(0);
    // Place some lairs
    grid.placeRoom({ col: 24, row: 24 }, RoomType.LAIR);
    grid.placeRoom({ col: 26, row: 24 }, RoomType.LAIR);
    expect(cm.getMaxCreatures()).toBe(2);
  });
});
