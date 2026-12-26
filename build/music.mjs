// Музыка и плейлист.
import { mkId, stats } from "./common.mjs";
import { MODULE_ID, TITLE } from "./target.mjs";

// Музыка: по два восьмиминутных отрывка Opus на настроение, лежат в files/music готовыми.
export const MUSIC = [
  ["01-calm", "Спокойная"],
  ["02-active", "Активная"],
  ["03-tense", "Напряжённая"],
  ["04-battle", "Боёвка"],
  ["05-boss", "Боссфайт"]
].flatMap(([key, name]) =>
  [1, 2].map(n => ({ out: `${key}-${n}.ogg`, name: `${name} ${n}` }))
);

export function buildPlaylists() {
  const sounds = MUSIC.map((p, i) => ({
    _id: mkId(`sound:${p.out}`),
    name: p.name,
    description: "",
    path: `modules/${MODULE_ID}/assets/music/${p.out}`,
    channel: "music",
    playing: false,
    pausedTime: null,
    repeat: true,
    volume: 0.5,
    fade: 1000,
    sort: (i + 1) * 100000,
    flags: {}
  }));
  return [
    {
      _id: mkId("playlist:main"),
      name: TITLE,
      description: "Музыка для ваншота.",
      mode: 0,
      channel: "music",
      sorting: "a",
      fade: 1000,
      folder: null,
      sort: 100000,
      seed: null,
      playing: false,
      sounds,
      ownership: { default: 0 },
      flags: {},
      _stats: stats()
    }
  ];
}
