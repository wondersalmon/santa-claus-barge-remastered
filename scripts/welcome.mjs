// Окно приветствия и описание анимаций для окна и настроек.
// Пространство имён: animationStatus добавляется в animation.mjs отдельно, его отсутствие не ломает загрузку.
import * as animation from "./animation.mjs";
import { defaultPlayers, importAdventure } from "./import.mjs";
import { MODULE_ID, esc, loadIds } from "./shared.mjs";

export const animationLabel = "Анимации приключения";
export const animationHint =
  "Эффекты Распределителя и смены фаз Санты. Нужны Sequencer и JB2A (Free или Patreon). Без них игровые действия работают без анимаций.";
const { DialogV2 } = foundry.applications.api;

/** Русская строка диагноза анимаций. Основной источник — animationStatus() из animation.mjs. */
export function animationText() {
  try {
    const status = animation.animationStatus?.();
    if (typeof status === "string" && status) return status;
  } catch (error) {
    console.warn(MODULE_ID, error);
  }
  const missing = animation.missingAnimationModules();
  const enabled = game.settings.get(MODULE_ID, "animations");
  if (missing.length)
    return `Недоступны модули: ${missing.join(", ")}. Игровые действия работают без анимаций.`;
  return enabled
    ? "Включены: Sequencer и JB2A активны."
    : "Выключены в настройке. Sequencer и JB2A активны.";
}

export async function openWelcome() {
  if (!game.user.isGM) return;
  const enabled = game.settings.get(MODULE_ID, "animations");
  const ids = await loadIds();
  const content = `
		<div class="bsk-setup">
			<header class="bsk-setup-hero" style="background-image:url('${esc(ids.cover)}')">
				<span class="bsk-kicker">Ваншот для D&amp;D 5e · русский</span>
				<h2>Баржа Санта-Клаусина Remastered</h2>
			</header>
			<ul class="bsk-chips">${ids.facts.map(f => `<li>${esc(f)}</li>`).join("")}</ul>
			${ids.blurb.map(t => `<p class="bsk-blurb">${esc(t)}</p>`).join("")}
			<label class="bsk-option">
				<input type="checkbox" name="landing" checked>
				<span><strong><i class="fa-solid fa-user-secret"></i> Стартовая сцена: сбор заговорщиков</strong>
				<small>Стол Гринча в таверне «Конец Надежды»: у каждого игрока своё досье, герои занимают места, получают штамп «Принят» и бросают характеристики. Можно загрузить позже из компендиума.</small></span>
			</label>
			<label class="bsk-option bsk-players">
				<span><strong><i class="fa-solid fa-users"></i> Сколько игроков</strong>
				<small>От 1 до 6: столько досье будет на столе. Позже число можно изменить в панели «Управление приключением».</small></span>
				<input type="number" name="players" min="1" max="6" step="1" value="${defaultPlayers()}">
			</label>
			<label class="bsk-option">
				<input type="checkbox" name="animations" ${enabled ? "checked" : ""}>
				<span><strong>${animationLabel}</strong>
				<small>${animationHint} <span class="bsk-anim-status" role="status">Сейчас: ${esc(animationText())}</span></small></span>
			</label>
			<p class="bsk-fine">Будут созданы журнал, две палубы с заметками, 54 боевые карты комнат без токенов, актёры и именные персонажи, таблица подарков и плейлист. Откройте журнал «План расстановки · для ведущего» или панель «Управление приключением» для расстановки. Для перехода на боевую карту выберите «Бой в комнате» в панели. Если приключение уже загружено, Foundry спросит подтверждение перед перезаписью.</p>
			<p class="bsk-fine">${esc(ids.recommend)}</p>
			<p class="bsk-fine"><em>${esc(ids.credits)}</em></p>
		</div>`;
  const result = await DialogV2.wait({
    window: {
      title: "Баржа Санта-Клаусина Remastered",
      icon: "fa-solid fa-gift"
    },
    position: { width: 680 },
    classes: ["bsk-welcome-dialog"],
    content,
    buttons: [
      {
        action: "load",
        label: "Загрузить приключение",
        icon: "fa-solid fa-download",
        default: true,
        callback: (ev, button) => ({
          action: "load",
          ...new foundry.applications.ux.FormDataExtended(button.form).object
        })
      },
      {
        action: "later",
        label: "Позже",
        icon: "fa-solid fa-clock",
        callback: () => ({ action: "later" })
      },
      {
        action: "never",
        label: "Больше не показывать",
        icon: "fa-solid fa-eye-slash",
        callback: () => ({ action: "never" })
      }
    ],
    rejectClose: false
  });
  if (result?.action === "load") {
    try {
      await importAdventure({
        landing: !!result.landing,
        animations: !!result.animations,
        players: Math.min(
          6,
          Math.max(1, Math.round(Number(result.players)) || defaultPlayers())
        )
      });
    } catch (err) {
      console.error(`${MODULE_ID} | импорт не удался`, err);
      ui.notifications.error(
        `Баржа Санта-Клаусина Remastered: не удалось загрузить приключение (${err.message}). Откройте компендиум «Баржа Санта-Клаусина Remastered» и импортируйте приключение вручную.`
      );
    }
  } else if (result?.action === "never") {
    await game.settings.set(MODULE_ID, "showWelcome", false);
  }
}
