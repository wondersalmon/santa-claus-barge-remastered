// Свободные места в комнате с учётом размера токена и стен.

// Только проверенные клетки комнаты. Учитываем полный размер и занятость.
export function validSpot(pos, w, h, spots, taken, g) {
  if (
    !pos ||
    taken.some(
      q =>
        pos.x < q.x + q.w &&
        q.x < pos.x + w &&
        pos.y < q.y + q.h &&
        q.y < pos.y + h
    )
  )
    return false;
  for (let y = 0; y < h; y += g)
    for (let x = 0; x < w; x += g) {
      if (!spots.some(p => p.x === pos.x + x && p.y === pos.y + y))
        return false;
    }
  return true;
}
// Отрезок стены проходит внутри площадки. Касание края не считается.
function crossesWall({ x, y }, w, h, [x1, y1, x2, y2]) {
  let from = 0,
    to = 1;
  for (const [d, q] of [
    [x1 - x2, x1 - x - 0.01],
    [x2 - x1, x + w - x1 - 0.01],
    [y1 - y2, y1 - y - 0.01],
    [y2 - y1, y + h - y1 - 0.01]
  ]) {
    if (!d && q < 0) return false;
    if (d < 0) from = Math.max(from, q / d);
    if (d > 0) to = Math.min(to, q / d);
  }
  return from < to;
}
// Место для токена: сначала желаемое, затем остальные клетки. Площадку поперёк стены берём, только если других нет.
export function pickSpot(spots, w, h, taken, g, walls = [], wanted = null) {
  const solid = Array.from(walls)
    .filter(q => q.c && q.move !== 0 && !(q.door && q.ds === 1))
    .map(q => q.c);
  const free = [wanted, ...spots].filter(p =>
    validSpot(p, w, h, spots, taken, g)
  );
  if (!free.length) return null;
  const clear = free.find(p => !solid.some(c => crossesWall(p, w, h, c)));
  return { x: (clear ?? free[0]).x, y: (clear ?? free[0]).y, crossed: !clear };
}
