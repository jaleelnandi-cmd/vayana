export type SegmentCategory = "text" | "math" | "science";

export interface Detection {
  isMathOrScience: boolean;
  category: SegmentCategory;
}

// Equations and arithmetic. "/" and "-" between digits are left out: they are mostly dates and ranges.
const EQUATION = /[\p{L}\p{N})\]°₀-₉⁰-⁹²³]\s*[=≈≠≤≥<>]\s*[-+−(√\p{L}\p{N}]/u;
const ARITHMETIC = /\d\s*[+×÷*^−]\s*[\d(a-z]|\d\s+x\s+\d|\d\s+\/\s+\d/;
const ALGEBRA = /\b\d+[xyz]\b|\b[a-z]\^\d|[a-z0-9)][²³]|[√∫∑∂∞∠θπλΔ∆Ω]/i;
const REACTION = /[A-Za-z0-9)₀-₉]\s*(?:→|⇌|⟶|-+>)\s*[A-Z0-9]/;

const UNIT_WORDS =
  "(?:kilo|centi|milli)?(?:met(?:re|er)s?|lit(?:re|er)s?|grams?|watts?|volts?|joules?|hertz)|newtons?|amperes?|amps?|ohms?|pascals?|moles?|kelvin|degrees?|celsius|seconds?";
const UNITS = new RegExp(
  `\\d\\s*(?:km/hr?|kmph|m/s(?:\\^?2|²)?|°\\s?[CF]?|(?:mm|cm|km|mg|kg|ml|mL|kJ|kW|kWh|kPa|Pa|Hz|kHz|MHz|mol|mA|g|m|L|Ω|${UNIT_WORDS})(?![\\p{L}\\p{N}]))|\\d\\s+(?:N|J|V|W|s)(?![\\p{L}\\p{N}'’])`,
  "u",
);
const UNITS_ML = /\d\s*(?:കിലോ|സെന്റി|മില്ലി)?\s?(?:മീറ്റ|ഗ്രാ|ലിറ്റ|സെക്ക|വോൾട്ട|വാട്ട|ന്യൂട്ട|ജൂൾ|ജൂള|ഡിഗ്രി)/;

const QUESTION =
  /\b(?:calculate|compute|evaluate|simplify|solve|find|prove|how (?:many|much|far|fast|long)|what is the (?:value|sum|product|area|volume|speed|distance|ratio))\b/i;
const QUESTION_ML = /കണക്കാക്കുക|കണ്ടുപിടിക്കുക|കണ്ടെത്തുക|കാണുക|എത്ര/;

const MATH_TERMS =
  /\b(?:equations?|quadratic|polynomials?|theorem|hypotenuse|perimeter|circumference|logarithms?|derivatives?|numerator|denominator|fractions?|square root|cube root|trigonometry|algebra|coefficients?)\b|സമവാക്യ|ഭിന്നസംഖ്യ|വർഗ്ഗ?മൂല|ചുറ്റളവ്|വിസ്തീർണ്ണ?/i;

const SCIENCE_TERMS =
  /\b(?:velocity|acceleration|momentum|friction|gravity|gravitational|kinetic|electrons?|protons?|neutrons?|atoms?|atomic|molecules?|molecular|isotopes?|oxidation|catalysts?|valency|voltage|refraction|wavelength|electric current|magnetic field|carbon dioxide|hydrogen|nitrogen|sulph?uric|sulfuric|chemical (?:reaction|equation|formula|bond)s?|periodic table|covalent|thermodynamics|density|(?:newton|ohm|boyle|hooke)['’]?s (?:\w+ )?law)\b|പ്രവേഗ|ത്വരണ|ഘർഷണ|ഗുരുത്വ|ഇലക്ട്രോ[ൺണ]|പ്രോട്ടോ[ൺണ]|ന്യൂട്രോ[ൺണ]|ആറ്റം|ആറ്റങ്ങ|തന്മാത്ര|കാർബൺ ?ഡൈ|ഹൈഡ്രജ|നൈട്രജ|രാസപ്രവർത്തന|രാസസമവാക്യ|തരംഗദൈർഘ്യ|വോൾട്ടേജ/i;

/** Everyday words too, so two different ones are needed. */
const SOFT_TERMS =
  /\b(?:force|energy|power|mass|speed|heat|pressure|resistance|reflection|frequency|oxygen|acids?|temperature)\b|ഊർജ്?ജ|മർദ്ദ|പിണ്ഡ|താപനില|ഓക്സിജ|ആസിഡ/gi;

const ELEMENTS = new Set(
  "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Cr Mn Fe Co Ni Cu Zn Br Ag Sn I Ba Pt Au Hg Pb U".split(" "),
);
const KNOWN_FORMULAS = new Set("NaCl HCl NaOH KOH KCl CaO MgO ZnO CuO FeO H2 O2 O3 N2 Cl2 F2 Br2 I2".split(" "));

/** H2O, CO₂, Ca(OH)2 and so on, but not A4, B12 or H1N1. */
function hasFormula(text: string): boolean {
  const plain = text.replace(/[₀-₉]/g, (d) => String(d.charCodeAt(0) - 0x2080));
  return (plain.match(/[A-Z0-9][A-Za-z0-9()]+/g) ?? []).some((raw) => {
    const token = raw.replace(/^\d+/, "").replace(/^\((.*)$/, "$1");
    if (KNOWN_FORMULAS.has(token.replace(/\)$/, ""))) return true;
    if (!/^(?:[A-Z][a-z]?\d{0,2}|[()]\d{0,2})+$/.test(token)) return false;
    const symbols = token.match(/[A-Z][a-z]?/g) ?? [];
    const counts = token.match(/\d+/g) ?? [];
    return (
      symbols.length > 1 &&
      counts.length > 0 &&
      counts.every((n) => Number(n) > 1) &&
      symbols.every((s) => ELEMENTS.has(s))
    );
  });
}

/** Flags equations, formulas, numbers with units, physics or chemistry terms, and numerical questions. */
export function detectMathOrScience(text: string): Detection {
  const softTerms = new Set(text.match(SOFT_TERMS)?.map((t) => t.toLowerCase()));
  const science =
    REACTION.test(text) ||
    UNITS.test(text) ||
    UNITS_ML.test(text) ||
    SCIENCE_TERMS.test(text) ||
    softTerms.size > 1 ||
    hasFormula(text);
  if (science) return { isMathOrScience: true, category: "science" };

  const math =
    EQUATION.test(text) ||
    ARITHMETIC.test(text) ||
    ALGEBRA.test(text) ||
    MATH_TERMS.test(text) ||
    (/\d/.test(text) && (QUESTION.test(text) || QUESTION_ML.test(text)));
  return math ? { isMathOrScience: true, category: "math" } : { isMathOrScience: false, category: "text" };
}
