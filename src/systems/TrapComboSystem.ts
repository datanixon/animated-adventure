import { TRAP_EVENTS } from '../types/traps';
import { GridCoord } from '../types';

/** Combo definition from combos.json */
interface ComboDefinition {
  id: string;
  name: string;
  requiredTraps: string[];
  timeWindow: number;
  targetMatch: string; // 'same' | 'any' | 'trapKill' | 'creatureAttack'
  bonusEffects: ComboBonus[];
  description: string;
}

interface ComboBonus {
  type: string;
  value?: number;
  appliesTo?: string;
  duration?: number;
  damageMultiplier?: number;
  speedMultiplier?: number;
}

/** Recent trigger record in the ring buffer */
interface TriggerRecord {
  trapType: string;
  trapId: string;
  targets: string[];
  timestamp: number;
  position: GridCoord;
  damage: number;
}

/** Combo stats tracking */
interface ComboStats {
  timesTriggered: number;
  totalBonusDamage: number;
}

/** Ring buffer size */
const MAX_TRIGGER_HISTORY = 50;

/**
 * TrapComboSystem — detects when trap triggers satisfy combo conditions
 * and applies bonus effects. Purely event-driven, no per-frame update needed.
 */
export class TrapComboSystem {
  private comboDefinitions: ComboDefinition[];
  private triggerHistory: TriggerRecord[];
  private comboStats: Map<string, ComboStats>;
  private eventEmitter: Phaser.Events.EventEmitter;

  constructor(eventEmitter: Phaser.Events.EventEmitter) {
    this.eventEmitter = eventEmitter;
    // Import combo data
    this.comboDefinitions = [];
    this.triggerHistory = [];
    this.comboStats = new Map();

    // Load combo data asynchronously-safe (JSON import)
    void this.loadCombos();

    // Subscribe to trap triggers
    this.eventEmitter.on(TRAP_EVENTS.TRAP_TRIGGERED, (event: {
      trapId: string;
      trapType: string;
      position: GridCoord;
      targets: string[];
      damage: number;
    }) => {
      this.onTrapTriggered(event);
    });
  }

  private async loadCombos(): Promise<void> {
    const data = await import('../data/combos.json');
    this.comboDefinitions = (data.default ?? data) as ComboDefinition[];
    // Initialize stats
    for (const combo of this.comboDefinitions) {
      this.comboStats.set(combo.id, { timesTriggered: 0, totalBonusDamage: 0 });
    }
  }

  /** Get combo stats */
  getComboStats(): ReadonlyMap<string, ComboStats> {
    return this.comboStats;
  }

  /** Get all combo definitions */
  getComboDefinitions(): ComboDefinition[] {
    return this.comboDefinitions;
  }

  private onTrapTriggered(event: {
    trapId: string;
    trapType: string;
    position: GridCoord;
    targets: string[];
    damage: number;
  }): void {
    const now = Date.now();

    // Add to ring buffer
    this.triggerHistory.push({
      trapType: event.trapType,
      trapId: event.trapId,
      targets: event.targets,
      timestamp: now,
      position: event.position,
      damage: event.damage,
    });

    // Trim ring buffer
    if (this.triggerHistory.length > MAX_TRIGGER_HISTORY) {
      this.triggerHistory.shift();
    }

    // Check all combo definitions
    for (const combo of this.comboDefinitions) {
      if (this.checkCombo(combo, now)) {
        this.activateCombo(combo, event);
      }
    }
  }

  private checkCombo(combo: ComboDefinition, now: number): boolean {
    const windowMs = combo.timeWindow * 1000;

    // Get recent triggers within the time window
    const recentTriggers = windowMs > 0
      ? this.triggerHistory.filter((t) => now - t.timestamp <= windowMs)
      : this.triggerHistory;

    // Check if required traps are all present in recent triggers
    const requiredTraps = [...combo.requiredTraps];

    // Handle "any" — any trap type counts
    const uniqueTrapTypes = new Set(recentTriggers.map((t) => t.trapType));

    for (let i = requiredTraps.length - 1; i >= 0; i--) {
      if (requiredTraps[i] === 'any') {
        // "any" just needs any trigger — one per "any" slot
        if (uniqueTrapTypes.size >= requiredTraps.filter((r) => r === 'any').length) {
          requiredTraps.splice(i, 1);
        }
      } else {
        // Specific trap type must be in recent triggers
        const found = recentTriggers.find((t) => t.trapType === requiredTraps[i]);
        if (found) {
          requiredTraps.splice(i, 1);
        }
      }
    }

    if (requiredTraps.length > 0) return false;

    // Check target match condition
    if (combo.targetMatch === 'same') {
      // All triggers must share at least one common target
      const matchingTriggers = recentTriggers.filter((t) =>
        combo.requiredTraps.includes(t.trapType) || combo.requiredTraps.includes('any'),
      );
      if (matchingTriggers.length < 2) return false;

      // Find a common target across all matching triggers
      const firstTargets = new Set(matchingTriggers[0].targets);
      const hasCommon = matchingTriggers.every((t) =>
        t.targets.some((target) => firstTargets.has(target)),
      );
      if (!hasCommon) return false;
    }

    // For killbox: need 3+ different trap types on same target
    if (combo.id === 'killbox') {
      const triggersByType = new Set(
        recentTriggers
          .filter((t) => t.targets.length > 0)
          .map((t) => t.trapType),
      );
      if (triggersByType.size < 3) return false;
    }

    // For the gauntlet: need 5+ unique trap triggers on same hero
    if (combo.id === 'the_gauntlet') {
      // Group by target
      const triggersByTarget = new Map<string, Set<string>>();
      for (const t of recentTriggers) {
        for (const target of t.targets) {
          if (!triggersByTarget.has(target)) {
            triggersByTarget.set(target, new Set());
          }
          triggersByTarget.get(target)!.add(t.trapId);
        }
      }
      let found = false;
      for (const [, trapIds] of triggersByTarget) {
        if (trapIds.size >= 5) {
          found = true;
          break;
        }
      }
      if (!found) return false;
    }

    return true;
  }

  private activateCombo(combo: ComboDefinition, triggerEvent: {
    trapId: string;
    trapType: string;
    position: GridCoord;
    targets: string[];
    damage: number;
  }): void {
    const stats = this.comboStats.get(combo.id);
    if (stats) {
      stats.timesTriggered++;
    }

    // Emit combo event
    this.eventEmitter.emit(TRAP_EVENTS.COMBO_TRIGGERED, {
      comboId: combo.id,
      comboName: combo.name,
      bonusEffects: combo.bonusEffects,
      triggerEvent,
    });

    // Show toast notification
    this.eventEmitter.emit('ui:toast', `COMBO: ${combo.name}!`);

    // Clear matching triggers from history to prevent re-triggering
    const now = Date.now();
    const windowMs = combo.timeWindow * 1000;
    this.triggerHistory = this.triggerHistory.filter(
      (t) => now - t.timestamp > windowMs,
    );
  }
}
