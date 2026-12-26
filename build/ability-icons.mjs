// Стандартные значки Foundry 14. Храним пути, без копирования ресурсов ядра.
const byName = new Map(
  Object.entries({
    Мультиатака: "icons/skills/melee/strikes-sword-triple-gray.webp",
    Рука: "icons/equipment/hand/tech-gauntlet-white-heavy.webp",
    Усыплялка: "icons/magic/control/sleep-bubble-purple.webp",
    Сжимание: "icons/commodities/tech/claw-mechanical.webp",
    "Шаткая конструкция": "icons/magic/symbols/cog-orange-red.webp",
    "Особая конструкция":
      "icons/commodities/tech/gear-wheels-double-steel.webp",
    "Хорошо хватать! (Разносчик)":
      "icons/magic/unholy/hand-grasping-green.webp",
    "Механизм на место! (Ремонтник)":
      "icons/weapons/hammers/shorthammer-double-steel.webp",
    "Спокойствие! (Усыпитель)":
      "icons/magic/nature/symbol-moon-stars-white.webp",
    Линия: "icons/magic/light/beam-horizon-strike-yellow.webp",
    Конус: "icons/magic/fire/blast-jet-stream-embers-red.webp",
    Круг: "icons/commodities/treasure/token-runed-circles-purple.webp",
    Квадрат: "icons/commodities/treasure/glass-cube-teal.webp",
    "Особое перемещение":
      "icons/skills/movement/feet-winged-boots-glowing-yellow.webp",
    "Особые условия": "icons/sundries/scrolls/scroll-runed-tan.webp",
    "Легендарное сопротивление (3/день)":
      "icons/magic/defensive/shield-hex-gold.webp",
    "Помощник (2 легендарных действия)":
      "icons/creatures/magical/construct-golem-robot-blue.webp",
    "Поглощение (3 действия)": "icons/magic/movement/portal-vortex-orange.webp",
    Кусь: "icons/creatures/abilities/mouth-teeth-sharp.webp",
    "Гаечный ключ": "icons/tools/hand/wrench-steel.webp",
    "Бомба (2 раза/день)": "icons/weapons/thrown/bomb-timer.webp",
    "Ловкий побег":
      "icons/creatures/magical/humanoid-silhouette-dashing-blue.webp",
    Снаряжение: "icons/containers/bags/pack-simple-leather.webp",
    "Врождённые заклинания":
      "icons/skills/trades/academics-book-study-runes.webp",
    "Мультиатака (ледяной силач)": "icons/magic/water/strike-ice-blades.webp",
    Кулак: "icons/weapons/fist/fist-knuckles-stone.webp",
    "Самоубийство (снежный весельчак, 1 раз)":
      "icons/magic/water/projectiles-ice-explosion.webp",
    Опционально: "icons/sundries/gaming/dice-runed-tan.webp",
    "Силач (ледяной силач)":
      "icons/magic/control/buff-strength-muscle-damage.webp",
    "Смерть (любой)": "icons/commodities/bones/skull-white-purple.webp",
    "Врождённые заклинания (снежный весельчак)":
      "icons/magic/water/snowflake-ice-gray.webp",
    Электрошокер: "icons/weapons/clubs/baton-energy-stun-silver-yellow.webp",
    "Сладкая палка": "icons/consumables/food/candy-taffy-blue-white.webp",
    "Сахарная пудра в глаза (перезарядка 5–6)":
      "icons/tools/laboratory/powder-red.webp",
    "Призыв малыша чупа-чупса (3/день)":
      "icons/consumables/food/candy-lollipop.webp",
    Рожок: "icons/consumables/grains/waffle-golden-yellow.webp",
    Слабость: "icons/magic/water/heart-ice-freeze.webp",
    "Многофункциональный костюм":
      "icons/equipment/back/cloakcollared-red-gold.webp",
    "Новая фаза": "icons/magic/control/silhouette-hold-change-blue.webp",
    "Заклинание к бою!": "icons/weapons/swords/sword-runed-glowing.webp",
    "Вкусный рожок!": "icons/consumables/food/candy-pattie-pink-white.webp",
    "Постой, отдохни! (2 легендарных действия)":
      "icons/tools/navigation/hourglass.webp",
    "Использование заклинаний": "icons/sundries/books/book-open-red.webp",
    "Действия логова": "icons/environment/settlement/castle.webp",
    "Снеговик!": "icons/magic/water/ice-snowman.webp",
    "Ёлочки!": "icons/environment/wilderness/tree-spruce-green.webp",
    "Прыжочек!": "icons/skills/movement/feet-winged-boots-glowing-yellow.webp",
    "Мешок с подарками": "icons/containers/bags/sack-twisted-leather-red.webp",
    "На подарок!": "icons/containers/chest/chest-simple-box-red.webp",
    "Сядь на коленки к дедушке!": "icons/magic/unholy/hand-grasping-green.webp",
    Луч: "icons/magic/light/beam-rays-red.webp",
    "Скорость (катится)": "icons/commodities/tech/wheel.webp",
    "Дыхание холода": "icons/creatures/abilities/dragon-ice-breath-blue.webp",
    "Сделка? (2 действия)": "icons/skills/social/handshake.webp",
    "Истинное Рождество!": "icons/consumables/meat/heart-organ-red.webp",
    Амфибия: "icons/creatures/fish/fish-shark-swimming.webp",
    Укус: "icons/creatures/abilities/fangs-teeth-bite.webp",
    Коготь: "icons/weapons/fist/claw-red-black.webp",
    "Ядовитое дыхание (перезарядка 5–6)":
      "icons/magic/air/fog-gas-smoke-swirling-yellow.webp",
    "Проворный побег": "icons/equipment/feet/shoes-running.webp",
    Скимитар: "icons/weapons/swords/scimitar-bone.webp",
    "Короткий лук": "icons/weapons/bows/shortbow-white.webp",
    Рапира: "icons/weapons/swords/sword-simple-white.webp",
    "Парирование (реакция)": "icons/skills/melee/swords-parry-block-blue.webp",
    "Эфирное зрение": "icons/creatures/eyes/humanoid-single-purple-blue.webp",
    "Бестелесное перемещение":
      "icons/creatures/magical/spirit-undead-ghost-tan-teal.webp",
    "Иссушающее касание": "icons/magic/unholy/hand-claw-fog-green.webp",
    Эфирность: "icons/magic/air/fog-gas-smoke-swirling-white.webp",
    "Ужасный лик": "icons/magic/control/fear-fright-shadow-monster-red.webp",
    "Одержимость (перезарядка 6)":
      "icons/magic/control/control-influence-puppet.webp",
    "Длинный меч": "icons/weapons/swords/sword-guard-steel-green.webp",
    "Короткий меч": "icons/weapons/swords/shortsword-guard.webp",
    "Тяжёлый арбалет": "icons/weapons/crossbows/crossbow-blue.webp",
    Кинжал: "icons/weapons/thrown/dagger-ringed-steel.webp",
    Заклинания: "icons/sundries/scrolls/scroll-runed-tan.webp",
    Посох: "icons/weapons/staves/staff-spiked.webp",
    "Огненный шар":
      "icons/magic/fire/explosion-fireball-medium-red-orange.webp",
    Инженер: "icons/tools/smithing/anvil.webp",
    "Астральный клинок": "icons/weapons/swords/sword-winged-pink.webp",
    "Звёздный шаг": "icons/skills/movement/portal-silhouette-pink.webp",
    Тревога: "icons/tools/instruments/bell-gold.webp",
    Удар: "icons/weapons/fist/fist-knuckles-spiked-stone.webp",
    Осада: "icons/commodities/stone/boulder-tan.webp",
    "Мягкое подбрюшье": "icons/environment/creatures/bug-worm-teeth-green.webp",
    "Кислотная струя": "icons/magic/acid/projectile-stream-bubbles.webp",
    "Врождённое колдовство": "icons/magic/symbols/rune-sigil-green-purple.webp",
    "Прыжок с разбега": "icons/creatures/mammals/deer-movement-leap-green.webp",
    Безрассудство: "icons/creatures/unholy/demon-horned-winged-laughing.webp",
    "Воображаемая сила": "icons/commodities/biological/organ-brain-red.webp",
    "Невидимость в воде": "icons/magic/water/wave-water-teal.webp",
    "Привязка к воде": "icons/tools/nautical/anchor.webp",
    Сжатие: "icons/magic/water/vortex-water-whirlpool.webp",
    Когти: "icons/weapons/fist/claws-fighting.webp",
    Дубинка: "icons/weapons/clubs/club-simple-stone.webp",
    "Манящая песня": "icons/skills/trades/music-notes-sound-blue.webp",
    "Продолжить песню": "icons/magic/sonic/projectile-sound-rings-wave.webp",
    "Тонкий нюх": "icons/creatures/mammals/wolf-howl-moon-gray.webp",
    Агрессивность: "icons/creatures/abilities/lion-roar-yellow.webp",
    "Страх огня": "icons/magic/fire/flame-burning-eye.webp",
    "Снежный камуфляж": "icons/magic/air/wind-weather-snow-gusts.webp",
    "Леденящий взгляд": "icons/creatures/eyes/humanoid-single-blue.webp",
    "Сопротивление магии":
      "icons/magic/defensive/shield-barrier-glowing-triangle-blue.webp",
    Щупальце: "icons/commodities/biological/tentacle-pink.webp",
    "Облако хаоса": "icons/magic/air/fog-gas-smoke-purple.webp",
    "Ледяная форма": "icons/magic/water/ice-crystal-white.webp",
    "Осколок льда": "icons/magic/water/projectile-ice-shard.webp",
    "Морозный взрыв": "icons/magic/water/barrier-ice-wall-explosion.webp",
    Перевёртыш: "icons/sundries/books/book-mimic.webp",
    Клейкость: "icons/creatures/eyes/slime-single-red.webp",
    "Обманчивая внешность": "icons/containers/chest/chest-worn-oak-tan.webp",
    Борец: "icons/magic/unholy/hand-grasping-green.webp",
    Ложноножка: "icons/creatures/tentacles/tentacle-earth-green.webp",
    "Неизменяемая форма":
      "icons/commodities/treasure/statue-runed-blue-grey.webp",
    Клинок: "icons/weapons/swords/sword-hilt-steel-green.webp",
    Молот: "icons/weapons/hammers/hammer-double-steel.webp",
    Вихрь: "icons/magic/air/wind-tornado-spiral-teal-green.webp",
    "Паровое дыхание": "icons/magic/air/fog-gas-smoke-dense-white.webp",
    "Предсмертная вспышка":
      "icons/magic/fire/explosion-fireball-small-red.webp",
    Украшения: "icons/commodities/treasure/brooch-jewel-gold-blue.webp"
  })
);
const variants = new Map(
  Object.entries({
    "Линия · extra": "icons/magic/lightning/bolt-strike-beam-yellow.webp",
    "Ледяной элементаль · Удар":
      "icons/magic/water/projectile-ice-impact-stone.webp",
    "Пробуждённая ёлка · Удар":
      "icons/consumables/plants/leaf-stem-bush-branch-green-brown.webp",
    "Йети · Когти": "icons/weapons/fist/claw-gauntlet-gray.webp",
    "Рождественский голем · Кулак":
      "icons/magic/water/snowflake-ice-blue-white.webp",
    "Норм · Укус": "icons/creatures/reptiles/snake-fangs-bite-green.webp",
    "Мимик · Укус": "icons/commodities/bones/teeth-sharp-white.webp",
    "Паровой мефит · Когти": "icons/weapons/fist/claw-straight-gold.webp"
  })
);

export function assignAbilityIcons(actors, moduleId) {
  for (const actor of actors) {
    for (const item of actor.items) {
      if (
        !/^(?:systems\/dnd5e\/icons\/svg\/items\/(?:feature|weapon|spell)|icons\/svg\/(?:book|daze|eye))\.svg$/.test(
          item.img
        )
      )
        continue;
      const command = item.flags?.[moduleId]?.command;
      const icon =
        variants.get(item.name + " · " + command) ??
        variants.get(actor.name + " · " + item.name) ??
        byName.get(item.name);
      if (icon) item.img = icon;
    }
  }
}
