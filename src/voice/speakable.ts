/**
 * Turn study text into something a speech engine can actually say.
 *
 * Without this, a physics flashcard reading "a = 9.8 m/s^2" comes out of the
 * speaker as "a equals nine point eight m slash s caret two", and a chemistry
 * one reading "H2SO4" comes out as "H two S O four" at best and "htwosofour"
 * at worst. Neither is usable revision audio.
 *
 * Ported from the v1 voice agent's `_math_to_speech`, which earned these rules
 * against real exam content. The ordering matters and is not alphabetical:
 * compound units with slashes must be replaced BEFORE the generic slash rule,
 * or "m/s" becomes "m per s".
 */

type Rule = readonly [RegExp, string];

/** Compound and single SI units. Must run before the generic slash rule. */
const UNITS: readonly Rule[] = [
  [/\bm\/s\^?2\b/g, "metres per second squared"],
  [/\bm\/s²/g, "metres per second squared"],
  [/\bm\s*\/\s*s\b/g, "metres per second"],
  [/\bkm\/h(?:r)?\b/g, "kilometres per hour"],
  [/\bcm\/s\b/g, "centimetres per second"],
  [/\bkg\/m\^?3\b/g, "kilograms per cubic metre"],
  [/\bkg\/m³/g, "kilograms per cubic metre"],
  [/\bg\/cm\^?3\b/g, "grams per cubic centimetre"],
  [/\bg\/cm³/g, "grams per cubic centimetre"],
  [/\bN\/m\^?2\b/g, "newtons per square metre"],
  [/\bJ\/kg\b/g, "joules per kilogram"],
  [/\bW\/m\^?2\b/g, "watts per square metre"],
  [/\bmol\/dm\^?3\b/g, "moles per cubic decimetre"],
  [/\bmol\/L\b/g, "moles per litre"],
  [/\bg\/mol\b/g, "grams per mole"],
];

/**
 * Chemical formulas, spaced so the engine says the letters rather than
 * attempting a word. H2O is spoken "H 2 O", which is how a teacher says it.
 */
const FORMULAS: readonly Rule[] = [
  [/\bH2SO4\b/g, "H 2 S O 4"],
  [/\bH2CO3\b/g, "H 2 C O 3"],
  [/\bHNO3\b/g, "H N O 3"],
  [/\bNaOH\b/g, "N A O H"],
  [/\bNaCl\b/g, "N A C L"],
  [/\bCaCO3\b/g, "C A C O 3"],
  [/\bNH3\b/g, "N H 3"],
  [/\bCH4\b/g, "C H 4"],
  [/\bHCl\b/g, "H C L"],
  [/\bH2O\b/g, "H 2 O"],
  [/\bCO2\b/g, "C O 2"],
  [/\bO2\b/g, "O 2"],
  [/\bN2\b/g, "N 2"],
  [/\bCl2\b/g, "C L 2"],
];

/** LaTeX constructs, in the small subset that shows up in typed notes. */
const LATEX: readonly Rule[] = [
  // Padded with spaces: "\frac{1}{2}mv^2" ran together as "1 over 2mv
  // squared", which a speech engine reads as one word.
  [/\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, " $1 over $2 "],
  [/\\sqrt\s*\{([^{}]+)\}/g, " the square root of $1 "],
  [/\\sqrt\s*(\w+)/g, " the square root of $1 "],
  [/\\times/g, " times "],
  [/\\div/g, " divided by "],
  [/\\pm/g, " plus or minus "],
  [/\\leq/g, " is less than or equal to "],
  [/\\geq/g, " is greater than or equal to "],
  [/\\neq/g, " is not equal to "],
  [/\\approx/g, " is approximately "],
  [/\\pi\b/g, " pi "],
  [/\\theta\b/g, " theta "],
  [/\\alpha\b/g, " alpha "],
  [/\\beta\b/g, " beta "],
  [/\\Delta\b|\\delta\b/g, " delta "],
  [/\\infty/g, " infinity "],
  [/\\sum\b/g, " the sum of "],
  [/\\int\b/g, " the integral of "],

  /*
   * Arrows, which MUST come before the catch-all below.
   *
   * Without these, `CO2 \rightarrow O2` was spoken as "C O 2 O 2" — the
   * reaction arrow deleted, leaving two reagents and no reaction. For a
   * chemistry student that is not a lost flourish, it is the wrong fact read
   * confidently aloud.
   */
  [/\\rightleftharpoons/g, " is in equilibrium with "],
  [/\\Rightarrow/g, " therefore "],
  [/\\rightarrow|\\longrightarrow|\\to\b/g, " gives "],
  [/\\leftarrow/g, " comes from "],

  // Strip the delimiters and any leftover command braces last.
  [/\$\$?/g, " "],
  [/\\[a-zA-Z]+/g, " "],
  [/[{}]/g, " "],
];

/** Symbols and exponents. */
const SYMBOLS: readonly Rule[] = [
  [/(\w)\^2\b/g, "$1 squared"],
  [/(\w)\^3\b/g, "$1 cubed"],
  [/(\w)\^\{?(-?\d+)\}?/g, "$1 to the power $2"],
  [/²/g, " squared"],
  [/³/g, " cubed"],
  [/√/g, " the square root of "],
  [/π/g, " pi "],
  [/°C\b/g, " degrees celsius"],
  [/°F\b/g, " degrees fahrenheit"],
  [/°/g, " degrees"],
  [/≈/g, " is approximately "],
  [/≤/g, " is less than or equal to "],
  [/≥/g, " is greater than or equal to "],
  [/≠/g, " is not equal to "],
  [/±/g, " plus or minus "],
  [/∴/g, " therefore "],
  [/×/g, " times "],
  [/÷/g, " divided by "],
  [/→/g, " gives "],
  [/⇌/g, " is in equilibrium with "],
  [/(\d)\s*%/g, "$1 percent"],
  // Only an arithmetic slash between numbers becomes "over"; a slash in
  // "and/or" is left alone, because "and over or" is nonsense.
  [/(\d)\s*\/\s*(\d)/g, "$1 over $2"],
  [/\s=\s/g, " equals "],
  [/\s\+\s/g, " plus "],
  // A minus needs spaces on both sides to avoid eating hyphenated words
  // like "well-known".
  [/\s-\s/g, " minus "],
  [/\s\*\s/g, " times "],
];

const ALL: readonly Rule[] = [...UNITS, ...FORMULAS, ...LATEX, ...SYMBOLS];

/**
 * Rewrite text for a speech engine.
 *
 * Idempotent in practice: running it twice on the same string gives the same
 * result, because every rule replaces notation with words and no rule turns
 * words back into notation.
 */
export function speakable(text: string): string {
  let output = text;
  for (const [pattern, replacement] of ALL) {
    output = output.replace(pattern, replacement);
  }
  return output
    // Markdown emphasis, which otherwise gets read as "asterisk".
    .replace(/[*_`#>]/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Read a quiz question aloud as a teacher would: the stem, then the options
 * announced by letter. Without the letters a student hears four sentences and
 * cannot say which one to pick.
 */
export function speakableQuestion(stem: string, options: readonly string[]): string {
  const spoken = options.map(
    (option, index) => `${String.fromCharCode(65 + index)}. ${speakable(option)}`,
  );
  return `${speakable(stem)} ${spoken.join(". ")}`;
}
