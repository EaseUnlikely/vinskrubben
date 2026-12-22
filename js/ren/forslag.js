// Regelbaserade förslag ur avläst text. Ren modul utan DOM.
// Vinuppgifter tas bara från det som står i texten. Det som inte hittas lämnas tomt.
import { KATEGORIER, tomtVin, harVinfalt } from "./modell.js";
import { filandelse } from "./sokvag.js";

const TOPPDOMAN = "(?:se|com|nu|net|org|no|dk|fi|de|fr|it|es|uk|io|eu|wine|recipes|blog|app|dev|info|tv)";
const WEBB = new RegExp(`(?:https?:/{1,2}|www\\.)\\S+|(?:^|[\\s(])[\\p{L}\\d-]+(?:\\.[\\p{L}\\d-]+)*\\.${TOPPDOMAN}(?:/\\S*)?(?=$|[\\s)…])`, "iu");
const KLOCKA = /(?:^|\s)(?:[01]?\d|2[0-3])[:.][0-5]\d(?=$|\s)/;
const NATTECKEN = /\b(?:[2-6]G\+?|LTE|VoLTE|Wi-?Fi|SOS|Telia|Tele2|Telenor|Comviq|Halebop|Hallon|Vimla|Tre)\b|\d{1,3}\s?%/i;
const MATT = "(?:kg|hg|g|gram|mg|l|liter|dl|cl|ml|msk|tsk|krm|st|styck|burk|burkar|paket|pkt|klyft\\p{L}*|nypa|kruka|knippe|skiv\\p{L}*|port\\p{L}*|min\\p{L}*|tim\\p{L}*|grader|°\\s?C?|cups?|tbsp|tsp|oz|lb)";
const INGREDIENS = new RegExp(`^[-•*·]?\\s*(?:ca\\s+)?(?:\\d+(?:[.,/–-]\\s?\\d+)?|[½¼¾⅓⅔]|\\d+\\s?[½¼¾])\\s*${MATT}(?=$|[^\\p{L}])`, "iu");
const GRANSSNITT = new RegExp("^(?:meny|menu|sök|search|logga in|log in|sign in|bli medlem|prenumerera|subscribe|spara|sparat|save|dela|share|skriv ut|print|"
  + "annons|reklam|ad|sponsrad|sponsored|cookies?|acceptera.*|godkänn.*|vi använder cookies.*|avbryt|cancel|stäng|close|tillbaka|back|hem|home|start|startsida|"
  + "recept|recipes?|alla recept|ingredienser|ingredients|gör så här|så här gör du|tillagning|instruktioner|method|instructions|directions|beskrivning|description|"
  + "portioner|servings|betyg|betygsätt|kommentarer?|comments?|följ|follow(?:ing)?|gilla|likes?|svara|reply|visa mer|läs mer|read more|se mer|more|nästa|föregående|"
  + "köp|lägg i varukorg.*|varukorg|kassa|kundtjänst|öppettider|hitta butik|i lager|nyhet|nyheter|hoppa till.*|jump to recipe|foto:?.*|photo:?.*|text:?|av:|"
  + "inlägg|posts?|reels|stories|instagram|facebook|messenger|whatsapp|tiktok|youtube|safari|chrome|redigera|edit|klar|done|idag|igår|today)$", "iu");

const NOLLBREDD = /[\u200b-\u200f\ufeff\u00ad]/g;

/** Städar avläst text: blanksteg, nollbreddstecken, kontrolltecken och upprepade tomrader. */
export function stadaText(text) {
  return String(text ?? "").normalize("NFC").replace(NOLLBREDD, "").replace(/\r\n?|[\u2028\u2029]/g, "\n")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u00a0]/g, " ")
    .split("\n").map((r) => r.replace(/ {2,}/g, " ").trim()).join("\n")
    .replace(/\n{3,}/g, "\n\n").trim();
}

const bokstaver = (s) => (s.match(/\p{L}/gu) ?? []).length;

/** Mobilens statusrad: klockslag och nästan inget annat än nät och batteri. */
export function arStatusrad(rad) {
  const s = rad.trim();
  if (!KLOCKA.test(s)) return /^\W*(?:[2-6]G\+?|LTE)\W*(?:\d{1,3}\s?%?)?\W*$/i.test(s);
  const rest = s.replace(KLOCKA, " ").replace(new RegExp(NATTECKEN, "gi"), " ");
  return bokstaver(rest) <= 6 && !/\p{L}{4,}/u.test(rest);
}

/** Rad som mest består av en webbadress. */
export function arWebbadress(rad) {
  const s = rad.trim(), m = WEBB.exec(s);
  return !!m && bokstaver(s.replace(m[0], "")) <= 6;
}

/** Rader som inte hör till innehållet överst och underst i en skärmdump. */
export const arSkarmskrap = (rad) => arStatusrad(rad) || arWebbadress(rad) || GRANSSNITT.test(rad.trim().replace(/[.:›»>…]+$/, ""));

/** Sant om texten saknas eller är skräp från trasiga PDF-typsnitt. */
export function arTextskrap(text) {
  const s = String(text ?? "").replace(/\s+/g, "");
  if (s.length < 25) return true;
  const konstiga = (s.match(/[\ufffd\ue000-\uf8ff\u0000-\u001f\u0080-\u009f]/g) ?? []).length;
  if (konstiga / s.length > 0.02) return true;
  if ((s.match(/[\p{L}\p{N}]/gu) ?? []).length / s.length < 0.6) return true;
  if ((s.match(/[A-Za-zÅÄÖåäöéèüÉÜ\d]/g) ?? []).length / s.length < 0.55) return true;
  // Riktiga ord har vokaler. Förskjutna typsnitt ger ord utan.
  const ord = String(text).match(/\p{L}{4,}/gu) ?? [];
  if (ord.length < 5) return s.length > 80;
  return ord.filter((o) => /[aeiouyåäöéèüáóí]/i.test(o)).length / ord.length < 0.75;
}

const VERSALER = (s) => bokstaver(s) > 3 && s === s.toUpperCase();
function snyggTitel(s) {
  let t = s.replace(/^[^\p{L}\p{N}"”“(]+/u, "").replace(/[\s|_~=«»<>*•·:,;\\/-]+$/u, "").replace(/\s+/g, " ").trim();
  if (VERSALER(t)) t = t.toLowerCase().replace(/^\P{L}*\p{L}/u, (m) => m.toUpperCase());
  return Array.from(t).slice(0, 90).join("");
}

function dugligTitel(s) {
  const t = s.trim(), n = bokstaver(t);
  return n >= 3 && t.length <= 90 && n / t.replace(/\s/g, "").length >= 0.65 && /\p{L}{3,}/u.test(t)
    && !arSkarmskrap(t) && !INGREDIENS.test(t)
    && !/^(?:av|by|foto|text|publicerad|uppdaterad|varunr|art\.?\s?nr|artikelnr|pris|alkohol|volym|producent|druv\p{L}*|årgång|land|region|ursprung)\b\s*:?/iu.test(t)
    && !/^\d{1,2}\s+(?:jan|feb|mar|apr|maj|jun|jul|aug|sep|okt|nov|dec)/iu.test(t);
}

/**
 * Väljer en titel. rader är valfria: [{text, hojd, sakerhet}] där hojd är radens höjd i bilden.
 * Stor text högt upp vinner. Hittas inget rimligt blir svaret "".
 */
const VINRAD = /^(?=.*\p{L}{3})\p{Lu}.{4,60}\s(19[5-9]\d|20[0-4]\d)$/u;
const DATUM = /(?<!\p{L})(?:jan(?:uari|uary)?|feb(?:ruari|ruary)?|mar(?:s|ch)?|apr(?:il)?|ma[jy]|jun[ie]?|jul[iy]?|aug(?:usti?)?|sept?(?:ember)?|o[kc]t(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(19|20)\d\d|publicera|uppdatera|kl\.|copyright|©/iu;
export function foreslaTitel({ text = "", rader = null } = {}) {
  const alla = (rader?.length ? rader : stadaText(text).split("\n").map((t) => ({ text: t })))
    .map((r) => ({ ...r, text: stadaText(r.text).replace(/\n/g, " ") })).filter((r) => r.text);
  const kandidater = alla.slice(0, 40);
  const hojder = kandidater.map((r) => r.hojd).filter((h) => h > 0).sort((a, b) => a - b);
  const median = hojder[Math.floor(hojder.length / 2)] || 0;
  let bast = null, plats = 0;
  for (let i = 0; i < kandidater.length; i++) {
    const r = kandidater[i];
    if (arSkarmskrap(r.text)) continue;
    plats++;
    if (!dugligTitel(r.text) || (r.sakerhet != null && r.sakerhet < 55)) continue;
    const storlek = median && r.hojd ? Math.min(r.hojd / median, 4) : 1;
    let p = storlek * 10 - Math.min(plats, 20) * 0.9;
    const ord = r.text.split(/\s+/).length;
    if (ord > 9 || /[.!?]$/.test(r.text)) p -= 6;
    if (/^\p{Ll}/u.test(r.text)) p -= 4;
    if (r.text.length < 5) p -= 3;
    if (VINRAD.test(r.text) && !DATUM.test(r.text)) p += 25; // "Namn Druva 2008" är nästan alltid vinets namn
    if (!bast || p > bast.p) bast = { p, i, r };
  }
  if (!bast) return "";
  let titel = bast.r.text;
  // En lång rubrik kan vara bruten på två rader med samma storlek.
  const nasta = kandidater[bast.i + 1];
  if (nasta && median && bast.r.hojd > median * 1.25 && Math.abs(nasta.hojd - bast.r.hojd) < bast.r.hojd * 0.18
    && dugligTitel(nasta.text) && titel.length + nasta.text.length < 80) titel += ` ${nasta.text}`;
  return snyggTitel(titel);
}

/* ---------- Kategori ---------- */
// [mönster, vikt]. Ordbörjan räcker, så "bullar" träffar "bulla".
const REGLER = {
  vin: [["systembolaget", 3], ["vin", 1, true], ["vinet", 2], ["rödvin", 1], ["vitt vin", 2], ["rött vin", 2], ["druv", 3], ["årgång", 2], ["tannin", 3], ["fyllig", 2], ["strävhet", 3], ["fruktsyra", 3],
    ["ekfat", 2], ["fatlagra", 1], ["vingård", 3], ["vineyard", 3], ["chateau", 3], ["château", 3], ["domaine", 3], ["bodega", 3], ["cantina", 2], ["tenuta", 3], ["riserva", 3], ["reserva", 3], ["denominazione", 4],
    ["appellation", 4], ["docg", 4], ["champagne", 3], ["prosecco", 3], ["cava", 2, true], ["bag-in-box", 4], ["mis en bouteille", 4], ["wine", 2], ["crianza", 3], ["passar till", 1], ["serveras vid", 1], ["sulfiter", 2], ["sulfites", 2]],
  whisky: [["whisky", 5], ["whiskey", 5], ["single malt", 6], ["scotch", 4], ["bourbon", 3], ["distillery", 5], ["destilleri", 3], ["islay", 5], ["speyside", 5], ["highland", 3], ["cask strength", 6], ["sherry cask", 4], ["cask", 2], ["rökig", 1], ["peated", 4], ["years old", 3], ["dram", 2, true], ["aged", 1]],
  ol: [["öl", 4, true], ["ölet", 4], ["ölen", 2, true], ["bryggeri", 5], ["brewery", 5], ["brewing", 5], ["brygghus", 5], ["ipa", 5, true], ["pale ale", 5], ["lager", 2, true], ["pilsner", 5], ["stout", 4, true], ["porter", 3, true], ["veteöl", 6], ["weissbier", 6], ["hefeweizen", 6], ["suröl", 6], ["humle", 4], ["ibu", 5, true], ["beer", 4], ["bier", 3, true], ["ale", 3, true], ["julöl", 6]],
  ovrigdryck: [["cider", 5], ["likör", 5], ["cognac", 5], ["calvados", 5], ["grappa", 5], ["akvavit", 6], ["snaps", 4], ["espresso", 3], ["kaffebönor", 6], ["kaffebryggning", 6], ["bryggkaffe", 6], ["tesort", 5], ["teblad", 5], ["saft", 3, true], ["lemonad", 5], ["läsk", 4], ["kombucha", 6], ["flädersaft", 6]],
  drinkar: [["drink", 3], ["cocktail", 4], ["glögg", 5], ["bål", 3, true], ["shaker", 4], ["skaka med is", 5], ["sila upp", 3], ["sockerlag", 3], ["gin", 3, true], ["vodka", 3], ["tequila", 4], ["mezcal", 4], ["ljus rom", 4], ["mörk rom", 4], ["vermouth", 4], ["angostura", 4], ["bitters", 3], ["cointreau", 3], ["triple sec", 4], ["campari", 4], ["aperol", 4], ["tonic", 3], ["highballglas", 5], ["coupeglas", 5], ["is i ett glas", 3], ["cl", 1, true]],
  baka: [["jäst", 4], ["vetemjöl", 3], ["bakpulver", 4], ["bikarbonat", 2], ["vaniljsocker", 3], ["florsocker", 3], ["strösocker", 2], ["deg", 3], ["knåda", 4], ["jäsa", 4], ["jäs", 2], ["baka", 2], ["grädda", 3], ["bröd", 2], ["bulla", 4], ["bullar", 2], ["kaka", 4], ["kakor", 4], ["tårta", 5], ["paj", 2], ["muffins", 5], ["cupcake", 5], ["surdeg", 5], ["pärlsocker", 4], ["kavla", 3], ["smet", 2], ["springform", 5], ["choklad", 1], ["dessert", 3], ["efterrätt", 4], ["pannacotta", 6], ["glass", 2, true], ["mousse", 3], ["marsipan", 3], ["bakplåtspapper", 1]],
  mat: [["stek", 2], ["kött", 3], ["färs", 3], ["kyckling", 4], ["fläsk", 4], ["oxfil", 4], ["entrecote", 4], ["lamm", 3], ["kalv", 2], ["lax", 4], ["torsk", 4], ["räk", 3], ["fisk", 3], ["skaldjur", 3], ["musslor", 4], ["pasta", 4], ["spaghetti", 4], ["pizza", 4], ["risotto", 5], ["ris", 1, true], ["potatis", 3], ["lök", 2], ["vitlök", 3], ["grädde", 1], ["buljong", 3], ["fond", 2], ["sallad", 2], ["sås", 3], ["marinad", 3], ["sous vide", 6], ["olivolja", 2], ["svartpeppar", 2], ["salta och peppra", 4], ["ugnen", 1], ["ingredienser", 1], ["portioner", 2], ["gryta", 4], ["soppa", 4], ["grilla", 3], ["innertemperatur", 3], ["tomat", 1], ["parmesan", 2], ["bacon", 3], ["korv", 3], ["timjan", 1], ["bearnaise", 4]],
  kunskap: [["munskänk", 8], ["vinkällare", 4], ["vinrum", 6], ["luftfuktighet", 4], ["temperaturguide", 6], ["innertemperaturer", 5], ["temperaturtabell", 6], ["provningsprotokoll", 4], ["kurs", 2, true], ["lektion", 3], ["doftschema", 5], ["aromhjul", 5]],
};
const UNDER = {
  mat: [["Sous vide", ["sous vide", "vattenbad", "sousvide"]], ["Fisk och skaldjur", ["lax", "torsk", "fisk", "räk", "skaldjur", "musslor", "hummer", "kräft", "tonfisk", "röding", "sej", "gös"]],
    ["Pasta och pizza", ["pasta", "spaghetti", "pizza", "lasagne", "tagliatelle", "gnocchi", "carbonara", "ravioli", "penne"]],
    ["Sås och tillbehör", ["sås", "aioli", "majonnäs", "dressing", "chutney", "pesto", "tillbehör", "potatisgratäng", "bearnaise", "marinad", "rub"]],
    ["Sallad", ["sallad", "coleslaw"]], ["Kött", ["kött", "biff", "oxfil", "entrecote", "fläsk", "lamm", "kalv", "färs", "kyckling", "stek", "högrev", "karré", "bacon", "korv", "vilt", "älg", "rådjur", "anka"]]],
  baka: [["Efterrätter", ["dessert", "efterrätt", "pannacotta", "mousse", "glass", "crème brûlée", "tiramisu", "cheesecake", "parfait", "fondant"]],
    ["Kakor och bullar", ["bulla", "bullar", "kaka", "kakor", "tårta", "muffins", "cupcake", "kladdkaka", "lussekatt", "semla", "semlor", "snurr", "kanelsnurr", "kringl", "längd", "pepparkak", "wienerbröd", "scones", "våfflor", "brownie"]],
    ["Bröd", ["bröd", "limpa", "surdeg", "fralla", "frallor", "baguette", "focaccia", "ciabatta", "levain"]]],
  vin: [["Bag-in-box", ["bag-in-box", "bag in box", "vinbox", "boxvin"]], ["Mousserande", ["mousserande", "champagne", "prosecco", "cava", "crémant", "cremant", "brut", "spumante", "sekt", "pét-nat"]],
    ["Rosé", ["rosé", "rosato", "rosado", "rosévin"]],
    ["Starkvin", ["portvin", "sherry", "madeira", "marsala", "tawny", "starkvin"]], ["Dessertvin", ["dessertvin", "sött vin", "sauternes", "tokaji", "eiswein", "vin santo"]],
    ["Rött", ["rött", "rödvin", "red wine", "vin rouge", "vino rosso", "rosso", "vino tinto", "tinto", "tannin", "strävhet", "cabernet", "merlot", "syrah", "shiraz", "nebbiolo", "sangiovese", "tempranillo", "malbec", "pinot noir", "zinfandel", "primitivo", "barolo", "barbaresco", "chianti", "amarone", "rioja", "grenache", "garnacha", "mourvèdre", "barbera", "brunello", "ripasso"]],
    ["Vitt", ["vitt", "white wine", "vin blanc", "vino bianco", "bianco", "vino blanco", "blanco", "riesling", "chardonnay", "sauvignon blanc", "grüner veltliner", "gewürztraminer", "albariño", "chablis", "sancerre", "pinot gris", "pinot grigio", "chenin blanc", "viognier", "soave"]]],
  ol: [["Alkoholfri", ["alkoholfri"]], ["Julöl", ["julöl"]], ["IPA", ["ipa", "india pale ale"]], ["Pale ale", ["pale ale"]], ["Stout och porter", ["stout", "porter"]], ["Veteöl", ["veteöl", "weissbier", "hefeweizen", "witbier"]], ["Suröl", ["suröl", "sour", "gose", "lambic"]],
    ["Belgisk öl", ["belgisk", "dubbel", "tripel", "trappist"]], ["Mörk lager", ["mörk lager", "dunkel", "bock"]], ["Ljus lager", ["ljus lager", "pilsner", "helles", "lager"]]],
  ovrigdryck: [["Cider", ["cider"]], ["Likör", ["likör"]], ["Kaffe", ["kaffe", "espresso"]], ["Te", ["te", "tesort", "teblad"]], ["Saft och läsk", ["saft", "lemonad", "läsk", "kombucha", "flädersaft"]], ["Sprit", ["cognac", "calvados", "grappa", "akvavit", "snaps", "rom", "gin", "vodka"]]],
  drinkar: [["Glögg", ["glögg"]], ["Bål", ["bål", "punch"]], ["Drinkar", ["drink", "cocktail", "gin", "vodka", "rom", "tequila", "skaka"]]],
  whisky: [["Provningar", ["provning", "tasting", "provade", "flight"]], ["Flaskor", ["whisky", "whiskey", "single malt", "bourbon", "years old", "flaska"]]],
  kunskap: [["Munskänkarna", ["munskänk"]], ["Vinrum", ["vinrum", "vinkällare", "vinkyl", "luftfuktighet"]], ["Temperaturer", ["temperatur", "innertemperatur", "°c"]]],
};
// Druvor och liknande räcker långt för att känna igen ett vin.
const DRUVOR = ["Cabernet Sauvignon", "Cabernet Franc", "Merlot", "Pinot Noir", "Pinot Gris", "Pinot Grigio", "Pinot Blanc", "Pinot Meunier", "Syrah", "Shiraz", "Grenache Blanc", "Grenache", "Garnacha", "Mourvèdre", "Monastrell",
  "Carignan", "Cinsault", "Nebbiolo", "Sangiovese", "Barbera", "Dolcetto", "Corvina Veronese", "Corvina", "Corvinone", "Rondinella", "Molinara", "Primitivo", "Zinfandel", "Negroamaro", "Nero d'Avola", "Aglianico", "Montepulciano", "Tempranillo", "Graciano", "Mencía",
  "Malbec", "Carmenère", "Petit Verdot", "Petite Sirah", "Pinotage", "Gamay", "Touriga Nacional", "Tinta Roriz", "Blaufränkisch", "Zweigelt", "Spätburgunder", "Chardonnay", "Sauvignon Blanc", "Riesling", "Grüner Veltliner",
  "Gewürztraminer", "Chenin Blanc", "Viognier", "Marsanne", "Roussanne", "Sémillon", "Albariño", "Verdejo", "Godello", "Garganega", "Trebbiano", "Vermentino", "Fiano", "Greco", "Arneis", "Cortese", "Glera", "Macabeo", "Xarel-lo", "Parellada",
  "Silvaner", "Müller-Thurgau", "Furmint", "Assyrtiko", "Muscat", "Moscato", "Melon de Bourgogne", "Nerello Mascalese", "Solaris"];
const LANDER = [["Frankrike", "france"], ["Italien", "italy", "italia"], ["Spanien", "spain", "españa"], ["Portugal"], ["Tyskland", "germany", "deutschland"], ["Österrike", "austria", "österreich"], ["Ungern", "hungary"], ["Grekland", "greece"],
  ["USA", "united states"], ["Argentina"], ["Chile"], ["Uruguay"], ["Sydafrika", "south africa"], ["Australien", "australia"], ["Nya Zeeland", "new zealand"], ["Libanon", "lebanon"], ["Georgien"], ["Slovenien", "slovenia"], ["Kroatien", "croatia"],
  ["Rumänien", "romania"], ["Bulgarien", "bulgaria"], ["Schweiz", "switzerland"], ["England"], ["Sverige", "sweden"], ["Skottland", "scotland"], ["Irland", "ireland"], ["Japan"], ["Taiwan"], ["Indien"], ["Kanada", "canada"], ["Danmark"]];
const REGIONER = ["Bordeaux", "Bourgogne", "Burgundy", "Chablis", "Champagne", "Alsace", "Loire", "Sancerre", "Rhône", "Châteauneuf-du-Pape", "Côtes du Rhône", "Provence", "Languedoc", "Roussillon", "Beaujolais", "Jura", "Saint-Émilion", "Pomerol", "Médoc", "Pauillac", "Margaux",
  "Piemonte", "Barolo", "Barbaresco", "Langhe", "Toscana", "Tuscany", "Chianti Classico", "Chianti", "Bolgheri", "Montalcino", "Veneto", "Valpolicella", "Soave", "Puglia", "Sicilia", "Etna", "Abruzzo", "Alto Adige", "Trentino", "Friuli", "Campania", "Umbria", "Lombardia", "Sardinien", "Sardegna",
  "Rioja", "Ribera del Duero", "Priorat", "Rías Baixas", "Rueda", "Penedès", "Toro", "Jumilla", "Navarra", "Bierzo", "Douro", "Alentejo", "Dão", "Vinho Verde", "Mosel", "Rheingau", "Pfalz", "Rheinhessen", "Nahe", "Baden", "Franken", "Wachau", "Kamptal", "Kremstal", "Burgenland", "Tokaj",
  "Napa Valley", "Sonoma", "Kalifornien", "California", "Oregon", "Washington", "Willamette Valley", "Mendoza", "Maipo", "Colchagua", "Casablanca", "Stellenbosch", "Swartland", "Franschhoek", "Western Cape", "Barossa Valley", "Barossa", "McLaren Vale", "Margaret River", "Coonawarra", "Yarra Valley", "Marlborough", "Central Otago", "Hawke's Bay",
  "Islay", "Speyside", "Highlands", "Highland", "Lowlands", "Campbeltown", "Kentucky", "Tennessee"];

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const monster = new Map();
function finns(text, ord, helt = false) {
  const k = `${helt}|${ord}`;
  let r = monster.get(k);
  if (!r) monster.set(k, r = new RegExp(`(?<![\\p{L}])${esc(ord)}${helt ? "(?![\\p{L}])" : ""}`, "giu"));
  return (text.match(r) ?? []).length;
}

/** @returns {{category: string, subcategory: string, sakerhet: number}|null} sakerhet är 0–1 */
export function foreslaKategori(text, titel = "") {
  const t = stadaText(text).split("\n").filter((r) => !arStatusrad(r)).join("\n").toLowerCase();
  const ti = titel.toLowerCase();
  if (!t && !ti) return null;
  const summor = Object.entries(REGLER).map(([kat, regler]) => {
    let s = 0;
    for (const [ord, vikt, helt] of regler) {
      s += Math.min(finns(t, ord, helt), 3) ** 0.5 * vikt;
      if (ti && finns(ti, ord, helt)) s += vikt * 1.5;
    }
    if (kat === "vin") s += Math.min(DRUVOR.filter((d) => finns(t, d, true)).length, 3) * 3 + Math.min(REGIONER.slice(0, -8).filter((d) => finns(t, d, true)).length, 2) * 1.5;
    if (kat === "vin" && /(?<!\d)(?:19|20)\d\d(?!\d)/.test(t) && REGIONER.slice(0, -8).some((d) => finns(t, d, true))) s += 2; // region och årgång på etiketten
    if (kat === "ol" && finns(t, "lagerhållning")) s *= 0.5;
    // En ingredienslista betyder recept, även om vin ingår.
    const ingredienser = t.split("\n").filter((r) => INGREDIENS.test(r)).length;
    if (harVinfalt(kat) && ingredienser >= 3) s *= 0.3;
    return [kat, s];
  }).sort((a, b) => b[1] - a[1]);
  const [forst, andra] = summor;
  if (forst[1] < 3) return null;
  let subcategory = "", bast = 0;
  for (const [namn, ord] of UNDER[forst[0]]) {
    const s = ord.reduce((n, o) => n + Math.min(finns(t, o, o.length <= 4), 3) + (ti && finns(ti, o, o.length <= 4) ? 5 : 0), 0);
    if (s > bast) { bast = s; subcategory = namn; }
  }
  if (!KATEGORIER[forst[0]].under.includes(subcategory)) subcategory = "";
  return { category: forst[0], subcategory, sakerhet: Math.min(1, (forst[1] - andra[1]) / 8 + 0.2) };
}

/* ---------- Vin ---------- */
const efterEtikett = (text, etikett) => {
  const m = new RegExp(`(?:^|\\n)\\s*(?:${etikett})\\s*[:–-]\\s*([^\\n]{2,80})`, "iu").exec(text);
  return m ? m[1].split(/\s{2,}|\s[|•·]\s/)[0].replace(/[\s.,;]+$/, "").trim() : "";
};
function forsta(text, lista) {
  let bast = null;
  for (const post of lista) {
    const [namn, ...andra] = Array.isArray(post) ? post : [post];
    for (const n of [namn, ...andra]) {
      const m = new RegExp(`(?<![\\p{L}-])${esc(n)}(?![\\p{L}])`, "iu").exec(text);
      if (m && (!bast || m.index < bast.i || (m.index === bast.i && n.length > bast.l))) bast = { i: m.index, namn, l: n.length };
    }
  }
  return bast?.namn ?? "";
}

/** Läser ut vinfält ur texten. Fält som inte står i texten är tomma. */
export function foreslaVin(text) {
  const t = stadaText(text).split("\n").filter((r) => !arStatusrad(r) && !arWebbadress(r)).join("\n");
  const vin = tomtVin();
  vin.producer = efterEtikett(t, "producent|producer|tillverkare|destilleri|distillery|vinhus");
  vin.country = forsta(efterEtikett(t, "land|ursprungsland|ursprung|country") || t, LANDER) || forsta(t, LANDER);
  vin.region = efterEtikett(t, "region|distrikt|område|appellation") || forsta(t, REGIONER);
  const grapes = [];
  let kvar = t;
  for (const d of [...DRUVOR].sort((a, b) => b.length - a.length)) {
    const r = new RegExp(`(?<![\\p{L}])${esc(d)}(?![\\p{L}])`, "giu");
    const i = kvar.search(r);
    if (i >= 0) { grapes.push([i, d]); kvar = kvar.replace(r, (m) => " ".repeat(m.length)); }
  }
  vin.grapes = efterEtikett(t, "druvor|druva|druvsorter|druvsort|råvaror|grapes?") || grapes.sort((a, b) => a[0] - b[0]).map((g) => g[1]).join(", ");
  const nuAr = new Date().getFullYear();
  const etikettAr = /(?:årgång|vintage|skörd(?:eår)?|harvest)\s*:?\s*((?:19|20)\d\d)/iu.exec(t)?.[1];
  const ar = etikettAr ?? [...t.matchAll(/(?<![\d.,:/–-])((?:19|20)\d\d)(?![\d%]|[-./]\d|\s*(?:kr|:-|kelvin|ml|g\b))/gi)]
    .filter((m) => !/(?:sedan|since|grundad?|est(?:ablished)?\.?|founded|anno|©|copyright|publicerad|uppdaterad|t\.?o\.?m\.?|drick(?:s|as)?|lagra(?:s)?|(?<!\p{L})(?:jan(?:uari|uary)?|feb(?:ruari|ruary)?|mar(?:s|ch)?|apr(?:il)?|ma[jy]|jun[ie]?|jul[iy]?|aug(?:usti?)?|sept?(?:ember)?|o[kc]t(?:ober)?|nov(?:ember)?|dec(?:ember)?))\W*$/iu.test(t.slice(Math.max(0, m.index - 16), m.index)))
    .map((m) => m[1]).find((a) => +a >= 1945 && +a <= nuAr);
  vin.vintage = ar && +ar <= nuAr ? ar : "";
  const pris = /(?<![\d.,])(\d{1,3}(?:[ .]\d{3})|\d{2,5})(?:([,:.])(\d{2}))?\s*(?:kr\b|kronor|sek\b|:-|:–)/iu.exec(t)
    ?? /(?:pris|price)\s*:?\s*(\d{1,3}(?:[ .]\d{3})|\d{2,5})(?:([,:.])(\d{2}))?/iu.exec(t);
  if (pris) vin.price = `${pris[1].replace(/[ .]/g, "")}${pris[3] && pris[3] !== "00" ? `,${pris[3]}` : ""} kr`;
  vin.articleNo = /(?:art(?:ikel)?\.?\s*-?\s*(?:nr|nummer|no)|varu\s*-?\s*(?:nr|nummer)|(?:^|\s)nr)\s*[.:]?\s*(\d{3,9}(?:-\d{1,2})?)(?!\d)/iu.exec(t)?.[1] ?? "";
  return vin;
}

/** Läsbart filnamn som reservtitel. Kameranamn och skärmdumpar ger "". */
export function titelUrFilnamn(namn) {
  const bas = String(namn ?? "").replace(/\.[A-Za-z0-9]{1,8}$/, "").replace(/[_+]+/g, " ").replace(/\s+/g, " ").trim();
  if (!bas || /^(?:img|dsc[fn]?|pxl|mvimg|image|bild|foto|photo|screenshot|skärmbild|skärmavbild|skärmklipp|scan|skanna\p{L}*|dokument|document|whatsapp|fb img|received|unnamed|namnlös|download|file|fil)(?:\b|\d|-)/iu.test(bas)) return "";
  if (bokstaver(bas) < 3 || bokstaver(bas) / bas.replace(/\s/g, "").length < 0.5 || (!/\s/.test(bas) && /^[\da-f-]{16,}$/i.test(bas))) return "";
  return snyggTitel(bas.replace(/(?<=\p{L})-(?=\p{L})/gu, (m, i, s) => (/\s/.test(s) ? m : " "))).replace(/^\p{Ll}/u, (m) => m.toUpperCase());
}

/** Alla förslag på en gång. */
export function foresla({ text = "", rader = null, filnamn = "" } = {}) {
  const ren = stadaText(text);
  const title = foreslaTitel({ text: ren, rader }) || titelUrFilnamn(filandelse(filnamn) ? filnamn : `${filnamn}`);
  const kat = foreslaKategori(ren, title);
  return {
    title, text: ren, category: kat?.category ?? "", subcategory: kat?.subcategory ?? "", sakerhet: kat?.sakerhet ?? 0,
    wine: harVinfalt(kat?.category) ? foreslaVin(ren) : null,
  };
}
