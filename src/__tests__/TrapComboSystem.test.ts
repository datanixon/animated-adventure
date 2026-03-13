import { describe, it, expect, beforeEach } from 'vitest';
import { TrapComboSystem } from '../systems/TrapComboSystem';
import { TRAP_EVENTS } from '../types/traps';
import { createMockEventEmitter } from './mockPhaser';

describe('TrapComboSystem', () => {
  let comboSystem: TrapComboSystem;
  let emitter: Phaser.Events.EventEmitter;

  beforeEach(async () => {
    emitter = createMockEventEmitter();
    comboSystem = new TrapComboSystem(emitter);

    // Wait for async combo data load
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

  it('loads combo definitions', () => {
    const defs = comboSystem.getComboDefinitions();
    expect(defs.length).toBeGreaterThan(0);
  });

  it('initializes combo stats for all definitions', () => {
    const stats = comboSystem.getComboStats();
    expect(stats.size).toBe(comboSystem.getComboDefinitions().length);
  });

  it('records trigger in history on trap:triggered event', () => {
    emitter.emit(TRAP_EVENTS.TRAP_TRIGGERED, {
      trapId: 'trap-1',
      trapType: 'spike_trap',
      position: { col: 10, row: 10 },
      targets: ['hero-1'],
      damage: 25,
    });

    // Combo system processes internally; we can check it didn't crash
    expect(comboSystem.getComboStats().size).toBeGreaterThan(0);
  });

  it('detects frozen_spikes combo when freeze + spike hit same target', () => {
    const comboEvents: { comboId: string }[] = [];
    emitter.on(TRAP_EVENTS.COMBO_TRIGGERED, (event: { comboId: string }) => {
      comboEvents.push(event);
    });

    // Fire freeze_trap trigger
    emitter.emit(TRAP_EVENTS.TRAP_TRIGGERED, {
      trapId: 'trap-1',
      trapType: 'freeze_trap',
      position: { col: 10, row: 10 },
      targets: ['hero-1'],
      damage: 0,
    });

    // Fire spike_trap trigger on same target
    emitter.emit(TRAP_EVENTS.TRAP_TRIGGERED, {
      trapId: 'trap-2',
      trapType: 'spike_trap',
      position: { col: 10, row: 11 },
      targets: ['hero-1'],
      damage: 25,
    });

    // Should have detected at least the frozen_spikes combo
    const frozenSpikes = comboEvents.find(
      (e) => e.comboId === 'frozen_spikes',
    );
    expect(frozenSpikes).toBeDefined();
  });

  it('emits ui:toast on combo trigger', () => {
    const toasts: string[] = [];
    emitter.on('ui:toast', (msg: string) => {
      toasts.push(msg);
    });

    emitter.emit(TRAP_EVENTS.TRAP_TRIGGERED, {
      trapId: 'trap-1',
      trapType: 'freeze_trap',
      position: { col: 10, row: 10 },
      targets: ['hero-1'],
      damage: 0,
    });
    emitter.emit(TRAP_EVENTS.TRAP_TRIGGERED, {
      trapId: 'trap-2',
      trapType: 'spike_trap',
      position: { col: 10, row: 11 },
      targets: ['hero-1'],
      damage: 25,
    });

    const comboToast = toasts.find((t) => t.includes('COMBO'));
    expect(comboToast).toBeDefined();
  });

  it('increments combo stats on trigger', () => {
    emitter.emit(TRAP_EVENTS.TRAP_TRIGGERED, {
      trapId: 'trap-1',
      trapType: 'freeze_trap',
      position: { col: 10, row: 10 },
      targets: ['hero-1'],
      damage: 0,
    });
    emitter.emit(TRAP_EVENTS.TRAP_TRIGGERED, {
      trapId: 'trap-2',
      trapType: 'spike_trap',
      position: { col: 10, row: 11 },
      targets: ['hero-1'],
      damage: 25,
    });

    const stats = comboSystem.getComboStats();
    const frozenStats = stats.get('frozen_spikes');
    expect(frozenStats).toBeDefined();
    expect(frozenStats!.timesTriggered).toBeGreaterThanOrEqual(1);
  });

  it('does not trigger combo when traps hit different targets', () => {
    const comboEvents: { comboId: string }[] = [];
    emitter.on(TRAP_EVENTS.COMBO_TRIGGERED, (event: { comboId: string }) => {
      comboEvents.push(event);
    });

    emitter.emit(TRAP_EVENTS.TRAP_TRIGGERED, {
      trapId: 'trap-1',
      trapType: 'freeze_trap',
      position: { col: 10, row: 10 },
      targets: ['hero-1'],
      damage: 0,
    });
    emitter.emit(TRAP_EVENTS.TRAP_TRIGGERED, {
      trapId: 'trap-2',
      trapType: 'spike_trap',
      position: { col: 10, row: 11 },
      targets: ['hero-2'], // Different target
      damage: 25,
    });

    // frozen_spikes requires same target
    const frozenSpikes = comboEvents.find(
      (e) => e.comboId === 'frozen_spikes',
    );
    expect(frozenSpikes).toBeUndefined();
  });
});
