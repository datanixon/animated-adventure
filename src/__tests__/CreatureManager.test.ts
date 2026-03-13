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

  it('Tinkerer flees at 75% HP', () => {
    const tinkerer = cm.spawnCreature(CreatureType.TINKERER, { col: 24, row: 25 });
    // Tinkerer has fleeThreshold 0.75. Damage to just below 75% HP.
    const damageToFleeThreshold = tinkerer.maxHealth - tinkerer.maxHealth * 0.75 + 1;
    cm.applyDamage(tinkerer.id, damageToFleeThreshold);
    expect(tinkerer.state).toBe(CreatureState.FLEEING);
  });

  it('Goblin does NOT flee at 75% HP (only at 25%)', () => {
    const goblin = cm.spawnCreature(CreatureType.GOBLIN, { col: 24, row: 25 });
    // Damage to 74% HP — goblin should NOT flee (threshold is 25%)
    const damage = goblin.maxHealth * 0.26;
    cm.applyDamage(goblin.id, Math.ceil(damage));
    expect(goblin.state).not.toBe(CreatureState.FLEEING);
  });

  it('Ghost creature can be spawned', () => {
    const ghost = cm.spawnCreature(CreatureType.GHOST, { col: 24, row: 25 });
    expect(ghost).toBeDefined();
    expect(ghost.type).toBe(CreatureType.GHOST);
    expect(cm.getCreatures().length).toBe(1);
  });
});
