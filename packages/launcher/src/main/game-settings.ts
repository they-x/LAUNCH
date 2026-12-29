import { PackSettingsSchema, type PackSetting } from '@packpanel/protocol/pack-settings';

/** The game's own file, the same for every pack. */
export const GAME_OPTIONS = 'options.txt';
/** Where packs keep the settings they start with, for the mods that copy them on the first launch. */
export const STARTING_OPTIONS = ['config/defaultoptions/options.txt', 'configureddefaults/options.txt', 'config/yosbr/options.txt'];

const both = (en: string, fr: string) => ({ en, fr });
const read = (key: string) => ({ file: GAME_OPTIONS, key });
const SWITCH = [{ value: 'false', title: both('Off', 'Non') }, { value: 'true', title: both('On', 'Oui') }];
const range = (id: string, title: object, key: string, preset: string, min: number, max: number, step: number, more = {}) => ({ id, title, type: 'range', default: preset, min, max, step, read: read(key), ...more });
const choice = (id: string, title: object, key: string, preset: string, choices: object[], more = {}) => ({ id, title, type: 'choice', default: preset, choices, read: read(key), ...more });
const KEYS: Array<[string, string, string, string]> = [
  ['forward', 'w', 'Walk forward', 'Avancer'], ['left', 'a', 'Walk left', 'Aller à gauche'], ['back', 's', 'Walk back', 'Reculer'], ['right', 'd', 'Walk right', 'Aller à droite'],
  ['jump', 'space', 'Jump', 'Sauter'], ['sneak', 'left.shift', 'Sneak', 'S’accroupir'], ['sprint', 'left.control', 'Sprint', 'Courir'], ['inventory', 'e', 'Inventory', 'Inventaire'],
  ['drop', 'q', 'Drop an item', 'Jeter un objet'], ['swapOffhand', 'f', 'Swap hands', 'Changer de main'], ['chat', 't', 'Chat', 'Discuter']
];
const LANGUAGES = [['en_us', 'English'], ['fr_fr', 'Français'], ['de_de', 'Deutsch'], ['es_es', 'Español'], ['it_it', 'Italiano'], ['nl_nl', 'Nederlands'], ['pl_pl', 'Polski'], ['pt_br', 'Português (Brasil)'],
  ['ru_ru', 'Русский'], ['tr_tr', 'Türkçe'], ['uk_ua', 'Українська'], ['ja_jp', '日本語'], ['ko_kr', '한국어'], ['zh_cn', '简体中文']];

/** Minecraft's own settings, offered for a pack that describes none. Defaults are those of the game. */
export const GAME_SETTINGS = PackSettingsSchema.parse({
  protocol: 1,
  sections: [
    { id: 'graphics', title: both('Graphics', 'Graphismes'), settings: [
      choice('graphics', both('Quality', 'Qualité'), 'graphicsMode', '1', [{ value: '0', title: both('Fast', 'Rapide') }, { value: '1', title: both('Fancy', 'Détaillé') }, { value: '2', title: both('Fabulous', 'Fabuleux') }]),
      range('view', both('View distance', 'Distance d’affichage'), 'renderDistance', '12', 2, 32, 1, { text: both('In chunks of 16 blocks. Lower it if the game is slow.', 'En tronçons de 16 blocs. Baisse-la si le jeu rame.') }),
      range('fps', both('Frame rate limit', 'Limite d’images'), 'maxFps', '120', 10, 260, 10, { text: both('A limit keeps a laptop cooler and saves its battery.', 'Une limite chauffe moins un portable et ménage sa batterie.'), labels: { 260: both('No limit', 'Sans limite') } }),
      choice('vsync', both('Vertical sync', 'Synchronisation verticale'), 'enableVsync', 'true', SWITCH, { text: both('Removes torn images, adds a little delay.', 'Évite les images coupées, ajoute un léger retard.') }),
      choice('fullscreen', both('Full screen', 'Plein écran'), 'fullscreen', 'false', SWITCH)
    ] },
    { id: 'sound', title: both('Sound', 'Son'), settings: [
      range('volume', both('Overall volume', 'Volume général'), 'soundCategory_master', '1.0', 0, 1, 0.05, { unit: '%' }),
      range('music', both('Music', 'Musique'), 'soundCategory_music', '1.0', 0, 1, 0.05, { unit: '%' })
    ] },
    { id: 'interface', title: both('Interface', 'Interface'), settings: [
      choice('language', both('Game language', 'Langue du jeu'), 'lang', 'en_us', LANGUAGES.map(([value, title]) => ({ value, title }))),
      choice('scale', both('Interface size', 'Taille de l’interface'), 'guiScale', '0', [{ value: '0', title: 'Auto' }, ...['1', '2', '3', '4'].map(value => ({ value, title: value }))])
    ] },
    { id: 'keys', title: both('Main keys', 'Touches principales'), settings: KEYS.map(([name, key, en, fr]) => ({ id: `key.${name}`, title: both(en, fr), type: 'key', default: `key.keyboard.${key}`, read: read(`key_key.${name}`) })) }
  ]
});

/** Whether this version of the game writes this setting the way the launcher does. Old versions number their keys, for example. */
export function understood(one: PackSetting, value: string | undefined) {
  if (value === undefined) return false;
  if (one.type === 'key') return /^key\.(keyboard|mouse)\./.test(value);
  if (one.type === 'range') return /^-?\d+(\.\d+)?$/.test(value) && Number(value) >= one.min && Number(value) <= one.max;
  return one.type === 'choice' && (one.read.key === 'lang' ? /^[a-z]{2,3}_[a-z]{2,4}$/.test(value) : one.choices.some(choice => choice.value === value));
}
