import globals from "globals";

const rules = {
  "no-undef": "error",
  eqeqeq: ["error", "always", { null: "ignore" }],
  "no-constant-binary-expression": "error",
  "no-dupe-keys": "error",
  "no-duplicate-imports": "error",
  "no-unreachable": "error",
  "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
  "no-var": "error",
  "prefer-const": "error"
};
const foundry = Object.fromEntries(
  [
    "foundry",
    "game",
    "canvas",
    "ui",
    "CONFIG",
    "CONST",
    "Hooks",
    "Roll",
    "ChatMessage",
    "Combat",
    "Macro",
    "PIXI",
    "Sequence",
    "Sequencer"
  ].map(name => [name, "readonly"])
);

export default [
  {
    ignores: ["dist/**", "work/**", "node_modules/**", "tools/**", "macros/**"]
  },
  {
    files: ["**/*.mjs"],
    languageOptions: { ecmaVersion: "latest", sourceType: "module" },
    rules
  },
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: { globals: { ...globals.browser, ...foundry } }
  },
  {
    files: ["build/**/*.mjs", "release/**/*.mjs", "eslint.config.mjs"],
    languageOptions: { globals: globals.node }
  },
  {
    // тесты подменяют глобальные объекты Foundry и document
    files: ["tests/**/*.mjs"],
    languageOptions: {
      globals: { ...globals.node, ...foundry, document: "readonly" }
    }
  }
];
