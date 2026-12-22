// Sammanslagning när indexet ändrats av någon annan. Ren modul utan DOM.
import { sokvagsnyckel } from "./sokvag.js";
import { slaIhopInkop } from "./inkop.js";

const senare = (a, b) => (Date.parse(a?.updatedAt) || 0) > (Date.parse(b?.updatedAt) || 0);

/** Lägger till och tar bort det som ändrats lokalt sedan bas. Utan bas: unionen. */
function slaIhopLista(server, lokalt, bas, nyckel = (x) => x) {
  const iBas = new Set(bas?.map(nyckel)), iLokalt = new Set(lokalt.map(nyckel));
  const borttagna = new Set([...iBas].filter((x) => !iLokalt.has(x)));
  const ut = new Map();
  for (const x of [...server, ...lokalt.filter((y) => !iBas.has(nyckel(y)))]) if (!borttagna.has(nyckel(x)) && !ut.has(nyckel(x))) ut.set(nyckel(x), x);
  return [...ut.values()];
}

/**
 * Slår ihop per id: posten med senaste updatedAt vinner, vid lika tid serverns.
 * @param server indexet som ligger i molnet nu
 * @param lokalt vårt ändrade index
 * @param bas    indexet som vår ändring utgick från (valfritt, gör att borttagna namn och dolda filer följer med)
 */
export function slaIhopIndex(server, lokalt, bas = null) {
  const lokala = new Map(lokalt.items.map((p) => [p.id, p]));
  const items = server.items.map((p) => {
    const var_ = lokala.get(p.id);
    lokala.delete(p.id);
    return var_ && senare(var_, p) ? var_ : p;
  });
  items.push(...lokala.values());
  return {
    ...server,
    updatedAt: senare(lokalt, server) ? lokalt.updatedAt : server.updatedAt,
    people: slaIhopLista(server.people ?? [], lokalt.people ?? [], bas?.people),
    ignored: slaIhopLista(server.ignored ?? [], lokalt.ignored ?? [], bas?.ignored, sokvagsnyckel),
    shopping: slaIhopInkop(server.shopping, lokalt.shopping),
    items,
  };
}
