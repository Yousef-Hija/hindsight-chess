/**
 * How to say what the coaches write. Names that voices stumble over get a spelling they read right, which helps the
 * natural voices and those of the device alike.
 */
const SPELLINGS: Readonly<Record<string, string>> = {
  // Words of the game.
  'en passant': 'on passahn', zugzwang: 'tsoogtsvang', zwischenzug: 'zvishen tsoog', fianchetto: 'fee an ketto', fianchettoed: 'fee an kettoed', elo: 'eelo',
  // Players and places that openings are named after.
  adorjan: 'Adoryan', alekhine: 'Alla kyne', bogoljubow: 'Bogol yoobov', charousek: 'Sharoosek', chigorin: 'Chigoreen', dubois: 'Dubwah', euwe: 'Urva', fajarowicz: 'Fyarovitch', geet: 'Gate', geller: 'Gheller',
  giuoco: 'Joo oako', gligoric: 'Gligorich', gligorić: 'Gligorich', greco: 'Grekko', gurgenidze: 'Goorgheneedzay', hergert: 'Herghert', ilyin: 'Illyin', jaenisch: 'Yaynish', janowski: 'Yanofski', keres: 'Kerress',
  kholmov: 'Holmov', kmoch: 'Kuh mock', krejcik: 'Kraychick', kruijs: 'Kroyce', lange: 'Langa', maróczy: 'Marotsy', maroczy: 'Marotsy', matanovic: 'Matahnovich', meran: 'Merahn', muzio: 'Mootsio',
  najdorf: 'Nydorf', nimzowitsch: 'Nimzo vitch', nyezhmetdinov: 'Nezhmetdeenov', opocensky: 'Opochensky', pirc: 'Peerts', polugaevsky: 'Polugayevsky', przepiorka: 'Pshepiorka', quetzalcoatlus: 'Ketzalcoatlus',
  sämisch: 'Zaymish', saemisch: 'Zaymish', scheveningen: 'Skayveningen', schlechter: 'Shlekter', smyslov: 'Smislov', taimanov: 'Tymahnov', tartakower: 'Tarta cover', trifunovic: 'Trifoonovich', trompowsky: 'Trompofski',
  velimirovic: 'Velimeerovich', vukovic: 'Vookovich', winawer: 'Vinnahver', zaitsev: 'Zightsev', zukertort: 'Zookertort',
};

const LETTER = '[\\p{L}\\p{M}]';
const KNOWN = new RegExp(`(?<!${LETTER})(?:${Object.keys(SPELLINGS).sort((a, b) => b.length - a.length).join('|')})(?!${LETTER})`, 'giu');

const count = (n: number, unit: string): string => `${n} ${unit}${n === 1 ? '' : 's'}`;

/** A clock as people say it: "2 minutes 5", "17 seconds". */
function clock(_all: string, hours: string | undefined, minutes: string, seconds: string): string {
  const [h, m, s] = [Number(hours ?? 0), Number(minutes), Number(seconds)];
  if (h) return m ? `${count(h, 'hour')} ${m}` : count(h, 'hour');
  if (m) return s ? `${count(m, 'minute')} ${s}` : count(m, 'minute');
  return count(s, 'second');
}

/** The text a voice gets to read. */
export const sayable = (text: string): string =>
  text
    .replace(/(?:(\d+):)?(\d{1,2}):(\d\d)(?:\.\d+)?/g, clock)
    .replace(/(\d) s\b\.?/g, (_, n: string) => `${n} seconds`)
    .replace(/[−–](?=\d)/g, 'minus ')
    .replace(/%/g, ' percent')
    // On its own the letter would be read as in "a knight".
    .replace(/\b(rook|knight|bishop|queen|file|files) a (?=to\b|takes\b|and\b|or\b)/g, '$1 eigh ')
    .replace(KNOWN, (word) => SPELLINGS[word.toLowerCase()] ?? word)
    .replace(/\s+/g, ' ')
    .trim();

/** Below this, a sentence is spoken together with the next one: on its own it sounds clipped. */
const SHORT = 16;
/** Above this, a sentence is cut at a comma or colon. The models lose their breath in very long ones. */
const LONG = 260;
/** Above this, the first sentence is cut at its first comma: the shorter the first piece, the sooner there is something to hear. */
const FIRST = 40;

function shorten(piece: string): string[] {
  if (piece.length <= LONG) return [piece];
  const cuts = [...piece.matchAll(/[,;:] /g)].map((m) => m.index + 1).filter((i) => i > 40 && i < piece.length - 40);
  if (!cuts.length) return [piece];
  const middle = piece.length / 2;
  const at = cuts.reduce((best, i) => (Math.abs(i - middle) < Math.abs(best - middle) ? i : best));
  return [...shorten(piece.slice(0, at)), ...shorten(piece.slice(at + 1))];
}

/** A sentence in two, if its first comma or colon leaves enough on both sides. */
function start(sentence: string): string[] {
  const cut = [...sentence.matchAll(/[,;:] /g)].map((m) => m.index + 1).find((i) => i >= SHORT);
  return sentence.length > FIRST && cut && sentence.length - cut > SHORT ? [sentence.slice(0, cut), sentence.slice(cut + 1)] : [sentence];
}

/** Seconds of silence after a piece. */
export const pauseAfter = (piece: string): number => (/[.!?…]["”’)]?$/.test(piece) ? 0.32 : 0.12);

/** Cuts a text into pieces that are spoken one after the other, so the first can be heard while the rest is prepared. */
export function pieces(text: string): string[] {
  const out: string[] = [];
  for (const sentence of text.split(/(?<=[.!?…]["”’)]?)\s+/).map((s) => s.trim()).filter(Boolean)) {
    const last = out.at(-1);
    if (last !== undefined && last.length < SHORT) out[out.length - 1] = `${last} ${sentence}`;
    else out.push(sentence);
  }
  if (out.length > 1 && out.at(-1)!.length < SHORT) out.push(out.splice(-2).join(' '));
  return out.flatMap((s, i) => (i ? shorten(s) : start(s).flatMap(shorten)));
}
