/** Small exact calculator: fractions, an expression parser, and helpers to show each step. */

export interface Frac {
  n: number;
  d: number;
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));

export function frac(n: number, d = 1): Frac {
  if (!d || !Number.isSafeInteger(n) || !Number.isSafeInteger(d)) throw new Error("Out of range");
  const g = (gcd(n, d) || 1) * Math.sign(d);
  return { n: n / g || 0, d: d / g };
}

export const add = (a: Frac, b: Frac) => frac(a.n * b.d + b.n * a.d, a.d * b.d);
export const neg = (a: Frac) => frac(-a.n, a.d);
export const mul = (a: Frac, b: Frac) => frac(a.n * b.n, a.d * b.d);
export const div = (a: Frac, b: Frac) => frac(a.n * b.d, a.d * b.n);

function parseNumber(text: string): Frac {
  const decimals = text.split(".")[1]?.length ?? 0;
  return frac(Math.round(Number(text) * 10 ** decimals), 10 ** decimals);
}

const isShortDecimal = (d: number) => {
  let rest = d;
  while (rest % 2 === 0) rest /= 2;
  while (rest % 5 === 0) rest /= 5;
  return rest === 1 && d <= 1000;
};

/** Decimals when they end quickly, otherwise a fraction. */
export function show({ n, d }: Frac): string {
  const text = d === 1 || isShortDecimal(d) ? String(Math.abs(n) / d) : `${Math.abs(n)}/${d}`;
  return (n < 0 ? "−" : "") + text;
}

/** Adds a rounded decimal after fractions that never end. */
export const showAnswer = (f: Frac) =>
  isShortDecimal(f.d) ? show(f) : `${show(f)} ≈ ${(f.n / f.d).toFixed(2).replace("-", "−")}`;

export type Op = "+" | "−" | "×" | "÷" | "^";
export type Node =
  | { kind: "num"; value: Frac }
  | { kind: "var"; name: string }
  | { kind: "bin"; op: Op; a: Node; b: Node; grouped?: boolean };

const num = (value: Frac): Node => ({ kind: "num", value });

export function parse(source: string): Node {
  const text = source
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/(\d)\s*[xX]\s*(?=\d)/g, "$1×")
    .replace(/[-–]/g, "−")
    .replace(/\*/g, "×")
    .replace(/\//g, "÷");
  const tokens = text.match(/\d+(?:\.\d+)?|[A-Za-z]|[+−×÷^()]|\S/g) ?? [];
  let at = 0;
  const peek = () => tokens[at];

  function sum(): Node {
    let left = product();
    while (peek() === "+" || peek() === "−") left = { kind: "bin", op: tokens[at++] as Op, a: left, b: product() };
    return left;
  }
  function product(): Node {
    let left = unary();
    for (;;) {
      const next = peek();
      if (next === "×" || next === "÷") left = { kind: "bin", op: tokens[at++] as Op, a: left, b: unary() };
      else if (next === "(" || /^[A-Za-z]$/.test(next ?? "")) left = { kind: "bin", op: "×", a: left, b: power() };
      else return left;
    }
  }
  function unary(): Node {
    if (peek() !== "−") return power();
    at++;
    const inner = unary();
    return inner.kind === "num" ? num(neg(inner.value)) : { kind: "bin", op: "×", a: num(frac(-1)), b: inner };
  }
  function power(): Node {
    const base = atom();
    if (peek() !== "^") return base;
    at++;
    return { kind: "bin", op: "^", a: base, b: atom() };
  }
  function atom(): Node {
    const token = tokens[at++] ?? "";
    if (token === "(") {
      const inner = sum();
      if (tokens[at++] !== ")") throw new Error("Unbalanced brackets");
      return inner.kind === "bin" ? { ...inner, grouped: true } : inner;
    }
    if (/^\d/.test(token)) return num(parseNumber(token));
    if (/^[A-Za-z]$/.test(token)) return { kind: "var", name: token };
    throw new Error(`Unexpected "${token}"`);
  }

  const tree = sum();
  if (at < tokens.length) throw new Error("Unexpected text");
  return tree;
}

function apply(op: Op, a: Frac, b: Frac): Frac {
  if (op === "+") return add(a, b);
  if (op === "−") return add(a, neg(b));
  if (op === "×") return mul(a, b);
  if (op === "÷") return div(a, b);
  if (b.d !== 1 || b.n < 0 || b.n > 12) throw new Error("Unsupported power");
  return Array.from({ length: b.n }).reduce<Frac>((total) => mul(total, a), frac(1));
}

export function write(node: Node): string {
  if (node.kind === "num") return show(node.value);
  if (node.kind === "var") return node.name;
  const right = write(node.b);
  const body =
    node.op === "^"
      ? `${node.a.kind === "num" && (node.a.value.n < 0 || node.a.value.d > 1) ? `(${write(node.a)})` : write(node.a)}${{ "2": "²", "3": "³" }[right] ?? `^${right}`}`
      : `${write(node.a)} ${node.op} ${right.startsWith("−") ? `(${right})` : right}`;
  return node.grouped ? `(${body})` : body;
}

export interface Reduction {
  op: Op;
  /** The part worked out in this step, for example "4 × 5 = 20". */
  part: string;
  /** The whole expression afterwards. */
  after: string;
}

/** Works out a number-only expression one operation at a time: brackets, powers, × ÷, then + −. */
export function reduceSteps(tree: Node): { steps: Reduction[]; result: Frac } {
  const steps: Reduction[] = [];
  const rank = { "^": 3, "×": 2, "÷": 2, "+": 1, "−": 1 };
  let root = tree;
  while (root.kind === "bin") {
    if (steps.length >= 12) throw new Error("Too long");
    let best: { node: Node & { kind: "bin" }; score: number } | null = null;
    const visit = (node: Node, depth: number) => {
      if (node.kind === "var") throw new Error("Not a number");
      if (node.kind !== "bin") return;
      const inside = depth + (node.grouped ? 1 : 0);
      visit(node.a, inside);
      visit(node.b, inside);
      const score = inside * 10 + rank[node.op];
      if (node.a.kind === "num" && node.b.kind === "num" && (!best || score > best.score)) best = { node, score };
    };
    visit(root, 0);
    const target = best!.node as Node & { kind: "bin" };
    if (target.a.kind !== "num" || target.b.kind !== "num") throw new Error("Not a number");
    const value = apply(target.op, target.a.value, target.b.value);
    const swap = (node: Node): Node =>
      node === target ? num(value) : node.kind === "bin" ? { ...node, a: swap(node.a), b: swap(node.b) } : node;
    root = swap(root);
    steps.push({ op: target.op, part: `${write({ ...target, grouped: false })} = ${show(value)}`, after: write(root) });
  }
  if (root.kind !== "num") throw new Error("Not a number");
  return { steps, result: root.value };
}

/** a·x + b */
export interface Linear {
  a: Frac;
  b: Frac;
}

export function toLinear(node: Node): Linear {
  const zero = frac(0);
  if (node.kind === "num") return { a: zero, b: node.value };
  if (node.kind === "var") return { a: frac(1), b: zero };
  const l = toLinear(node.a);
  const r = toLinear(node.b);
  const scale = (x: Linear, k: Frac) => ({ a: mul(x.a, k), b: mul(x.b, k) });
  if (node.op === "+") return { a: add(l.a, r.a), b: add(l.b, r.b) };
  if (node.op === "−") return { a: add(l.a, neg(r.a)), b: add(l.b, neg(r.b)) };
  if (node.op === "×" && !r.a.n) return scale(l, r.b);
  if (node.op === "×" && !l.a.n) return scale(r, l.b);
  if (node.op === "÷" && !r.a.n) return scale(l, div(frac(1), r.b));
  if (node.op === "^" && !l.a.n && !r.a.n) return { a: zero, b: apply("^", l.b, r.b) };
  throw new Error("Not linear");
}

export function writeLinear({ a, b }: Linear, name: string): string {
  if (!a.n) return show(b);
  const size = Math.abs(a.n) === a.d ? "" : a.d === 1 || isShortDecimal(a.d) ? show(frac(Math.abs(a.n), a.d)) : `(${show(frac(Math.abs(a.n), a.d))})`;
  const term = `${a.n < 0 ? "−" : ""}${size}${name}`;
  if (!b.n) return term;
  return `${term} ${b.n < 0 ? "−" : "+"} ${show(frac(Math.abs(b.n), b.d))}`;
}

export function variables(node: Node): string[] {
  if (node.kind === "var") return [node.name];
  return node.kind === "bin" ? [...new Set([...variables(node.a), ...variables(node.b)])] : [];
}
