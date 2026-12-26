// Штампы на досье заговорщиков: чистая логика без обращения к Foundry (проверяется в Node).
// slots: [{x, y}] — центры слотов под портреты. Токены: {id, x, y, width, height} в пикселях сцены (width/height в клетках).

export const SEAL_OFFSET = 85; // сдвиг центра штампа от центра слота вправо и вниз, px
export const SEAL_SIZE = 1; // клеток
export const HERO_SIZE = 2.2; // клеток: токен героя заполняет рамку слота 220 px при сетке 100

/** Индекс слота, в который попал центр токена, или -1. half — половина стороны слота. */
export function slotIndexOf(token, slots, grid, half = 110) {
  const cx = token.x + (token.width * grid) / 2;
  const cy = token.y + (token.height * grid) / 2;
  return slots.findIndex(
    s => Math.abs(cx - s.x) <= half && Math.abs(cy - s.y) <= half
  );
}

/**
 * Что нужно сделать, чтобы печати соответствовали героям.
 * heroes: токены героев (без печатей); seals: [{id, heroId, x, y}] — существующие печати.
 * Возвращает {create: [{heroId, x, y}], move: [{id, x, y}], remove: [id], release: [heroId] (герои, сошедшие со слота: их можно разблокировать), align: [{id, x, y}]}; align: токены героев, которые нужно выровнять по слоту (позиция, размер, поворот 0).
 */
export function planSeals(heroes, seals, slots, grid) {
  const want = new Map();
  const sealPos = s => ({
    x: Math.round(s.x + SEAL_OFFSET - (SEAL_SIZE * grid) / 2),
    y: Math.round(s.y + SEAL_OFFSET - (SEAL_SIZE * grid) / 2)
  });
  // одно досье — один герой: тот, чей штамп уже стоит на этом месте, имеет приоритет
  const onSlot = heroes
    .map(h => ({ h, i: slotIndexOf(h, slots, grid) }))
    .filter(e => e.i >= 0);
  const holds = ({ h, i }) =>
    seals.some(
      q =>
        q.heroId === h.id &&
        q.x === sealPos(slots[i]).x &&
        q.y === sealPos(slots[i]).y
    );
  const taken = new Set();
  for (const { h, i } of [
    ...onSlot.filter(holds),
    ...onSlot.filter(e => !holds(e))
  ]) {
    if (taken.has(i)) continue;
    taken.add(i);
    const s = slots[i];
    const { x, y } = sealPos(s);
    want.set(h.id, {
      hero: h,
      heroId: h.id,
      x,
      y,
      hx: Math.round(s.x - (HERO_SIZE * grid) / 2),
      hy: Math.round(s.y - (HERO_SIZE * grid) / 2),
      sx: s.x,
      sy: s.y
    });
  }
  const create = [],
    move = [],
    remove = [],
    align = [],
    release = [],
    have = new Set();
  for (const seal of seals) {
    const w = want.get(seal.heroId);
    if (!w || have.has(seal.heroId)) {
      remove.push(seal.id);
      if (!w) release.push(seal.heroId);
    } else {
      have.add(seal.heroId);
      if (seal.x !== w.x || seal.y !== w.y)
        move.push({ id: seal.id, x: w.x, y: w.y });
    }
  }
  for (const w of want.values()) {
    const fresh = !have.has(w.heroId);
    if (fresh) create.push(w);
    const h = w.hero;
    // выравниваем только героя, который только что встал на слот: дальше его можно двигать (после разблокировки)
    if (
      fresh &&
      (h.x !== w.hx ||
        h.y !== w.hy ||
        h.width !== HERO_SIZE ||
        h.height !== HERO_SIZE ||
        (h.rotation ?? 0) !== 0)
    )
      align.push({ id: h.id, x: w.hx, y: w.hy });
  }
  return { create, move, remove, align, release };
}
