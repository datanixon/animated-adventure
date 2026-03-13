import { describe, it, expect, beforeEach } from 'vitest';
import { CombatSystem } from '../systems/CombatSystem';
import { CombatStats } from '../types';
import { createMockEventEmitter } from './mockPhaser';

describe('CombatSystem', () => {
  let combat: CombatSystem;

  beforeEach(() => {
    const emitter = createMockEventEmitter();
    combat = new CombatSystem(emitter);
  });

  it('calculateDamage() returns at least 1 damage', () => {
    const attacker: CombatStats = { health: 50, maxHealth: 50, attack: 1, defense: 0, speed: 1 };
    const defender: CombatStats = { health: 50, maxHealth: 50, attack: 0, defense: 100, speed: 1 };
    const damage = combat.calculateDamage(attacker, defender);
    expect(damage).toBeGreaterThanOrEqual(1);
  });

  it('calculateDamage() produces higher damage with higher attack', () => {
    const defender: CombatStats = { health: 50, maxHealth: 50, attack: 0, defense: 10, speed: 1 };
    const weakAttacker: CombatStats = { health: 50, maxHealth: 50, attack: 5, defense: 0, speed: 1 };
    const strongAttacker: CombatStats = { health: 50, maxHealth: 50, attack: 50, defense: 0, speed: 1 };

    // Average over multiple runs to account for randomness
    let weakTotal = 0;
    let strongTotal = 0;
    for (let i = 0; i < 100; i++) {
      weakTotal += combat.calculateDamage(weakAttacker, defender);
      strongTotal += combat.calculateDamage(strongAttacker, defender);
    }
    expect(strongTotal / 100).toBeGreaterThan(weakTotal / 100);
  });

  it('calculateDamage() reduces damage with higher defense', () => {
    const attacker: CombatStats = { health: 50, maxHealth: 50, attack: 20, defense: 0, speed: 1 };
    const lowDef: CombatStats = { health: 50, maxHealth: 50, attack: 0, defense: 0, speed: 1 };
    const highDef: CombatStats = { health: 50, maxHealth: 50, attack: 0, defense: 50, speed: 1 };

    let lowDefTotal = 0;
    let highDefTotal = 0;
    for (let i = 0; i < 100; i++) {
      lowDefTotal += combat.calculateDamage(attacker, lowDef);
      highDefTotal += combat.calculateDamage(attacker, highDef);
    }
    expect(lowDefTotal / 100).toBeGreaterThan(highDefTotal / 100);
  });

  it('resolveCombat() returns a valid CombatResult', () => {
    const attackerStats: CombatStats = { health: 50, maxHealth: 50, attack: 10, defense: 5, speed: 2 };
    const defenderStats: CombatStats = { health: 50, maxHealth: 50, attack: 5, defense: 5, speed: 1 };
    const result = combat.resolveCombat('a1', attackerStats, 'd1', defenderStats);

    expect(result.attackerId).toBe('a1');
    expect(result.defenderId).toBe('d1');
    expect(result.damage).toBeGreaterThanOrEqual(1);
    expect(typeof result.defenderDefeated).toBe('boolean');
  });

  it('resolveCombat() marks defender defeated when health would drop to 0', () => {
    const attackerStats: CombatStats = { health: 50, maxHealth: 50, attack: 200, defense: 0, speed: 1 };
    const defenderStats: CombatStats = { health: 1, maxHealth: 50, attack: 0, defense: 0, speed: 1 };
    const result = combat.resolveCombat('a1', attackerStats, 'd1', defenderStats);
    expect(result.defenderDefeated).toBe(true);
  });

  it('damage formula uses defense/(defense+50) reduction', () => {
    // With 50 defense: reduction = 50/(50+50) = 0.5
    // With 20 attack: baseDamage = 20 * 0.5 = 10, +/- 2 random
    const attacker: CombatStats = { health: 50, maxHealth: 50, attack: 20, defense: 0, speed: 1 };
    const defender: CombatStats = { health: 50, maxHealth: 50, attack: 0, defense: 50, speed: 1 };

    let total = 0;
    const runs = 1000;
    for (let i = 0; i < runs; i++) {
      total += combat.calculateDamage(attacker, defender);
    }
    const avg = total / runs;
    // Expected ~10, allow for random variance
    expect(avg).toBeGreaterThan(8);
    expect(avg).toBeLessThan(12);
  });
});
