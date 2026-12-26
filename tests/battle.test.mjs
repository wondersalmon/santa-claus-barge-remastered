// Вход в бой, возврат на палубу и прерванные операции.
import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import {
  endBattle,
  pickSpot,
  returnFromBattle,
  startBattle,
  unfinishedBattles
} from "../scripts/battle.mjs";
import { deploy, prepareGroup } from "../scripts/deployment.mjs";
import {
  ID,
  adv,
  adventureScenes,
  collection,
  deployment,
  doc,
  ids,
  installFoundry,
  sceneOf
} from "./fixtures/foundry.mjs";
import { heroes, near, scene, spots, token, world } from "./fixtures/world.mjs";

let errors, warnings, users;
beforeEach(() => {
  ({ errors, warnings, users } = installFoundry());
});
afterEach(() => {
  assert.equal(errors.length, 0, errors.join(";"));
});

test("only the active GM starts a battle", async () => {
  const scenes = adventureScenes();
  users.activeGM.isSelf = false;
  await startBattle(scenes[2].id);
  assert.equal(scenes[2].tokens.length, 0);
  assert.equal(canvas.scene, scenes[1]);
});

test("54 deck round trips + upper deck", async () => {
  const scenes = adventureScenes();
  for (const s of scenes.slice(2)) {
    scenes[1].tokens = collection(
      scenes[1].tokens.filter(t => t.flags[ID]?.mob)
    );
    await startBattle(s.id);
    assert.equal(canvas.scene.id, s.id);
    assert.equal(s.tokens.filter(t => t.flags[ID]?.hero).length, 4);
    const room = s.flags[ID].battle.room;
    await deploy(room, "battle");
    await deploy(room, "battle");
    const mobs = s.tokens.filter(t => t.flags[ID]?.mob);
    assert.equal(
      mobs.length,
      deployment.rooms[room].tokens.length,
      "after heroes " + room
    );
    for (const t of mobs)
      for (const h of s.tokens.filter(q => q.flags[ID]?.hero)) {
        assert(
          !(
            t.x < h.x + 100 &&
            h.x < t.x + 100 * t.width &&
            t.y < h.y + 100 &&
            h.y < t.y + 100 * t.height
          )
        );
      }
    users.activeGM.isSelf = false;
    await endBattle();
    assert.equal(canvas.scene, s);
    users.activeGM.isSelf = true;
    await endBattle();
    assert.equal(canvas.scene.id, ids.sceneLower);
    await deploy(room, "deck");
    assert.equal(s.tokens.filter(t => t.flags[ID]?.hero).length, 0);
  }
  assert.equal(scenes[1].tokens.filter(q => q.flags[ID]?.mob).length, 203);
  assert.equal(errors.length, 0, errors.join(";"));
  canvas.scene = scenes[0];
  await startBattle(scenes[2].id);
  await endBattle();
  assert.equal(canvas.scene.id, ids.sceneUpper);
});

// Состояние жителя переносится целиком: эффект, снятый в бою, не возвращается на палубе.
test("inhabitant state is replaced, removed effects do not return", async () => {
  const scenes = adventureScenes();
  const deck = scenes[1],
    room = scenes.find(s => s.flags[ID]?.battle?.room === 44);
  const make = (id, delta, absorbed) => {
    const raw = {
      _id: id,
      name: "Житель",
      actorId: "m",
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      hidden: false,
      disposition: 0,
      texture: { src: "a" },
      delta,
      flags: {
        [ID]: { mob: "m1", room: 44, ...(absorbed ? { absorbed } : {}) }
      }
    };
    return doc({
      ...structuredClone(raw),
      id,
      toObject: () => structuredClone(raw)
    });
  };
  const hero = doc({
    id: "h",
    flags: { [ID]: { hero: true } },
    actorId: "0",
    actorLink: true,
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    toObject: () => ({
      actorId: "0",
      actorLink: true,
      width: 1,
      height: 1,
      flags: {}
    })
  });
  deck.tokens = collection([
    make("deck-mob", { effects: [{ _id: "old" }], items: [{ _id: "potion" }] })
  ]);
  room.tokens = collection([
    make("room-mob", { effects: [], items: [] }, true),
    hero
  ]);
  const calls = [];
  deck.updateEmbeddedDocuments = async (_, rows, options) => {
    calls.push([rows, options]);
  };
  await room.setFlag(ID, "origin", deck.id);
  canvas.scene = room;
  await endBattle();
  const [rows, options] = calls.find(([rows]) =>
    rows.some(r => r._id === "deck-mob")
  );
  assert.equal(options?.recursive, false);
  assert.deepEqual(rows[0].delta, { effects: [], items: [] });
  assert.deepEqual(rows[0].flags[ID], { mob: "m1", room: 44, absorbed: true });
});

test("other deck, cancelled creation, lighting write, interrupted return, immunity and sight", async () => {
  const [upper, deck, room] = adventureScenes();
  const actor = { id: "cross", type: "character", hasPlayerOwner: true };
  const source = doc({
    id: "first",
    actor,
    actorId: actor.id,
    actorLink: false,
    width: 1,
    height: 1,
    x: 0,
    y: 0,
    flags: { [ID]: { immune: 3700, puzzle: true } },
    toObject: () => ({
      actorId: actor.id,
      actorLink: false,
      width: 1,
      height: 1,
      flags: { [ID]: { immune: 3700, puzzle: true } },
      delta: {}
    })
  });
  upper.tokens = collection([source]);
  deck.tokens = collection([]);
  room.tokens = collection([]);
  canvas.scene = deck;
  await startBattle(room.id);
  assert.equal(canvas.scene, deck);
  upper.tokens = collection([]);
  deck.tokens = collection([source]);
  const createRoom = room.createEmbeddedDocuments;
  room.createEmbeddedDocuments = async () => [];
  await startBattle(room.id);
  assert.equal(canvas.scene, deck);
  assert.match(errors.pop(), /повторите вход/);
  room.createEmbeddedDocuments = createRoom;
  await deck.setFlag(ID, "lighting", {
    sight: [{ _id: "first", sight: { enabled: false } }]
  });
  await startBattle(room.id);
  const h = room.tokens[0];
  assert.equal(h.getFlag(ID, "immune"), 3700);
  assert(h.getFlag(ID, "puzzle"));
  await h.unsetFlag(ID, "puzzle");
  await h.setFlag(ID, "immune", 7300);
  const create = deck.createEmbeddedDocuments,
    del = deck.deleteEmbeddedDocuments;
  deck.createEmbeddedDocuments = async () => [];
  await endBattle();
  assert.equal(room.tokens.length, 1);
  assert.equal(deck.tokens[0], source);
  assert.match(errors.pop(), /Не все герои/);
  let sequence = 0;
  deck.createEmbeddedDocuments = async (type, rows) => {
    const copies = await create(type, rows);
    for (const t of copies) t.id = "copy" + ++sequence;
    return copies;
  };
  const write = deck.setFlag;
  deck.setFlag = async () => {
    deck.setFlag = write;
    throw Error("lighting interrupted");
  };
  await assert.rejects(endBattle, /lighting interrupted/);
  assert.match(errors.pop(), /Замена токенов/);
  assert.equal(deck.tokens.length, 1);
  assert.equal(room.tokens.length, 1);
  deck.setFlag = write;
  deck.deleteEmbeddedDocuments = async () => {
    deck.deleteEmbeddedDocuments = del;
    throw Error("once");
  };
  await assert.rejects(endBattle, /once/);
  assert.match(errors.pop(), /Замена токенов/);
  assert.equal(deck.tokens.length, 1);
  assert.equal(deck.getFlag(ID, "lighting").sight[0]._id, source.id);
  deck.deleteEmbeddedDocuments = async () => {
    throw Error("delete interrupted");
  };
  const log = console.error;
  try {
    console.error = () => {};
    await assert.rejects(endBattle, /delete interrupted/);
  } finally {
    console.error = log;
  }
  assert.match(errors.pop(), /Замена токенов/);
  deck.deleteEmbeddedDocuments = del;
  await endBattle();
  assert.equal(room.tokens.length, 0);
  assert.equal(deck.tokens.length, 1);
  const back = deck.tokens[0];
  assert.equal(back.getFlag(ID, "immune"), 7300);
  assert.equal(back.getFlag(ID, "puzzle"), undefined);
  assert.equal(deck.getFlag(ID, "lighting").sight[0]._id, back.id);
  // Одна исходная копия уже удалена, вторая остаётся на палубе.
  const second = doc({
    ...source,
    id: "second",
    actorId: "second",
    actor: { ...actor, id: "second" }
  });
  deck.tokens = collection([source, second]);
  await deck.setFlag(ID, "lighting", {
    sight: [{ _id: source.id }, { _id: second.id }]
  });
  await startBattle(room.id);
  deck.deleteEmbeddedDocuments = async (type, keys) => {
    deck.deleteEmbeddedDocuments = del;
    await del(type, keys.slice(0, 1));
    throw Error("partial");
  };
  await assert.rejects(endBattle, /partial/);
  assert.match(errors.pop(), /Замена токенов/);
  assert.equal(deck.tokens.length, 2);
  assert(
    deck.getFlag(ID, "lighting").sight.every(row => deck.tokens.has(row._id))
  );
  await endBattle();
  assert.equal(deck.tokens.length, 2);
  assert(
    deck.getFlag(ID, "lighting").sight.every(row => deck.tokens.has(row._id))
  );
});

test("cancelled linked update and no-op", async () => {
  const [, deck, room] = adventureScenes();
  const actor = { id: "cross", type: "character", hasPlayerOwner: true };
  const linked = doc({
    id: "link",
    actor,
    actorLink: true,
    actorId: actor.id,
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    toObject: () => ({
      actorLink: true,
      actorId: actor.id,
      width: 1,
      height: 1
    })
  });
  deck.tokens = collection([linked]);
  await startBattle(room.id);
  const fighter = room.tokens[0];
  await fighter.setFlag(ID, "immune", 7300);
  deck.updateEmbeddedDocuments = async () => [];
  await assert.rejects(endBattle, /Не все изменения/);
  assert.match(errors.pop(), /Замена токенов/);
  assert.equal(room.tokens.length, 1);
  const { ox, oy } = room.getFlag(ID, "battle");
  linked.x = fighter.x + ox;
  linked.y = fighter.y + oy;
  await linked.setFlag(ID, "immune", 7300);
  await endBattle();
  assert.equal(room.tokens.length, 0);
});

test("preview and leftover tracker do not return an idle room", async () => {
  const scenes = adventureScenes(),
    home = sceneOf(scenes, 44);
  await deploy(44, "battle");
  // ошибочный возврат увёл бы на нижнюю палубу, поэтому открыта верхняя
  canvas.scene = scenes[0];
  game.combats = [{ started: true, scene: home, combatants: [] }];
  assert(!unfinishedBattles().some(b => b.scene === home));
  const current = canvas.scene;
  await returnFromBattle(home.id);
  assert.equal(canvas.scene, current);
});

// Возврат на открытую палубу: запись без анимации и мимо стен, сверка по _source.
test("return to the open deck ignores walls and animation", async () => {
  const { lower, room } = world(
    [
      near("a", 1100, { actorLink: true }),
      {
        _id: "deck-mob",
        name: "Эльф",
        actorId: "elf",
        x: 1300,
        y: 1300,
        flags: { [ID]: { mob: "m", room: 7 } }
      }
    ],
    { viewed: true }
  );
  room.tokens.push(
    token(room, {
      _id: "room-mob",
      name: "Эльф",
      actorId: "elf",
      x: 300,
      y: 300,
      flags: { [ID]: { mob: "m", room: 7 } }
    })
  );
  await startBattle("room");
  const [h] = heroes(room);
  assert.equal(room.getFlag(ID, "links")[h.id], "a");
  h._source.x = h.x = 400;
  const mob = room.tokens.get("room-mob");
  mob._source.x = mob.x = 200;
  await endBattle();
  assert.deepEqual(errors, []);
  assert.deepEqual(
    [lower.tokens.get("a")._source.x, lower.tokens.get("deck-mob")._source.x],
    [1400, 1200]
  );
  assert.equal(room.getFlag(ID, "links"), undefined);
  assert.equal(room.getFlag(ID, "origin"), undefined);
  assert.equal(unfinishedBattles().length, 0);
});

// Foundry дописывает служебные данные в параметры записи, поэтому у каждого возврата они свои.
test("the same linked hero returns twice in one session", async () => {
  const { lower, room } = world([near("a", 1100, { actorLink: true })]);
  for (const x of [400, 200]) {
    await startBattle("room");
    const [h] = heroes(room);
    h._source.x = h.x = x;
    await endBattle();
    assert.equal(lower.tokens.get("a")._source.x, 1000 + x);
    assert.equal(unfinishedBattles().length, 0);
  }
});

// Владелец токена не может указать чужой токен палубы ни в новом бою, ни в начатом прежней версией.
test("forged deckToken and returnKey do not touch another hero", async () => {
  for (const legacy of [false, true]) {
    const { lower, room } = world([
      near("a"),
      near("b", 1300, { delta: { effects: [{ _id: "keep" }] } })
    ]);
    await startBattle("room");
    const [a, b] = heroes(room);
    if (legacy) await room.unsetFlag(ID, "links");
    a.flags[ID].deckToken = "b";
    lower.tokens.get("a").flags[ID] = { returnKey: "room." + b.id };
    await endBattle();
    assert.deepEqual(errors, []);
    assert.deepEqual(
      lower.tokens.map(t => t.actorId).sort(),
      ["actor-a", "actor-b"],
      "legacy " + legacy
    );
    assert.deepEqual(
      lower.tokens.find(t => t.actorId === "actor-b").toObject().delta.effects,
      [{ _id: "keep" }]
    );
  }
});

// Два несвязанных токена одного актёра: связь берётся из записи сцены, а не из флага токена.
test("two unlinked tokens of one actor keep their own state", async () => {
  const { lower, room } = world([
    near("one"),
    near("two", 1300, { actorId: "actor-one" })
  ]);
  await startBattle("room");
  const [one, two] = heroes(room);
  one.flags[ID].deckToken = "two";
  one._source.delta = { effects: [{ _id: "first" }] };
  two._source.delta = { effects: [{ _id: "second" }] };
  await endBattle();
  assert.deepEqual(errors, []);
  assert.deepEqual(
    lower.tokens.map(t => [t.name, t.toObject().delta.effects[0]._id]),
    [
      ["one", "first"],
      ["two", "second"]
    ]
  );
});

// Удаление на палубе отменено: «Продолжить» не создаёт второго героя, возврат завершается.
test("continue after an interrupted return keeps one hero", async ctx => {
  const { lower, room } = world([near("a")]);
  await startBattle("room");
  const del = lower.deleteEmbeddedDocuments;
  lower.deleteEmbeddedDocuments = async () => {};
  ctx.mock.method(console, "error", () => {});
  await assert.rejects(endBattle(), /Не все исходные/);
  assert.match(errors.pop(), /Замена токенов/);
  lower.deleteEmbeddedDocuments = del;
  await startBattle("room");
  assert.equal(heroes(room).length, 1, "копия с палубы — тот же герой");
  // исходник пропал, осталась только копия прерванного возврата
  if (lower.tokens.length > 1) await del("Token", ["a"]);
  await startBattle("room");
  assert.equal(heroes(room).length, 1);
  canvas.scene = room;
  await endBattle();
  assert.equal(lower.tokens.length, 1);
  assert.equal(room.tokens.length, 0);
});

// «Дикий облик» на карте боя: у токена другой актёр, но герой тот же. Для старого боя связь подтверждают владельцы.
test("transformed heroes stay one token in new and older battles", async () => {
  for (const legacy of [false, true])
    for (const linked of [true, false]) {
      const { lower, room } = world([
        near("druid", 1100, { actorLink: linked }),
        near("rogue", 1300, { actorLink: linked })
      ]);
      const all = game.users,
        ann = { id: "ann" },
        bob = { id: "bob" };
      game.users = Object.assign([ann, bob], { activeGM: users.activeGM });
      const owner = (t, u) => {
        t.actor.testUserPermission = q => q === u;
      };
      try {
        await startBattle("room");
        for (const s of [lower, room])
          for (const t of s.tokens) owner(t, t.name === "druid" ? ann : bob);
        const d = heroes(room).find(t => t.name === "druid");
        d.actorId = d._source.actorId = "beast";
        d._source.x = d.x = 300;
        if (legacy) await room.unsetFlag(ID, "links");
        await startBattle("room");
        assert.equal(
          heroes(room).length,
          2,
          "превращённый герой не раздваивается"
        );
        await endBattle();
        assert.deepEqual(errors, []);
        assert.deepEqual(
          lower.tokens.map(t => [t.name, t._source.x]).sort(),
          [
            ["druid", 1300],
            ["rogue", 1300]
          ],
          [legacy, linked].join()
        );
        // чужой токен с другим владельцем подделкой не достать
        await startBattle("room");
        for (const t of room.tokens) owner(t, t.name === "druid" ? ann : bob);
        for (const t of lower.tokens) owner(t, t.name === "druid" ? ann : bob);
        await room.unsetFlag(ID, "links");
        const rogue = lower.tokens.find(t => t.name === "rogue");
        heroes(room).find(t => t.name === "druid").flags[ID].deckToken =
          rogue.id;
        await endBattle();
        assert.equal(lower.tokens.filter(t => t.name === "rogue").length, 1);
        assert.equal(lower.tokens.filter(t => t.name === "druid").length, 1);
      } finally {
        game.users = all;
      }
    }
});

// Игрок ставит своему токену метку жителя: обитатель комнаты не подменяется ни переходом, ни расстановкой.
test("inhabitant flag on a hero token is ignored", async () => {
  const boss = {
    _id: "room-boss",
    name: "Босс",
    actorId: "boss",
    x: 300,
    y: 300,
    flags: { [ID]: { mob: "m", room: 7 } }
  };
  const { lower, room } = world([near("a")]);
  room.tokens.push(token(room, boss));
  lower.tokens[0].flags[ID] = { mob: "m", room: 7 };
  lower.tokens[0].actor = {
    id: "actor-a",
    type: "character",
    hasPlayerOwner: true
  };
  await startBattle("room");
  const npc = room.tokens.get("room-boss");
  assert.deepEqual([npc.name, npc._source.actorId], ["Босс", "boss"]);
  room.tokens = collection([]);
  const plan = {
    lower: lower.id,
    upper: "none",
    rooms: {
      7: {
        sceneId: "room",
        tokens: [
          {
            name: "Босс",
            actorId: "boss",
            x: 300,
            y: 300,
            width: 1,
            height: 1,
            flags: { [ID]: { mob: "m", room: 7 } }
          }
        ]
      }
    }
  };
  assert.equal(
    prepareGroup(plan, 7, "battle", game.scenes).create[0].actorId,
    "boss"
  );
  assert.equal(prepareGroup(plan, 7, "deck", game.scenes).create.length, 1);
});

// Сбой снятия зон не мешает возврату.
test("stuck zones do not block the return", async ctx => {
  const { lower, room } = world([near("a")]);
  await startBattle("room");
  room.regions = collection([
    doc({ id: "circle", flags: { [ID]: { zone: { active: true } } } })
  ]);
  const del = room.deleteEmbeddedDocuments;
  room.deleteEmbeddedDocuments = async (type, keys) => {
    if (type === "Region") throw Error("region");
    return del(type, keys);
  };
  ctx.mock.method(console, "error", () => {});
  await endBattle();
  assert.match(warnings.join(), /Зоны Распределителя остались/);
  assert.equal(heroes(room).length, 0);
  assert.equal(lower.tokens.length, 1);
  assert.equal(unfinishedBattles().length, 0);
});

// Антимагия остаётся на сцене, где стоит её область. Чужие области не удаляются.
test("region effects stay on their scene, only module zones are removed", async () => {
  const { lower, room } = world([
    near("a", 1100, {
      delta: {
        effects: [
          {
            _id: "deck",
            origin: "Scene." + ids.sceneLower + ".Region.x.RegionBehavior.y"
          },
          { _id: "own", origin: "Actor.z" }
        ]
      }
    })
  ]);
  await startBattle("room");
  const [h] = heroes(room);
  assert.deepEqual(
    h.toObject().delta.effects.map(e => e._id),
    ["own"]
  );
  h._source.delta.effects.push(
    { _id: "anti", origin: "Scene.room.Region.gone.RegionBehavior.b" },
    {
      _id: "aura",
      system: {
        origin: { behavior: "Scene.room.Region.r.RegionBehavior.c" }
      }
    },
    { _id: "other", origin: "Scene.room2.Region.r.RegionBehavior.c" }
  );
  room.regions = collection([
    doc({
      id: "circle",
      flags: { [ID]: { zone: { active: true, owner: "boss" } } }
    }),
    doc({ id: "foreign" })
  ]);
  await endBattle();
  assert.deepEqual(
    lower.tokens[0].toObject().delta.effects.map(e => e._id),
    ["own", "other"]
  );
  assert.deepEqual(
    room.regions.map(r => r.id),
    ["foreign"]
  );
});

// Отмена и исключение при входе не оставляют ложный незавершённый бой.
test("origin is written before heroes and dropped after a failed entry", async () => {
  const { lower, room } = world([
    near("a"),
    {
      _id: "deck-mob",
      name: "Эльф",
      actorId: "elf",
      x: 1300,
      y: 1300,
      hidden: true,
      flags: { [ID]: { mob: "m", room: 7 } }
    }
  ]);
  room.tokens.push(
    token(room, {
      _id: "room-mob",
      name: "Эльф",
      actorId: "elf",
      x: 300,
      y: 300,
      flags: { [ID]: { mob: "m", room: 7 } }
    })
  );
  const create = room.createEmbeddedDocuments,
    post = ChatMessage.create,
    said = [];
  ChatMessage.create = async m => {
    said.push(m.content);
  };
  let originAtCreate;
  room.createEmbeddedDocuments = async () => {
    originAtCreate = room.getFlag(ID, "origin");
    return [];
  };
  await startBattle("room");
  assert.equal(originAtCreate, lower.id, "палуба записана до героев");
  assert.equal(room.getFlag(ID, "origin"), undefined);
  assert.equal(unfinishedBattles().length, 0);
  assert.match(said.join(), /Жители комнаты уже обновлены.*: 1/);
  ChatMessage.create = post;
  room.createEmbeddedDocuments = async () => {
    throw Error("server");
  };
  await assert.rejects(startBattle("room"), /server/);
  assert.equal(room.getFlag(ID, "origin"), undefined);
  room.createEmbeddedDocuments = create;
  room.setFlag = async () => {};
  errors.length = 0;
  await startBattle("room");
  assert.equal(heroes(room).length, 0);
  assert.match(errors.pop(), /исходную палубу/);
});

// Герои без записи о палубе: единственная подходящая палуба находится сама, иначе решает ведущий.
test("missing origin is resolved from linked tokens or asked", async () => {
  const D = foundry.applications.api.DialogV2;
  const { lower, upper, room } = world([], {
    upper: [near("a", 2400)],
    from: "upper"
  });
  await startBattle("room");
  await room.unsetFlag(ID, "origin");
  await returnFromBattle("room");
  assert.equal(canvas.scene, upper);
  assert.equal(upper.tokens.length, 1);
  assert.equal(lower.tokens.length, 0);
  await startBattle("room");
  await room.unsetFlag(ID, "origin");
  upper.tokens = collection([]);
  warnings.length = 0;
  await startBattle("room");
  assert.match(warnings.join(), /с какой палубы/);
  assert.equal(heroes(room).length, 1);
  let asked = 0;
  D.wait = async () => {
    asked++;
    return null;
  };
  await returnFromBattle("room");
  assert.equal(asked, 1);
  assert.equal(heroes(room).length, 1, "без ответа ничего не меняется");
  D.wait = async () => upper.id;
  await returnFromBattle("room");
  assert.equal(upper.tokens.length, 1);
  assert.equal(heroes(room).length, 0);
});

// Крупный токен: чистая площадка важнее исходной, поперёк стены только с предупреждением.
test("large tokens avoid walls, narrow rooms warn", async () => {
  const wall = { c: [100, 0, 100, 400], move: 20, door: 0, ds: 0 };
  assert.deepEqual(pickSpot(spots, 200, 200, [], 100, [wall]), {
    x: 100,
    y: 0,
    crossed: false
  });
  assert.deepEqual(
    pickSpot(spots, 200, 200, [], 100, [wall], { x: 0, y: 100 }),
    { x: 100, y: 0, crossed: false }
  );
  assert.deepEqual(
    pickSpot(spots, 200, 200, [], 100, [{ ...wall, move: 0 }], {
      x: 0,
      y: 100
    }),
    { x: 0, y: 100, crossed: false }
  );
  assert.equal(
    pickSpot(spots, 200, 200, [], 100, [{ ...wall, door: 1, ds: 1 }]).x,
    0,
    "открытая дверь не мешает"
  );
  assert.equal(
    pickSpot(spots, 200, 200, [], 100, [{ ...wall, door: 1 }]).x,
    100
  );
  assert.equal(pickSpot(spots, 900, 100, [], 100), null);
  const room49 = adv.scenes.find(s => s.flags[ID]?.battle?.room === 49);
  assert.equal(
    pickSpot(room49.flags[ID].battle.spots, 200, 200, [], 100, room49.walls)
      .crossed,
    true
  );
  const { room } = world([near("big", 1100, { width: 2, height: 2 })], {
    walls: [100, 200, 300, 400, 500].map(x => ({
      c: [x, 0, x, 400],
      move: 20
    }))
  });
  await startBattle("room");
  assert.equal(heroes(room).length, 1);
  assert.match(warnings.join(), /Поперёк стены.*big/);
});

// Подготовка занимает время: ведущий мог смениться, пока она шла.
test("entry stops when the GM is no longer active after preparation", async () => {
  const { lower, room } = world([]);
  game.users[0].character.getTokenDocument = async () => {
    users.activeGM.isSelf = false;
    return { toObject: () => ({ width: 1, height: 1 }) };
  };
  await startBattle("room");
  assert.equal(room.tokens.length, 0);
  assert.equal(room.getFlag(ID, "origin"), undefined);
  assert.equal(canvas.scene, lower);
  assert.match(warnings.pop(), /активный ведущий/);
});

test("inhabitants are copied only when a battle starts", async () => {
  const mob = { mob: "m1", room: 7 };
  const { lower, room } = world([
    near("a"),
    { _id: "deck-mob", actorId: "npc", hidden: true, flags: { [ID]: mob } }
  ]);
  room.tokens.push(
    token(room, { _id: "room-mob", actorId: "npc", flags: { [ID]: mob } })
  );
  await startBattle("room");
  const inhabitant = room.tokens.get("room-mob");
  assert.equal(inhabitant.hidden, true);
  // Житель вышел из укрытия уже в бою, а на палубе он всё ещё скрыт.
  inhabitant.hidden = inhabitant._source.hidden = false;
  lower.tokens.push(token(lower, near("b", 1300)));
  canvas.scene = lower;
  await startBattle("room");
  assert.equal(heroes(room).length, 2);
  assert.equal(inhabitant.hidden, false);
});

test("an unlinked hero does not fight in two rooms", async () => {
  const { lower, room } = world([near("a")]);
  const other = scene("other", {
    flags: { battle: { ox: 1000, oy: 1000, spots, room: 8 } }
  });
  game.scenes.push(other);
  await startBattle("room");
  canvas.scene = lower;
  warnings.length = 0;
  await startBattle("other");
  assert.match(warnings[0], /«a» уже в бою в другой комнате/);
  assert.match(warnings[1], /Нет героев/);
  assert.equal(other.tokens.length, 0);
  assert.equal(heroes(room).length, 1);
  assert.equal(canvas.scene, lower);
});

test("a room without space for the whole group stays empty", async () => {
  const { lower, room } = world([near("a"), near("b", 1300)]);
  room.flags[ID].battle.spots = [{ x: 0, y: 0 }];
  await startBattle("room");
  assert.match(warnings.pop(), /Нет места для всей группы/);
  assert.equal(room.tokens.length, 0);
  assert.equal(room.getFlag(ID, "origin"), undefined);
  assert.equal(canvas.scene, lower);
});
