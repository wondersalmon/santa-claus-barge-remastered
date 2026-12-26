// Словари и списки заклинаний для актёров из выгрузки.

// Английское имя заклинания (как в выгрузке) -> русское название из PDF.
export const SPELL_RU = {
  Mending: "Починка",
  "Mage Armor": "Магический доспех",
  "Misty Step": "Туманный шаг",
  Prestidigitation: "Фокусы",
  Guidance: "Наставление",
  "Faerie Fire": "Сияние фей",
  Invisibility: "Невидимость",
  "Magnify Gravity": "Притяжение",
  Sleep: "Сон",
  Entangle: "Опутывание",
  "Frost Fingers": "Ледяные пальцы",
  Command: "Приказ",
  "Shield of Faith": "Щит веры",
  "Booming Blade": "Громовой клинок",
  "Ray of Frost": "Ледяной луч",
  Shield: "Щит",
  "Dragon's Breath": "Дыхание дракона (холод)",
  Thunderwave: "Громовая волна",
  Grease: "Скольжение",
  Haste: "Ускорение",
  "Wrathful Smite": "Гневная кара",
  "Thunderous Smite": "Громовая кара",
  "Searing Smite": "Палящая кара",
  "Shining Smite": "Клеймящая кара",
  "Blinding Smite": "Ослепляющая кара",
  "Staggering Smite": "Оглушающая кара",
  Wish: "Желание",
  "Detect Thoughts": "Чтение мыслей",
  "True Seeing": "Истинное зрение",
  "Wall of Ice": "Ледяная стена",
  "Cone of Cold": "Конус холода",
  "Ice Storm": "Град",
  "Fire Bolt": "Огненный снаряд",
  "Burning Hands": "Огненные ладони",
  "Disguise Self": "Маскировка",
  Light: "Свет",
  "Mage Hand": "Волшебная рука",
  "Detect Magic": "Обнаружение магии",
  "Magic Missile": "Волшебная стрела",
  Suggestion: "Внушение",
  Counterspell: "Контрзаклинание",
  Fireball: "Огненный шар",
  Fly: "Полёт",
  "Greater Invisibility": "Высшая невидимость"
};
// 5etools-текст в описании умения -> русские названия (для списка в «Врождённых заклинаниях»).
export const SPELL_TEXT_RU = {
  mending: "починка",
  "mage armor": "магический доспех",
  "misty step": "туманный шаг",
  prestidigitation: "фокусы",
  guidance: "наставление",
  "faerie fire": "сияние фей",
  invisibility: "невидимость",
  "magnify gravity": "притяжение",
  sleep: "сон",
  entangle: "опутывание",
  "frost fingers": "ледяные пальцы",
  command: "приказ",
  "shield of faith": "щит веры",
  "booming blade": "громовой клинок",
  "ray of frost": "ледяной луч",
  shield: "щит",
  "dragon's breath": "дыхание дракона (холод)",
  thunderwave: "громовая волна",
  grease: "скольжение",
  haste: "ускорение",
  "wrathful smite": "гневная кара",
  "thunderous smite": "громовая кара",
  "searing smite": "палящая кара",
  "branding smite": "клеймящая кара",
  "shining smite": "клеймящая кара",
  "blinding smite": "ослепляющая кара",
  "staggering smite": "оглушающая кара",
  wish: "желание",
  "detect thoughts": "чтение мыслей",
  "true seeing": "истинное зрение",
  "wall of ice": "ледяная стена",
  "cone of cold": "конус холода",
  "ice storm": "град"
};

// Заклинания по актёрам: uses = null -> неограниченно, число -> раз в день.
export const SPELLS = {
  "Рождественский гоблин": [
    { uses: null, spells: ["Mending"] },
    { uses: 1, spells: ["Mage Armor", "Misty Step"] }
  ],
  "Рождественский эльф «Сладкая Дама»": [
    { uses: null, spells: ["Prestidigitation", "Guidance"] },
    {
      uses: 1,
      spells: ["Mage Armor", "Faerie Fire", "Invisibility", "Magnify Gravity"]
    }
  ],
  "Рождественский голем": [
    { uses: 2, spells: ["Sleep", "Entangle", "Frost Fingers"] }
  ],
  Мехагном: [{ uses: null, spells: ["Command"] }],
  "Санта Клаус, фаза 1 (Рожочек)": [
    {
      uses: null,
      spells: ["Mage Armor", "Shield of Faith", "Booming Blade", "Ray of Frost"]
    },
    { uses: 3, spells: ["Shield", "Dragon's Breath", "Thunderwave", "Grease"] },
    { uses: 1, spells: ["Haste"] }
  ],
  "Санта Клаус, фаза 2 (Дед)": [
    {
      uses: 3,
      spells: ["Wrathful Smite", "Thunderous Smite", "Searing Smite"]
    },
    { uses: 1, spells: ["Shining Smite", "Blinding Smite", "Staggering Smite"] }
  ],
  "Санта Клаус, фаза 3 (Сердце)": [
    { uses: null, spells: ["Wish"] },
    {
      uses: 3,
      spells: [
        "Detect Thoughts",
        "True Seeing",
        "Wall of Ice",
        "Cone of Cold",
        "Ice Storm"
      ]
    }
  ]
};
