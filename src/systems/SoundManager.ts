import { EVENTS } from '../types';
import { TRAP_EVENTS } from '../types/traps';

/** Mapping from game events to sound effect keys */
const EVENT_SOUND_MAP: Record<string, string> = {
  [EVENTS.TILE_DUG]: 'sfx_dig',
  [EVENTS.ROOM_PLACED]: 'sfx_build',
  [EVENTS.CREATURE_SPAWNED]: 'sfx_spawn',
  [EVENTS.COMBAT_HIT]: 'sfx_hit',
  [EVENTS.RAID_WARNING]: 'sfx_alarm',
  [EVENTS.RAID_STARTED]: 'sfx_raid',
  [EVENTS.CREATURE_DIED]: 'sfx_death',
  [EVENTS.RAID_DEFEATED]: 'sfx_victory',
  [EVENTS.GAME_LOST]: 'sfx_defeat',
  [TRAP_EVENTS.TRAP_TRIGGERED]: 'sfx_trap_trigger',
  [TRAP_EVENTS.TRAP_CRAFTED]: 'sfx_trap_crafted',
  [TRAP_EVENTS.TRAP_PLACED]: 'sfx_trap_placed',
  [TRAP_EVENTS.TRAP_DESTROYED]: 'sfx_trap_destroyed',
  [TRAP_EVENTS.TRAP_ALARM]: 'sfx_alarm',
  [TRAP_EVENTS.COMBO_TRIGGERED]: 'sfx_combo',
};

/**
 * SoundManager — wraps Phaser's sound system with event-driven audio.
 * Gracefully handles missing audio files by logging debug messages.
 * Drop .mp3/.ogg files into public/assets/audio/ and load them in BootScene
 * to hear them immediately — no SoundManager code changes needed.
 */
export class SoundManager {
  private scene: Phaser.Scene;
  private muted: boolean;
  private volume: number;
  private currentMusic: Phaser.Sound.BaseSound | null;

  constructor(scene: Phaser.Scene, eventEmitter: Phaser.Events.EventEmitter) {
    this.scene = scene;
    this.muted = false;
    this.volume = 1.0;
    this.currentMusic = null;

    // Subscribe to game events and play mapped sounds
    for (const [eventName, soundKey] of Object.entries(EVENT_SOUND_MAP)) {
      eventEmitter.on(eventName, () => {
        this.playEffect(soundKey);
      });
    }
  }

  /** Play a sound effect by key. No-op if key not loaded. */
  playEffect(key: string): void {
    if (this.muted) return;

    if (!this.scene.cache.audio.exists(key)) {
      // Audio not loaded — silent no-op (expected during development)
      return;
    }

    this.scene.sound.play(key, { volume: this.volume });
  }

  /** Play background music by key. Stops any currently playing music. */
  playMusic(key: string): void {
    this.stopMusic();

    if (!this.scene.cache.audio.exists(key)) {
      return;
    }

    this.currentMusic = this.scene.sound.add(key, {
      volume: this.volume * 0.5,
      loop: true,
    });
    if (!this.muted) {
      this.currentMusic.play();
    }
  }

  /** Stop currently playing music */
  stopMusic(): void {
    if (this.currentMusic) {
      this.currentMusic.stop();
      this.currentMusic.destroy();
      this.currentMusic = null;
    }
  }

  /** Set master volume (0-1) */
  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
  }

  /** Get current volume */
  getVolume(): number {
    return this.volume;
  }

  /** Mute all audio */
  mute(): void {
    this.muted = true;
    this.scene.sound.mute = true;
  }

  /** Unmute all audio */
  unmute(): void {
    this.muted = false;
    this.scene.sound.mute = false;
  }

  /** Toggle mute state */
  toggleMute(): void {
    if (this.muted) {
      this.unmute();
    } else {
      this.mute();
    }
  }

  /** Check if audio is muted */
  isMuted(): boolean {
    return this.muted;
  }
}
