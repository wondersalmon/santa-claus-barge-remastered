// Минимальная замена DOM: только то, чем пользуются подсказка игроку и окно ведущего.
const camel = s => s.replace(/-(\w)/g, (_, c) => c.toUpperCase());

/** Элемент для кода, который собирает разметку через createElement. */
export class El {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.listeners = {};
    this.className = "";
    this.classList = { add: c => (this.className += " " + c) };
  }
  append(...nodes) {
    for (const node of nodes) {
      const child = node instanceof El ? node : { textContent: node };
      child.parent = this;
      this.children.push(child);
    }
  }
  prepend(...nodes) {
    this.append(...nodes);
  }
  remove() {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter(c => c !== this);
    this.parent = null;
  }
  replaceWith(node) {
    const { parent } = this;
    this.remove();
    parent?.append(node);
  }
  get lastChild() {
    return this.children.at(-1);
  }
  get isConnected() {
    return this === document.body || !!this.parent?.isConnected;
  }
  contains(el) {
    return this.all().includes(el);
  }
  all() {
    return [this, ...this.children.flatMap(c => c.all?.() ?? [c])];
  }
  get textContent() {
    return this.children.map(c => c.textContent).join("");
  }
  set textContent(text) {
    this.children = [{ textContent: text }];
  }
  setAttribute(k, v) {
    this.attributes[k] = v;
  }
  querySelector() {
    return null;
  }
  focus() {
    document.activeElement = this;
  }
  addEventListener(name, fn) {
    this.listeners[name] = fn;
  }
  click() {
    return this.listeners.click?.();
  }
}

export function installDocument() {
  globalThis.document = {
    activeElement: null,
    createElement: tag => new El(tag),
    getElementById: () => null
  };
  document.body = new El("body");
}

// Кнопка из готовой разметки окна ведущего.
function parseButton(html, part) {
  const attributes = Object.fromEntries(
    [...html.match(/^<button([^>]*)>/)[1].matchAll(/([\w-]+)="([^"]*)"/g)].map(
      m => [m[1], m[2]]
    )
  );
  const btn = {
    tagName: "BUTTON",
    part,
    attributes,
    dataset: Object.fromEntries(
      Object.entries(attributes)
        .filter(([k]) => k.startsWith("data-"))
        .map(([k, v]) => [camel(k.slice(5)), v])
    ),
    label: html.replace(/<[^>]+>/g, ""),
    getAttribute: k => attributes[k] ?? null,
    setAttribute: (k, v) => (attributes[k] = v),
    removeAttribute: k => delete attributes[k],
    focus: () => (document.activeElement = btn),
    closest: selector =>
      ({
        "[data-bsk]": btn,
        li: btn.row,
        "[data-part=rooms]": part.name === "rooms" ? part : null
      })[selector] ?? null
  };
  return btn;
}

class Part {
  constructor(name, html) {
    this.name = name;
    this.innerHTML = html;
  }
  get innerHTML() {
    return this.html;
  }
  // Новая разметка — новые кнопки: фокус на прежней кнопке теряется, как в браузере.
  set innerHTML(html) {
    this.html = html;
    this.rows = html
      .split(/(?=<li class="bsk-ctl-room">)/)
      .filter(row => row.includes("<button"))
      .map(row => {
        const li = {};
        li.buttons = (row.match(/<button[\s\S]*?<\/button>/g) ?? []).map(b =>
          Object.assign(parseButton(b, this), { row: li })
        );
        li.querySelectorAll = () => li.buttons;
        return li;
      });
  }
  get buttons() {
    return this.rows.flatMap(row => row.buttons);
  }
}

/** Корень окна ведущего: шапка, счётчик, список комнат и поле поиска из разметки, которую передал модуль. */
export function controlRoot(content) {
  const cut = re => content.match(re)?.[1] ?? "";
  const top = new Part(
    "top",
    cut(/data-part="top">([\s\S]*)<\/div>\s*<section[^>]*bsk-ctl-search/)
  );
  const rooms = new Part(
    "rooms",
    cut(/data-part="rooms"[^>]*>([\s\S]*)<\/ul>/)
  );
  const count = { textContent: cut(/data-part="count"[^>]*>([^<]*)</) };
  const listeners = {};
  const input = {
    tagName: "INPUT",
    dataset: { focus: "search" },
    value: cut(/type="search"[^>]* value="([^"]*)"/),
    matches: selector => selector === "input[type=search]",
    focus: () => (document.activeElement = input),
    addEventListener: (_, fn) => (input.onInput = fn)
  };
  const buttons = () => [...top.buttons, ...rooms.buttons];
  const root = {
    listeners,
    input,
    top,
    rooms,
    count,
    contains: el => el === input || buttons().includes(el),
    addEventListener: (name, fn) => (listeners[name] = fn),
    querySelectorAll: () => rooms.rows,
    querySelector: selector => {
      const fixed = {
        "[data-part=top]": top,
        "[data-part=rooms]": rooms,
        "[data-part=count]": count,
        "[data-focus=search]": input,
        "[data-part=rooms] button": rooms.buttons[0]
      };
      if (selector in fixed) return fixed[selector] ?? null;
      return root.button(selector.match(/^\[data-focus="(.+)"\]$/)[1]) ?? null;
    },
    button: focus => buttons().find(b => b.dataset.focus === focus),
    click: btn => listeners.click({ target: btn, preventDefault() {} }),
    key: key =>
      listeners.keydown({
        key,
        target: document.activeElement,
        preventDefault() {},
        stopPropagation() {}
      })
  };
  return root;
}
