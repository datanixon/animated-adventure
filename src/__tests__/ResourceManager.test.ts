import { describe, it, expect, beforeEach } from 'vitest';
import { ResourceManager } from '../systems/ResourceManager';
import { ResourceType } from '../types';
import { createMockEventEmitter } from './mockPhaser';

describe('ResourceManager', () => {
  let rm: ResourceManager;

  beforeEach(() => {
    const emitter = createMockEventEmitter();
    rm = new ResourceManager(emitter);
  });

  it('starts with 500 gold and 100 mana', () => {
    expect(rm.getAmount(ResourceType.GOLD)).toBe(500);
    expect(rm.getAmount(ResourceType.MANA)).toBe(100);
  });

  it('earn() adds to resource total', () => {
    rm.earn(ResourceType.GOLD, 100, 'mining');
    expect(rm.getAmount(ResourceType.GOLD)).toBe(600);
  });

  it('spend() deducts from resource total', () => {
    const result = rm.spend(ResourceType.GOLD, 200, 'building');
    expect(result).toBe(true);
    expect(rm.getAmount(ResourceType.GOLD)).toBe(300);
  });

  it('spend() returns false and does not deduct when insufficient', () => {
    const result = rm.spend(ResourceType.GOLD, 1000, 'building');
    expect(result).toBe(false);
    expect(rm.getAmount(ResourceType.GOLD)).toBe(500);
  });

  it('canAfford() returns correct boolean', () => {
    expect(rm.canAfford(ResourceType.GOLD, 500)).toBe(true);
    expect(rm.canAfford(ResourceType.GOLD, 501)).toBe(false);
  });

  it('setAmount() directly sets resource value', () => {
    rm.setAmount(ResourceType.GOLD, 9999);
    expect(rm.getAmount(ResourceType.GOLD)).toBe(9999);
  });
});
