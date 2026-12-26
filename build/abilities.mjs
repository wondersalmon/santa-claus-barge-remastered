import { MODULE_ID as ID } from "./target.mjs";
export function configureBoss(actors, mkId) {
  const boss = actors.find(a => a.name === "Распределитель");
  boss.flags[ID] = { boss: true };
  for (const a of actors) {
    const phase = /^Санта Клаус, фаза (\d)/.exec(a.name);
    if (phase) a.flags[ID] = { phase: Number(phase[1]) };
    if (a.name === "Мехагном") a.flags[ID] = { helper: true };
  }
  for (const item of boss.items) {
    const act = Object.values(item.system.activities)[0];
    if (!act) continue;
    const legendary = act.activation.type === "legendary";
    const shape = {
      Линия: "line",
      Конус: "cone",
      Круг: "circle",
      Квадрат: "square"
    }[item.name];
    const command = legendary
      ? shape
        ? "extra"
        : item.name.startsWith("Помощник")
          ? "summon"
          : "absorb"
      : shape
        ? "charge"
        : item.name === "Мультиатака"
          ? "menu"
          : null;
    if (!command) continue;
    item.flags[ID] = { command, shape: shape ?? null };
    if (command !== "charge") continue;
    if (shape === "circle" || shape === "square")
      act.range = { units: "ft", value: "60", override: true };
    const charge = structuredClone(act);
    charge._id = mkId("charge:" + shape);
    charge.type = "utility";
    charge.name = "Зарядка";
    charge.sort = 0;
    charge.description = {
      value: "<p>Разместите видимую область. Удар в начале следующего хода.</p>"
    };
    delete charge.damage;
    delete charge.save;
    charge.roll = { prompt: false, visible: false, formula: "", name: "" };
    charge.consumption.spellSlot = false;
    act.name = "Удар";
    act.sort = 100000;
    act.target = {
      template: { contiguous: false, units: "ft" },
      affects: { type: "creature", choice: false },
      override: true,
      prompt: false
    };
    act.activation = { type: "special", value: 1, override: true };
    act.range = { units: "self", override: true };
    item.flags[ID].strikeId = act._id;
    item.system.activities = { [charge._id]: charge, [act._id]: act };
    if (shape === "line")
      item.system.description.value +=
        "<p>В оригинале указано 21. Для броска используем формулу автора 4к12 + 8 (среднее 34).</p>";
    item.system.description.value +=
      "<p>Выделите токен Распределителя. «Зарядка» ставит область, «Удар» разрешает подготовленные области этого вида. В бою начало хода обрабатывает модуль.</p>";
  }
}
