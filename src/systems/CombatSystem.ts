import {
  CombatResult,
  CombatStats,
  CombatPairing,
  CreatureState,
  HeroState,
  RoomType,
  EVENTS,
} from '../types';
import { CreatureManager, CreatureInstance } from './CreatureManager';
import { HeroRaidSystem, HeroInstance } from './HeroRaidSystem';
import { manhattanDistance } from '../utils/gridUtils';

/** How often to scan for new combat pairings (ms) */
const SCAN_INTERVAL = 500;

/** Engagement range in tiles */
const ENGAGEMENT_RANGE = 2;

/** Base attack interval (ms) — modified by speed stat */
const BASE_ATTACK_INTERVAL = 1500;

/** XP awarded for defeating an opponent */
const XP_PER_KILL = 50;

/**
 * CombatSystem — auto-detects nearby combatants, pairs them,
 * and resolves combat rounds on a timer.
 */
export class CombatSystem {
  private eventEmitter: Phaser.Events.EventEmitter;
  private creatureManager!: CreatureManager;
  private heroRaidSystem!: HeroRaidSystem;
  private activePairings: CombatPairing[];
  private scanTimer: number;

  constructor(eventEmitter: Phaser.Events.EventEmitter) {
    this.eventEmitter = eventEmitter;
    this.activePairings = [];
    this.scanTimer = 0;
  }

  /** Set references to other systems (called after all systems are constructed) */
  setSystems(creatureManager: CreatureManager, heroRaidSystem: HeroRaidSystem): void {
    this.creatureManager = creatureManager;
    this.heroRaidSystem = heroRaidSystem;
  }

  /** Calculate damage: attack * (1 - defense / (defense + 50)) + random(-2, +2) */
  calculateDamage(attackerStats: CombatStats, defenderStats: CombatStats): number {
    const reduction = defenderStats.defense / (defenderStats.defense + 50);
    const baseDamage = attackerStats.attack * (1 - reduction);
    const randomOffset = Math.random() * 4 - 2;
    return Math.max(1, Math.floor(baseDamage + randomOffset));
  }

  /**
   * Resolve a single round of combat between attacker and defender.
   */
  resolveCombat(
    attackerId: string,
    attackerStats: CombatStats,
    defenderId: string,
    defenderStats: CombatStats,
  ): CombatResult {
    const damage = this.calculateDamage(attackerStats, defenderStats);
    const newHealth = defenderStats.health - damage;
    const defenderDefeated = newHealth <= 0;

    const result: CombatResult = {
      attackerId,
      defenderId,
      damage,
      defenderDefeated,
    };

    this.eventEmitter.emit(EVENTS.COMBAT_HIT, result);
    return result;
  }

  /** Update — called each frame */
  update(_time: number, delta: number): void {
    if (!this.creatureManager || !this.heroRaidSystem) return;

    // Periodic scan for new pairings
    this.scanTimer -= delta;
    if (this.scanTimer <= 0) {
      this.scanTimer = SCAN_INTERVAL;
      this.scanForEngagements();
    }

    // Process active pairings
    this.updatePairings(delta);
  }

  private scanForEngagements(): void {
    const creatures = this.creatureManager.getCreatures();
    const heroes = this.heroRaidSystem.getHeroes();

    // Creatures already fighting
    const engagedCreatures = new Set(this.activePairings.map((p) => p.creatureId));
    const engagedHeroes = new Set(this.activePairings.map((p) => p.heroId));

    for (const hero of heroes) {
      if (hero.state === HeroState.DEAD || hero.state === HeroState.FIGHTING) continue;
      if (engagedHeroes.has(hero.id)) continue;

      // Find closest available creature within range
      let closestCreature: CreatureInstance | null = null;
      let closestDist = Infinity;

      for (const creature of creatures) {
        if (creature.state === CreatureState.DEAD || creature.state === CreatureState.FLEEING) continue;
        if (engagedCreatures.has(creature.id)) continue;

        const dist = manhattanDistance(creature.position, hero.position);

        // Guard room creatures actively seek heroes
        const isGuard = creature.assignedRoom === RoomType.GUARD_ROOM;
        const range = isGuard ? ENGAGEMENT_RANGE * 2 : ENGAGEMENT_RANGE;

        if (dist <= range && dist < closestDist) {
          // Non-guard creatures only fight if hero is adjacent (dist <= 1)
          // unless they're in a guard room
          if (!isGuard && dist > 1) continue;

          closestCreature = creature;
          closestDist = dist;
        }
      }

      if (closestCreature) {
        this.startCombat(closestCreature, hero);
        engagedCreatures.add(closestCreature.id);
        engagedHeroes.add(hero.id);
      }
    }
  }

  private startCombat(creature: CreatureInstance, hero: HeroInstance): void {
    this.creatureManager.enterCombat(creature.id, hero.id);
    this.heroRaidSystem.enterCombat(hero.id);

    this.activePairings.push({
      creatureId: creature.id,
      heroId: hero.id,
      attackTimer: 0,
    });
  }

  private updatePairings(delta: number): void {
    const toRemove: number[] = [];

    for (let i = 0; i < this.activePairings.length; i++) {
      const pairing = this.activePairings[i];
      const creature = this.creatureManager.getCreatureById(pairing.creatureId);
      const hero = this.heroRaidSystem.getHeroById(pairing.heroId);

      // Clean up if either is dead/missing
      if (
        !creature ||
        !hero ||
        creature.state === CreatureState.DEAD ||
        creature.state === CreatureState.FLEEING ||
        hero.state === HeroState.DEAD
      ) {
        toRemove.push(i);
        // If creature survived but fled, hero resumes moving
        if (hero && hero.state === HeroState.FIGHTING) {
          this.heroRaidSystem.exitCombat(hero.id);
        }
        // If hero died but creature survived, return creature to idle
        if (creature && creature.state === CreatureState.FIGHTING) {
          creature.state = CreatureState.IDLE;
          creature.stateTimer = 2000;
          creature.combatTargetId = null;
        }
        continue;
      }

      // Process attack timer
      pairing.attackTimer += delta;
      const attackInterval = BASE_ATTACK_INTERVAL;

      if (pairing.attackTimer >= attackInterval) {
        pairing.attackTimer -= attackInterval;

        // Creature attacks hero
        const creatureStats: CombatStats = {
          health: creature.health,
          maxHealth: creature.maxHealth,
          attack: creature.attack,
          defense: creature.defense,
          speed: creature.speed,
        };
        const heroStats: CombatStats = { ...hero.stats };

        const creatureResult = this.resolveCombat(creature.id, creatureStats, hero.id, heroStats);
        this.heroRaidSystem.applyDamage(hero.id, creatureResult.damage);

        if (creatureResult.defenderDefeated) {
          this.heroRaidSystem.killHero(hero.id);
          this.creatureManager.awardXP(creature.id, XP_PER_KILL);
          creature.state = CreatureState.IDLE;
          creature.stateTimer = 2000;
          creature.combatTargetId = null;
          this.eventEmitter.emit(EVENTS.COMBAT_ENDED, creature.id, hero.id, 'creature_won');
          toRemove.push(i);
          continue;
        }

        // Hero attacks creature
        const heroResult = this.resolveCombat(hero.id, heroStats, creature.id, creatureStats);
        this.creatureManager.applyDamage(creature.id, heroResult.damage);

        if (heroResult.defenderDefeated) {
          // creature.applyDamage already transitions to DEAD
          this.eventEmitter.emit(EVENTS.COMBAT_ENDED, creature.id, hero.id, 'hero_won');
          this.heroRaidSystem.exitCombat(hero.id);
          this.heroRaidSystem.awardXP(hero.id, XP_PER_KILL);
          toRemove.push(i);
          continue;
        }
      }
    }

    // Remove completed pairings in reverse order
    for (let i = toRemove.length - 1; i >= 0; i--) {
      this.activePairings.splice(toRemove[i], 1);
    }
  }
}
