import { MODULE_ID, loadIds } from "./shared.mjs";
const KEY = "landingText";
const STAGE_WIDTH = 1920;
const STAGE_HEIGHT = 1080;
const lines = [
  {
    key: "heading",
    label: "Заголовок",
    initial: "Баржа Санта-Клаусина",
    limit: 42,
    y: 80,
    size: 62,
    width: 820,
    color: 0xf3ecdc
  },
  {
    key: "subtitle",
    label: "Место и время",
    initial: "ТАВЕРНА «КОНЕЦ НАДЕЖДЫ» · ЗАДНЯЯ КОМНАТА · ПОЛНОЧЬ",
    limit: 88,
    y: 145,
    size: 24,
    width: 1500,
    color: 0xd6c28a
  },
  {
    key: "hint",
    label: "Подсказка под досье",
    initial: "Ведущий расставит героев по досье макросом",
    limit: 110,
    y: 895,
    size: 22,
    width: 1580,
    color: 0xf3ecdc
  }
];

export function landingText(data = {}) {
  return Object.fromEntries(
    lines.map(({ key, initial, limit }) => [
      key,
      typeof data?.[key] === "string"
        ? data[key].trim().slice(0, limit)
        : initial
    ])
  );
}

// Состояние строк редактора без Foundry: длина, скрытие (пустая строка) и отличие от сохранённого текста.
export function landingTextStatus(values = {}, saved = {}) {
  const now = landingText(values),
    was = landingText(saved);
  return lines.map(({ key, label, limit }) => ({
    key,
    label,
    limit,
    length: now[key].length,
    hidden: !now[key],
    changed: now[key] !== was[key]
  }));
}

export function registerLandingText(redraw) {
  game.settings.register(MODULE_ID, KEY, {
    scope: "world",
    config: false,
    type: Object,
    default: landingText(),
    onChange: redraw
  });
}

export function drawLandingText(layer) {
  const values = landingText(game.settings.get(MODULE_ID, KEY));
  for (const { key, size, color, width, y } of lines) {
    if (!values[key]) continue;
    const text = new PIXI.Text(values[key], {
      fontFamily: "Georgia, serif",
      fontSize: size,
      fill: color,
      letterSpacing: key === "subtitle" ? 3 : 0
    });
    text.anchor.set(0.5);
    text.position.set(960, y);
    if (text.width > width) text.scale.set(width / text.width);
    layer.addChild(text);
  }
}

// Раскладки стартовой сцены (1–6 мест) для фона предпросмотра; без ids.json предпросмотр остаётся без фона.
async function loadLayouts() {
  try {
    const ids = await loadIds();
    const variants = ids?.landingVariants ?? {};
    const current =
      Number(
        game.scenes.get(ids?.sceneLanding)?.getFlag(MODULE_ID, "players")
      ) || 0;
    return { variants, current };
  } catch {
    return { variants: {}, current: 0 };
  }
}

const seatsLabel = n =>
  `${n} ${n % 10 === 1 && n % 100 !== 11 ? "место" : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? "места" : "мест"}`;
const hex = color => `#${color.toString(16).padStart(6, "0")}`;
const pct = value => `${Math.round(value * 10000) / 100}`;

let editorDialog = null;
let editorOpening = false;

export async function editLanding() {
  if (!game.user.isGM) return;
  // повторный вызов макроса не открывает второе окно
  if (editorDialog?.rendered) return void editorDialog.bringToFront?.();
  if (editorOpening) return;
  editorOpening = true;
  let result,
    resizeWatch = null;
  const saved = landingText(game.settings.get(MODULE_ID, KEY));
  try {
    const { variants, current } = await loadLayouts();
    const counts = Object.keys(variants)
      .map(Number)
      .filter(n => n > 0 && variants[n]?.image)
      .sort((a, b) => a - b);
    const layout = counts.includes(current) ? current : counts.at(-1);
    const read = form =>
      landingText(
        Object.fromEntries(
          lines.map(({ key }) => [key, form.elements.namedItem(key).value])
        )
      );
    const layoutField = counts.length
      ? `<div class="bsk-editor-layout">
				<label for="bsk-layout">Раскладка для предпросмотра</label>
				<select id="bsk-layout" aria-describedby="bsk-layout-note">${counts.map(n => `<option value="${n}"${n === layout ? " selected" : ""}>${seatsLabel(n)}${n === current ? " (сейчас на сцене)" : ""}</option>`).join("")}</select>
				<small id="bsk-layout-note">Меняет только фон предпросмотра, число мест на сцене остаётся прежним.</small>
			</div>`
      : "";
    result = await foundry.applications.api.DialogV2.wait({
      window: {
        title: "Оформить стартовую сцену",
        icon: "fa-solid fa-pen-nib"
      },
      position: { width: 600 },
      content: `<div class="bsk-editor bsk-editor-qol">
				${layoutField}
				<div class="bsk-stage" aria-hidden="true">
					${lines.map(({ key, y, size, color }) => `<span class="bsk-stage-line" data-line="${key}" style="top:${pct(y / STAGE_HEIGHT)}%;font-size:${pct(size / STAGE_WIDTH)}cqw;color:${hex(color)}${key === "subtitle" ? `;letter-spacing:${pct(3 / STAGE_WIDTH)}cqw` : ""}"></span>`).join("")}
				</div>
				${lines
          .map(
            ({ key, label, limit }) => `<div class="bsk-editor-field">
					<label for="bsk-${key}">${label}</label>
					<input id="bsk-${key}" name="${key}" type="text" maxlength="${limit}" autocomplete="off" spellcheck="true" aria-describedby="bsk-${key}-meta">
					<small id="bsk-${key}-meta" class="bsk-editor-meta"></small>
				</div>`
          )
          .join("")}
				<p class="bsk-editor-status" role="status" aria-live="polite"></p>
				<p class="bsk-editor-note">Оставьте строку пустой, чтобы скрыть её. Игроки увидят текст на сцене «Добро пожаловать» только после кнопки «Сохранить». «Отмена», Esc и закрытие окна ничего не меняют.</p>
				<div class="bsk-editor-actions">
					<button type="button" data-revert><i class="fa-solid fa-rotate-left" aria-hidden="true"></i> Вернуть сохранённый текст</button>
					<button type="button" data-restore><i class="fa-solid fa-scroll" aria-hidden="true"></i> Вернуть исходный текст</button>
				</div>
			</div>`,
      render: (_, dialog) => {
        editorDialog = dialog;
        const root = dialog.element.querySelector(".bsk-editor");
        const form = root.closest("form");
        const stage = root.querySelector(".bsk-stage");
        const status = root.querySelector(".bsk-editor-status");
        const select = root.querySelector("#bsk-layout");
        const spans = Object.fromEntries(
          lines.map(({ key }) => [
            key,
            stage.querySelector(`[data-line="${key}"]`)
          ])
        );
        const setLayout = () => {
          const image = variants[select?.value]?.image;
          stage.style.backgroundImage = image
            ? `url(${JSON.stringify(image)})`
            : "";
          stage.classList.toggle("has-image", !!image);
        };
        // Как на холсте: строка шире своей полосы уменьшается целиком; считаем по ширине предпросмотра.
        const fitLine = ({ key, width, label }, value) => {
          const span = spans[key];
          span.classList.toggle("is-hidden", !value);
          span.textContent = value || `‹${label}: строка скрыта›`;
          span.style.transform = "translate(-50%, -50%)";
          const box = stage.clientWidth;
          const natural = span.offsetWidth;
          const limit = (width / STAGE_WIDTH) * box;
          const ratio = value && box && natural > limit ? limit / natural : 1;
          if (ratio < 1) span.style.transform += ` scale(${ratio.toFixed(4)})`;
          span.classList.toggle("is-squeezed", ratio < 1);
          return ratio;
        };
        const refresh = () => {
          const values = read(form);
          const state = landingTextStatus(values, saved);
          lines.forEach((line, i) => {
            const s = state[i];
            const ratio = fitLine(line, values[line.key]);
            const parts = [`${s.length} / ${s.limit} знаков`];
            if (s.hidden) parts.push("скрыта: поле пустое");
            if (s.changed) parts.push("изменено, не сохранено");
            if (ratio < 1)
              parts.push(
                `не помещается: шрифт уменьшится примерно до ${Math.round(ratio * 100)}%${ratio < 0.7 ? ", лучше сократить" : ""}`
              );
            const meta = root.querySelector(`#bsk-${line.key}-meta`);
            meta.textContent = parts.join(" · ");
            meta.classList.toggle("is-warn", ratio < 1);
            meta.classList.toggle("is-changed", s.changed);
            form.elements
              .namedItem(line.key)
              .toggleAttribute("aria-invalid", ratio < 0.7);
          });
          const dirty = state.filter(s => s.changed).length;
          status.textContent = dirty
            ? `Не сохранено строк: ${dirty}. Игроки пока видят прежний текст.`
            : "Изменений нет: показан сохранённый текст.";
          status.classList.toggle("is-dirty", !!dirty);
        };
        const fill = values => {
          for (const { key } of lines)
            form.elements.namedItem(key).value = values[key];
          refresh();
        };
        setLayout();
        fill(saved);
        root.addEventListener("input", refresh);
        select?.addEventListener("change", () => {
          setLayout();
          refresh();
        });
        root
          .querySelector("[data-revert]")
          .addEventListener("click", () => fill(saved));
        root
          .querySelector("[data-restore]")
          .addEventListener("click", () => fill(landingText()));
        if (typeof ResizeObserver === "function") {
          resizeWatch = new ResizeObserver(() => refresh());
          resizeWatch.observe(stage);
        }
        document.fonts?.ready?.then(() => {
          if (stage.isConnected) refresh();
        });
        form.elements.namedItem(lines[0].key)?.focus();
      },
      buttons: [
        {
          action: "save",
          label: "Сохранить",
          icon: "fa-solid fa-floppy-disk",
          default: true,
          callback: (_, button) => read(button.form)
        },
        {
          action: "cancel",
          label: "Отмена",
          icon: "fa-solid fa-xmark",
          callback: () => false
        }
      ],
      rejectClose: false
    });
  } finally {
    resizeWatch?.disconnect();
    editorOpening = false;
    editorDialog = null;
  }
  if (!result || !game.user.isGM) return;
  if (!landingTextStatus(result, saved).some(s => s.changed))
    return ui.notifications.info("Текст стартовой сцены не изменился.");
  await game.settings.set(MODULE_ID, KEY, result);
  ui.notifications.info("Текст стартовой сцены сохранён.");
}
