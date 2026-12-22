import { andraFormen } from "../ren/sokvag.js";

export class StoreFel extends Error {
  constructor(meddelande, extra = {}) { super(meddelande); this.name = this.constructor.name; Object.assign(this, extra); }
}
/** Filen har ändrats sedan den lästes (412/409). */
export class ConflictError extends StoreFel { constructor(m = "Indexet har ändrats på en annan enhet.") { super(m); } }
/** Inloggningen saknas eller har gått ut. */
export class InloggningKravs extends StoreFel { constructor(m = "Du behöver logga in igen.") { super(m); } }
/** Inget nät eller ingen kontakt med servern. */
export class IngenKontakt extends StoreFel { constructor(m = "Ingen kontakt. Kontrollera nätet och försök igen.") { super(m); } }
/** Filnamn kan ligga i sammansatt eller uppdelad Unicode-form. Prova den givna först och den andra vid 404. */
export async function medBadaFormer(sokvag, fn) {
  try { return await fn(sokvag); } catch (e) {
    const annan = e instanceof FinnsInte ? andraFormen(sokvag) : null;
    if (!annan) throw e;
    return fn(annan);
  }
}
export class FinnsInte extends StoreFel { constructor(m = "Filen hittades inte.") { super(m); } }
