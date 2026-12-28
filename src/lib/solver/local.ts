import { splitSentences } from "@/lib/text";
import type { Lang } from "@/lib/types";
import {
  add, div, frac, mul, neg, parse, reduceSteps, show, showAnswer, toLinear, variables, writeLinear,
  type Frac, type Op,
} from "./algebra";
import type { Solution, SolutionStep, SolveRequest } from "./schema";

/**
 * Works without any key or connection. It solves arithmetic, linear equations and one-formula
 * problems exactly. Anything else gets a study guide with no answer, because a wrong answer is
 * worse than none.
 */
export function solveLocally(request: SolveRequest): Solution {
  for (const attempt of [solveExpressions, solveFormula]) {
    try {
      const solution = attempt(request);
      if (solution) return solution;
    } catch {
      // Outside what this solver understands.
    }
  }
  return studyGuide(request);
}

type Draft = Omit<SolutionStep, "stepNumber">;
const numbered = (steps: Draft[]): SolutionStep[] => steps.map((s, i) => ({ stepNumber: i + 1, ...s }));

// ---------------------------------------------------------------- Arithmetic and linear equations

const RUN =
  /(?:\d+(?:\.\d+)?|[+\-−–×÷*/^()=²³]|(?<![A-Za-z'’\d])[A-Za-z](?![A-Za-z'’])|(?<=\d)[A-Za-z](?![A-Za-z'’])|[ \t])+/g;

/** Any other word means the question asks for more than the bare calculation. */
const PLAIN_WORDS = new Set(
  ("solve find the value of then and equation equations calculate simplify evaluate compute work out following what is for please answer question " +
    "കണ്ടുപിടിക്കുക കണക്കാക്കുക കണ്ടെത്തുക പരിഹരിക്കുക ലഘൂകരിക്കുക വില വിലയെന്ത് എന്ത് എന്താണ് എത്ര എത്രയാണ് ന്റെ യുടെ സമവാക്യം തുടർന്ന് പിന്നെ").split(" "),
);

function solveExpressions({ question, language }: SolveRequest): Solution | null {
  const text = question.replace(/^\s*(?:Q\s*\d*\s*[.):]|\(?\d{1,2}\)|\d{1,2}\.(?=\s))\s*/gim, "");
  const ml = language === "ml";
  const problems: string[] = [];
  const rest = text.replace(RUN, (raw) => {
    const run = raw.trim().replace(/=\s*$/, "").trim();
    if (!/[+\-−–×÷*/^=²³]|\d\s*x\s*\d/.test(run)) {
      if (/\d/.test(run)) throw new Error("A number the solver does not understand");
      return " ";
    }
    problems.push(run);
    return " ";
  });
  if (!problems.length || problems.length > 3) return null;
  if (/[^\p{L}\p{M}\s\u200c\u200d.,;:?!"'’]/u.test(rest)) return null;
  const words = rest.toLowerCase().split(/[^\p{L}\p{M}\u200c\u200d]+/u).filter(Boolean);
  if (!words.every((w) => PLAIN_WORDS.has(w))) return null;

  const solved = problems.map((p) => (p.includes("=") ? solveEquation(p, ml) : solveArithmetic(p, ml)));
  const equations = problems.filter((p) => p.includes("="));
  return {
    title: equations.length ? (ml ? "സമവാക്യം പരിഹരിക്കാം" : "Solve the equation") : ml ? "കണക്കുകൂട്ടാം" : "Work out the value",
    given: problems,
    formula: equations.length
      ? ml
        ? "ഇരുവശത്തും ഒരേ ക്രിയ ചെയ്യുക"
        : "Do the same thing to both sides"
      : ml
        ? "ക്രമം: ബ്രാക്കറ്റ്, ഘാതം, × ÷, + −"
        : "Order: brackets, powers, × ÷, then + −",
    steps: numbered(solved.flatMap((s) => s.steps)),
    finalAnswer: solved.map((s) => s.answer).join(",  "),
    source: "exact",
  };
}

function solveArithmetic(problem: string, ml: boolean) {
  const { steps, result } = reduceSteps(parse(problem));
  if (!steps.length) throw new Error("Nothing to work out");
  const names: Record<Op, [string, string]> = {
    "+": ["Add", "കൂട്ടുക"],
    "−": ["Subtract", "കുറയ്ക്കുക"],
    "×": ["Multiply", "ഗുണിക്കുക"],
    "÷": ["Divide", "ഹരിക്കുക"],
    "^": ["Work out the power", "ഘാതം കണക്കാക്കുക"],
  };
  return {
    steps: steps.map((s, i): Draft => {
      const last = i === steps.length - 1;
      return {
        heading: names[s.op][ml ? 1 : 0],
        working: s.part,
        explanation: last
          ? ml
            ? "ഇതാണ് ഉത്തരം."
            : "That is the answer."
          : ml
            ? `ഇപ്പോൾ ബാക്കിയുള്ളത് ${s.after}`
            : `Now we have ${s.after}`,
      };
    }),
    answer: `${problem.replace(/\*/g, "×")} = ${showAnswer(result)}`,
  };
}

function solveEquation(problem: string, ml: boolean) {
  const sides = problem.split("=");
  if (sides.length !== 2) throw new Error("Not one equation");
  const [leftTree, rightTree] = sides.map(parse);
  const names = [...new Set([...variables(leftTree), ...variables(rightTree)])];
  if (names.length !== 1) throw new Error("Needs exactly one unknown");
  if (leftTree.kind === "var" && rightTree.kind === "num") throw new Error("Already solved");
  const x = names[0];
  const original = { left: toLinear(leftTree), right: toLinear(rightTree) };
  let { left, right } = original;
  if (left.a.n === right.a.n && left.a.d === right.a.d) throw new Error("No single answer");

  const steps: Draft[] = [];
  const line = () => `${writeLinear(left, x)} = ${writeLinear(right, x)}`;
  const squash = (s: string) => s.replace(/\s/g, "").replace(/[-–]/g, "−");
  if (squash(line()) !== squash(problem))
    steps.push({
      heading: ml ? "ലഘൂകരിക്കുക" : "Simplify both sides",
      working: line(),
      explanation: ml ? "ബ്രാക്കറ്റുകൾ തുറന്ന് സമാന പദങ്ങൾ ചേർക്കുക." : "Open any brackets and join like terms.",
    });

  // Keep the unknown on the side that already has it.
  if (!left.a.n) [left, right] = [right, left];

  const move = (term: Frac, label: string) => {
    const positive = term.n > 0;
    const size = label.replace(/^−/, "");
    return ml
      ? `ഇരുവശത്തും ${size} ${positive ? "കുറയ്ക്കുക" : "കൂട്ടുക"}`
      : `${positive ? "Subtract" : "Add"} ${size} ${positive ? "from" : "to"} both sides`;
  };
  if (right.a.n) {
    const heading = move(right.a, writeLinear({ a: right.a, b: frac(0) }, x));
    left = { a: add(left.a, neg(right.a)), b: left.b };
    right = { a: frac(0), b: right.b };
    steps.push({
      heading,
      working: line(),
      explanation: ml ? `ഇപ്പോൾ ${x} ഒരു വശത്ത് മാത്രം.` : `Now ${x} is on one side only.`,
    });
  }
  if (left.b.n) {
    const heading = move(left.b, show(left.b));
    const working = `${writeLinear({ a: left.a, b: frac(0) }, x)} = ${show(right.b)} ${left.b.n > 0 ? "−" : "+"} ${show(frac(Math.abs(left.b.n), left.b.d))}`;
    right = { a: frac(0), b: add(right.b, neg(left.b)) };
    left = { a: left.a, b: frac(0) };
    steps.push({
      heading,
      working: `${working} = ${show(right.b)}`,
      explanation: ml ? `ഇതോടെ ${x} ഉള്ള പദം തനിച്ചാകും.` : `This leaves the ${x} term by itself.`,
    });
  }
  const answer = div(right.b, left.a);
  if (left.a.n !== left.a.d) {
    const by = show(left.a);
    steps.push({
      heading: ml ? `ഇരുവശവും ${by} കൊണ്ട് ഹരിക്കുക` : `Divide both sides by ${by}`,
      working: `${x} = ${show(right.b)} ÷ ${by.startsWith("−") ? `(${by})` : by} = ${showAnswer(answer)}`,
      explanation: ml ? `ഇതോടെ ${x} കിട്ടും.` : `This gives ${x} on its own.`,
    });
  }
  const value = (side: { a: Frac; b: Frac }) => show(add(mul(side.a, answer), side.b));
  steps.push({
    heading: ml ? "ഉത്തരം പരിശോധിക്കുക" : "Check the answer",
    working: `${value(original.left)} = ${value(original.right)}`,
    explanation: ml
      ? `${x} = ${show(answer)} ആദ്യ സമവാക്യത്തിൽ വെച്ചാൽ ഇരുവശവും തുല്യമാണ്.`
      : `Put ${x} = ${show(answer)} back into the first equation. Both sides match.`,
  });
  return { steps, answer: `${x} = ${showAnswer(answer)}` };
}

// ---------------------------------------------------------------- One-formula science problems

type Quantity = "distance" | "time" | "speed" | "mass" | "acceleration" | "force" | "voltage" | "current" | "resistance" | "power" | "work" | "volume" | "density";

const QUANTITIES: Record<Quantity, { symbol: string; en: string; ml: string; ask: RegExp }> = {
  distance: { symbol: "d", en: "distance", ml: "ദൂരം", ask: /distance|how far|ദൂര/i },
  time: { symbol: "t", en: "time", ml: "സമയം", ask: /\btime\b|how long|സമയ/i },
  speed: { symbol: "v", en: "speed", ml: "വേഗം", ask: /speed|velocity|how fast|വേഗ/i },
  mass: { symbol: "m", en: "mass", ml: "പിണ്ഡം", ask: /\bmass\b|പിണ്ഡ|മാസ്/i },
  acceleration: { symbol: "a", en: "acceleration", ml: "ത്വരണം", ask: /acceleration|ത്വരണ/i },
  force: { symbol: "F", en: "force", ml: "ബലം", ask: /\bforce\b|ബല/i },
  voltage: { symbol: "V", en: "voltage", ml: "വോൾട്ടേജ്", ask: /voltage|potential difference|വോൾട്ടേജ/i },
  current: { symbol: "I", en: "current", ml: "വൈദ്യുതധാര", ask: /\bcurrent\b|ധാര|കറന്റ/i },
  resistance: { symbol: "R", en: "resistance", ml: "പ്രതിരോധം", ask: /resistance|പ്രതിരോധ/i },
  power: { symbol: "P", en: "power", ml: "പവർ", ask: /\bpower\b|പവർ/i },
  work: { symbol: "W", en: "work done", ml: "പ്രവൃത്തി", ask: /\bwork\b|പ്രവൃത്തി/i },
  volume: { symbol: "V", en: "volume", ml: "വ്യാപ്തം", ask: /\bvolume\b|വ്യാപ്ത/i },
  density: { symbol: "ρ", en: "density", ml: "സാന്ദ്രത", ask: /density|സാന്ദ്രത/i },
};

/** product = left × right, in units that already agree. */
interface Law {
  product: [Quantity, string];
  left: [Quantity, string];
  right: [Quantity, string];
}
const LAWS: Law[] = [
  { product: ["distance", "km"], left: ["speed", "km/h"], right: ["time", "h"] },
  { product: ["distance", "m"], left: ["speed", "m/s"], right: ["time", "s"] },
  { product: ["force", "N"], left: ["mass", "kg"], right: ["acceleration", "m/s²"] },
  { product: ["voltage", "V"], left: ["current", "A"], right: ["resistance", "Ω"] },
  { product: ["power", "W"], left: ["voltage", "V"], right: ["current", "A"] },
  { product: ["work", "J"], left: ["force", "N"], right: ["distance", "m"] },
  { product: ["mass", "kg"], left: ["density", "kg/m³"], right: ["volume", "m³"] },
  { product: ["mass", "g"], left: ["density", "g/cm³"], right: ["volume", "cm³"] },
];

// Longest first, so "km/h" is not read as "km".
const UNITS: [unit: string, pattern: string][] = [
  ["kg/m³", "kg\\s?/\\s?m(?:³|\\^?3)"],
  ["g/cm³", "g\\s?/\\s?cm(?:³|\\^?3)"],
  ["km/h", "km\\s?/\\s?hr?|kmph|kilomet(?:re|er)s? per hour"],
  ["m/s²", "m\\s?/\\s?s(?:²|\\^?2)|met(?:re|er)s? per second squared"],
  ["m/s", "m\\s?/\\s?s|met(?:re|er)s? per second"],
  ["cm³", "cm(?:³|\\^?3)"],
  ["m³", "m(?:³|\\^?3)"],
  ["km", "km|kilomet(?:re|er)s?|കിലോമീറ്റ[ർറ][\\p{L}\\p{M}]*"],
  ["kg", "kg|kilograms?|കിലോഗ്രാ[ംമ][\\p{L}\\p{M}]*"],
  ["h", "h|hrs?|hours?|മണിക്കൂ[ർറ][\\p{L}\\p{M}]*"],
  ["s", "s|secs?|seconds?|സെക്ക[ൻന][ഡ്റ്]*[\\p{L}\\p{M}]*"],
  ["Ω", "Ω|ohms?"],
  ["A", "A|amps?|amperes?"],
  ["V", "V|volts?"],
  ["W", "W|watts?"],
  ["N", "N|newtons?"],
  ["J", "J|joules?"],
  ["g", "g|grams?"],
  ["m", "m|met(?:re|er)s?|മീറ്റ[ർറ][\\p{L}\\p{M}]*"],
];

interface Measurement {
  value: Frac;
  unit: string;
}

/** Every number in the text with its unit, or null if any number has no unit we know. */
function measurements(text: string): Measurement[] | null {
  const found: Measurement[] = [];
  const numbers = /\d+(?:\.\d+)?/g;
  for (let match = numbers.exec(text); match; match = numbers.exec(text)) {
    const after = text.slice(match.index + match[0].length);
    const hit = UNITS.map(([unit, pattern]) => ({
      unit,
      length: new RegExp(`^\\s*-?(?:${pattern})(?![\\p{L}\\p{M}\\d/^²³])`, "u").exec(after)?.[0].length ?? 0,
    })).find((u) => u.length);
    if (!hit) return null;
    const decimals = match[0].split(".")[1]?.length ?? 0;
    found.push({ value: frac(Math.round(Number(match[0]) * 10 ** decimals), 10 ** decimals), unit: hit.unit });
    numbers.lastIndex = match.index + match[0].length + hit.length;
  }
  return found;
}

function solveFormula({ question, language }: SolveRequest): Solution | null {
  const ml = language === "ml";
  const values = measurements(question);
  // More numbers, or motion that changes, needs more than one formula.
  if (values?.length !== 2 || /\brest\b|uniformly|initial|final|average|another|stops?\b|വിശ്രമ|ശരാശരി/i.test(question))
    return null;
  for (const law of LAWS) {
    const parts = [law.product, law.left, law.right];
    const known = parts.map(([, unit]) => values.find((v) => v.unit === unit));
    const missing = known.findIndex((k) => !k);
    if (known.filter(Boolean).length !== 2 || values[0].unit === values[1].unit) continue;
    const [target, unit] = parts[missing];
    const info = QUANTITIES[target];
    // The question must actually ask for the missing quantity.
    const asks = question.split(/(?<=[.!?])\s+/).filter((s) => /\?|find|calculate|what|how|determine|കണ്ട|കണക്കാക്ക|എത്ര|എന്ത/i.test(s));
    if (!asks.some((s) => info.ask.test(s))) continue;

    const symbol = (q: Quantity) => QUANTITIES[q].symbol;
    const name = (q: Quantity) => (ml ? QUANTITIES[q].ml : QUANTITIES[q].en);
    const [product, left, right] = parts.map(([q]) => symbol(q));
    const base = `${product} = ${left} × ${right}`;
    const put = (i: number) => `${show(known[i]!.value)} ${parts[i][1]}`;
    const other = missing === 1 ? 2 : 1;
    const arranged = missing === 0 ? base : `${symbol(target)} = ${product} ÷ ${symbol(parts[other][0])}`;
    const sum = missing === 0 ? `${put(1)} × ${put(2)}` : `${put(0)} ÷ ${put(other)}`;
    const result = missing === 0 ? mul(known[1]!.value, known[2]!.value) : div(known[0]!.value, known[other]!.value);
    const answer = `${symbol(target)} = ${showAnswer(result)} ${unit}`;
    const steps: Draft[] = [];
    if (missing !== 0)
      steps.push({
        heading: ml ? "സൂത്രവാക്യം മാറ്റിയെഴുതുക" : "Rearrange the formula",
        working: arranged,
        explanation: ml ? `നമുക്ക് വേണ്ടത് ${name(target)} ആണ്.` : `We want the ${name(target)}, so put it on its own.`,
      });
    steps.push(
      {
        heading: ml ? "വിലകൾ ചേർക്കുക" : "Put in the values",
        working: `${symbol(target)} = ${sum}`,
        explanation: ml ? "യൂണിറ്റുകൾ പരസ്പരം യോജിക്കുന്നുണ്ട്." : "The units already match, so no conversion is needed.",
      },
      {
        heading: ml ? "കണക്കാക്കുക" : "Work it out",
        working: answer,
        explanation: ml ? `${name(target)}: ${showAnswer(result)} ${unit}.` : `The ${name(target)} is ${showAnswer(result)} ${unit}.`,
      },
    );
    return {
      title: ml ? `${name(target)} കണ്ടെത്താം` : `Find the ${name(target)}`,
      given: parts.flatMap(([q], i) => (known[i] ? [`${name(q)}: ${symbol(q)} = ${put(i)}`] : [])),
      formula: base,
      steps: numbered(steps),
      finalAnswer: answer,
      scienceSummary: {
        definitions: parts.map(([q, u]) => ({ term: symbol(q), meaning: `${name(q)} (${u})` })),
        formulas: [base],
        flow: [],
      },
      source: "exact",
    };
  }
  return null;
}

// ---------------------------------------------------------------- Study guide

const GLOSSARY: { match: RegExp; en: [string, string]; ml: [string, string] }[] = [
  { match: /photosynthesis|പ്രകാശസംശ്ലേഷണ/i, en: ["Photosynthesis", "how green plants use sunlight to make food"], ml: ["പ്രകാശസംശ്ലേഷണം", "പച്ച സസ്യങ്ങൾ സൂര്യപ്രകാശം ഉപയോഗിച്ച് ആഹാരം ഉണ്ടാക്കുന്ന പ്രക്രിയ"] },
  { match: /chlorophyll|ഹരിതക/i, en: ["Chlorophyll", "the green substance in leaves that absorbs light"], ml: ["ഹരിതകം", "പ്രകാശം ആഗിരണം ചെയ്യുന്ന ഇലകളിലെ പച്ച വർണ്ണകം"] },
  { match: /carbon dioxide|\bCO[2₂]|കാർബൺ ?ഡൈ/i, en: ["Carbon dioxide (CO₂)", "a gas made of one carbon and two oxygen atoms"], ml: ["കാർബൺ ഡൈ ഓക്സൈഡ് (CO₂)", "ഒരു കാർബൺ ആറ്റവും രണ്ട് ഓക്സിജൻ ആറ്റങ്ങളും ചേർന്ന വാതകം"] },
  { match: /\bH[2₂]O\b/, en: ["H₂O", "water: two hydrogen atoms and one oxygen atom"], ml: ["H₂O", "ജലം: രണ്ട് ഹൈഡ്രജനും ഒരു ഓക്സിജനും"] },
  { match: /velocity|പ്രവേഗ/i, en: ["Velocity", "speed in a given direction"], ml: ["പ്രവേഗം", "ഒരു നിശ്ചിത ദിശയിലുള്ള വേഗം"] },
  { match: /acceleration|ത്വരണ/i, en: ["Acceleration", "how quickly velocity changes"], ml: ["ത്വരണം", "പ്രവേഗം മാറുന്ന നിരക്ക്"] },
  { match: /friction|ഘർഷണ/i, en: ["Friction", "a force that resists surfaces sliding over each other"], ml: ["ഘർഷണം", "പ്രതലങ്ങൾ തമ്മിലുള്ള ചലനത്തെ എതിർക്കുന്ന ബലം"] },
  { match: /gravity|gravitational|ഗുരുത്വ/i, en: ["Gravity", "the force that pulls masses towards each other"], ml: ["ഗുരുത്വാകർഷണം", "പിണ്ഡമുള്ള വസ്തുക്കളെ പരസ്പരം ആകർഷിക്കുന്ന ബലം"] },
  { match: /\batoms?\b|ആറ്റം|ആറ്റങ്ങ/i, en: ["Atom", "the smallest unit of an element"], ml: ["ആറ്റം", "ഒരു മൂലകത്തിന്റെ ഏറ്റവും ചെറിയ കണിക"] },
  { match: /molecules?|തന്മാത്ര/i, en: ["Molecule", "two or more atoms joined together"], ml: ["തന്മാത്ര", "രണ്ടോ അതിലധികമോ ആറ്റങ്ങൾ ചേർന്നത്"] },
  { match: /density|സാന്ദ്രത/i, en: ["Density", "mass in each unit of volume"], ml: ["സാന്ദ്രത", "ഒരു യൂണിറ്റ് വ്യാപ്തത്തിലെ പിണ്ഡം"] },
  { match: /resistance|പ്രതിരോധ/i, en: ["Resistance", "how strongly a material opposes electric current"], ml: ["പ്രതിരോധം", "വൈദ്യുതധാരയെ എതിർക്കുന്ന സ്വഭാവം"] },
];

const FORMULAS: [RegExp, string][] = [
  [/speed|velocity|വേഗ/i, "v = d ÷ t"],
  [/acceleration|newton['’]?s|ത്വരണ/i, "F = m × a"],
  [/voltage|resistance|ohm|വോൾട്ടേജ|പ്രതിരോധ/i, "V = I × R"],
  [/density|സാന്ദ്രത/i, "ρ = m ÷ V"],
  [/kinetic/i, "KE = ½ × m × v²"],
  [/photosynthesis|പ്രകാശസംശ്ലേഷണ/i, "6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂"],
  [/circumference/i, "C = 2 × π × r"],
  [/hypotenuse|pythagoras/i, "a² + b² = c²"],
  [/quadratic/i, "x = (−b ± √(b² − 4ac)) ÷ 2a"],
];

function studyGuide({ question, subjectHint, language }: SolveRequest): Solution {
  const ml = language === "ml";
  const formulas = FORMULAS.filter(([match]) => match.test(question)).map(([, f]) => f).slice(0, 3);
  const definitions = GLOSSARY.filter((g) => g.match.test(question))
    .map((g) => g[language as Lang])
    .map(([term, meaning]) => ({ term, meaning }));
  const scienceSummary =
    subjectHint === "science" && (definitions.length || formulas.length) ? { definitions, formulas, flow: [] } : undefined;
  const sentences = question.split("\n").flatMap(splitSentences).map((s) => s.join(" ")).filter((s) => /\p{L}|\d/u.test(s));
  const asks = /\?|\b(?:find|calculate|solve|prove|evaluate|simplify|determine|how|what|why)\b|കണ്ടെത്തുക|കണക്കാക്കുക|കണ്ടുപിടിക്കുക|എത്ര|എന്ത/i.test(question);

  if (subjectHint === "science" && !asks)
    return {
      title: ml ? "പ്രധാന ആശയങ്ങൾ" : "The main ideas",
      given: [],
      formula: "",
      steps: numbered(
        sentences.slice(0, 8).map((working, i) => ({ heading: ml ? `ആശയം ${i + 1}` : `Idea ${i + 1}`, working, explanation: "" })),
      ),
      finalAnswer: "",
      scienceSummary,
      source: "guide",
    };

  const given = (question.match(/\d+(?:\.\d+)?\s*(?:(?:°\s?C|%|Ω|km\/h|m\/s²?|(?:[kcm]?m|[km]?g|m?[lL]|[sNJVWA]|minutes?|hours?|seconds?|[xyz])(?![\p{L}\p{M}]))[²³]?)?/gu) ?? []).map((g) => g.trim()).slice(0, 8);
  return {
    title: ml ? "എങ്ങനെ തുടങ്ങാം" : "How to start",
    given,
    formula: formulas[0] ?? "",
    steps: numbered([
      {
        heading: ml ? "ചോദ്യം മനസ്സിലാക്കുക" : "Find what is asked",
        working: sentences.findLast((s) => /\?|find|calculate|solve|prove|എത്ര|കണ്ട|കണക്കാക്ക/i.test(s)) ?? sentences[0] ?? question,
        explanation: ml ? "കണ്ടെത്തേണ്ടത് എന്താണെന്ന് അടിവരയിടുക." : "Underline the quantity you need to find.",
      },
      {
        heading: ml ? "തന്നിരിക്കുന്നവ എഴുതുക" : "Write what you know",
        working: given.join(",  ") || (ml ? "അറിയാവുന്ന വിവരങ്ങൾ" : "The facts in the question"),
        explanation: ml ? "ഓരോ സംഖ്യയ്ക്കും ചിഹ്നവും യൂണിറ്റും നൽകുക." : "Give each number a symbol and a unit.",
      },
      {
        heading: ml ? "ബന്ധം തിരഞ്ഞെടുക്കുക" : "Choose the rule",
        working: formulas[0] ?? (ml ? "അറിയാവുന്നത് → കണ്ടെത്തേണ്ടത്" : "What you know → what you need"),
        explanation: ml ? "ഇവയെ ബന്ധിപ്പിക്കുന്ന സൂത്രവാക്യം ഉപയോഗിക്കുക." : "Use a formula that connects them, then put in the values.",
      },
    ]),
    finalAnswer: "",
    scienceSummary,
    source: "guide",
  };
}
