// Фигуры зон: размеры, цена, расстояние, цели и действующие круги антимагии.
import { MODULE_ID } from "../shared.mjs";
import { center, zone } from "./common.mjs";

// Действующие круги каждой сцены. Список сбрасывается, когда её области меняются.
const circles = new WeakMap();
export function activeCircles(scene) {
  let result = circles.get(scene);
  if (!result) {
    result = Array.from(scene.regions).filter(r => zone(r)?.active);
    circles.set(scene, result);
  }
  return result;
}
export const forgetCircles = scene => circles.delete(scene);
export const distance = (t, p) => {
  const c = center(t),
    g = t.parent.grid;
  return (
    (Math.hypot(
      Math.max(0, Math.abs(p.x - c.x) - (t.width * g.size) / 2),
      Math.max(0, Math.abs(p.y - c.y) - (t.height * g.size) / 2)
    ) *
      g.distance) /
    g.size
  );
};
export function targets(regions, id) {
  return [
    ...new Map(
      regions.flatMap(r =>
        Array.from(r.tokens)
          .filter(
            t => t.actor && t.id !== id && !t.getFlag(MODULE_ID, "absorbed")
          )
          .map(t => [t.id, t])
      )
    ).values()
  ];
}
export function shapeData(shape, size, unit) {
  const base = { x: 0, y: 0, gridBased: true };
  const d = size * unit;
  switch (shape) {
    case "line":
      return { ...base, type: "line", length: d, width: 5 * unit };
    case "cone":
      return {
        ...base,
        type: "cone",
        radius: d,
        angle: 53.13,
        curvature: "flat"
      };
    case "circle":
      return { ...base, type: "circle", radius: d };
    case "square":
      return { ...base, type: "rectangle", width: d, height: d };
  }
  throw Error("Неизвестная форма");
}
export function cost(shape) {
  return shape === "line" ? 1 : 2;
}
