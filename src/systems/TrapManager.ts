import { GridCoord, TileState, ResourceType, CreatureType, EVENTS } from '../types';
import {
  TrapDefinition,
  TrapInstance,
  TrapState,
  TrapCategory,
  FacingDirection,
  ActiveEffect,
  TrapEffect,
  TRAP_EVENTS,
} from '../types/traps';
import { DungeonGrid } from './DungeonGrid';
import { ResourceManager } from './ResourceManager';
import { HeroRaidSystem, HeroInstance } from './HeroRaidSystem';
import { CreatureManager, CreatureInstance } from './CreatureManager';
import { manhattanDistance } from '../utils/gridUtils';
import trapData from '../data/traps.json';

/** Shape of combo:triggered event from TrapComboSystem */
interface ComboTriggeredEvent {
  comboId: string;
  comboName: string;
  bonusEffects: ComboBonus[];
  triggerEvent: {
    trapId: string;
    trapType: string;
    position: GridCoord;
    targets: string[];
    damage: number;
  };
}

interface ComboBonus {
  type: string;
  value?: number;
  appliesTo?: string;
  duration?: number;
  damageMultiplier?: number;
  speedMultiplier?: number;
}

/** Unique ID counter for trap instances */
let nextTrapId = 0;

/** Unique ID counter for active effects */
let nextEffectId = 0;

/** Max active effects at once (pool size) */
const MAX_ACTIVE_EFFECTS = 100;

/**
 * TrapManager — manages all trap lifecycle: placement, trigger detection,
 * damage application, effect processing, and recharging.
 */
export class TrapManager {
  private definitions: TrapDefinition[];
  private traps: TrapInstance[];
  /** Spatial grid: trapGrid[col + row * width] = trapInstance or null */
  private trapGrid: (TrapInstance | null)[];
  private activeEffects: ActiveEffect[];
  private inventory: Map<string, number>;

  private dungeonGrid: DungeonGrid;
  private resourceManager: ResourceManager;
  private eventEmitter: Phaser.Events.EventEmitter;
  private heroRaidSystem!: HeroRaidSystem;
  private creatureManager!: CreatureManager;

  private gridWidth: number;
  private gridHeight: number;

  constructor(
    dungeonGrid: DungeonGrid,
    resourceManager: ResourceManager,
    eventEmitter: Phaser.Events.EventEmitter,
  ) {
    this.dungeonGrid = dungeonGrid;
    this.resourceManager = resourceManager;
    this.eventEmitter = eventEmitter;
    this.definitions = trapData as TrapDefinition[];
    this.traps = [];
    this.gridWidth = dungeonGrid.width;
    this.gridHeight = dungeonGrid.height;
    this.trapGrid = new Array(this.gridWidth * this.gridHeight).fill(null);
    this.activeEffects = [];
    this.inventory = new Map();

    // Subscribe to passive events
    this.eventEmitter.on(EVENTS.HERO_DEFEATED, (hero: HeroInstance) => {
      this.onEnemyDied(hero.position);
    });

    // Subscribe to combo events to apply bonus effects
    this.eventEmitter.on(TRAP_EVENTS.COMBO_TRIGGERED, (event: ComboTriggeredEvent) => {
      this.handleComboBonus(event);
    });
  }

  /** Set references to other systems (avoids circular dependency) */
  setSystems(heroRaidSystem: HeroRaidSystem, creatureManager: CreatureManager): void {
    this.heroRaidSystem = heroRaidSystem;
    this.creatureManager = creatureManager;
  }

  /** Get a trap definition by ID */
  getDefinition(trapId: string): TrapDefinition | undefined {
    return this.definitions.find((d) => d.id === trapId);
  }

  /** Get all trap definitions */
  getAllDefinitions(): TrapDefinition[] {
    return this.definitions;
  }

  /** Get current trap inventory */
  getInventory(): ReadonlyMap<string, number> {
    return this.inventory;
  }

  /** Check if a trap type is available in inventory */
  hasAvailable(trapId: string): boolean {
    return (this.inventory.get(trapId) ?? 0) > 0;
  }

  /** Add a trap to inventory (called by CraftingSystem on craft complete) */
  addToInventory(trapId: string, count: number = 1): void {
    this.inventory.set(trapId, (this.inventory.get(trapId) ?? 0) + count);
  }

  /** Get all placed traps */
  getTraps(): readonly TrapInstance[] {
    return this.traps;
  }

  /** Get a trap at a grid position */
  getTrapAt(coord: GridCoord): TrapInstance | null {
    const index = coord.col + coord.row * this.gridWidth;
    if (index < 0 || index >= this.trapGrid.length) return null;
    return this.trapGrid[index];
  }

  /** Get active effects */
  getActiveEffects(): readonly ActiveEffect[] {
    return this.activeEffects;
  }

  // ==================== PLACEMENT ====================

  /** Validate and place a trap from inventory */
  placeTrap(coord: GridCoord, trapId: string, facing: FacingDirection = 'north'): boolean {
    const def = this.getDefinition(trapId);
    if (!def) return false;

    // Check inventory
    if (!this.hasAvailable(trapId)) {
      this.eventEmitter.emit(EVENTS.TOAST, 'No traps of this type in inventory. Craft one first!');
      return false;
    }

    // Validate placement
    if (!this.canPlace(coord, def)) return false;

    // Consume from inventory
    const current = this.inventory.get(trapId) ?? 0;
    this.inventory.set(trapId, current - 1);

    // Create instance
    const instance: TrapInstance = {
      id: `trap-${nextTrapId++}`,
      definitionId: trapId,
      position: { col: coord.col, row: coord.row },
      facing,
      state: TrapState.READY,
      currentCharges: def.maxCharges,
      cooldownRemaining: 0,
      timedAccumulator: 0,
      totalDamageDealt: 0,
      triggerCount: 0,
      killCount: 0,
    };

    this.traps.push(instance);
    this.trapGrid[coord.col + coord.row * this.gridWidth] = instance;

    this.eventEmitter.emit(TRAP_EVENTS.TRAP_PLACED, instance);
    return true;
  }

  /** Check if a trap can be placed at a position */
  canPlace(coord: GridCoord, def: TrapDefinition): boolean {
    const tile = this.dungeonGrid.getTile(coord);
    if (!tile) return false;

    // Can't place on existing trap
    if (this.getTrapAt(coord) !== null) return false;

    // Can't place within 1 tile of dungeon heart
    const heart = this.dungeonGrid.getHeartPosition();
    if (manhattanDistance(coord, heart) <= 1) return false;

    return this.validatePlacementRules(coord, tile.state, def.category);
  }

  private validatePlacementRules(coord: GridCoord, tileState: TileState, category: TrapCategory): boolean {
    switch (category) {
      case 'floor':
      case 'deployable':
      case 'special':
        // Must be DUG, not a room
        return tileState === TileState.DUG;
      case 'wall':
        // Must be REINFORCED and adjacent to at least one DUG corridor
        if (tileState !== TileState.REINFORCED) return false;
        return this.hasAdjacentCorridor(coord);
    }
  }

  private hasAdjacentCorridor(coord: GridCoord): boolean {
    const neighbors = this.dungeonGrid.getNeighbors(coord);
    for (const n of neighbors) {
      const tile = this.dungeonGrid.getTile(n);
      if (tile && (tile.state === TileState.DUG || tile.state === TileState.ROOM || tile.state === TileState.DUNGEON_HEART)) {
        return true;
      }
    }
    return false;
  }

  // ==================== TRIGGER DETECTION ====================

  /** Main update loop — called each frame from GameScene */
  update(_time: number, delta: number): void {
    if (!this.heroRaidSystem || !this.creatureManager) return;

    const enemies = this.getActiveEnemies();

    for (const trap of this.traps) {
      if (trap.state === TrapState.DESTROYED) continue;

      // Process cooldown
      if (trap.state === TrapState.COOLDOWN) {
        trap.cooldownRemaining -= delta / 1000;
        if (trap.cooldownRemaining <= 0) {
          trap.cooldownRemaining = 0;
          const def = this.getDefinition(trap.definitionId);
          trap.state = (trap.currentCharges <= 0 && def && def.maxCharges !== -1) ? TrapState.DEPLETED : TrapState.READY;
        }
        continue;
      }

      if (trap.state !== TrapState.READY) continue;

      const def = this.getDefinition(trap.definitionId);
      if (!def) continue;

      this.checkTrigger(trap, def, enemies, delta);
    }

    // Process active effects
    this.processActiveEffects(delta);

    // Clean up destroyed traps
    this.cleanupDestroyedTraps();
  }

  private checkTrigger(trap: TrapInstance, def: TrapDefinition, enemies: HeroInstance[], delta: number): void {
    switch (def.triggerType) {
      case 'STEP':
        this.checkStepTrigger(trap, def, enemies);
        break;
      case 'PROXIMITY':
        this.checkProximityTrigger(trap, def, enemies);
        break;
      case 'TIMED':
        this.checkTimedTrigger(trap, def, enemies, delta);
        break;
      case 'MANUAL':
        // Manual traps triggered via triggerManual()
        break;
      case 'INTERACT':
        // Heroes pathfind to it — trigger on arrival
        this.checkStepTrigger(trap, def, enemies);
        break;
      case 'PASSIVE':
        // Handled via event subscription (onEnemyDied)
        break;
    }
  }

  private checkStepTrigger(trap: TrapInstance, def: TrapDefinition, enemies: HeroInstance[]): void {
    const targets = this.findTargetsAtPosition(trap.position, def, enemies);
    if (targets.length > 0) {
      this.triggerTrap(trap, def, targets);
    }
  }

  private checkProximityTrigger(trap: TrapInstance, def: TrapDefinition, enemies: HeroInstance[]): void {
    const targets = this.findTargetsInRange(trap.position, def.triggerRange, enemies);
    if (targets.length > 0) {
      this.triggerTrap(trap, def, targets);
    }
  }

  private checkTimedTrigger(trap: TrapInstance, def: TrapDefinition, enemies: HeroInstance[], delta: number): void {
    trap.timedAccumulator += delta / 1000;
    if (trap.timedAccumulator >= def.cooldown) {
      trap.timedAccumulator -= def.cooldown;
      // Timed traps trigger regardless of enemies, but only damage those present
      const targets = this.findTargetsAtPosition(trap.position, def, enemies);
      // Also check friendly fire targets
      const friendlyTargets = def.friendlyFire ? this.findFriendlyTargetsAtPosition(trap.position) : [];
      if (targets.length > 0 || friendlyTargets.length > 0) {
        this.triggerTrap(trap, def, targets);
        // Apply friendly fire damage
        for (const creature of friendlyTargets) {
          this.applyFriendlyFireDamage(trap, def, creature);
        }
      }
      // Even with no targets, mark as triggered briefly for visual
      trap.triggerCount++;
    }
  }

  /** Manually trigger a trap (for MANUAL trigger type, e.g. boulder) */
  triggerManual(trapId: string): boolean {
    const trap = this.traps.find((t) => t.id === trapId);
    if (!trap || trap.state !== TrapState.READY) return false;

    const def = this.getDefinition(trap.definitionId);
    if (!def) return false;

    if (def.triggerType === 'MANUAL') {
      const enemies = this.getActiveEnemies();
      // For boulder: find enemies in roll path
      if (def.id === 'boulder') {
        const targets = this.findTargetsInRollPath(trap, enemies);
        this.triggerTrap(trap, def, targets);
        // Boulder: also apply friendly fire along path
        if (def.friendlyFire) {
          const friendlies = this.findFriendliesInRollPath(trap);
          for (const creature of friendlies) {
            this.applyFriendlyFireDamage(trap, def, creature);
          }
        }
      } else {
        const targets = this.findTargetsAtPosition(trap.position, def, enemies);
        this.triggerTrap(trap, def, targets);
      }
      return true;
    }
    return false;
  }

  // ==================== DAMAGE & EFFECTS ====================

  private triggerTrap(trap: TrapInstance, def: TrapDefinition, targets: HeroInstance[]): void {
    trap.triggerCount++;
    let totalDamage = 0;

    // Apply damage and effects to targets
    const targetIds: string[] = [];
    const allTargets = def.aoeRadius > 0
      ? this.findTargetsInRange(trap.position, def.aoeRadius, this.getActiveEnemies())
      : targets;

    for (const target of allTargets) {
      if (def.damage > 0) {
        // Check for vulnerability debuff — increases damage taken
        const vulnEffect = this.activeEffects.find(
          (e) => e.effectType === 'vulnerability' && e.targetEntityId === target.id,
        );
        const finalDamage = vulnEffect
          ? Math.round(def.damage * (1 + vulnEffect.tickValue))
          : def.damage;
        this.heroRaidSystem.applyDamage(target.id, finalDamage);
        totalDamage += finalDamage;

        if (target.stats.health <= 0) {
          trap.killCount++;
        }
      }
      targetIds.push(target.id);

      // Apply effects
      for (const effect of def.effects) {
        this.applyEffect(trap, effect, target.id, def);
      }
    }

    trap.totalDamageDealt += totalDamage;

    // Decrement charges (unless unlimited = -1)
    if (def.maxCharges !== -1) {
      trap.currentCharges--;
    }

    // Set cooldown
    if (def.cooldown > 0 && def.triggerType !== 'TIMED') {
      trap.state = TrapState.COOLDOWN;
      trap.cooldownRemaining = def.cooldown;
    }

    // Check depletion
    if (def.maxCharges !== -1 && trap.currentCharges <= 0) {
      if (def.maxCharges === 1) {
        // Single-use → destroyed
        trap.state = TrapState.DESTROYED;
        this.eventEmitter.emit(TRAP_EVENTS.TRAP_DESTROYED, trap);
      } else {
        trap.state = TrapState.DEPLETED;
        this.eventEmitter.emit(TRAP_EVENTS.TRAP_DEPLETED, trap);
      }
    }

    // Emit trigger event
    this.eventEmitter.emit(TRAP_EVENTS.TRAP_TRIGGERED, {
      trapId: trap.id,
      trapType: trap.definitionId,
      position: trap.position,
      targets: targetIds,
      damage: totalDamage,
    });
  }

  private applyEffect(trap: TrapInstance, effect: TrapEffect, targetId: string, def: TrapDefinition): void {
    switch (effect.type) {
      case 'slow':
        if (effect.duration && effect.value !== undefined) {
          this.addActiveEffect(trap.id, 'slow', targetId, effect.duration, effect.value);
        }
        break;
      case 'dot':
        if (effect.duration && effect.damagePerSecond) {
          this.addActiveEffect(trap.id, 'dot', targetId, effect.duration, effect.damagePerSecond);
        }
        break;
      case 'freeze':
        if (effect.duration) {
          this.addActiveEffect(trap.id, 'freeze', targetId, effect.duration, 0);
        }
        break;
      case 'fear': {
        // Check immunity
        const hero = this.heroRaidSystem.getHeroById(targetId);
        if (hero && effect.immuneAboveLevel && hero.xp > effect.immuneAboveLevel * 100) {
          break; // Hero is immune
        }
        if (effect.duration) {
          this.addActiveEffect(trap.id, 'fear', targetId, effect.duration, effect.fleeTiles ?? 5);
        }
        break;
      }
      case 'teleport': {
        // Instant: move target to random deep DUG tile
        const walkable = this.dungeonGrid.findWalkableTiles();
        if (walkable.length > 0) {
          const target = walkable[Math.floor(Math.random() * walkable.length)];
          const hero = this.heroRaidSystem.getHeroById(targetId);
          if (hero) {
            hero.position = { ...target };
            hero.path = [];
            hero.pathIndex = 0;
            hero.moveProgress = 0;
          }
        }
        break;
      }
      case 'chain': {
        if (effect.chainCount && effect.chainRange) {
          const chainDamage = Math.floor(def.damage * (effect.chainDamageFalloff ?? 0.7));
          const primaryHero = this.heroRaidSystem.getHeroById(targetId);
          if (primaryHero) {
            const nearby = this.getActiveEnemies()
              .filter((h) => h.id !== targetId && manhattanDistance(h.position, primaryHero.position) <= effect.chainRange!)
              .slice(0, effect.chainCount);
            for (const h of nearby) {
              this.heroRaidSystem.applyDamage(h.id, chainDamage);
              if (h.stats.health <= 0) {
                trap.killCount++;
              }
              trap.totalDamageDealt += chainDamage;
            }
          }
        }
        break;
      }
      case 'alert':
        this.eventEmitter.emit(TRAP_EVENTS.TRAP_ALARM, trap.position, effect.alertRadius ?? 10);
        break;
      case 'attract':
        // Flag handled at hero AI level — heroes seek INTERACT traps
        break;
      case 'resourceGain':
        if (effect.resourceType && effect.amount) {
          const resType = effect.resourceType === 'MANA' ? ResourceType.MANA : ResourceType.GOLD;
          this.resourceManager.earn(resType, effect.amount, `trap:${trap.definitionId}`);
        }
        break;
      case 'spawn':
        // Handled in onEnemyDied for soul harvester
        break;
    }
  }

  private addActiveEffect(
    sourceTrapId: string,
    effectType: ActiveEffect['effectType'],
    targetId: string,
    duration: number,
    tickValue: number,
  ): void {
    if (this.activeEffects.length >= MAX_ACTIVE_EFFECTS) return;

    this.activeEffects.push({
      id: nextEffectId++,
      effectType,
      targetEntityId: targetId,
      remainingDuration: duration,
      tickValue,
      sourceTrapId,
    });
  }

  private processActiveEffects(delta: number): void {
    const dt = delta / 1000;
    const toRemove: number[] = [];

    for (let i = 0; i < this.activeEffects.length; i++) {
      const effect = this.activeEffects[i];
      effect.remainingDuration -= dt;

      if (effect.remainingDuration <= 0) {
        toRemove.push(i);
        continue;
      }

      // Apply per-frame effects
      switch (effect.effectType) {
        case 'dot': {
          const hero = this.heroRaidSystem.getHeroById(effect.targetEntityId);
          if (hero) {
            const dmg = effect.tickValue * dt;
            this.heroRaidSystem.applyDamage(hero.id, Math.ceil(dmg));
          }
          break;
        }
        case 'slow': {
          // Slow is applied as a modifier — checked by movement system
          // We just maintain the effect; the hero's speed is checked against active effects
          break;
        }
        case 'freeze': {
          // Freeze: hero doesn't move — checked by HeroRaidSystem
          break;
        }
        case 'fear': {
          // Fear: hero moves backward — handled by checking effect
          break;
        }
      }
    }

    // Remove expired in reverse order
    for (let i = toRemove.length - 1; i >= 0; i--) {
      this.activeEffects.splice(toRemove[i], 1);
    }
  }

  /** Check if a hero has an active effect of a given type */
  hasEffect(heroId: string, effectType: ActiveEffect['effectType']): boolean {
    return this.activeEffects.some((e) => e.targetEntityId === heroId && e.effectType === effectType);
  }

  /** Get the slow multiplier for a hero (1.0 = no slow) */
  getSlowMultiplier(heroId: string): number {
    let maxSlow = 0;
    for (const effect of this.activeEffects) {
      if (effect.targetEntityId === heroId && effect.effectType === 'slow') {
        maxSlow = Math.max(maxSlow, effect.tickValue);
      }
    }
    return 1 - maxSlow;
  }

  // ==================== FRIENDLY FIRE ====================

  private applyFriendlyFireDamage(trap: TrapInstance, def: TrapDefinition, creature: CreatureInstance): void {
    this.creatureManager.applyDamage(creature.id, def.damage);
    trap.totalDamageDealt += def.damage;
  }

  private findFriendlyTargetsAtPosition(pos: GridCoord): CreatureInstance[] {
    const creatures = this.creatureManager.getCreatures();
    return creatures.filter(
      (c) => c.position.col === pos.col && c.position.row === pos.row,
    ) as CreatureInstance[];
  }

  // ==================== RECHARGING ====================

  /** Recharge a depleted trap */
  rechargeTrap(trapId: string): boolean {
    const trap = this.traps.find((t) => t.id === trapId);
    if (!trap || trap.state !== TrapState.DEPLETED) return false;

    const def = this.getDefinition(trap.definitionId);
    if (!def || def.rechargeCost <= 0) return false;

    if (!this.resourceManager.canAfford(ResourceType.GOLD, def.rechargeCost)) {
      this.eventEmitter.emit(EVENTS.TOAST, 'Not enough gold to recharge');
      return false;
    }

    this.resourceManager.spend(ResourceType.GOLD, def.rechargeCost, `recharge:${def.id}`);
    trap.currentCharges = def.maxCharges;
    trap.state = TrapState.READY;
    this.eventEmitter.emit(TRAP_EVENTS.TRAP_RECHARGED, trap);
    return true;
  }

  /** Remove a trap from the grid */
  removeTrap(trapId: string): boolean {
    const idx = this.traps.findIndex((t) => t.id === trapId);
    if (idx === -1) return false;

    const trap = this.traps[idx];
    const gridIdx = trap.position.col + trap.position.row * this.gridWidth;
    this.trapGrid[gridIdx] = null;
    this.traps.splice(idx, 1);

    // Remove active effects from this trap
    this.activeEffects = this.activeEffects.filter((e) => e.sourceTrapId !== trapId);

    return true;
  }

  // ==================== HELPERS ====================

  private getActiveEnemies(): HeroInstance[] {
    if (!this.heroRaidSystem) return [];
    return this.heroRaidSystem.getHeroes().filter(
      (h) => h.state !== 'DEAD',
    ) as HeroInstance[];
  }

  private findTargetsAtPosition(pos: GridCoord, _def: TrapDefinition, enemies: HeroInstance[]): HeroInstance[] {
    return enemies.filter((h) => h.position.col === pos.col && h.position.row === pos.row);
  }

  private findTargetsInRange(pos: GridCoord, range: number, enemies: HeroInstance[]): HeroInstance[] {
    return enemies.filter((h) => manhattanDistance(h.position, pos) <= range);
  }

  private findTargetsInRollPath(trap: TrapInstance, enemies: HeroInstance[]): HeroInstance[] {
    const targets: HeroInstance[] = [];
    const dir = this.getFacingDelta(trap.facing);
    let pos = { col: trap.position.col, row: trap.position.row };

    // Roll up to 50 tiles until hitting a wall
    for (let i = 0; i < 50; i++) {
      pos = { col: pos.col + dir.col, row: pos.row + dir.row };
      const tile = this.dungeonGrid.getTile(pos);
      if (!tile || tile.state === TileState.EARTH || tile.state === TileState.REINFORCED) break;

      for (const enemy of enemies) {
        if (enemy.position.col === pos.col && enemy.position.row === pos.row) {
          targets.push(enemy);
        }
      }
    }
    return targets;
  }

  private findFriendliesInRollPath(trap: TrapInstance): CreatureInstance[] {
    const targets: CreatureInstance[] = [];
    const dir = this.getFacingDelta(trap.facing);
    let pos = { col: trap.position.col, row: trap.position.row };
    const creatures = this.creatureManager.getCreatures();

    for (let i = 0; i < 50; i++) {
      pos = { col: pos.col + dir.col, row: pos.row + dir.row };
      const tile = this.dungeonGrid.getTile(pos);
      if (!tile || tile.state === TileState.EARTH || tile.state === TileState.REINFORCED) break;

      for (const creature of creatures) {
        if (creature.position.col === pos.col && creature.position.row === pos.row) {
          targets.push(creature as CreatureInstance);
        }
      }
    }
    return targets;
  }

  private getFacingDelta(facing: FacingDirection): GridCoord {
    switch (facing) {
      case 'north': return { col: 0, row: -1 };
      case 'south': return { col: 0, row: 1 };
      case 'east': return { col: 1, row: 0 };
      case 'west': return { col: -1, row: 0 };
    }
  }

  /** Handle enemy death for PASSIVE trap triggers (soul harvester) */
  private recentKillTimestamps: { position: GridCoord; time: number }[] = [];

  private onEnemyDied(position: GridCoord): void {
    const now = Date.now();
    this.recentKillTimestamps.push({ position, time: now });

    // Clean old entries (>10s old)
    this.recentKillTimestamps = this.recentKillTimestamps.filter((k) => now - k.time < 10000);

    // Check passive traps in range
    for (const trap of this.traps) {
      if (trap.state !== TrapState.READY) continue;
      const def = this.getDefinition(trap.definitionId);
      if (!def || def.triggerType !== 'PASSIVE') continue;

      if (manhattanDistance(trap.position, position) <= def.triggerRange) {
        trap.triggerCount++;

        // Apply effects
        for (const effect of def.effects) {
          if (effect.type === 'resourceGain' && effect.resourceType && effect.amount) {
            const resType = effect.resourceType === 'MANA' ? ResourceType.MANA : ResourceType.GOLD;
            this.resourceManager.earn(resType, effect.amount, `trap:${def.id}`);
          }

          if (effect.type === 'spawn' && effect.spawnThreshold && effect.spawnWindow) {
            // Count recent kills near this trap
            const windowMs = effect.spawnWindow * 1000;
            const nearbyKills = this.recentKillTimestamps.filter(
              (k) => now - k.time < windowMs && manhattanDistance(k.position, trap.position) <= def.triggerRange,
            );
            if (nearbyKills.length >= effect.spawnThreshold) {
              // Spawn ghost creature (use IMP as placeholder)
              const walkable = this.dungeonGrid.findWalkableTiles();
              const nearbyWalkable = walkable.filter(
                (t) => manhattanDistance(t, trap.position) <= 3,
              );
              if (nearbyWalkable.length > 0) {
                const spawnPos = nearbyWalkable[Math.floor(Math.random() * nearbyWalkable.length)];
                this.creatureManager.spawnCreature(CreatureType.GHOST, spawnPos);
                this.eventEmitter.emit(EVENTS.TOAST, 'Soul Harvester: Ghost creature spawned!');
              }
              // Clear kill timestamps to prevent re-triggering
              this.recentKillTimestamps = this.recentKillTimestamps.filter(
                (k) => manhattanDistance(k.position, trap.position) > def.triggerRange,
              );
            }
          }
        }

        this.eventEmitter.emit(TRAP_EVENTS.TRAP_TRIGGERED, {
          trapId: trap.id,
          trapType: trap.definitionId,
          position: trap.position,
          targets: [],
          damage: 0,
        });
      }
    }
  }

  // ==================== COMBO BONUS APPLICATION ====================

  private handleComboBonus(event: ComboTriggeredEvent): void {
    const { bonusEffects, triggerEvent } = event;

    for (const bonus of bonusEffects) {
      switch (bonus.type) {
        case 'damageMultiplier': {
          // Apply bonus damage to the trigger targets retroactively
          const mult = bonus.value ?? 1;
          if (mult > 1 && triggerEvent.damage > 0) {
            const bonusDamage = Math.round(triggerEvent.damage * (mult - 1));
            for (const targetId of triggerEvent.targets) {
              this.heroRaidSystem.applyDamage(targetId, bonusDamage);
            }
          }
          break;
        }

        case 'durationExtend': {
          // Extend active effects from the triggering trap on its targets
          const extraDuration = bonus.value ?? 0;
          for (const targetId of triggerEvent.targets) {
            for (const effect of this.activeEffects) {
              if (effect.targetEntityId === targetId && effect.sourceTrapId === triggerEvent.trapId) {
                effect.remainingDuration += extraDuration;
              }
            }
          }
          break;
        }

        case 'vulnerabilityDebuff': {
          // Apply vulnerability effect to targets — increases damage taken
          const value = bonus.value ?? 0.25;
          const duration = bonus.duration ?? 8;
          for (const targetId of triggerEvent.targets) {
            this.addActiveEffect(triggerEvent.trapId, 'vulnerability', targetId, duration, value);
          }
          break;
        }

        case 'creatureBuff': {
          // Emit creature:buff event for CreatureManager to handle
          this.eventEmitter.emit('creature:buff', {
            position: triggerEvent.position,
            damageMultiplier: bonus.damageMultiplier ?? 1,
            speedMultiplier: bonus.speedMultiplier ?? 1,
            duration: bonus.duration ?? 10,
          });
          break;
        }

        case 'rechargeAll': {
          // Recharge all traps that triggered on the same target recently
          const rechargeAmount = bonus.value ?? 1;
          for (const trap of this.traps) {
            if (trap.state === TrapState.DEPLETED || trap.state === TrapState.COOLDOWN) {
              const def = this.getDefinition(trap.definitionId);
              if (def && def.maxCharges !== -1) {
                trap.currentCharges = Math.min(
                  trap.currentCharges + rechargeAmount,
                  def.maxCharges,
                );
                if (trap.state === TrapState.DEPLETED && trap.currentCharges > 0) {
                  trap.state = TrapState.READY;
                  trap.cooldownRemaining = 0;
                }
              }
            }
          }
          break;
        }

        case 'resourceMultiplier': {
          // Apply bonus resource earn for soul harvester
          const mult = bonus.value ?? 1;
          if (mult > 1) {
            // Find the soul harvester trap and its recent resource gains
            const trap = this.traps.find((t) => t.id === triggerEvent.trapId);
            if (trap) {
              const def = this.getDefinition(trap.definitionId);
              if (def) {
                for (const effect of def.effects) {
                  if (effect.type === 'resourceGain' && effect.amount && effect.resourceType) {
                    const resType = effect.resourceType === 'MANA' ? ResourceType.MANA : ResourceType.GOLD;
                    const bonusAmount = Math.round(effect.amount * (mult - 1));
                    this.resourceManager.earn(resType, bonusAmount, `combo:${event.comboId}`);
                  }
                }
              }
            }
          }
          break;
        }

        case 'guaranteedSpawn': {
          // Spawn a ghost at the trap position
          if (this.creatureManager) {
            const walkable = this.dungeonGrid.findWalkableTiles();
            const nearby = walkable.filter(
              (t) => manhattanDistance(t, triggerEvent.position) <= 3,
            );
            if (nearby.length > 0) {
              const spawnPos = nearby[Math.floor(Math.random() * nearby.length)];
              this.creatureManager.spawnCreature(CreatureType.GHOST, spawnPos);
              this.eventEmitter.emit(EVENTS.TOAST, 'Combo: Ghost spawned!');
            }
          }
          break;
        }

        case 'immediateErupt': {
          // Find nearby lava_vent traps and reset their timedAccumulator to trigger
          for (const trap of this.traps) {
            if (trap.definitionId === 'lava_vent' && trap.state === TrapState.READY) {
              const def = this.getDefinition(trap.definitionId);
              if (def) {
                // Reset accumulator to trigger on next update
                trap.timedAccumulator = def.cooldown;
              }
            }
          }
          break;
        }

        // boulderPierce and aoeMultiplier: architectural changes deferred
        default:
          break;
      }
    }
  }

  // ==================== SAVE/LOAD ====================

  /** Load trap state from save data */
  loadState(data: {
    placedTraps: {
      id: string;
      definitionId: string;
      position: { col: number; row: number };
      facing: string;
      state: string;
      currentCharges: number;
      cooldownRemaining: number;
      totalDamageDealt: number;
      triggerCount: number;
      killCount: number;
    }[];
    inventory: Record<string, number>;
  }): void {
    // Clear existing state
    this.traps = [];
    this.trapGrid.fill(null);
    this.activeEffects = [];
    this.inventory = new Map(Object.entries(data.inventory));

    // Restore placed traps
    for (const saved of data.placedTraps) {
      const instance: TrapInstance = {
        id: saved.id,
        definitionId: saved.definitionId,
        position: { col: saved.position.col, row: saved.position.row },
        facing: saved.facing as FacingDirection,
        state: saved.state as TrapState,
        currentCharges: saved.currentCharges,
        cooldownRemaining: saved.cooldownRemaining,
        timedAccumulator: 0,
        totalDamageDealt: saved.totalDamageDealt,
        triggerCount: saved.triggerCount,
        killCount: saved.killCount,
      };
      this.traps.push(instance);
      const idx = instance.position.col + instance.position.row * this.gridWidth;
      if (idx >= 0 && idx < this.trapGrid.length) {
        this.trapGrid[idx] = instance;
      }
    }
  }

  private cleanupDestroyedTraps(): void {
    const toRemove: string[] = [];
    for (const trap of this.traps) {
      if (trap.state === TrapState.DESTROYED) {
        toRemove.push(trap.id);
      }
    }
    for (const id of toRemove) {
      this.removeTrap(id);
    }
  }
}
