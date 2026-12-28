import type { Lang } from "@/lib/types";

/** Turns written maths into words, because voices skip or misread symbols. */
export function speakMath(text: string, lang: Lang): string {
  const say = (en: string, ml: string) => ` ${lang === "ml" ? ml : en} `;
  return text
    .replace(/km\/hr?\b/g, say("kilometres per hour", "കിലോമീറ്റർ പെർ അവർ"))
    .replace(/m\/s(?:²|\^2)/g, say("metres per second squared", "മീറ്റർ പെർ സെക്കൻഡ് സ്ക്വയർ"))
    .replace(/m\/s\b/g, say("metres per second", "മീറ്റർ പെർ സെക്കൻഡ്"))
    .replace(/Ω/g, say("ohms", "ഓം"))
    .replace(/²|\^2\b/g, say("squared", "സ്ക്വയർ"))
    .replace(/³|\^3\b/g, say("cubed", "ക്യൂബ്"))
    .replace(/\^/g, say("to the power", "ഘാതം"))
    .replace(/±/g, say("plus or minus", "പ്ലസ് ഓർ മൈനസ്"))
    .replace(/≈/g, say("which is about", "ഏകദേശം"))
    .replace(/=/g, say("equals", "സമം"))
    .replace(/\+/g, say("plus", "പ്ലസ്"))
    .replace(/−|(?<![\p{L}\p{M}]{2})\s?-\s?(?=\d|\(|[a-z](?![\p{L}\p{M}]))/gu, say("minus", "മൈനസ്"))
    .replace(/[×*]/g, say("times", "ഗുണം"))
    .replace(/÷|(?<=[\d)])\s*\/\s*(?=[\d(])/g, say("divided by", "ഹരിക്കണം"))
    .replace(/√/g, say("the square root of", "വർഗമൂലം"))
    .replace(/→|⇌/g, say("gives", "നൽകുന്നു"))
    .replace(/[₀-₉]/g, (d) => String(d.charCodeAt(0) - 0x2080))
    .replace(/[ \t]+/g, " ")
    .replace(/ ([.,;:?!])/g, "$1")
    .trim();
}
