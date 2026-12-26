// Позиции остаются в отдельном ресурсе. В Adventure нет документов Token.
export function deploymentPlan({ scenes, entryOf, mkId, stats, folder, id }) {
  const [upper, lower, ...battles] = scenes;
  const rooms = {};
  const pages = [];
  const rows = [];
  const addPage = (title, html) => {
    pages.push({
      _id: mkId("deploy-page:" + title),
      name: title,
      type: "text",
      title: { show: true, level: 1 },
      text: { format: 1, content: html },
      sort: (pages.length + 1) * 100000,
      ownership: { default: -1 },
      flags: {},
      _stats: stats()
    });
  };
  const intro =
    "<p>Сцены изначально пусты. Кнопка добавляет только недостающих обитателей на выбранную карту. Игроки на неё не переходят. Для перехода используйте «Бой в комнате». Расстановка доступна и в панели «Управление приключением».</p>";
  function record(room, name, tokens, sceneId) {
    const groups = new Map();
    for (const t of tokens) {
      const key = t.name + (t.hidden ? " (скрыто)" : "");
      groups.set(key, (groups.get(key) ?? 0) + 1);
    }
    const summary = Array.from(groups, ([key, n]) => key + " × " + n).join(
      ", "
    );
    rooms[room] = { name, sceneId, summary, tokens };
    return summary;
  }
  for (const t of upper.tokens) t.flags[id] = { mob: t._id, room: 0 };
  const patrol = record(0, upper.name, upper.tokens, upper._id);
  addPage(
    "Как расставить обитателей",
    intro +
      "<h3>Верхняя палуба</h3><p>" +
      patrol +
      " · стр. 10</p><p>@BskPlace[0,deck]</p><h3>Нижняя палуба</h3><p>Выберите раздел по номеру комнаты. «На палубе» создаёт группу в указанном месте на общей карте. «В комнате» создаёт её только на боевой карте. Чтобы сохранить состояние, используйте одну площадку или переходите между подготовленными картами через «Бой в комнате» и «Вернуться на палубу». Перед раскрытием скрытых существ проверьте описание события.</p><p>В комнатах 6, 38 и 39 автор задаёт диапазон. Выбраны 10, 15 и 15 работников. Где число не указано, приведён вариант для игры. Санта начинает в кабинете 13. Перемещения по маршруту и подкрепления определяет ведущий.</p>"
  );
  const sections = new Map([
    [9, "1–9 · Производство и управление"],
    [21, "10–21 · Офисы"],
    [36, "22–36 · Воспоминания и склады"],
    [45, "37–45 · Подарочный сектор"],
    [54, "46–54 · Крылья"]
  ]);
  for (const sc of battles) {
    const f = sc.flags[id].battle;
    const room = f.room;
    const ref = entryOf.get("room-" + room);
    const summary = record(room, ref.title, sc.tokens, sc._id);
    // Если герои прибывают первыми, в первую очередь занимаем клетки вне плана.
    const occupied = p =>
      sc.tokens.some(
        t =>
          p.x < t.x + t.width * 100 &&
          p.x + 100 > t.x &&
          p.y < t.y + t.height * 100 &&
          p.y + 100 > t.y
      );
    f.spots.sort((a, b) => Number(occupied(a)) - Number(occupied(b)));
    const pdf = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]
      .filter((_, i) => room >= [1, 3, 7, 10, 15, 19, 22, 26, 32, 42, 46][i])
      .at(-1);
    const link =
      "@UUID[JournalEntry." +
      ref.entryId +
      ".JournalEntryPage." +
      ref.pageId +
      "]{" +
      ref.title +
      "}";
    rows.push(
      "<h3>" +
        link +
        "</h3><p>Стр. " +
        pdf +
        " · " +
        (summary || "Без постоянных обитателей") +
        "</p>" +
        (summary
          ? "<p>@BskPlace[" + room + ",deck] @BskPlace[" + room + ",battle]</p>"
          : "")
    );
    if (sections.has(room))
      addPage(sections.get(room), rows.splice(0).join(""));
  }
  for (const s of scenes) s.tokens = [];
  return {
    data: { upper: upper._id, lower: lower._id, rooms },
    journal: {
      _id: mkId("entry:deployment"),
      name: "План расстановки · для ведущего",
      pages,
      folder,
      sort: 50000,
      ownership: { default: 0 },
      flags: {},
      _stats: stats()
    }
  };
}
