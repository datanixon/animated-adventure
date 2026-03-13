import { describe, it, expect, beforeEach } from 'vitest';
import { DungeonGrid } from '../systems/DungeonGrid';
import { ResourceManager } from '../systems/ResourceManager';
import { TrapManager } from '../systems/TrapManager';
import { TrapState } from '../types/traps';
import { ResourceType } from '../types';
import { createMockEventEmitter } from './mockPhaser';

describe('TrapManager', () => {
  let grid: DungeonGrid;
  let resources: ResourceManager;
  let trapManager: TrapManager;
  let emitter: Phaser.Events.EventEmitter;

  beforeEach(() => {
    emitter = createMockEventEmitter();
    grid = new DungeonGrid(emitter, 50, 50);
    resources = new ResourceManager(emitter);
    trapManager = new TrapManager(grid, resources, emitter);
  });

  it('loads all trap definitions from traps.json', () => {
    const defs = trapManager.getAllDefinitions();
    expect(defs.length).toBe(12);
  });

  it('getDefinition() returns correct definition by id', () => {
    const spike = trapManager.getDefinition('spike_trap');
    expect(spike).toBeDefined();
    expect(spike!.name).toBe('Spike Trap');
    expect(spike!.damage).toBe(25);
  });

  it('getDefinition() returns undefined for unknown id', () => {
    expect(trapManager.getDefinition('nonexistent')).toBeUndefined();
  });

  it('addToInventory() increases inventory count', () => {
    trapManager.addToInventory('spike_trap', 3);
    expect(trapManager.getInventory().get('spike_trap')).toBe(3);
  });

  it('hasAvailable() returns true only when inventory > 0', () => {
    expect(trapManager.hasAvailable('spike_trap')).toBe(false);
    trapManager.addToInventory('spike_trap');
    expect(trapManager.hasAvailable('spike_trap')).toBe(true);
  });

  it('placeTrap() fails without inventory', () => {
    // Dig a tile to place trap on
    grid.dig({ col: 20, row: 20 });
    const result = trapManager.placeTrap({ col: 20, row: 20 }, 'spike_trap');
    expect(result).toBe(false);
  });

  it('placeTrap() succeeds on DUG tile with inventory', () => {
    grid.dig({ col: 20, row: 20 });
    trapManager.addToInventory('spike_trap');
    const result = trapManager.placeTrap({ col: 20, row: 20 }, 'spike_trap');
    expect(result).toBe(true);
    expect(trapManager.getTraps().length).toBe(1);
    expect(trapManager.getInventory().get('spike_trap')).toBe(0);
  });

  it('placeTrap() fails on EARTH tile', () => {
    trapManager.addToInventory('spike_trap');
    const result = trapManager.placeTrap({ col: 0, row: 0 }, 'spike_trap');
    expect(result).toBe(false);
  });

  it('placeTrap() fails on already occupied tile', () => {
    grid.dig({ col: 20, row: 20 });
    trapManager.addToInventory('spike_trap', 2);
    trapManager.placeTrap({ col: 20, row: 20 }, 'spike_trap');
    const result = trapManager.placeTrap({ col: 20, row: 20 }, 'spike_trap');
    expect(result).toBe(false);
  });

  it('placeTrap() fails near dungeon heart', () => {
    trapManager.addToInventory('spike_trap');
    // Heart is at 25,25. Adjacent tile at 25,24 is DUG (starting area)
    const result = trapManager.placeTrap({ col: 25, row: 24 }, 'spike_trap');
    expect(result).toBe(false);
  });

  it('getTrapAt() returns placed trap', () => {
    grid.dig({ col: 20, row: 20 });
    trapManager.addToInventory('spike_trap');
    trapManager.placeTrap({ col: 20, row: 20 }, 'spike_trap');
    const trap = trapManager.getTrapAt({ col: 20, row: 20 });
    expect(trap).not.toBeNull();
    expect(trap!.definitionId).toBe('spike_trap');
  });

  it('getTrapAt() returns null for empty tile', () => {
    expect(trapManager.getTrapAt({ col: 20, row: 20 })).toBeNull();
  });

  it('removeTrap() clears trap from grid and list', () => {
    grid.dig({ col: 20, row: 20 });
    trapManager.addToInventory('spike_trap');
    trapManager.placeTrap({ col: 20, row: 20 }, 'spike_trap');
    const trap = trapManager.getTraps()[0];

    const result = trapManager.removeTrap(trap.id);
    expect(result).toBe(true);
    expect(trapManager.getTraps().length).toBe(0);
    expect(trapManager.getTrapAt({ col: 20, row: 20 })).toBeNull();
  });

  it('rechargeTrap() restores charges on depleted trap', () => {
    grid.dig({ col: 20, row: 20 });
    trapManager.addToInventory('spike_trap');
    trapManager.placeTrap({ col: 20, row: 20 }, 'spike_trap');
    const trap = trapManager.getTraps()[0];
    // Manually deplete
    trap.state = TrapState.DEPLETED;
    trap.currentCharges = 0;
    // Give enough gold
    resources.earn(ResourceType.GOLD, 500, 'test');

    const result = trapManager.rechargeTrap(trap.id);
    expect(result).toBe(true);
    expect(trap.state).toBe(TrapState.READY);
    expect(trap.currentCharges).toBe(4); // spike_trap has 4 charges
  });

  it('rechargeTrap() fails if trap is not depleted', () => {
    grid.dig({ col: 20, row: 20 });
    trapManager.addToInventory('spike_trap');
    trapManager.placeTrap({ col: 20, row: 20 }, 'spike_trap');
    const trap = trapManager.getTraps()[0];
    expect(trapManager.rechargeTrap(trap.id)).toBe(false);
  });

  it('rechargeTrap() fails without enough gold', () => {
    grid.dig({ col: 20, row: 20 });
    trapManager.addToInventory('spike_trap');
    trapManager.placeTrap({ col: 20, row: 20 }, 'spike_trap');
    const trap = trapManager.getTraps()[0];
    trap.state = TrapState.DEPLETED;
    trap.currentCharges = 0;
    // Spend all gold
    resources.spend(ResourceType.GOLD, resources.getAmount(ResourceType.GOLD), 'test');

    expect(trapManager.rechargeTrap(trap.id)).toBe(false);
  });

  it('soul_harvester definition exists and is a PASSIVE trap', () => {
    const def = trapManager.getDefinition('soul_harvester');
    expect(def).toBeDefined();
    expect(def!.triggerType).toBe('PASSIVE');
    expect(def!.effects.some((e) => e.type === 'spawn')).toBe(true);
  });

  it('loadState() restores trap state', () => {
    trapManager.loadState({
      placedTraps: [
        {
          id: 'trap-99',
          definitionId: 'spike_trap',
          position: { col: 20, row: 20 },
          facing: 'north',
          state: 'READY',
          currentCharges: 3,
          cooldownRemaining: 0,
          totalDamageDealt: 50,
          triggerCount: 2,
          killCount: 1,
        },
      ],
      inventory: { spike_trap: 2, freeze_trap: 1 },
    });

    expect(trapManager.getTraps().length).toBe(1);
    expect(trapManager.getTraps()[0].id).toBe('trap-99');
    expect(trapManager.getInventory().get('spike_trap')).toBe(2);
    expect(trapManager.getInventory().get('freeze_trap')).toBe(1);
  });
});
