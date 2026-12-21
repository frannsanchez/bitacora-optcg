// Baja una vez por día los precios de One Piece Card Game desde TCGCSV
// (un espejo gratuito de la API de TCGplayer) y los guarda en site/data/prices.json.
// La app lee ese archivo desde el mismo sitio, así funciona en el celular y sin conexión.
//
// Si TCGCSV u onepiece.gg fallan, reusa los datos que ya están publicados en el sitio (con un aviso en Actions),
// así un cambio en la app se publica igual. Solo corta si no hay precios nuevos ni publicados.
//
// Uso: node scripts/sync.mjs
// Variables opcionales: TCGCSV_BASE (para pruebas), OUT (archivo de salida), PUBLISHED_URL (dirección del sitio
// publicado; en GitHub Actions, si falta, se arma con el nombre del repositorio).

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const BASE = process.env.TCGCSV_BASE || 'https://tcgcsv.com';
const OUT = process.env.OUT || 'site/data/prices.json';
const OUT_CARDS = process.env.OUT_CARDS || 'site/data/cards.json'; // datos de cada carta (tipo, color, texto...) para el índice
const OUT_META = process.env.OUT_META || 'site/data/meta.json'; // cartas más jugadas con cada líder en torneos (de onepiece.gg)
// TCGCSV pide un User-Agent propio y no hacer pedidos demasiado seguidos
const UA = 'bitacora-optcg/1.0 (app personal de precios de mazos; sincroniza 1 vez por dia)';
const PAUSA_MS = 150;

const sleep = ms => new Promise(r => setTimeout(r, ms));
// en GitHub Actions, "::warning::" queda como aviso amarillo en el resumen de la tarea
const aviso = msg => console.log(`::warning::${msg}`);

// Sitio ya publicado: de ahí salen los datos de ayer si una fuente falla.
const PUBLISHED = (() => {
  if (process.env.PUBLISHED_URL) return process.env.PUBLISHED_URL.replace(/\/+$/, '');
  const [owner, repo] = String(process.env.GITHUB_REPOSITORY || '').split('/');
  return owner && repo ? `https://${owner.toLowerCase()}.github.io/${repo}` : '';
})();
async function publicado(file) {
  if (!PUBLISHED) return null;
  try {
    const res = await fetch(`${PUBLISHED}/data/${file}?t=${Date.now()}`, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    console.warn(`No pude bajar ${file} del sitio publicado (${PUBLISHED}): ${err.message}`);
    return null;
  }
}
async function guardar(path, data) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(data));
}
const results = j => (Array.isArray(j) ? j : j && Array.isArray(j.results) ? j.results : []);
const r2 = v => (v === null || v === undefined || v === '' || Number.isNaN(+v) ? null : Math.round(+v * 100) / 100);
const int = v => (v === null || v === undefined || v === '' || Number.isNaN(parseInt(v, 10)) ? null : parseInt(v, 10));
// Etiquetas entre paréntesis o corchetes del nombre: "Shanks (004) (Alternate Art)" → ["Alternate Art"].
// El número ("(004)", "(OP09-004)") no cuenta como etiqueta.
const NUMLIKE = /^(\d+|[A-Z]{1,4}\d{0,2}-?\d{2,3}[A-Z]?)$/i;
const tagsOf = n => [...String(n || '').matchAll(/\(([^)]*)\)|\[([^\]]*)\]/g)].map(m => (m[1] ?? m[2]).trim()).filter(t => t && !NUMLIKE.test(t));
// etiquetas que siempre marcan una versión especial (pesan más al elegir la versión común)
const STRONG = /^(reprint|parallel|alternate art|super rare alternate art|manga|sp|full art|tr|gold|silver|wanted poster|box topper|textured foil|jolly roger foil|pirate foil|jumbo)$/i;
// Nombre para mostrar: saca el número y las etiquetas de versión, pero deja las que son parte del nombre
// (por ejemplo "Mr.1 (Daz.Bonez)", que aparece en todas las versiones de esa carta).
const cleanName = (n, keep = new Set()) => String(n || '')
  .replace(/\s*\(([^)]*)\)|\s*\[([^\]]*)\]/g, (m, a) => (a != null && keep.has(a.trim()) ? m : ''))
  .replace(/\s+-\s+[A-Z]{1,4}\d{0,2}-\d{2,3}[A-Z]?\s*$/i, '').trim() || String(n || '');
// ¿La edición (grupo de TCGplayer) es la original de este número? "ST-10" ↔ ST10-006, "OP15-EB04" ↔ EB04-007.
// Los grupos con sufijo ("OP18 RE", "OP09 ANN", "OP08 PRE") son versiones de evento.
function groupScore(abbr, num) {
  const a = String(abbr || '').toUpperCase().trim();
  const toks = a.split(/\s+/)[0].replace(/-(?=\d)/g, '').split('-');
  return (toks.includes(num.split('-')[0]) ? 0 : 2) + (/\s/.test(a) ? 1 : 0);
}
// cuanto más bajo, más "común" es la versión
const versionScore = (name, abbr, num) => tagsOf(name).reduce((s, t) => s + (STRONG.test(t) ? 8 : 4), 0) + groupScore(abbr, num);
const cleanText = t => String(t || '')
  .replace(/<br\s*\/?>\s*/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();

async function get(path, as = 'json') {
  for (let intento = 1; intento <= 3; intento++) {
    try {
      const res = await fetch(BASE + path, { headers: { 'User-Agent': UA, Accept: as === 'json' ? 'application/json' : 'text/plain' } });
      if (res.ok) return as === 'json' ? res.json() : res.text();
      if (res.status === 404) return null;
      throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      if (intento === 3) throw new Error(`${path}: ${err.message}`);
      await sleep(3000 * intento);
    }
  }
}

// Cotización del dólar (blue y oficial del Banco Nación, venta) para ver los precios en pesos.
// La app la pide en vivo a DolarApi; esta copia diaria es el respaldo si no hay conexión. Si falla, sigue sin ella.
async function dolar() {
  try {
    const res = await fetch('https://dolarapi.com/v1/ambito/dolares', { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const fx = {};
    for (const x of await res.json()) {
      if ((x.casa === 'blue' || x.casa === 'bna') && x.venta > 0) fx[x.casa] = { compra: x.compra, venta: x.venta, fecha: x.fechaActualizacion };
    }
    return Object.keys(fx).length ? fx : null;
  } catch (err) {
    console.warn(`No pude bajar la cotización del dólar: ${err.message}`);
    return null;
  }
}

// Meta de torneos de onepiece.gg: para cada líder, las 12 cartas más jugadas en los mazos de torneo de los
// últimos 30 días (en qué parte de los mazos aparece cada una y cuántas copias lleva). Es el mismo dato que
// muestra gratis cada página de líder en onepiece.gg/meta/. Un solo pedido por día; si falla, la app sigue sin
// recomendaciones.
async function metaTorneos() {
  try {
    const res = await fetch('https://api.dotgg.gg/cgfw/getmetasnapshot?game=onepiece&window=auto', { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = await res.json();
    const base = id => String(id || '').toUpperCase().replace(/_P\d+$/, '').trim();
    const NUM = /^([A-Z]{1,4}\d{0,2}-\d{3}[A-Z]?|P-\d{3})$/;
    const leaders = {};
    for (const a of j.archetypes || []) {
      const L = base(a.leader);
      if (!NUM.test(L)) continue;
      const decks = Number(a.decks) || 0;
      if (leaders[L] && leaders[L].decks >= decks) continue; // dos arquetipos con el mismo líder: queda el más jugado
      const seen = new Set(); const cards = [];
      for (const c of a.cards || []) {
        const n = base(c.id);
        if (!NUM.test(n) || n === L || seen.has(n)) continue; // el líder también figura en la lista: no cuenta
        seen.add(n);
        cards.push([n, Math.round(Math.max(0, Math.min(1, Number(c.weight) || 0)) * 1000) / 1000, Number(c.in_deck) || null]);
      }
      leaders[L] = { name: String(a.name || ''), slug: String(a.slug || ''), share: Number(a.share) || 0, decks, cards };
    }
    if (!Object.keys(leaders).length) throw new Error('la respuesta no trae líderes');
    const s = j.sample || {};
    const iso = t => (Number(t) > 0 ? new Date(Number(t) * 1000).toISOString() : null);
    const out = {
      v: 1, updated: new Date().toISOString(),
      source: { name: 'onepiece.gg', url: 'https://onepiece.gg/meta/', set: String(j.set_code || ''), window: String(j.window || ''), decks: Number(s.decks) || 0, events: Number(s.events) || 0, from: iso(s.from), to: iso(s.to) },
      leaders,
    };
    await guardar(OUT_META, out);
    console.log(`Meta: ${Object.keys(leaders).length} líderes de ${out.source.decks} mazos de torneo → ${OUT_META}`);
  } catch (err) {
    // sin el meta de hoy se publica el de la última vez (la ficha muestra de qué fecha es)
    const viejo = await publicado('meta.json');
    if (viejo && viejo.leaders) {
      await guardar(OUT_META, viejo);
      aviso(`No pude bajar el meta de onepiece.gg (${err.message}): publico el del ${String(viejo.updated || '').slice(0, 10)}.`);
    } else {
      aviso(`No pude bajar el meta de onepiece.gg (${err.message}) y no había uno publicado: las fichas salen sin recomendaciones.`);
    }
  }
}

// Si TCGCSV falla: los precios y las fichas que ya están publicados, con la cotización del dólar de hoy.
async function reusarPrecios(motivo) {
  const [precios, fichas] = await Promise.all([publicado('prices.json'), publicado('cards.json')]);
  if (!precios || !Array.isArray(precios.cards) || precios.cards.length < 50 || !fichas || !fichas.cards) return false;
  const fx = await dolar();
  if (fx) precios.fx = fx;
  await guardar(OUT, precios);
  await guardar(OUT_CARDS, fichas);
  aviso(`TCGCSV falló (${motivo}): publico los precios del ${String(precios.updated || '').slice(0, 10)} que ya estaban en el sitio.`);
  return true;
}

async function main() {
  let ok = true;
  try { await tcgcsv(); }
  catch (err) { ok = await reusarPrecios(err.message || String(err)); }
  if (!ok) throw new Error('TCGCSV falló y no pude reusar los precios publicados: no publico para no dejar la app sin precios.');
  await metaTorneos();
}

async function tcgcsv() {
  let fuenteActualizada = null;
  try { fuenteActualizada = String((await get('/last-updated.txt', 'text')) || '').trim() || null; } catch { /* opcional */ }

  const categorias = results(await get('/tcgplayer/categories'));
  const cat = categorias.find(c => /one\s*piece/i.test(`${c.name} ${c.displayName || ''}`) && !/japan/i.test(`${c.name} ${c.displayName || ''}`));
  if (!cat) throw new Error('No encontré la categoría de One Piece Card Game en TCGCSV');
  console.log(`Categoría: ${cat.name} (${cat.categoryId})`);

  await sleep(PAUSA_MS);
  const grupos = results(await get(`/tcgplayer/${cat.categoryId}/groups`));
  const G = [];
  const cards = [];
  const meta = new Map(); // número → { best: la versión más "común", names: los nombres de todas sus versiones }

  for (const g of grupos) {
    await sleep(PAUSA_MS);
    const productos = results(await get(`/tcgplayer/${cat.categoryId}/${g.groupId}/products`));
    await sleep(PAUSA_MS);
    const precios = results(await get(`/tcgplayer/${cat.categoryId}/${g.groupId}/prices`));
    const porProducto = new Map();
    for (const p of precios) {
      if (!porProducto.has(p.productId)) porProducto.set(p.productId, []);
      porProducto.get(p.productId).push(p);
    }
    let n = 0;
    for (const p of productos) {
      const ext = Object.fromEntries((p.extendedData || []).map(e => [e.name, e.value]));
      const num = String(ext.Number || '').trim().toUpperCase();
      if (!num) continue; // sin número no es una carta (sobres, cajas, etc.)
      const cand = { score: versionScore(p.name, g.abbreviation, num), pid: p.productId, name: p.name, ext };
      let m = meta.get(num);
      if (!m) meta.set(num, (m = { best: null, names: [] }));
      m.names.push(p.name);
      const b = m.best;
      if (!b || cand.score < b.score || (cand.score === b.score && ((!b.ext.Description && ext.Description) || (!!b.ext.Description === !!ext.Description && cand.pid < b.pid)))) m.best = cand;
      const filas = porProducto.get(p.productId) || [{ subTypeName: 'Normal' }];
      for (const x of filas) {
        cards.push([num, p.name, String(ext.Rarity || ''), g.groupId, p.productId, x.subTypeName || 'Normal', r2(x.marketPrice), r2(x.lowPrice), r2(x.midPrice)]);
        n++;
      }
    }
    if (n) G.push([g.groupId, g.name, g.abbreviation || '', String(g.publishedOn || '').slice(0, 10)]);
    console.log(`  ${g.name}: ${n}`);
  }

  // si algo salió mal no pisamos los precios anteriores con un archivo vacío
  if (cards.length < 50) throw new Error(`Solo encontré ${cards.length} cartas: algo cambió en TCGCSV, no guardo nada`);

  const fx = await dolar();
  const data = {
    v: 1,
    updated: new Date().toISOString(),
    source: { name: 'TCGplayer vía TCGCSV', updated: fuenteActualizada, categoryId: cat.categoryId, categoryName: cat.name },
    groups: G,
    cards,
    ...(fx ? { fx } : {}),
  };
  await guardar(OUT, data);
  console.log(`Listo: ${cards.length} versiones de cartas en ${G.length} ediciones → ${OUT}`);

  const fichas = {};
  for (const [num, m] of [...meta.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    // etiquetas que están en todas las versiones = parte del nombre de la carta
    const sets = m.names.map(n => new Set(tagsOf(n)));
    const keep = sets.length > 1 ? new Set([...sets[0]].filter(t => sets.every(s => s.has(t)))) : new Set();
    const x = m.best.ext;
    // [nombre, tipo, colores, costo, poder, counter, vida, atributo, subtipos, texto, productId de la versión común]
    fichas[num] = [cleanName(m.best.name, keep), x.CardType || '', x.Color || '', int(x.Cost), int(x.Power), int(x.Counterplus), int(x.Life), x.Attribute || '', x.Subtypes || '', cleanText(x.Description), m.best.pid];
  }
  await guardar(OUT_CARDS, { v: 1, updated: data.updated, cards: fichas });
  console.log(`Fichas: ${meta.size} cartas distintas → ${OUT_CARDS}`);
}

main().catch(err => { console.error(err.message || err); process.exit(1); });
