// Назначить арты НПС («Баржа Санта-Клаусина»).
// Запускает ведущий. Берёт актёров выделенных токенов, без выделения — жителей приключения. Ищет их по названию,
// ставит портрет и токен (случайный вариант из папки категории) из assets/npc модуля.
const MODULE_ID = "santa-claus-barge-remastered";
const BASE = `modules/${MODULE_ID}`;

if (!game.user.isGM) return ui.notifications.warn("Макрос только для ГМа.");
if (!game.modules.get(MODULE_ID)?.active) return ui.notifications.warn(`Модуль ${MODULE_ID} не включён.`);

// Правила применяются сверху вниз, срабатывает первое совпавшее.
// portrait: { cat, file } — файл портрета (file — часть имени, без неё берётся первый из категории);
// token: категория для случайных токенов (wildcard) либо { cat, file } для одного токена.
const one = (match, file) => ({ match, portrait: { cat: "important", file }, token: { cat: "important", file } });
const RULES = [
	one(/Санта.*(фаза\s*3|Сердце)/i, "ice-heart"),
	one(/Рожочек/i, "ice-cream-monster"),
	one(/Санта|Дед\s*Мороз/i, "santa-claus"),
	one(/Распределитель/i, "huge-robot"),
	one(/Миссис\s*Клаус/i, "mrs-claus"),
	one(/Пётр|Петр/i, "ghost"),
	one(/Иуда/i, "goblin-mechanic"),
	// тот же арт, что у актёров модуля (у little-goblin из important свой хозяин — Милашка)
	one(/Гринч/i, "grinch"),
	one(/(^|\s)Норм($|\s)/i, "dragon"),
	one(/Угольн/i, "golem-of-coal"),
	{ match: /голем/i, portrait: { cat: "golems" }, token: "snowmen" },
	{ match: /Мехагном/i, portrait: { cat: "mechagnomes" }, token: "mechagnomes" },
	{ match: /нежить/i, portrait: { cat: "undead" }, token: "undead" },
	{ match: /гоблин/i, portrait: { cat: "goblins" }, token: "goblins" },
	{ match: /Сладк/i, portrait: { cat: "elves-candy" }, token: "elves-candy" },
	{ match: /эльф/i, portrait: { cat: "elves" }, token: "elves" },
];

const manifest = await foundry.utils.fetchJsonWithTimeout(`${BASE}/assets/npc/manifest.json`);
const pick = ({ cat, file }) => {
	const list = manifest[cat] ?? [];
	const hit = file ? list.find((p) => p.includes(file)) : list[0];
	return hit ? `${BASE}/${hit}` : null;
};

const DEFAULT_IMGS = new Set(["icons/svg/mystery-man.svg", "", null, undefined]);
const plan = [];
// если выделены токены, обрабатываются только их актёры, иначе только жители приключения (список показывается в диалоге)
const selected = new Set(canvas.tokens?.controlled.map((t) => t.actor?.id).filter(Boolean));
for (const actor of game.actors) {
	if (selected.size ? !selected.has(actor.id) : !actor.getFlag(MODULE_ID, "imported")) continue;
	// персонажей игроков не трогаем
	if (actor.type !== "npc" || actor.hasPlayerOwner) continue;
	const rule = RULES.find((r) => r.match.test(actor.name));
	if (!rule) continue;
	const portrait = pick(rule.portrait);
	const token = typeof rule.token === "string" ? `${BASE}/assets/tokens/${rule.token}/*.webp` : pick(rule.token)?.replace("/assets/npc/", "/assets/tokens/");
	if (!portrait || !token) continue;
	plan.push({ actor, portrait, token, random: typeof rule.token === "string", hasArt: !DEFAULT_IMGS.has(actor.img) && !actor.img?.includes("mystery-man") });
}

if (!plan.length) {
	return ui.notifications.warn("Не нашёл подходящих актёров. Выделите токены существ, которым нужен арт.");
}

const rows = plan.map((p) => `<li>${foundry.utils.escapeHTML(p.actor.name)}${p.hasArt ? " <em>(уже есть арт)</em>" : ""}</li>`).join("");
const overwrite = await foundry.applications.api.DialogV2.wait({
	window: { title: "Назначить арты НПС" },
	content: `<p>Найдено актёров: <strong>${plan.length}</strong>.</p><ul>${rows}</ul>`,
	buttons: [
		{ action: "empty", label: "Только без арта", default: true, callback: () => false },
		{ action: "all", label: "Заменить всем", callback: () => true },
		{ action: "cancel", label: "Отмена", callback: () => "cancel" },
	],
	rejectClose: false,
});
if (overwrite !== true && overwrite !== false) return;

let done = 0;
for (const p of plan) {
	if (p.hasArt && !overwrite) continue;
	await p.actor.update({
		img: p.portrait,
		"prototypeToken.texture.src": p.token,
		"prototypeToken.randomImg": p.random,
	});
	done++;
}
ui.notifications.info(`Арты назначены: ${done} из ${plan.length}.`);
