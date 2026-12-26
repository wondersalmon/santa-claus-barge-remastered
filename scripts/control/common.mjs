// Общие данные окна ведущего, поиск комнат и ссылки на журнал.
import { unfinishedBattles } from "../battle.mjs";
import { MODULE_ID, battleFlag } from "../shared.mjs";

export const ROOMS = 54;
export const api = () => game.modules.get(MODULE_ID)?.api ?? {};

/** Поиск по номеру (точное совпадение, затем по началу) и по части названия, без учёта регистра и «ё». */
export function matchRooms(list, text) {
  const norm = s =>
    String(s ?? "")
      .toLowerCase()
      .replaceAll("ё", "е")
      .trim();
  const q = norm(text).replace(/^(№|#)\s*/, "");
  if (!q) return list;
  const byName = r => norm(r.name).includes(q);
  if (/^\d+$/.test(q)) {
    const n = Number(q);
    const exact = list.filter(r => r.room === n);
    const prefix = list.filter(
      r => r.room !== n && String(r.room).startsWith(q)
    );
    return [
      ...exact,
      ...prefix,
      ...list.filter(r => !String(r.room).startsWith(q) && byName(r))
    ];
  }
  return list.filter(byName);
}

// Заметки нижней палубы с текстом «1»…«54» ведут на страницы журнала комнат.
export function journalLinks(ids) {
  const links = new Map();
  for (const note of game.scenes.get(ids.sceneLower)?.notes ?? []) {
    const text = String(note.text ?? "").trim();
    if (!/^\d{1,2}$/.test(text)) continue;
    const room = Number(text);
    if (room >= 1 && room <= ROOMS && note.entryId && !links.has(room))
      links.set(room, { entryId: note.entryId, pageId: note.pageId ?? null });
  }
  return links;
}

export function context(ids) {
  const scene = canvas?.scene ?? null;
  const gm = game.users.activeGM ?? null;
  const rooms = game.scenes
    .filter(s => battleFlag(s))
    .map(s => ({ scene: s, room: Number(battleFlag(s).room), name: s.name }))
    .sort((a, b) => a.room - b.room);
  const selected = canvas?.tokens?.controlled?.map(o => o.document) ?? [];
  return {
    ids,
    scene,
    gm,
    rooms,
    selected,
    isActive: !!gm?.isSelf,
    imported: !!game.scenes.get(ids.sceneLower),
    landing: game.scenes.get(ids.sceneLanding) ?? null,
    links: journalLinks(ids),
    unfinished: unfinishedBattles()
  };
}
