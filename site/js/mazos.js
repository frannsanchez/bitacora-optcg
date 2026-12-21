/* Mazos: cargar listas, guardarlas en el dispositivo y calcular su precio con los datos de TCGplayer. */
const Decks = (() => {
  const { store, emit, Prices } = App;
  const KEY = 'bitacora-mazos-v1';
  const TKEY = 'bitacora-borrados-v1'; // mazos borrados que todavía hay que borrar de la nube
  const uid = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const NUM = /([A-Z]{1,4}\d{2}-\d{3}[A-Z]?|P-\d{3})/i;

  // Lee listas del simulador (4xOP12-034), "4 OP12-034 Perona", "OP12-034 x4" o "Perona OP12-034 4".
  function parse(text) {
    const map = new Map(); const bad = [];
    for (const raw of String(text || '').split(/\r?\n/)) {
      let s = raw.trim();
      if (!s || /^(#|\/\/)/.test(s)) continue;
      let qty = null;
      let m = s.match(/^(\d{1,2})\s*[x×]?\s*(.+)$/i);
      if (m && NUM.test(m[2])) { qty = +m[1]; s = m[2]; }
      else if ((m = s.match(/^(.+?)\s*(?:[x×]\s*(\d{1,2})|\s(\d{1,2}))\s*$/i)) && NUM.test(m[1])) { qty = +(m[2] || m[3]); s = m[1]; }
      const n = s.match(NUM);
      if (!n) { bad.push(raw.trim()); continue; }
      const num = n[1].toUpperCase();
      map.set(num, (map.get(num) || 0) + (qty || 1));
    }
    return { cards: [...map.entries()].map(([num, qty]) => ({ num, qty })), bad };
  }
  // Un mazo es una lista de líneas { num, qty, pick }: una por versión. La misma carta puede aparecer en
  // varias líneas si tenés copias de distintas versiones (pick = la versión elegida, null = la automática).
  const isList = d => !!d && d.kind === 'lista';
  const sameLine = (a, b) => a.num === b.num && (a.pick || null) === (b.pick || null);
  // junta las líneas repetidas y saca las vacías, sin cambiar el orden
  function tidy(cards) {
    const out = [];
    for (const c of cards || []) {
      if (!c || !(c.qty > 0)) continue;
      const line = { num: String(c.num).toUpperCase(), qty: Math.min(99, Math.round(c.qty)), pick: c.pick || null };
      const o = out.find(x => sameLine(x, line));
      if (o) o.qty = Math.min(99, o.qty + line.qty); else out.push(line);
    }
    return out;
  }
  const qtyOf = (deck, num) => deck.cards.reduce((s, c) => s + (c.num === num ? c.qty : 0), 0);
  // texto con una línea por carta (el simulador no distingue versiones). readable: una línea por versión, con nombre
  function toText(d, readable) {
    if (readable) {
      return d.cards.map(c => {
        const e = Prices.choose(Prices.options(c.num), c.pick);
        const v = e ? Prices.variant(e) : '';
        return `${c.qty}x ${c.num} ${Prices.cardName(c.num) || ''}${v ? ` (${v})` : ''}`.trim();
      }).join('\n');
    }
    const m = new Map();
    for (const c of d.cards) m.set(c.num, (m.get(c.num) || 0) + c.qty);
    return [...m].map(([n, q]) => `${q}x${n}`).join('\n');
  }
  // aplica una lista escrita (cantidades por carta) a las líneas que ya había, sin perder qué versión
  // tenía cada copia: si sumás copias van a la versión automática; si sacás, salen primero de esa
  function fromText(parsed, old) {
    const out = [];
    for (const { num, qty } of parsed) {
      const prev = (old || []).filter(c => c.num === num).map(c => ({ num: c.num, qty: c.qty, pick: c.pick || null }));
      if (!prev.length) { out.push({ num, qty, pick: null }); continue; }
      let diff = qty - prev.reduce((t, c) => t + c.qty, 0);
      const auto = prev.find(c => !c.pick);
      if (diff > 0) (auto || prev[0]).qty += diff;
      for (const c of [...(auto ? [auto] : []), ...prev.filter(c => c !== auto).reverse()]) {
        if (diff >= 0) break;
        const t = Math.min(c.qty, -diff); c.qty -= t; diff += t;
      }
      out.push(...prev.filter(c => c.qty > 0));
    }
    return tidy(out);
  }

  const SEED = [
    { name: 'Zoro Verde post-ban (lista sugerida)', list: '1xOP12-020\n4xOP12-034\n2xOP12-028\n4xOP14-023\n4xST32-001\n3xST32-005\n4xOP14-024\n3xOP13-037\n4xOP12-031\n3xST32-002\n2xOP14-033\n3xST32-003\n3xOP13-031\n2xOP17-022\n4xOP12-039\n3xOP13-040\n2xOP01-055' },
    { name: 'Luffy Morado/Negro (lista sugerida)', list: '1xOP09-061\n4xOP09-069\n4xPRB02-012\n4xST26-003\n4xOP09-076\n4xOP08-074\n2xST18-001\n4xOP09-072\n4xST18-002\n4xST26-005\n3xEB02-061\n2xOP17-093\n2xOP09-119\n1xOP05-119\n4xOP09-078\n2xOP09-077\n2xOP05-076' },
  ];
  // owner: usuario dueño en la nube · synced: ya se subió alguna vez · dirty: tiene cambios sin subir · ejemplo: lista de muestra
  function make(name, cards, extra) {
    const now = new Date().toISOString();
    const kind = extra && extra.kind === 'lista' ? 'lista' : undefined;
    const d = { id: uid(), name: name || (kind ? 'Lista sin nombre' : 'Mazo sin nombre'), cards: tidy(cards), created: now, updated: now, owner: null, synced: false, dirty: true, ...(extra || {}) };
    if (!kind) delete d.kind;
    return d;
  }
  let list = store.get(KEY, null);
  if (!Array.isArray(list)) { list = SEED.map(s => make(s.name, parse(s.list).cards, { ejemplo: true, dirty: false })); store.set(KEY, list); }
  let tomb = store.get(TKEY, []);

  // fromCloud: el cambio vino de la sincronización, no hace falta volver a subirlo
  const save = fromCloud => { store.set(KEY, list); emit('decks', list); if (!fromCloud) emit('decks-local', list); };
  const get = id => list.find(d => d.id === id) || null;
  function add(deck) { deck.dirty = true; list.unshift(deck); save(); return deck; }
  function update(deck) { deck.updated = new Date().toISOString(); deck.dirty = true; deck.ejemplo = false; save(); }
  function remove(id) {
    const i = list.findIndex(d => d.id === id); if (i < 0) return null;
    const [d] = list.splice(i, 1);
    if (d.synced) { tomb.push(d.id); store.set(TKEY, tomb); }
    save(); return { d, i };
  }
  function restore(r) { list.splice(r.i, 0, r.d); tomb = tomb.filter(x => x !== r.d.id); store.set(TKEY, tomb); r.d.dirty = true; save(); }
  // Respaldo: lo que viene del archivo cuenta como mazos nuevos de este dispositivo (sin dueño ni "ya subido"),
  // así se suben a la cuenta que esté abierta y la sincronización no los toma por borrados en otro dispositivo.
  // Con usuario, los mazos que ya estaban en la cuenta vuelven solos en la próxima sincronización.
  function restoreBackup(arr) {
    const prev = list.slice();
    const incoming = (arr || []).filter(d => d && d.id && Array.isArray(d.cards))
      .map(d => ({ ...d, cards: tidy(d.cards), owner: null, synced: false, dirty: !d.ejemplo }));
    const ids = new Set(incoming.map(d => d.id));
    tomb = tomb.filter(x => !ids.has(x)); store.set(TKEY, tomb);
    list = incoming; save();
    return { prev, ids, count: incoming.length };
  }
  // deshacer: vuelve lo que había; lo del respaldo que no estaba antes y ya se subió se borra también de la nube
  function undoRestore(r) {
    const before = new Set(r.prev.map(d => d.id));
    for (const id of r.ids) { const d = get(id); if (!before.has(id) && d && d.synced && !tomb.includes(id)) tomb.push(id); }
    store.set(TKEY, tomb);
    list = r.prev.map(d => ({ ...d, dirty: !!d.dirty || !d.ejemplo })); save();
  }
  const tombs = () => tomb.slice();
  function untomb(id) { tomb = tomb.filter(x => x !== id); store.set(TKEY, tomb); }
  function setAll(arr) { list = arr; save(true); }

  function leader(deck) {
    if (isList(deck)) return null; // las listas no tienen líder
    if (Prices.count) { const c = deck.cards.find(x => Prices.isLeader(x.num)); if (c) return c; }
    return deck.cards[0] && deck.cards[0].qty === 1 ? deck.cards[0] : null;
  }
  function counts(deck) {
    const total = deck.cards.reduce((s, c) => s + c.qty, 0);
    const L = leader(deck);
    return { total, main: L ? total - L.qty : total, leader: L, list: isList(deck) };
  }
  // cartas con más de 4 copias sumando todas sus versiones (en los mazos; las listas no tienen límite)
  function over(deck) {
    if (isList(deck)) return [];
    const L = leader(deck);
    const m = new Map();
    for (const c of deck.cards) if (!L || c.num !== L.num) m.set(c.num, (m.get(c.num) || 0) + c.qty);
    return [...m].filter(([, q]) => q > 4).map(([n]) => n);
  }
  function price(deck) {
    let total = 0, missing = 0, approx = 0;
    const rows = deck.cards.map(c => {
      const opts = Prices.options(c.num);
      const chosen = Prices.choose(opts, c.pick);
      const pv = chosen ? Prices.value(chosen) : { v: null };
      if (pv.v == null) missing += c.qty; else { total += pv.v * c.qty; if (pv.approx) approx += c.qty; }
      return { c, opts, chosen, unit: pv.v, approx: !!pv.approx, sub: pv.v == null ? null : Math.round(pv.v * c.qty * 100) / 100 };
    });
    return { total: Math.round(total * 100) / 100, missing, approx, rows };
  }

  return { parse, toText, fromText, tidy, qtyOf, isList, make, all: () => list, get, add, update, remove, restore, restoreBackup, undoRestore, tombs, untomb, setAll, leader, counts, over, price, KEY };
})();

/* ---------- lista de mazos y listas ---------- */
App.register({
  id: 'mazos', title: 'Mazos', short: 'Mazos', nav: true, tab: true, home: true, icon: App.ICONS.mazos,
  desc: 'Cargá tus mazos y tus listas de cartas para comprar o vender, y mirá cuánto cuesta cada una.',
  status() {
    const all = Decks.all(), l = all.filter(Decks.isList).length, m = all.length - l;
    if (!all.length) return 'Sin mazos todavía';
    return [m ? App.plural(m, 'mazo', 'mazos') : '', l ? App.plural(l, 'lista', 'listas') : ''].filter(Boolean).join(' y ');
  },
  init(el) {
    this.el = el;
    const again = () => { if (App.currentId() === 'mazos') this.show(); };
    App.on('prices', again); App.on('settings', again); App.on('decks', again); App.on('cards', again); App.on('group', again);
  },
  show() {
    const { esc, money, Prices, plural, ICONS } = App;
    App.Cards.load(); // nombres e imágenes de los líderes
    if (typeof Cloud !== 'undefined' && Cloud.state.status === 'in') Cloud.loadGroups(); // nombres de los grupos donde compartiste
    const decks = Decks.all();
    const ready = Prices.state === 'ok';
    // cada mazo es una pila de cartas con su líder arriba, el nombre y el precio
    const item = d => {
      const lab = typeof Cloud !== 'undefined' ? Cloud.shareLabel(d) : '';
      const chips = [
        lab && lab !== 'Privado' ? `<span class="achip on">${esc(lab)}</span>` : '',
        d.ejemplo ? '<span class="achip">Ejemplo</span>' : '',
      ].join('');
      return CardUI.pileItem(d, { href: `#mazo/${encodeURIComponent(d.id)}`, chips: chips ? `<span class="chips-row">${chips}</span>` : '' });
    };
    const mazos = decks.filter(d => !Decks.isList(d)), listas = decks.filter(Decks.isList);
    const both = mazos.length && listas.length;
    const section = (title, arr) => (arr.length ? `${both ? `<h2 class="sec">${title}</h2>` : ''}<div class="pilegrid">${arr.map(item).join('')}</div>` : '');
    this.el.innerHTML = `
      <div class="vhead">
        <div><h1>Mazos</h1><p>${esc(Prices.statusText())}</p></div>
        <a class="btn primary only-desk" href="#mazo/nuevo">${ICONS.plus}Nuevo</a>
      </div>
      ${typeof Cloud !== 'undefined' ? Cloud.listNote() : ''}
      ${!ready && Prices.state !== 'loading' ? `<div class="banner tone-warn"><span>${esc(Prices.statusText())} Igual podés cargar y guardar tus listas.</span></div>` : ''}
      ${decks.length ? `<div class="dsecs">${section('Mazos', mazos)}${section('Listas de cartas', listas)}</div>`
        : `<div class="card"><p class="note">Todavía no guardaste nada. Tocá “Nuevo” para armar un mazo o una lista de cartas para comprar o vender.</p></div>`}
      <a class="fab" href="#mazo/nuevo">${ICONS.plus}Nuevo</a>`;
  },
});

/* ---------- un mazo o lista: precio, cartas y edición ---------- */
App.register({
  id: 'mazo', title: 'Mazo', navAs: 'mazos', icon: App.ICONS.mazos,
  init(el) {
    this.el = el; this.sort = 'lista'; this.open = new Set(); this.tab = 'cartas';
    const again = () => {
      if (App.currentId() !== 'mazo') return;
      if (this.editing) { this.check(); this.preview(); return; } // no rehacemos el formulario para no perder lo que escribiste
      if (this.deck) this.render();
    };
    App.on('prices', again); App.on('settings', again); App.on('cards', again); App.on('group', again);
    // si la sincronización trae una versión nueva del mazo abierto, la mostramos
    App.on('decks', () => {
      if (App.currentId() !== 'mazo' || this.editing || this.ro || !this.deck) return;
      const d = Decks.get(this.deck.id); if (d) { this.deck = d; this.render(); }
    });

    el.addEventListener('click', e => {
      const t = e.target;
      const deck = this.deck;
      if (t.closest('[data-act="edit"]')) { this.editing = true; this.draft = null; this.render(); return; }
      // "Cancelar" y el "volver" de arriba mientras editás: la dirección no cambia al editar, así que lo resolvemos acá
      if (t.closest('[data-act="cancel"]')) {
        e.preventDefault();
        if (this.isNew) { App.go('mazos'); return; }
        this.editing = false; this.render(); return;
      }
      if (t.closest('[data-act="save"]')) { this.saveEdit(); return; }
      if (t.closest('[data-act="visual"]')) { this.goVisual(); return; }
      const wb = t.closest('[data-way]');
      if (wb) { this.keepDraft(); this.way = wb.dataset.way; this.renderEditor(); return; }
      const kb = t.closest('[data-kind]');
      if (kb) { this.keepDraft(); this.kind = kb.dataset.kind; this.renderEditor(); return; }
      if (t.closest('[data-act="image"]') && deck) { App.go('visual', this.ro ? `nube:${this.gid}:${deck.id}` : deck.id); return; }
      if (t.closest('[data-act="copy"]') && deck) { App.copy(Decks.toText(deck, Decks.isList(deck)), 'Lista copiada'); return; }
      const kindOf = d => (Decks.isList(d) ? { kind: 'lista' } : undefined);
      if (t.closest('[data-act="mine"]') && deck) {
        const c = Decks.add(Decks.make(`${deck.name} (de ${deck.ownerName || 'otro jugador'})`, deck.cards, kindOf(deck)));
        App.toast(`Lo copiaste a tus ${Decks.isList(deck) ? 'listas' : 'mazos'}`); App.go('mazo', c.id); return;
      }
      if (t.closest('[data-act="dup"]') && deck) {
        const c = Decks.make(`${deck.name} (copia)`, deck.cards, kindOf(deck));
        Decks.add(c); App.toast(`Duplicaste ${Decks.isList(deck) ? 'la lista' : 'el mazo'}`); App.go('mazo', c.id); return;
      }
      if (t.closest('[data-act="del"]') && deck && !this.ro) {
        const list = Decks.isList(deck);
        const inCloud = typeof Cloud !== 'undefined' && Cloud.state.status === 'in';
        const lab = inCloud ? Cloud.shareLabel(deck) : '';
        const text = `Se borra de este dispositivo${inCloud ? ' y de tu cuenta' : ''}.${lab && lab !== 'Privado' ? ` Deja de estar ${lab.charAt(0).toLowerCase()}${lab.slice(1)}.` : ''}`;
        App.confirm({ title: `¿Borrar “${deck.name}”?`, text, ok: list ? 'Borrar lista' : 'Borrar mazo', danger: true }).then(yes => {
          if (!yes || !Decks.get(deck.id)) return;
          const r = Decks.remove(deck.id);
          App.go('mazos');
          App.toast(`Borraste “${deck.name}”`, 'Deshacer', () => { Decks.restore(r); App.go('mazo', deck.id); });
        });
        return;
      }
      const tb = t.closest('[data-tab]');
      if (tb) { this.tab = tb.dataset.tab; this.render(); return; }
      const sb = t.closest('[data-sort]');
      if (sb) { this.sort = sb.dataset.sort; this.render(); return; }
      const vb = t.closest('[data-dview]');
      if (vb) { App.setSetting('deckView', vb.dataset.dview); return; }
      // + y − de cada versión, en el panel que se abre debajo de una carta
      const qb = t.closest('[data-q]');
      if (qb && deck && !this.ro) {
        const box = qb.closest('[data-key]'), panel = qb.closest('[data-vnum]');
        if (box && panel) { CardUI.changeQty(deck, panel.dataset.vnum, +qb.dataset.q, box.dataset.key); this.render(); }
        return;
      }
      const line = t.closest('.cl-main');
      if (line) {
        const num = line.dataset.num;
        if (this.open.has(num)) this.open.delete(num); else this.open.add(num);
        this.render(); return;
      }
    });
    // pestañas: flechas para moverse entre ellas
    el.addEventListener('keydown', e => {
      const tb = e.target.closest('[role="tab"]');
      if (!tb || !/^(ArrowLeft|ArrowRight)$/.test(e.key)) return;
      const all = [...el.querySelectorAll('[role="tab"]')];
      const n = all[(all.indexOf(tb) + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
      this.tab = n.dataset.tab; this.render();
      const f = el.querySelector(`[role="tab"][data-tab="${this.tab}"]`); if (f) f.focus();
    });
    let ptimer = null;
    el.addEventListener('input', e => {
      if (e.target.id !== 'ed-list') return;
      this.check();
      clearTimeout(ptimer); ptimer = setTimeout(() => this.preview(), 250);
    });
  },
  show(param) {
    this.ro = false;
    App.Cards.load(); // nombres, líder e imágenes
    if (param !== this.param) { this.tab = 'cartas'; this.param = param; }
    if (param && param.startsWith('nube:')) return this.showShared(param.slice(5));
    this.isNew = param === 'nuevo';
    this.deck = this.isNew ? null : Decks.get(param);
    this.editing = this.isNew;
    this.way = 'visual'; this.kind = 'mazo'; this.draft = null; this.focusName = this.isNew;
    this.open = new Set();
    if (!this.isNew && !this.deck) {
      this.el.innerHTML = `<a class="back" href="#mazos">${App.ICONS.back}Mazos</a><div class="card"><p class="note">No encontré ese mazo. Puede que lo hayas borrado.</p></div>`;
      return;
    }
    this.render();
    // en qué grupos está compartido y las valoraciones que recibió
    if (this.deck && typeof Cloud !== 'undefined' && Cloud.state.status === 'in') Cloud.loadGroups();
  },
  // mazo que alguien compartió en un grupo (#mazo/nube:<grupo>:<mazo>): se ve con precios pero no se edita
  showShared(ref) {
    this.ro = true; this.isNew = false; this.editing = false; this.open = new Set();
    const [gid, id] = String(ref).split(':');
    this.gid = gid;
    const cloud = typeof Cloud !== 'undefined' ? Cloud : null;
    const find = () => (cloud ? cloud.groupDeck(gid, id) : null);
    this.deck = find();
    if (this.deck) { this.render(); return; }
    const back = `<a class="back" href="#grupo/${encodeURIComponent(gid)}">${App.ICONS.back}Grupo</a>`;
    const msg = t => { this.el.innerHTML = `${back}<div class="card"><p class="note">${t}</p></div>`; };
    msg('Cargando el mazo…');
    if (!cloud || cloud.state.status !== 'in') return msg('Entrá con tu usuario para ver los mazos de tus grupos.');
    cloud.loadGroups().then(() => {
      if (App.currentId() !== 'mazo' || !this.ro) return;
      this.deck = find();
      if (this.deck) this.render(); else msg('No encontré ese mazo. Puede que lo hayan dejado de compartir, o que no estés en ese grupo.');
    });
  },
  render() {
    if (this.editing) return this.renderEditor();
    const { esc, money, Prices, plural, fdate, ICONS } = App;
    const d = this.deck, ro = this.ro;
    const k = Decks.counts(d);
    const ready = Prices.state === 'ok';
    const p = Decks.price(d);
    const lname = k.leader ? (Prices.cardName(k.leader.num) || k.leader.num) : '';
    const cloud = typeof Cloud !== 'undefined' ? Cloud : null;

    // ---- encabezado: imagen, nombre y lo justo para ubicarse ----
    const lab = !ro && cloud ? cloud.shareLabel(d) : '';
    const chips = [
      k.list ? `<span class="achip">${plural(k.total, 'carta', 'cartas')}</span>`
        : `<span class="achip${k.main === 50 ? '' : ' warn'}" title="Sin contar el líder">${k.main === 50 ? '50 cartas' : `${k.main} de 50 cartas`}</span>`,
      lab ? `<span class="achip${lab === 'Privado' ? '' : ' on'}">${esc(lab)}</span>` : '',
    ].join('');
    const menu = `
      <details class="menu">
        <summary class="icon-btn" aria-label="Más opciones" title="Más opciones">${ICONS.more}</summary>
        <div class="menu-list">
          <button type="button" data-act="image">${ICONS.image}Lista visual</button>
          <button type="button" data-act="copy">${ICONS.copy}Copiar lista</button>
          ${ro ? '' : `<button type="button" data-act="dup">${ICONS.dup}Duplicar</button>
          <button type="button" class="danger" data-act="del">${ICONS.trash}Borrar</button>`}
        </div>
      </details>`;
    const src = ready
      ? `${App.PRICE_LABEL[App.settings.priceType]} de TCGplayer al ${fdate(Prices.updated)}${App.inPesos() ? `, ${App.Fx.note()}` : ''}${p.missing ? `. No incluye ${plural(p.missing, 'carta', 'cartas')} sin precio.` : ''}`
      : Prices.statusText();
    const actions = ro
      ? `<button type="button" class="btn primary" data-act="mine">${ICONS.dup}Copiar a mis ${k.list ? 'listas' : 'mazos'}</button>
         <button type="button" class="btn" data-act="image">${ICONS.image}Lista visual</button>`
      : `<a class="btn primary" href="#cartas/mazo:${encodeURIComponent(d.id)}">${ICONS.plus}Agregar cartas</a>
         <button type="button" class="btn" data-act="edit">${ICONS.edit}Editar</button>`;
    const back = ro
      ? `<a class="back" href="#grupo/${encodeURIComponent(this.gid || '')}">${ICONS.back}${esc((cloud && cloud.group(this.gid) || {}).name || 'Grupo')}</a>`
      : `<a class="back" href="#mazos">${ICONS.back}Mazos</a>`;

    // ---- pestañas ----
    const social = typeof Stars !== 'undefined' ? (ro ? Stars.groupBlock(this.gid, d) : Stars.ownBlock(d)) : '';
    const score = ro && cloud && cloud.state.status === 'in' ? cloud.deckScore(this.gid, d.id) : null;
    const tabs = [['cartas', 'Cartas', ''], ['precio', 'Precio', '']];
    if (social) tabs.push(ro ? ['social', 'Valoraciones', score && score.n ? String(score.n) : ''] : ['social', 'Compartir', '']);
    if (!tabs.some(t => t[0] === this.tab)) this.tab = 'cartas';
    const panel = this.tab === 'precio' ? this.pricePanel(p, ready) : this.tab === 'social' ? social : this.cardsPanel(p, k, ready);

    this.el.innerHTML = `
      ${back}
      <div class="deck-cols">
        <div class="dtop">
          <div class="dhero">
            <span class="hcard" aria-hidden="true"><i></i><span class="ptop">${CardUI.leaderImg(d)}</span></span>
            <div class="dh-text">
              <h1 class="deck-title">${esc(d.name)}</h1>
              ${ro ? `<p class="dsub">De <b>${esc(d.ownerName || 'otro jugador')}</b></p>` : ''}
              <p class="dsub">${k.list ? 'Lista de cartas' : esc(lname)}</p>
              <div class="chips-row">${chips}</div>
            </div>
            ${menu}
          </div>
          <div class="dprice">
            <span class="big">${ready ? money(p.total) : '—'}</span>
            <span class="src">${esc(src)}</span>
          </div>
          ${this.statsHTML(d, k)}
          <div class="dact">${actions}</div>
        </div>
        <div class="dmain">
          <div class="tabs" role="tablist" aria-label="Partes del mazo">${tabs.map(([id, name, n]) => `<button type="button" role="tab" id="tab-${id}" data-tab="${id}" aria-selected="${this.tab === id}" aria-controls="deck-panel" tabindex="${this.tab === id ? 0 : -1}">${name}${n ? `<span class="count">${n}</span>` : ''}</button>`).join('')}</div>
          <div class="tabpanel" id="deck-panel" role="tabpanel" aria-labelledby="tab-${this.tab}">${panel}</div>
        </div>
      </div>`;
  },
  // pestaña Cartas: una fila por versión, con su precio; al tocar una carta se abren todas sus versiones
  cardsPanel(p, k, ready) {
    const { esc, money, Prices, ICONS } = App;
    const d = this.deck, ro = this.ro;
    let rows = p.rows.slice();
    if (this.sort === 'caras') rows.sort((a, b) => (b.sub ?? -1) - (a.sub ?? -1));
    const grid = App.settings.deckView === 'imagenes';
    const pidOf = r => (r.chosen && r.chosen.pid) || CardUI.basePid(r.c.num);
    const shownPanel = new Set();
    const lines = rows.map(r => {
      const c = r.c, ch = r.chosen;
      const name = ch ? (Prices.cardName(c.num) || ch.name) : (ready ? 'No está en los datos de TCGplayer' : c.num);
      const variant = ch ? Prices.variant(ch) : '';
      const isL = k.leader && k.leader.num === c.num;
      if (grid) {
        const pid = pidOf(r);
        const href = `#carta/${encodeURIComponent(`${c.num}${pid ? '~' + pid : ''}${ro ? '' : '@' + d.id}`)}`;
        return `<a class="ctile deckt" href="${href}">
          <span class="cimg">${CardUI.img(pid, name)}<span class="qbadge">×${c.qty}</span>${isL ? '<span class="lbadge">Líder</span>' : variant ? `<span class="vbadge">${esc(variant)}</span>` : ''}</span>
          <span class="cmeta"><b>${esc(name)}</b><small>${esc(c.num)}</small><span class="cprice${r.unit == null ? ' miss' : ''}">${r.unit == null ? 'Sin precio' : money(r.sub)}</span></span>
        </a>`;
      }
      // el panel de versiones va debajo de la primera fila de esa carta
      const open = this.open.has(c.num) && !shownPanel.has(c.num);
      if (open) shownPanel.add(c.num);
      return `<li class="cline">
        <button type="button" class="cl-main" data-num="${esc(c.num)}" aria-expanded="${this.open.has(c.num)}">
          <span class="q">${c.qty}×</span>
          ${CardUI.img(pidOf(r), '', 200, 'thumb')}
          <span class="nm"><b>${esc(name)}${isL ? '<span class="badge">Líder</span>' : ''}</b><small>${esc(c.num)}${variant ? `<span class="vt">${esc(variant)}</span>` : ''}</small></span>
          <span class="pr${r.unit == null ? ' miss' : ''}"><b>${r.unit == null ? 'Sin precio' : money(r.sub)}</b>${r.unit != null && c.qty > 1 ? `<small>${money(r.unit)} c/u</small>` : ''}${r.approx ? '<small>Aproximado</small>' : ''}</span>
        </button>
        ${open ? this.versionsPanel(c.num, k) : ''}
      </li>`;
    }).join('');
    const over = Decks.over(d);
    const hint = grid ? (ro ? 'Tocá una carta para ver su ficha.' : 'Tocá una carta para ver su ficha y sus versiones.')
      : ro ? 'Tocá una carta para ver qué versiones usa.' : 'Tocá una carta para sumar o sacar copias de cada versión (por ejemplo, 3 comunes y 1 paralela).';
    return `
      ${this.curveHTML(d, k)}
      <div class="ptools">
        <div class="seg" role="radiogroup" aria-label="Cómo ver las cartas">
          <button type="button" role="radio" data-dview="lista" aria-checked="${!grid}">${ICONS.list}Lista</button>
          <button type="button" role="radio" data-dview="imagenes" aria-checked="${grid}">${ICONS.grid}Imágenes</button>
        </div>
        <button type="button" class="chip" data-sort="${this.sort === 'caras' ? 'lista' : 'caras'}" aria-pressed="${this.sort === 'caras'}">Más caras primero</button>
      </div>
      ${over.length ? `<div class="banner tone-warn"><span>Más de 4 copias (sumando versiones): ${esc(over.join(', '))}.</span></div>` : ''}
      <p class="note">${hint}</p>
      ${!d.cards.length ? `<div class="card"><p class="note">Todavía no tiene cartas.${ro ? '' : ' Tocá “Agregar cartas” para sumarlas con imágenes.'}</p></div>`
        : grid ? `<div class="cgrid">${lines}</div>` : `<ul class="clist">${lines}</ul>`}`;
  },
  // fichas con lo básico: personajes, eventos, escenarios y cuántas cartas tienen counter (sin el líder)
  statsHTML(d, k) {
    const C = App.Cards;
    if (!C.list.length || !d.cards.length) return '';
    const n = { Character: 0, Event: 0, Stage: 0, counter: 0 };
    for (const c of d.cards) {
      if (k.leader && c.num === k.leader.num) continue;
      const card = C.get(c.num);
      if (!card) continue;
      if (n[card.type] != null) n[card.type] += c.qty;
      if (card.counter) n.counter += c.qty;
    }
    const w = (v, a, b) => [v, v === 1 ? a : b];
    const items = k.list
      ? [w(k.total, 'carta', 'cartas'), [new Set(d.cards.map(c => c.num)).size, 'distintas']]
      : [w(n.Character, 'personaje', 'personajes'), w(n.Event, 'evento', 'eventos'), ...(n.Stage ? [w(n.Stage, 'escenario', 'escenarios')] : []), [n.counter, 'con counter']];
    return `<div class="dstats">${items.map(([v, l]) => `<span class="stat"><b>${v}</b>${l}</span>`).join('')}</div>`;
  },
  // cuántas cartas hay de cada costo, sin el líder (las de 10 o más van juntas)
  curveHTML(d, k) {
    const C = App.Cards;
    if (k.list || !C.list.length) return '';
    const counts = new Array(11).fill(0);
    let any = 0;
    for (const c of d.cards) {
      if (k.leader && c.num === k.leader.num) continue;
      const card = C.get(c.num);
      if (!card || card.cost == null) continue;
      counts[Math.min(10, card.cost)] += c.qty; any += c.qty;
    }
    if (!any) return '';
    const max = Math.max(...counts);
    const said = counts.map((n, i) => `${i === 10 ? '10 o más' : i}: ${n}`).join(', ');
    return `<div class="card curve"><h2>Curva de costo</h2>
      <div class="cbars" role="img" aria-label="Cartas por costo. ${said}">${counts.map(n => `<span class="cb"><span class="cbn">${n || ''}</span><span class="cbb${n ? '' : ' zero'}" style="height:${n ? Math.max(6, Math.round(72 * n / max)) : 2}px"></span></span>`).join('')}</div>
      <div class="cbl" aria-hidden="true">${counts.map((_, i) => `<span>${i === 10 ? '10+' : i}</span>`).join('')}</div>
    </div>`;
  },
  // todas las versiones de una carta, con cuántas copias tenés de cada una y su + y −
  versionsPanel(num, k) {
    const { esc, money, Prices } = App;
    const ro = this.ro;
    const opts = Prices.options(num);
    if (!opts.length) return `<div class="opts"><p class="note">${Prices.state === 'ok' ? 'TCGplayer no tiene esta carta. Revisá que el número esté bien escrito.' : 'Cuando haya precios vas a ver las versiones acá.'}</p></div>`;
    const q = CardUI.qtyIn(this.deck, num);
    const seen = new Set();
    const vers = opts.slice().sort((a, b) => (Prices.value(a).v ?? Infinity) - (Prices.value(b).v ?? Infinity))
      .filter(e => (seen.has(e.pid) ? false : seen.add(e.pid)))
      .map(e0 => Prices.best(Prices.byPid.get(e0.pid)) || e0)
      .filter(e => !ro || q.of(e.pid));
    const leader = k.leader && k.leader.num === num;
    const rowsH = vers.map(e => {
      const n = q.of(e.pid), v = Prices.value(e).v;
      const href = `#carta/${encodeURIComponent(`${num}~${e.pid}${ro ? '' : '@' + this.deck.id}`)}`;
      return `<div class="vrow${n ? ' on' : ''}">
        <a class="vimg" href="${href}" aria-label="Ver la ficha de esta versión">${CardUI.img(e.pid, e.name)}</a>
        <span class="vinfo"><b>${esc(Prices.variant(e) || 'Común')}</b><small>${esc(e.group.abbr || e.group.name)}${e.rarity ? ', ' + esc(e.rarity) : ''}</small><span class="vp${v == null ? ' miss' : ''}">${v == null ? 'Sin precio' : money(v)}</span></span>
        ${ro ? `<span class="vq">${n}×</span>`
          : `<div class="cqty sm" data-key="${esc(e.key)}"><button type="button" data-q="-1" aria-label="Sacar una de esta versión"${n ? '' : ' disabled'}>−</button><span class="qv">${n}</span><button type="button" data-q="1" aria-label="Agregar una de esta versión">+</button></div>`}
      </div>`;
    }).join('');
    const note = ro ? '' : leader ? 'El líder es uno solo: con + cambiás su versión.'
      : Decks.isList(this.deck) ? `Tenés ${q.total} en total.` : `Tenés ${q.total} de 4 posibles, sumando todas las versiones.`;
    return `<div class="opts" data-vnum="${esc(num)}">${note ? `<p class="note">${note}</p>` : ''}${rowsH}</div>`;
  },
  // pestaña Precio: qué cartas pesan más y de dónde sale el número
  pricePanel(p, ready) {
    const { esc, money, Prices, plural, fdate } = App;
    if (!ready) return `<div class="card"><p class="note">${esc(Prices.statusText())}</p></div>`;
    const top = p.rows.filter(r => r.sub).sort((a, b) => b.sub - a.sub).slice(0, 5);
    const topSum = top.reduce((s, r) => s + r.sub, 0);
    const vlabel = r => { const v = r.chosen ? Prices.variant(r.chosen) : ''; return v ? ` (${v})` : ''; };
    const weight = p.total > 0 && top.length ? `
      <div class="card"><h2>Lo que más pesa</h2>
        <div class="bar-share">${top.map(r => `<div class="wrow"><span>${r.c.qty}× ${esc(Prices.cardName(r.c.num) || r.c.num)}${esc(vlabel(r))}</span><b>${money(r.sub)}</b><span class="track"><i style="width:${Math.max(2, Math.round(100 * r.sub / p.total))}%"></i></span></div>`).join('')}</div>
        <p class="note">${top.length === 1 ? 'Esta carta es' : `Estas ${top.length} cartas son`} el ${Math.round(100 * topSum / p.total)}% del precio.</p>
      </div>` : '';
    const which = App.settings.printing === 'base' ? 'la versión común' : 'la versión más barata';
    return `${weight}
      <div class="card"><h2>De dónde sale</h2>
        <p class="note">Es la ${esc(App.PRICE_LABEL[App.settings.priceType].toLowerCase())} de lo publicado en TCGplayer, en dólares y sin envío, con precios del ${esc(fdate(Prices.updated))}${App.inPesos() ? `, pasada a pesos con el ${esc(App.Fx.name())} a ${esc(App.ars(App.Fx.rate()))} (venta)` : ''}. Cada copia cuenta con el precio de su versión; las que no elegiste usan ${which}.</p>
        <p class="note"><a href="#ajustes">Cambiar qué precio y qué versión se usan</a> o <a href="#cuenta">ver en ${App.settings.currency === 'ars' ? 'dólares' : 'pesos'}</a>.</p>
        ${p.missing ? `<div class="banner tone-warn"><span>${plural(p.missing, 'carta no tiene', 'cartas no tienen')} precio en TCGplayer y no suman al total.</span></div>` : ''}
        ${p.approx ? `<p class="note">${plural(p.approx, 'carta usa', 'cartas usan')} otro precio porque falta la ${esc(App.PRICE_LABEL[App.settings.priceType].toLowerCase())}.</p>` : ''}
      </div>`;
  },
  // guarda lo escrito antes de rehacer el formulario (por ejemplo, al cambiar cómo cargar las cartas)
  keepDraft() {
    const n = App.$('#ed-name'), l = App.$('#ed-list');
    this.draft = { name: n ? n.value : (this.draft ? this.draft.name : ''), list: l ? l.value : (this.draft ? this.draft.list : '') };
  },
  renderEditor() {
    const { esc, ICONS } = App;
    const d = this.deck;
    const list = d ? Decks.isList(d) : this.kind === 'lista';
    const dr = this.draft || { name: d ? d.name : '', list: d ? Decks.toText(d) : '' };
    const multi = d && d.cards.some((c, i) => c.pick || d.cards.findIndex(x => x.num === c.num) !== i);
    const listForm = `
      <div><label class="flabel" for="ed-list">Cartas</label>
        <textarea class="field" id="ed-list" rows="${d ? 14 : 10}" spellcheck="false" autocapitalize="characters" placeholder="${list ? '3xOP09-069&#10;1 OP05-119 Luffy&#10;OP01-120 x2' : '1xOP09-061&#10;4xOP09-069&#10;4 ST26-003 Nico Robin'}">${esc(dr.list)}</textarea>
        <details class="help"><summary>Qué formatos sirven</summary><p>Una carta por línea: “4xOP12-034”, “4 OP12-034 Perona” u “OP12-034 x4”. Si una carta aparece dos veces, se suman.${multi ? ' Las versiones que elegiste para cada copia se mantienen al guardar.' : ''}</p></details>
      </div>
      <div class="check" id="ed-check" aria-live="polite"></div>
      <div id="ed-preview"></div>`;
    const way = d ? 'lista' : this.way;
    const kindChoice = d ? '' : `
      <div class="kindpick"><span class="flabel" id="kind-lab">Qué vas a armar</span>
        <div class="seg" role="radiogroup" aria-labelledby="kind-lab">
          <button type="button" role="radio" data-kind="mazo" aria-checked="${!list}">${ICONS.mazos}Un mazo</button>
          <button type="button" role="radio" data-kind="lista" aria-checked="${list}">${ICONS.list}Una lista de cartas</button>
        </div>
        <p class="note">${list ? 'Sin líder ni límites de copias: para comprar, vender o cambiar cartas.' : 'Un líder y 50 cartas, con hasta 4 copias de cada una.'}</p>
      </div>`;
    const wayChoice = d ? '' : `
      <div><span class="flabel" id="way-lab">Cómo cargás las cartas</span>
        <div class="choice" role="radiogroup" aria-labelledby="way-lab">
          <button type="button" role="radio" data-way="visual" aria-checked="${way === 'visual'}"><span class="ic">${ICONS.cartas}</span><b>Con imágenes</b><small>Las buscás en el índice y sumás las que quieras.</small></button>
          <button type="button" role="radio" data-way="lista" aria-checked="${way === 'lista'}"><span class="ic">${ICONS.paste}</span><b>Pegando una lista</b><small>La del simulador o de cualquier página de mazos.</small></button>
        </div>
      </div>`;
    const buttons = d
      ? `<button type="button" class="btn primary" data-act="save">Guardar</button>
         <button type="button" class="btn" data-act="visual">${ICONS.cartas}Sumar con imágenes</button>
         <button type="button" class="btn ghost" data-act="cancel">Cancelar</button>`
      : way === 'visual'
        ? `<button type="button" class="btn primary" data-act="visual">${ICONS.cartas}Empezar a elegir cartas</button>
           <button type="button" class="btn ghost" data-act="cancel">Cancelar</button>`
        : `<button type="button" class="btn primary" data-act="save">Guardar ${list ? 'lista' : 'mazo'}</button>
           <button type="button" class="btn ghost" data-act="cancel">Cancelar</button>`;
    this.el.innerHTML = `
      <a class="back" href="${d ? `#mazo/${encodeURIComponent(d.id)}` : '#mazos'}" data-act="cancel">${ICONS.back}${d ? (list ? 'Volver a la lista' : 'Volver al mazo') : 'Mazos'}</a>
      <div class="ed">
        <h1>${d ? (list ? 'Editar lista' : 'Editar mazo') : (list ? 'Nueva lista' : 'Nuevo mazo')}</h1>
        <div class="card">
          ${kindChoice}
          <div><label class="flabel" for="ed-name">Nombre</label><input class="field" id="ed-name" maxlength="60" value="${esc(dr.name)}" placeholder="${list ? 'Ej.: Para vender en el local' : 'Ej.: Luffy Morado/Negro'}"></div>
          ${wayChoice}
          ${way === 'lista' ? listForm : ''}
          <div class="vact">${buttons}</div>
        </div>
      </div>`;
    this.check();
    this.preview();
    if (this.focusName) { this.focusName = false; setTimeout(() => { const n = App.$('#ed-name'); if (n) n.focus(); }, 0); }
  },
  listText() { const ta = App.$('#ed-list'); return ta ? ta.value : (this.draft ? this.draft.list : ''); },
  newExtra() { return this.kind === 'lista' ? { kind: 'lista' } : undefined; },
  // cómo queda, con las imágenes de las cartas que vas escribiendo
  preview() {
    const { esc, Prices } = App;
    const box = App.$('#ed-preview'), ta = App.$('#ed-list');
    if (!box || !ta) return;
    const r = Decks.parse(ta.value);
    const sig = `${r.cards.map(c => `${c.qty}x${c.num}`).join(',')}|${Prices.count}|${App.Cards.list.length}`;
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    if (!r.cards.length) { box.innerHTML = ''; return; }
    const list = this.deck ? Decks.isList(this.deck) : this.kind === 'lista';
    const lines = Decks.fromText(r.cards, this.deck ? this.deck.cards : []);
    const leader = list ? null : lines.find(c => CardUI.isLeaderCard(c.num));
    const cards = leader ? [leader, ...lines.filter(c => c !== leader)] : lines;
    box.innerHTML = `<p class="flabel">Así queda</p><div class="cgrid mini">${cards.map(c => {
      const pid = CardUI.linePid(c);
      const nm = Prices.cardName(c.num) || c.num;
      return `<span class="ctile" title="${esc(`${c.qty}× ${nm} (${c.num})`)}"><span class="cimg">${pid ? CardUI.img(pid, nm) : `<span class="noimg"></span><span class="nonum">${esc(c.num)}</span>`}<span class="qbadge">×${c.qty}</span>${c === leader ? '<span class="lbadge">Líder</span>' : ''}</span></span>`;
    }).join('')}</div>`;
  },
  // guarda lo que haya escrito y abre el índice en modo armado
  goVisual() {
    const n = App.$('#ed-name');
    const name = (n ? n.value : '').trim();
    const r = Decks.parse(this.listText());
    let deck = this.deck;
    if (deck) {
      deck.cards = Decks.fromText(r.cards, deck.cards);
      if (name) deck.name = name;
      Decks.update(deck);
    } else {
      deck = Decks.add(Decks.make(name, r.cards, this.newExtra()));
    }
    this.editing = false; this.draft = null;
    App.go('cartas', `mazo:${deck.id}`);
  },
  check() {
    const { esc, Prices, plural } = App;
    const box = App.$('#ed-check'), ta = App.$('#ed-list');
    if (!box || !ta) return;
    const r = Decks.parse(ta.value);
    const total = r.cards.reduce((s, c) => s + c.qty, 0);
    const unknown = Prices.state === 'ok' ? r.cards.filter(c => !Prices.options(c.num).length).map(c => c.num) : [];
    const parts = [];
    if (r.cards.length) parts.push(`<span class="ok">Reconocí ${plural(r.cards.length, 'carta distinta', 'cartas distintas')}, ${plural(total, 'copia', 'copias')} en total.</span>`);
    if (r.bad.length) parts.push(`<span class="bad">No entendí ${plural(r.bad.length, 'línea', 'líneas')}: ${r.bad.slice(0, 4).map(b => `<code>${esc(b)}</code>`).join(' ')}${r.bad.length > 4 ? '…' : ''}</span>`);
    if (unknown.length) parts.push(`<span class="bad">TCGplayer no tiene estos números: ${unknown.slice(0, 6).map(u => `<code>${esc(u)}</code>`).join(' ')}${unknown.length > 6 ? '…' : ''}</span>`);
    box.innerHTML = parts.join('');
  },
  saveEdit() {
    const n = App.$('#ed-name');
    const name = (n ? n.value : '').trim();
    const r = Decks.parse(this.listText());
    if (!r.cards.length) { App.toast('No hay cartas: pegá al menos una'); return; }
    this.draft = null;
    if (this.deck) {
      this.deck.cards = Decks.fromText(r.cards, this.deck.cards);
      if (name) this.deck.name = name;
      Decks.update(this.deck);
      this.editing = false; this.render();
      App.toast('Guardaste los cambios');
    } else {
      const d = Decks.add(Decks.make(name, r.cards, this.newExtra()));
      App.toast(`Guardaste ${this.kind === 'lista' ? 'la lista' : 'el mazo'}`);
      App.go('mazo', d.id);
    }
  },
});

/* ---------- lista visual: una imagen con el arte de cada carta y sus cantidades, para descargar o compartir ---------- */
App.register({
  id: 'visual', title: 'Lista visual', navAs: 'mazos', icon: App.ICONS.image,
  init(el) {
    this.el = el; this.seq = 0;
    this.opts = { prices: true, order: '', ...App.store.get('bitacora-visual-v1', {}) };
    const keep = () => App.store.set('bitacora-visual-v1', { prices: this.opts.prices, order: this.opts.order });
    el.addEventListener('click', e => {
      const o = e.target.closest('[data-vorder]');
      if (o) { this.opts.order = o.dataset.vorder; keep(); this.paintControls(); this.draw(); return; }
      if (e.target.closest('[data-act="vdown"]')) { this.download(); return; }
      if (e.target.closest('[data-act="vshare"]')) { this.share(); return; }
    });
    el.addEventListener('change', e => {
      if (e.target.id === 'v-prices') { this.opts.prices = e.target.checked; keep(); this.draw(); }
    });
    const again = () => { if (App.currentId() === 'visual' && this.deck) this.draw(); };
    App.on('prices', again); App.on('cards', again); App.on('settings', again);
  },
  show(param) {
    App.Cards.load();
    this.param = param = String(param || '');
    this.ro = param.startsWith('nube:');
    const backTo = `#mazo/${encodeURIComponent(param)}`;
    const fail = t => { this.deck = null; this.el.innerHTML = `<a class="back" href="${this.ro ? '#grupo' : '#mazos'}">${App.ICONS.back}Volver</a><div class="card"><p class="note">${t}</p></div>`; };
    if (this.ro) {
      const [gid, id] = param.slice(5).split(':');
      const cloud = typeof Cloud !== 'undefined' ? Cloud : null;
      this.deck = cloud ? cloud.groupDeck(gid, id) : null;
      if (!this.deck) {
        if (!cloud || cloud.state.status !== 'in') return fail('Entrá con tu usuario para ver los mazos de tus grupos.');
        fail('Cargando el mazo…');
        cloud.loadGroups().then(() => { if (App.currentId() === 'visual' && this.param === param) { this.deck = cloud.groupDeck(gid, id); if (this.deck) this.shell(backTo); else fail('No encontré ese mazo.'); } });
        return;
      }
    } else {
      this.deck = Decks.get(param);
      if (!this.deck) return fail('No encontré ese mazo. Puede que lo hayas borrado.');
    }
    this.shell(backTo);
  },
  shell(backTo) {
    const { esc, ICONS } = App;
    const d = this.deck;
    this.el.innerHTML = `
      <a class="back" href="${backTo}">${ICONS.back}${esc(d.name)}</a>
      <div class="vhead"><div><h1>Lista visual</h1><p>Una imagen con el arte de cada carta y cuántas copias hay, lista para mandar por WhatsApp o subir a un grupo.</p></div></div>
      <div class="card vctl">
        <label class="switch"><span>Mostrar precios</span><input type="checkbox" id="v-prices"${this.opts.prices ? ' checked' : ''}><span class="track"></span></label>
        <div class="seg" role="radiogroup" aria-label="Orden de las cartas" id="v-order"></div>
      </div>
      <div class="vprev" id="v-out" aria-live="polite"><p class="note">Armando la imagen…</p></div>
      <div class="vact">
        <button type="button" class="btn primary" data-act="vdown" disabled>${ICONS.download}Descargar imagen</button>
        <button type="button" class="btn" data-act="vshare" hidden>${ICONS.share}Compartir</button>
      </div>`;
    this.paintControls();
    this.draw();
  },
  order() { return this.opts.order || (Decks.isList(this.deck) ? 'precio' : 'tipo'); },
  paintControls() {
    const box = this.el.querySelector('#v-order'); if (!box) return;
    const o = this.order();
    box.innerHTML = [['tipo', 'Por tipo y costo'], ['precio', 'Más caras primero']].map(([v, t]) => `<button type="button" role="radio" data-vorder="${v}" aria-checked="${o === v}">${t}</button>`).join('');
  },
  // las cartas en el orden elegido: por tipo (líder, personajes, eventos, escenarios) y costo, o por precio
  items() {
    const { Prices, Cards } = App;
    const d = this.deck, L = Decks.leader(d);
    const TYPE = { Leader: 0, Character: 1, Event: 2, Stage: 3 };
    const out = d.cards.map(c => {
      const e = CardUI.lineEntry(c), card = Cards.get(c.num);
      return { c, pid: CardUI.linePid(c), unit: e ? Prices.value(e).v : null, name: Prices.cardName(c.num) || c.num, leader: !!(L && L.num === c.num),
        type: card ? (TYPE[card.type] ?? 4) : 4, cost: card && card.cost != null ? card.cost : 99 };
    });
    if (this.order() === 'precio') out.sort((a, b) => b.leader - a.leader || (b.unit ?? -1) - (a.unit ?? -1) || a.c.num.localeCompare(b.c.num));
    else out.sort((a, b) => b.leader - a.leader || a.type - b.type || a.cost - b.cost || a.c.num.localeCompare(b.c.num));
    return out;
  },
  async draw() {
    const out = this.el.querySelector('#v-out'); if (!out || !this.deck) return;
    const seq = ++this.seq;
    const { Prices, money, plural, fdate } = App;
    const d = this.deck, k = Decks.counts(d), items = this.items();
    const btn = this.el.querySelector('[data-act="vdown"]'), sbtn = this.el.querySelector('[data-act="vshare"]');
    btn.disabled = true;
    if (!items.length) { out.innerHTML = '<p class="note">Todavía no tiene cartas.</p>'; return; }
    out.innerHTML = '<p class="note">Armando la imagen…</p>';
    const showP = this.opts.prices && Prices.state === 'ok';
    const n = items.length;
    const cols = n <= 10 ? 5 : n <= 24 ? 6 : n <= 48 ? 8 : 10;
    const tw = n > 100 ? 150 : 200, th = Math.round(tw * 279 / 200), gap = 16, pad = 48;
    const lineH = showP ? 40 : 0;
    const W = pad * 2 + cols * tw + (cols - 1) * gap;
    const rows = Math.ceil(n / cols);
    const pesos = showP && App.inPesos();
    const headH = pesos ? 196 : 170, footH = 72;
    const H = headH + rows * (th + lineH) + (rows - 1) * gap + footH + pad;
    // fuente e imágenes (con permiso del CDN para dibujarlas; el ?c=1 evita usar copias guardadas sin ese permiso)
    try { await Promise.race([Promise.all(['800 48px "Bricolage Grotesque"', '700 26px Figtree', '600 22px Figtree'].map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 3000))]); } catch (e) { /* sigue con la letra del sistema */ }
    const load = pid => new Promise(res => {
      if (!pid) return res(null);
      const im = new Image(); im.crossOrigin = 'anonymous'; im.decoding = 'async';
      const t = setTimeout(() => res(null), 15000);
      im.onload = () => { clearTimeout(t); res(im); }; im.onerror = () => { clearTimeout(t); res(null); };
      im.src = `${App.imgUrl(pid, 400)}?c=1`;
    });
    const imgs = await Promise.all(items.map(it => load(it.pid)));
    if (seq !== this.seq) return;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d');
    const F = (w, s) => (w >= 800 ? `${w} ${s}px "Bricolage Grotesque", Figtree, system-ui, sans-serif` : `${w} ${s}px Figtree, system-ui, sans-serif`);
    const rr = (X, Y, w, h, r) => { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); };
    const fit = (text, max) => {
      const s0 = String(text); if (x.measureText(s0).width <= max) return s0;
      let t = s0; while (t.length > 1 && x.measureText(`${t}…`).width > max) t = t.slice(0, -1);
      return `${t.trimEnd()}…`;
    };
    x.fillStyle = '#091432'; x.fillRect(0, 0, W, H);
    // encabezado: nombre, cantidad y precio total
    const p = Decks.price(d);
    x.textBaseline = 'alphabetic';
    x.fillStyle = '#F3DE9B'; x.font = F(800, 44);
    const priceW = showP ? x.measureText(money(p.total)).width + 24 : 0;
    x.fillStyle = '#EEF2FB'; x.font = F(800, 48);
    x.fillText(fit(d.name, W - pad * 2 - priceW), pad, pad + 48);
    x.fillStyle = '#AFBCDD'; x.font = F(600, 24);
    const sub = [k.list ? plural(k.total, 'carta', 'cartas') : `${k.main} cartas${k.leader ? ' y líder' : ''}`, this.ro && d.ownerName ? `de ${d.ownerName}` : ''].filter(Boolean).join(', ');
    x.fillText(sub, pad, pad + 92);
    if (showP) {
      x.textAlign = 'right';
      x.fillStyle = '#F3DE9B'; x.font = F(800, 44); x.fillText(money(p.total), W - pad, pad + 48);
      x.fillStyle = '#AFBCDD'; x.font = F(600, 20);
      x.fillText(`${App.PRICE_LABEL[App.settings.priceType]} de TCGplayer al ${fdate(Prices.updated)}`, W - pad, pad + 88);
      if (pesos) x.fillText(`En pesos, ${App.Fx.name()} a ${App.ars(App.Fx.rate())}`, W - pad, pad + 116);
      x.textAlign = 'left';
    }
    // cartas
    let failed = 0;
    items.forEach((it, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const X = pad + col * (tw + gap), Y = headH + row * (th + lineH + gap);
      x.save(); rr(X, Y, tw, th, 12); x.clip();
      if (imgs[i]) x.drawImage(imgs[i], X, Y, tw, th);
      else {
        failed++;
        x.fillStyle = '#162858'; x.fillRect(X, Y, tw, th);
        x.fillStyle = '#AFBCDD'; x.font = F(700, 20); x.textAlign = 'center';
        x.fillText(it.c.num, X + tw / 2, Y + th / 2 - 6);
        x.font = F(600, 16); x.fillText(fit(it.name, tw - 20), X + tw / 2, Y + th / 2 + 20);
        x.textAlign = 'left';
      }
      x.restore();
      // cantidad
      const qt = `×${it.c.qty}`;
      x.font = F(800, 28);
      const qw = x.measureText(qt).width + 22;
      rr(X + tw - qw - 8, Y + th - 50, qw, 42, 10); x.fillStyle = 'rgba(9,20,50,.92)'; x.fill();
      x.fillStyle = '#F3DE9B'; x.fillText(qt, X + tw - qw + 3, Y + th - 19);
      if (it.leader) {
        x.font = F(800, 16); const lw = x.measureText('Líder').width + 16;
        rr(X + 8, Y + 8, lw, 28, 8); x.fillStyle = '#D8B24A'; x.fill();
        x.fillStyle = '#091432'; x.fillText('Líder', X + 16, Y + 28);
      }
      if (showP) {
        x.font = F(700, 22); x.fillStyle = it.unit == null ? '#F2C063' : '#EEF2FB';
        x.fillText(it.unit == null ? 'Sin precio' : money(it.unit), X + 2, Y + th + 30);
      }
    });
    // pie
    x.fillStyle = '#7E8DB3'; x.font = F(600, 18);
    x.fillText('Bitácora OPTCG', pad, H - pad + 4);
    x.textAlign = 'right';
    x.fillText(`${location.host}${location.pathname.replace(/\/$/, '')}`, W - pad, H - pad + 4);
    x.textAlign = 'left';
    let blob = null;
    try { blob = await new Promise((res, rej) => { try { cv.toBlob(b => (b ? res(b) : rej(new Error('vacía'))), 'image/png'); } catch (e) { rej(e); } }); } catch (e) { blob = null; }
    if (seq !== this.seq) return;
    if (this.url) URL.revokeObjectURL(this.url);
    this.blob = blob; this.url = blob ? URL.createObjectURL(blob) : null;
    if (!blob) { out.innerHTML = '<div class="banner tone-warn"><span>No pude armar la imagen en este navegador. Podés usar la vista “Imágenes” del mazo y sacar una captura de pantalla.</span></div>'; return; }
    out.innerHTML = `<a href="${this.url}" target="_blank" rel="noopener" aria-label="Ver la imagen en grande"><img src="${this.url}" alt="Lista visual de ${App.esc(d.name)}" width="${W}" height="${H}"></a>${failed ? `<p class="note">${plural(failed, 'imagen no cargó', 'imágenes no cargaron')}: van con el número de la carta. Probá de nuevo en un rato.</p>` : ''}`;
    btn.disabled = false;
    const file = this.file();
    sbtn.hidden = !(navigator.canShare && file && navigator.canShare({ files: [file] }));
  },
  fileName() { return `${String(this.deck.name || 'mazo').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'mazo'}.png`; },
  file() { try { return this.blob ? new File([this.blob], this.fileName(), { type: 'image/png' }) : null; } catch (e) { return null; } },
  download() { if (this.blob) App.download(this.fileName(), this.blob, 'image/png'); },
  async share() {
    const f = this.file(); if (!f) return;
    try { await navigator.share({ files: [f], title: this.deck.name }); } catch (e) { if (e.name !== 'AbortError') App.toast('No pude compartirla: descargala y mandala desde tus archivos'); }
  },
});
