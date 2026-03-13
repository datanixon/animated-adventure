/** Centralized asset key constants — all asset references go through here */

export const TILESET_KEYS = {
  DUNGEON: 'tileset-dungeon',
} as const;

export const SPRITE_KEYS = {
  IMP: 'sprite-imp',
  GOBLIN: 'sprite-goblin',
  TROLL: 'sprite-troll',
  WARLOCK: 'sprite-warlock',
  DARK_ELF: 'sprite-dark-elf',
  KNIGHT: 'sprite-knight',
  WIZARD: 'sprite-wizard',
  THIEF: 'sprite-thief',
  PEASANT: 'sprite-peasant',
  LORD: 'sprite-lord',
} as const;

export const UI_KEYS = {
  BUTTON_DIG: 'ui-button-dig',
  BUTTON_BUILD: 'ui-button-build',
  PANEL_BG: 'ui-panel-bg',
} as const;

export const AUDIO_KEYS = {
  DIG: 'audio-dig',
  BUILD: 'audio-build',
  COMBAT: 'audio-combat',
  MUSIC_MENU: 'audio-music-menu',
  MUSIC_GAME: 'audio-music-game',
} as const;
