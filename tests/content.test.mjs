// Состав приключения: актёры, тексты, карты, стены и расстановка.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import test from "node:test";
import sharp from "sharp";
import { validSpot } from "../scripts/battle.mjs";
import { matchRooms } from "../scripts/control.mjs";
import { prepareGroup } from "../scripts/deployment.mjs";
import { ID, adv, deployment, ids, json, root } from "./fixtures/foundry.mjs";

const note = adv.journal.find(j => j.name.startsWith("План расстановки"));
const content = note.pages.map(p => p.text.content).join(" ");
const pages = new Set(
  adv.journal.flatMap(j => j.pages.map(p => j._id + "." + p._id))
);
const actors = new Set(adv.actors.map(a => a._id));

// Отрезок стены проходит через прямоугольник токена
function crosses(p, w, h, [x, y, u, v]) {
  let a = 0,
    b = 1;
  for (const [d, q] of [
    [x - u, x - p.x - 0.01],
    [u - x, p.x + w - x - 0.01],
    [y - v, y - p.y - 0.01],
    [v - y, p.y + h - y - 0.01]
  ]) {
    if (!d && q < 0) return false;
    if (d < 0) a = Math.max(a, q / d);
    if (d > 0) b = Math.min(b, q / d);
  }
  return a < b;
}

test("distinct ability icons", () => {
  for (const a of adv.actors) {
    const paths = a.items.map(i => i.img);
    assert.equal(
      paths.length,
      new Set(paths).size,
      "duplicate ability icon: " + a.name
    );
    for (const path of paths) assert.match(path, /^icons\/.+\.webp$/);
  }
});

test("54 room searches", () => {
  const roomsForTest = adv.scenes
    .filter(s => s.flags?.[ID]?.battle)
    .map(s => ({ room: s.flags[ID].battle.room, name: s.name }));
  assert.equal(matchRooms(roomsForTest, "").length, 54);
  for (const r of roomsForTest)
    assert.equal(matchRooms(roomsForTest, "№" + r.room)[0], r);
  assert.equal(matchRooms(roomsForTest, "несуществующая комната").length, 0);
});

test("scripts, build files and macros have valid syntax", () => {
  const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
  for (const dir of ["scripts", "build", root + "/scripts"])
    for (const file of fs
      .readdirSync(dir, { recursive: true })
      .filter(n => n.endsWith(".mjs"))) {
      const r = spawnSync(process.execPath, ["--check", dir + "/" + file]);
      assert.equal(r.status, 0, String(r.stderr));
    }
  for (const m of adv.macros) new AsyncFunction(m.command);
});

test("adventure contents, upper deck light", () => {
  assert.equal(adv.scenes.length, 56);
  const upperDeck = adv.scenes.find(scene => scene._id === ids.sceneUpper);
  assert.equal(
    upperDeck.environment.globalLight.enabled,
    true,
    "Верхняя палуба без общего света"
  );
  assert.equal(upperDeck.environment.darknessLevel, 0);
  assert.equal(adv.actors.length, 32);
  assert.equal(adv.macros.length, 10);
  assert(adv.scenes.every(s => s.tokens.length === 0));
  assert.equal(adv.playlists[0].sounds.length, 10);
});

test("12 bestiary profiles, unique art, token masks, innate spells, saves and adventure overrides", async () => {
  const best = adv.actors.filter(a => a.img.includes("/npc/bestiary/"));
  assert.equal(best.length, 12);
  assert.equal(new Set(best.map(a => a.img)).size, 12);
  assert(!JSON.stringify(adv).includes("assets/badges/"));
  for (const a of best) {
    const token = a.prototypeToken.texture.src;
    assert.equal(token, a.img.replace("/npc/", "/tokens/"));
    assert.equal(a.folder, adv.actors.find(x => x.name === "Мехагном").folder);
    assert.equal(new Set(a.items.map(i => i._id)).size, a.items.length);
    const img = await sharp(root + "/" + a.img.split(ID + "/")[1]).metadata();
    const ring = await sharp(root + "/" + token.split(ID + "/")[1]).metadata();
    assert.equal(img.width, 1024);
    assert.equal(ring.width, 384);
    assert(ring.hasAlpha);
    for (const spell of a.items.filter(it => it.type === "spell")) {
      assert.equal(spell.system.method, "innate");
      assert.equal(spell.system.uses.recovery[0].period, "day");
      const acts = Object.values(spell.system.activities);
      assert(acts.every(x => !x.consumption.spellSlot));
      assert.equal(acts.filter(x => x.consumption.targets.length).length, 1);
    }
  }
  const beast = n => best.find(a => a.name === n);
  const action = (n, k) =>
    Object.values(
      beast(n).items.find(it => it.name === k).system.activities
    )[0];
  assert.equal(
    beast("Барлгура").items.filter(i => i.type === "spell").length,
    4
  );
  assert.equal(
    beast("Оживлённая железная статуя").system.attributes.hp.max,
    102
  );
  assert.equal(
    action("Оживлённая железная статуя", "Вихрь").damage.parts[0].bonus,
    "3"
  );
  assert.equal(action("Квадропод хаоса", "Облако хаоса").range.value, "60");
  assert.equal(action("Анхег", "Кислотная струя").target.template.width, "5");
  assert.equal(action("Йети", "Леденящий взгляд").damage.onSave, "none");
  assert.equal(beast("Пробуждённая ёлка").prototypeToken.width, 1);
  assert(beast("Паровой мефит").system.traits.di.value.includes("lightning"));
});

// КД из заклинаний не зашит в формулу: основа 10 + Лов, бонусы дают эффекты заклинаний.
test("AC from spells is applied by effects, not baked into formulas", () => {
  const byName = n => adv.actors.find(a => a.name === n);
  const effectKeys = (a, ru) =>
    (
      a.items.find(i => i.type === "spell" && i.name === ru)?.effects ?? []
    ).flatMap(e => (e.system?.changes ?? e.changes ?? []).map(c => c.key));
  for (const n of [
    "Рождественский гоблин",
    "Рождественский эльф «Сладкая Дама»",
    "Санта Клаус, фаза 1 (Рожочек)"
  ]) {
    const a = byName(n),
      ac = a.system.attributes.ac;
    assert.deepEqual([...ac.calcs].sort(), ["armored", "unarmored"], n);
    assert.equal(ac.formulas.length, 0, n);
    assert(
      effectKeys(a, "Магический доспех").includes("system.attributes.ac.calc"),
      n
    );
  }
  const santa = byName("Санта Клаус, фаза 1 (Рожочек)");
  assert(effectKeys(santa, "Щит веры").includes("system.attributes.ac.bonus"));
  assert(effectKeys(santa, "Ускорение").includes("system.attributes.ac.bonus"));
  assert.equal(santa.system.attributes.concentration.limit, 2);
  assert.equal(santa.system.attributes.movement.speeds.walk, "40");
  const dad = byName("Санта Клаус, фаза 2 (Дед)").system.attributes.ac;
  assert.deepEqual(
    dad.formulas.map(f => f.formula),
    ["14 + min(@abilities.dex.mod, 2)"]
  );
  for (const a of adv.actors)
    for (const f of a.system.attributes.ac.formulas ?? [])
      assert.doesNotMatch(f.formula, /\+\s*\d+\s*$/, a.name);
});

// Модуль публичный: текст заклинания либо из SRD под CC-BY-4.0, либо пересказан своими словами
test("spell texts are SRD or own wording, licences are credited", () => {
  const spells = adv.actors
    .flatMap(a => a.items)
    .filter(i => i.type === "spell");
  assert(spells.length);
  const srdText = json("tests/srd-spells.json"),
    sha = t => createHash("sha256").update(t).digest("hex");
  const plain = t => (t ?? "").replace(/\[\[.*?\]\]|<[^>]+>/g, "");
  for (const {
    name,
    effects,
    system: { source, description, materials, activation, activities }
  } of spells) {
    assert(
      source.license === "CC-BY-4.0" || source.custom === "Пересказ для модуля",
      "нет открытого источника: " + name
    );
    const extra = [
      materials.value,
      activation.condition,
      ...effects.map(e => e.description),
      ...Object.values(activities).flatMap(a => [
        a.description?.value,
        a.description?.chatFlavor
      ])
    ];
    if (source.custom)
      for (const text of [description.value, ...extra])
        assert(!/[a-z]{4,}/i.test(plain(text)), "не пересказано: " + name);
    assert(
      !extra.some(text => /ve-rd__/.test(text ?? "")),
      "текст из выгрузки книги: " + name
    );
  }
  // Описания с пометкой SRD 5.2 дословно совпадают с пакетом dnd5e 6.1.2
  for (const file of fs.readdirSync("src/spells-export")) {
    const s = json("src/spells-export/" + file);
    if (s.system.source.license)
      assert.equal(
        sha(s.system.description.value),
        srdText[s.name],
        "не текст SRD: " + s.name
      );
  }
  assert.doesNotMatch(JSON.stringify(adv.actors), /dnd-players-handbook/);
  const credits = fs.readFileSync(root + "/assets/BESTIARY.md", "utf8");
  for (const srd of ["SRD 5.1", "SRD 5.2"]) assert(credits.includes(srd));
});

test("deployment plan is a private journal for 55 groups", () => {
  assert.equal(note.ownership.default, 0);
  assert.equal(note.pages.length, 6);
  assert.equal(Object.keys(deployment.rooms).length, 55);
});

test("deck maps have the expected size", async () => {
  for (const name of ["upper", "lower"])
    for (const numbered of [true, false]) {
      const m = await sharp(
        root +
          "/assets/maps/" +
          name +
          "-deck" +
          (numbered ? "-numbered" : "") +
          ".webp"
      ).metadata();
      assert.deepEqual(
        [m.width, m.height],
        numbered ? [3100, 4200] : [4650, 6300]
      );
    }
});

test("journal links and module assets exist", () => {
  for (const n of adv.scenes.flatMap(s => s.notes))
    assert(pages.has(n.entryId + "." + n.pageId));
  for (const m of JSON.stringify(adv).matchAll(
    /@UUID\[JournalEntry\.(\w+)\.JournalEntryPage\.(\w+)\]/g
  ))
    assert(pages.has(m[1] + "." + m[2]));
  for (const m of JSON.stringify([adv, ids]).matchAll(
    /modules\/santa-claus-barge-remastered\/(assets\/[a-z0-9./_\-]+\.(?:svg|webp|ogg|jpg|ttf|png))/gi
  ))
    assert(fs.existsSync(root + "/" + m[1]), m[1]);
});

test("54 rooms: inhabitants, walls, 4 hero positions, dossiers", () => {
  const empty = structuredClone(adv.scenes);
  const original = { get: id => empty.find(s => s._id === id) };
  for (const [n, group] of Object.entries(deployment.rooms)) {
    for (const target of +n ? ["battle", "deck"] : ["deck"]) {
      const { scene, create } = prepareGroup(deployment, +n, target, original);
      if (group.tokens.length)
        assert(content.includes("@BskPlace[" + n + "," + target + "]"));
      for (const t of create) {
        assert(
          fs.existsSync(
            root + "/" + t.texture.src.split("santa-claus-barge-remastered/")[1]
          )
        );
        t._id = t.flags[ID].mob;
        t.toObject = () => JSON.parse(JSON.stringify(t));
      }
      scene.tokens.push(...create);
      assert.equal(
        prepareGroup(deployment, +n, target, original).create.length,
        0
      );
    }
  }
  assert.equal(empty[0].tokens.length, 10);
  assert.equal(empty[1].tokens.length, 203);
  for (const s of empty) {
    const taken = [];
    for (const t of s.tokens) {
      assert(
        actors.has(t.actorId) &&
          !t.texture.src.includes("*") &&
          !t.texture.src.includes("mystery"),
        t.name
      );
      const w = 100 * t.width,
        h = 100 * t.height;
      assert(t.x >= 0 && t.y >= 0 && t.x + w <= s.width && t.y + h <= s.height);
      assert(
        !taken.some(
          q =>
            q.x < t.x + w && t.x < q.x + q.w && q.y < t.y + h && t.y < q.y + q.h
        ),
        "Overlap " + s.name
      );
      taken.push({ ...t, w, h });
      assert(
        !s.walls.some(wall => crosses(t, w, h, wall.c)),
        "Wall " + s.name + " " + t.name + " " + t.x + " " + t.y
      );
    }
    const f = s.flags[ID]?.battle;
    if (!f) continue;
    assert(pages.has(s.journal + "." + s.journalEntryPage));
    const deck = empty[1].tokens.filter(t => t.flags[ID].room === f.room);
    assert.equal(deck.length, s.tokens.length);
    for (const t of s.tokens) {
      const q = deck.find(q => q._id === t.flags[ID].mob);
      assert(
        q && q.actorId === t.actorId && q.x === t.x + f.ox && q.y === t.y + f.oy
      );
    }
    for (const p of f.spots)
      assert(
        !s.walls.some(w => crosses(p, 100, 100, w.c)),
        "Spot " + s.name + " " + JSON.stringify(p)
      );
    for (let i = 0; i < 4; i++) {
      const p = f.spots.find(p => validSpot(p, 100, 100, f.spots, taken, 100));
      assert(p, s.name);
      taken.push({ ...p, w: 100, h: 100 });
    }
  }
});

// Двери сняты с рисунка: тип, состояние, положение по сетке. Все комнаты связаны проходами.
test("111 doors match the drawn map, airlock, secret passage, rooms are connected", () => {
  const lower = adv.scenes.find(s => s._id === ids.sceneLower),
    doors = lower.walls.filter(w => w.door);
  const at = (...c) => doors.find(w => w.c.every((v, i) => v === c[i] * 100));
  assert.equal(doors.length, 111);
  assert(at(19, 7, 19, 8), "№4: дверь в боковой стене");
  assert(at(43, 8, 43, 9), "№3: дверь в боковой стене");
  assert(at(30, 11, 32, 11) && at(30, 14, 32, 14), "шлюз между №2 и №5");
  assert(at(20, 51, 20, 61), "№37: ворота в перегородке");
  assert.deepEqual(
    doors.filter(w => w.door === 2).map(w => [w.ds, ...w.c]),
    [
      [0, 1200, 1000, 1200, 1100],
      [0, 1900, 1000, 1900, 1100]
    ]
  );
  assert.equal(
    doors.filter(w => w.door === 1 && !w.ds).length,
    3,
    "закрыты энергоблок и клетки"
  );
  for (const w of doors)
    assert(
      w.c.every(v => v % 50 === 0) && (w.c[0] === w.c[2] || w.c[1] === w.c[3]),
      "Дверь не по сетке " + w.c
    );
  // Шаг в полклетки: двери шириной в клетку бывают сдвинуты на половину.
  const solid = lower.walls.filter(w => !w.door),
    seen = new Set(["62,60"]),
    queue = [[62, 60]];
  const side = (a, b, x, y) =>
    Math.sign((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]));
  const hit = (x, y, u, v) =>
    solid.some(
      ({ c: [a, b, c, d] }) =>
        side([a, b], [c, d], x, y) !== side([a, b], [c, d], u, v) &&
        side([x, y], [u, v], a, b) !== side([x, y], [u, v], c, d)
    );
  while (queue.length) {
    const [x, y] = queue.pop();
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ]) {
      const u = x + dx,
        v = y + dy,
        k = u + "," + v;
      if (
        seen.has(k) ||
        hit(x * 50 + 25, y * 50 + 25, u * 50 + 25, v * 50 + 25)
      )
        continue;
      assert(u >= 0 && v >= 0 && u < 124 && v < 168, "Дыра в корпусе " + k);
      seen.add(k);
      queue.push([u, v]);
    }
  }
  for (const s of adv.scenes.filter(s => s.flags[ID]?.battle)) {
    const f = s.flags[ID].battle;
    for (const p of f.spots) {
      assert(
        (p.x + f.ox) % 100 === 0 && (p.y + f.oy) % 100 === 0,
        "Место не по сетке " + s.name
      );
      assert(
        seen.has((p.x + f.ox) / 50 + "," + (p.y + f.oy) / 50),
        "Нет прохода " + s.name + " " + JSON.stringify(p)
      );
    }
  }
});

test("boss strikes: the first activity has a template, the second is the hit", () => {
  const boss = adv.actors.find(a => a.flags[ID]?.boss);
  assert.equal(boss.items.filter(i => i.flags[ID]?.strikeId).length, 4);
  for (const i of boss.items.filter(i => i.flags[ID]?.strikeId)) {
    const act = Object.values(i.system.activities);
    assert.equal(act.length, 2);
    assert(act[0].target.template.type);
    assert(!act[1].target.template.type);
    assert.equal(act[1]._id, i.flags[ID].strikeId);
  }
});

test("manual rules are labelled, install guide is shipped", () => {
  const dr = adv.actors.find(a => a.name === "Распределитель").system.traits.dr;
  assert.match(dr.custom, /вручную/);
  assert.deepEqual(dr.bypasses, ["mgc"]);
  const jumps = adv.actors
    .flatMap(a => a.items)
    .filter(i => i.name === "Прыжочек!");
  assert(jumps.length);
  for (const i of jumps) {
    const [act] = Object.values(i.system.activities),
      [part] = act.damage.parts;
    assert.equal(act.consumption.scaling.allowed, true);
    assert.deepEqual(
      [part.number, part.denomination, part.scaling.mode, part.scaling.number],
      [1, 6, "whole", 1]
    );
    assert.match(i.system.description.value, /отрезков по 10 футов/);
  }
  const guide = fs.readFileSync(root + "/README.md", "utf8");
  assert(guide.includes("Data/modules/" + ID + "/"));
});
