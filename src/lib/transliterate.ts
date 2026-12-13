/**
 * Ultra-lightweight, zero-dependency offline romanization for Hangul (Korean),
 * Hiragana/Katakana (Japanese), and Cyrillic scripts.
 * Returns null if the line contains no supported non-Latin script.
 */

const HANGUL_START = 0xac00;
const HANGUL_END = 0xd7a3;

const INITIALS = [
  "g", "kk", "n", "d", "tt", "r", "m", "b", "pp", "s",
  "ss", "", "j", "jj", "ch", "k", "t", "p", "h",
];

const MEDIALS = [
  "a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o", "wa",
  "wae", "oe", "yo", "u", "wo", "we", "wi", "yu", "eu", "ui", "i",
];

const FINALS = [
  "", "k", "k", "k", "n", "n", "n", "t", "l", "k",
  "m", "p", "l", "l", "l", "l", "m", "p", "p", "t",
  "t", "ng", "t", "t", "k", "t", "p", "t",
];

const KANA_DIGRAPHS: Record<string, string> = {
  きゃ: "kya", きゅ: "kyu", きょ: "kyo",
  しゃ: "sha", しゅ: "shu", しょ: "sho",
  ちゃ: "cha", ちゅ: "chu", ちょ: "cho",
  にゃ: "nya", にゅ: "nyu", にょ: "nyo",
  ひゃ: "hya", ひゅ: "hyu", ひょ: "hyo",
  みゃ: "mya", みゅ: "myu", みょ: "myo",
  りゃ: "rya", りゅ: "ryu", りょ: "ryo",
  ぎゃ: "gya", ぎゅ: "gyu", ぎょ: "gyo",
  じゃ: "ja", じゅ: "ju", じょ: "jo",
  びゃ: "bya", びゅ: "byu", びょ: "byo",
  ぴゃ: "pya", ぴゅ: "pyu", ぴょ: "pyo",
};

const KANA_SINGLES: Record<string, string> = {
  あ: "a", い: "i", う: "u", え: "e", お: "o",
  か: "ka", き: "ki", く: "ku", け: "ke", こ: "ko",
  さ: "sa", し: "shi", す: "su", せ: "se", そ: "so",
  た: "ta", ち: "chi", つ: "tsu", て: "te", と: "to",
  な: "na", に: "ni", ぬ: "nu", ね: "ne", の: "no",
  は: "ha", ひ: "hi", ふ: "fu", へ: "he", ほ: "ho",
  ま: "ma", み: "mi", む: "mu", め: "me", も: "mo",
  や: "ya", ゆ: "yu", よ: "yo",
  ら: "ra", り: "ri", る: "ru", れ: "re", ろ: "ro",
  わ: "wa", を: "o", ん: "n",
  が: "ga", ぎ: "gi", ぐ: "gu", げ: "ge", ご: "go",
  ざ: "za", じ: "ji", ず: "zu", ぜ: "ze", ぞ: "zo",
  だ: "da", ぢ: "ji", づ: "zu", で: "de", ど: "do",
  ば: "ba", び: "bi", ぶ: "bu", べ: "be", ぼ: "bo",
  ぱ: "pa", ぴ: "pi", ぷ: "pu", ぺ: "pe", ぽ: "po",
  ぁ: "a", ぃ: "i", ぅ: "u", ぇ: "e", ぉ: "o",
  ゃ: "ya", ゅ: "yu", ょ: "yo",
};

const CYRILLIC_MAP: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "zh",
  з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o",
  п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts",
  ч: "ch", ш: "sh", щ: "shch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};

function katakanaToHiragana(ch: string): string {
  const code = ch.charCodeAt(0);
  if (code >= 0x30a1 && code <= 0x30f6) {
    return String.fromCharCode(code - 0x60);
  }
  return ch;
}

export function romanizeLine(input: string): string | null {
  let hasConverted = false;
  const chars = Array.from(input);
  let out = "";

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const code = ch.charCodeAt(0);

    // Korean Hangul syllable block
    if (code >= HANGUL_START && code <= HANGUL_END) {
      hasConverted = true;
      const offset = code - HANGUL_START;
      const initial = Math.floor(offset / 588);
      const medial = Math.floor((offset % 588) / 28);
      const final = offset % 28;
      out += INITIALS[initial] + MEDIALS[medial] + FINALS[final];
      continue;
    }

    // Japanese Hiragana / Katakana
    const hira = katakanaToHiragana(ch);
    if (hira === "っ" && i + 1 < chars.length) {
      const nextHira = katakanaToHiragana(chars[i + 1]);
      const nextRom = KANA_SINGLES[nextHira];
      if (nextRom && nextRom.length > 0) {
        hasConverted = true;
        out += nextRom[0];
        continue;
      }
    }
    if (ch === "ー" && out.length > 0) {
      hasConverted = true;
      out += out[out.length - 1];
      continue;
    }
    if (i + 1 < chars.length) {
      const pair = hira + katakanaToHiragana(chars[i + 1]);
      if (KANA_DIGRAPHS[pair]) {
        hasConverted = true;
        out += KANA_DIGRAPHS[pair];
        i++;
        continue;
      }
    }
    if (KANA_SINGLES[hira]) {
      hasConverted = true;
      out += KANA_SINGLES[hira];
      continue;
    }

    // Cyrillic
    const lower = ch.toLowerCase();
    if (lower in CYRILLIC_MAP) {
      hasConverted = true;
      const mapped = CYRILLIC_MAP[lower];
      out +=
        ch !== lower && mapped.length > 0
          ? mapped[0].toUpperCase() + mapped.slice(1)
          : mapped;
      continue;
    }

    out += ch;
  }

  return hasConverted ? out.trim() : null;
}
