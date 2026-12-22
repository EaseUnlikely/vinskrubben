// Inköpslistan. Ren modul utan DOM. En vara: {id, text, done, from, createdAt, updatedAt, deleted}
const str = (v) => (typeof v === "string" ? v : "");
const tid = (x) => Date.parse(x?.updatedAt) || 0;
export const LANGD = 200;
const BEHALL = 30 * 86400000; // borttagna varor minns vi så länge, så att andra enheter hinner få veta

export const stadaVara = (s) => str(s).normalize("NFC").replace(/\s+/g, " ").trim().slice(0, LANGD);

export function normaliseraInkop(lista) {
  return (Array.isArray(lista) ? lista : []).filter((x) => x && typeof x === "object" && str(x.id) && stadaVara(x.text))
    .map((x) => ({ ...x, text: stadaVara(x.text), done: x.done === true, deleted: x.deleted === true, from: str(x.from), createdAt: str(x.createdAt), updatedAt: str(x.updatedAt) }));
}

/** Slår ihop per vara. Senast ändrad vinner, vid lika tid den första listan. */
export function slaIhopInkop(a, b) {
  const ut = new Map((a ?? []).map((x) => [x.id, x]));
  for (const x of b ?? []) if (!ut.has(x.id) || tid(x) > tid(ut.get(x.id))) ut.set(x.id, x);
  return [...ut.values()];
}
export const glomGamla = (lista, nu = Date.now()) => lista.filter((x) => !x.deleted || nu - tid(x) < BEHALL);

const TAL = "(?:\\d+\\s+\\d\\/\\d|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?\\s*[½¼¾⅓⅔⅛]?|[½¼¾⅓⅔⅛])";
const MANGD = new RegExp(`^(?:ca\\.?\\s*|cirka\\s+)?${TAL}(?:\\s*[-–]\\s*${TAL})?\\s*(\\p{L}.*)$`, "iu");
const START = /^(?:ingredienser|du behöver|det här behöver du|ingredients)(?![\p{L}])/iu;
const SLUT = /^(?:gör så här|så här gör|så gör|tillagning|instruktioner|instructions|method|directions|steg \d)/iu;
const EFTER = new RegExp(`^\\p{L}[\\p{L} ]{1,30}:\\s*${TAL}\\s*(?:kg|hg|g|gram|l|dl|cl|ml|msk|tsk|krm|st|pkt|burk)(?!\\p{L})`, "iu"); // "Smör: 75 g"
const INTE = /^(?:portion|person|servings?|serves|min(?:uter|\.|\b)|tim(?:mar|me|\.|\b)|h\b|sek|grader|°|c\b|cm\b|år\b|dagar|dygn|x\b|kr\b|kcal|%|steg|bilder|kommentar|visningar|gilla|(?:jan|feb|mars|april|maj|juni|juli|aug|sep|okt|nov|dec)\p{L}*\b)/iu;
const UTAN_MANGD = /^(?:\p{Ll}|(?:Flingsalt|Havssalt|Salt|Svartpeppar|Vitpeppar|Peppar|Olivolja|Olja|Smör|Socker|Vatten)(?!\p{L}))/u;

/** Letar upp rader som ser ut som ingredienser i en recepttext. Hellre någon för mycket än att en saknas. */
export function plockaIngredienser(text) {
  const ut = [];
  let iListan = false, iStegen = false;
  for (const ra of str(text).split("\n")) {
    const punkt = /^\s*[-–•*·▢□]\s*/u.test(ra);
    const rad = stadaVara(ra.replace(/^\s*[-–•*·▢□]\s*/u, ""));
    if (!rad) continue;
    if (START.test(rad)) { iListan = true; iStegen = false; continue; }
    if (SLUT.test(rad)) { iListan = false; iStegen = true; continue; }
    if (/^\d{1,2}[.)]\s/.test(rad) || rad.length > 90 || rad.endsWith(":")) continue;
    const m = MANGD.exec(rad);
    if (m) { if (INTE.test(m[1]) || (iStegen && /[.!]$/.test(rad))) continue; }
    else if (EFTER.test(rad)) { /* mängden står efter namnet */ }
    else if (!iListan || rad.length > 50 || /[.!?]$/.test(rad) || !(punkt || UTAN_MANGD.test(rad))) continue;
    if (!ut.some((x) => x.toLowerCase() === rad.toLowerCase())) ut.push(rad);
  }
  return ut.slice(0, 80);
}
