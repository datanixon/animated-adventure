import { CombatResult, CombatStats, EVENTS } from '../types';

/**
 * CombatSystem — resolves creature vs hero fights
 * using stat comparison + randomness.
 */
export class CombatSystem {
  private eventEmitter: Phaser.Events.EventEmitter;

  constructor(eventEmitter: Phaser.Events.EventEmitter) {
    this.eventEmitter = eventEmitter;
  }

  /**
   * Resolve a single round of combat between attacker and defender.
   * Returns the combat result with damage dealt.
   */
  resolveCombat(
    attackerId: string,
    attackerStats: CombatStats,
    defenderId: string,
    defenderStats: CombatStats,
  ): CombatResult {
    // Base damage = attacker's attack minus portion of defender's defense
    // Add some randomness (0.8 to 1.2 multiplier)
    const randomMultiplier = 0.8 + Math.random() * 0.4;
    const rawDamage = attackerStats.attack - defenderStats.defense * 0.5;
    const damage = Math.max(1, Math.floor(rawDamage * randomMultiplier));

    const newHealth = defenderStats.health - damage;
    const defenderDefeated = newHealth <= 0;

    const result: CombatResult = {
      attackerId,
      defenderId,
      damage,
      defenderDefeated,
    };

    this.eventEmitter.emit(EVENTS.COMBAT_RESOLVED, result);
    return result;
  }

  /** Update — called each frame */
  update(_time: number, _delta: number): void {
    // TODO: Find creatures and heroes in adjacent tiles
    // TODO: Initiate combat rounds between them
    // TODO: Apply damage results to CreatureManager / HeroRaidSystem
  }
}
