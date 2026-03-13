import { describe, it, expect, beforeEach } from 'vitest';
import { SaveManager, SaveData } from '../systems/SaveManager';
import { TileState, TileData } from '../types';
import { createMockEventEmitter } from './mockPhaser';

// Mock localStorage for node environment
const store: Record<string, string> = {};
const mockLocalStorage = {
  getItem: (key: string) => store[key] ?? null,
  setItem: (key: string, value: string) => { store[key] = value; },
  removeItem: (key: string) => { delete store[key]; },
  clear: () => { for (const key in store) delete store[key]; },
  get length() { return Object.keys(store).length; },
  key: (i: number) => Object.keys(store)[i] ?? null,
};
Object.defineProperty(globalThis, 'localStorage', { value: mockLocalStorage, writable: true });

/** Create minimal valid SaveData */
function createTestSaveData(): SaveData {
  const tiles: TileData[] = [
    { state: TileState.DUG, roomType: null, trapType: null, explored: true },
    { state: TileState.EARTH, roomType: null, trapType: null, explored: false },
  ];
  return {
    version: 2,
    timestamp: Date.now(),
    grid: { width: 2, height: 1, tiles },
    resources: { gold: 500, mana: 100 },
    creatures: [],
    raid: { currentWave: 0, heartHP: 100, nextRaidTimer: 180000, raidActive: false },
  };
}

describe('SaveManager', () => {
  let sm: SaveManager;

  beforeEach(() => {
    const emitter = createMockEventEmitter();
    sm = new SaveManager(emitter);
    // Clear localStorage before each test
    localStorage.clear();
  });

  it('serialize() creates a valid SaveData object', () => {
    const tiles: TileData[] = [
      { state: TileState.DUG, roomType: null, trapType: null, explored: true },
    ];
    const data = sm.serialize(tiles, 1, 1, 500, 100, [], 0, 100, 180000, false);
    expect(data.version).toBe(2);
    expect(data.resources.gold).toBe(500);
    expect(data.grid.tiles.length).toBe(1);
    expect(data.creatures.length).toBe(0);
  });

  it('saveToSlot() stores data in localStorage', () => {
    const data = createTestSaveData();
    const result = sm.saveToSlot(0, data);
    expect(result).toBe(true);
    expect(localStorage.getItem('dungeon_keeper_save_0')).not.toBeNull();
  });

  it('loadFromSlot() retrieves saved data', () => {
    const data = createTestSaveData();
    sm.saveToSlot(0, data);
    const loaded = sm.loadFromSlot(0);
    expect(loaded).not.toBeNull();
    expect(loaded!.resources.gold).toBe(500);
    expect(loaded!.grid.tiles.length).toBe(2);
  });

  it('loadFromSlot() returns null for empty slot', () => {
    const loaded = sm.loadFromSlot(0);
    expect(loaded).toBeNull();
  });

  it('hasSlotData() returns correct boolean', () => {
    expect(sm.hasSlotData(0)).toBe(false);
    sm.saveToSlot(0, createTestSaveData());
    expect(sm.hasSlotData(0)).toBe(true);
  });

  it('deleteSlot() removes save data', () => {
    sm.saveToSlot(0, createTestSaveData());
    expect(sm.hasSlotData(0)).toBe(true);
    sm.deleteSlot(0);
    expect(sm.hasSlotData(0)).toBe(false);
  });

  it('getSlotInfo() returns metadata without full data', () => {
    const data = createTestSaveData();
    sm.saveToSlot(1, data);
    const info = sm.getSlotInfo(1);
    expect(info).not.toBeNull();
    expect(info!.wave).toBe(0);
    expect(typeof info!.timestamp).toBe('number');
  });

  it('rejects saves with incompatible version', () => {
    const data = createTestSaveData();
    (data as { version: number }).version = 999;
    localStorage.setItem('dungeon_keeper_save_0', JSON.stringify(data));
    const loaded = sm.loadFromSlot(0);
    expect(loaded).toBeNull();
  });

  it('rejects out-of-range slot numbers', () => {
    expect(sm.saveToSlot(-1, createTestSaveData())).toBe(false);
    expect(sm.saveToSlot(10, createTestSaveData())).toBe(false);
    expect(sm.loadFromSlot(-1)).toBeNull();
  });
});
