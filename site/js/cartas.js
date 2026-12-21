/* Cartas: índice con imágenes, filtros y búsqueda (con todas las versiones: paralelas, manga, SP...),
   ficha de cada carta y armado de mazos tocando + y −. */
const CardUI = (() => {
  const { esc, Prices, Cards } = App;
  const COLOR_CSS = { Red: '#D8453B', Green: '#3BA55C', Blue: '#3D7FDE', Purple: '#8E5BD0', Black: '#202027', Yellow: '#E8C33A' };

  const img = (pid, alt, size = 200, cls = '') => pid
    ? `<img class="${cls}" src="${App.imgUrl(pid, size)}" alt="${esc(alt)}" loading="lazy" decoding="async" width="200" height="279" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'noimg ${cls}'}))">`
    : `<span class="noimg ${cls}"></span>`;
  const dots = colors => colors.map(c => `<i class="dot" style="background:${COLOR_CSS[c] || '#888'}" title="${esc(Cards.colorEs(c))}"></i>`).join('');
  const isLeaderCard = num => { const c = Cards.get(num); return c ? c.type === 'Leader' : Prices.isLeader(num); };
  const fromPrice = num => { const e = Prices.cheapest(num); return e ? Prices.value(e).v : null; };
  // imagen para una carta: la versión común si la hay
  function basePid(num) {
    const c = Cards.get(num); if (c && c.pid) return c.pid;
    const o = Prices.options(num); if (!o.length) return null;
    return (o.find(e => Prices.isBase(e)) || o[0]).pid;
  }
  // la versión que usa una línea del mazo (la elegida a mano o la automática)
  const lineEntry = line => (line ? Prices.choose(Prices.options(line.num), line.pick) : null);
  const linePid = line => { const e = lineEntry(line); return (e && e.pid) || (line ? basePid(line.num) : null); };
  // imagen de un mazo: su líder; en las listas (o si no hay líder), la carta más cara
  function leaderImg(deck) {
    const L = Decks.leader(deck);
    if (L) return img(linePid(L), Prices.cardName(L.num) || L.num);
    let top = null, best = -1;
    for (const c of deck.cards) {
      const e = lineEntry(c); const v = e ? Prices.value(e).v : null;
      if ((v ?? 0) > best) { best = v ?? 0; top = c; }
    }
    return top ? img(linePid(top), Prices.cardName(top.num) || top.num) : '<span class="noimg"></span>';
  }
  // franja con los colores de una carta: uno solo, o dos partidos al medio como en un líder bicolor
  function colorBand(num) {
    const c = Cards.get(num);
    const cols = (c && c.colors.length ? c.colors : []).map(x => COLOR_CSS[x] || '#888');
    if (!cols.length) return 'var(--surface-3)';
    return cols.length === 1 ? cols[0] : `linear-gradient(90deg, ${cols[0]} 50%, ${cols[1]} 50%)`;
  }
  // un mazo como pila de cartas: arriba el líder (en las listas, la carta más cara) y la ficha con la cantidad
  function pileItem(d, o = {}) {
    const k = Decks.counts(d);
    const p = Prices.state === 'ok' ? Decks.price(d) : null;
    const warn = !k.list && k.main !== 50;
    const lname = k.leader ? (Prices.cardName(k.leader.num) || k.leader.num) : '';
    const sub = k.list ? `Lista de ${App.plural(k.total, 'carta', 'cartas')}` : `${lname || 'Sin líder'}${warn ? ` · ${k.main} de 50` : ''}`;
    return `<a class="pitem" href="${o.href}">
      <span class="pile" aria-hidden="true"><i></i><i></i><span class="ptop">${leaderImg(d)}</span><span class="ptok${warn ? ' warn' : ''}">${k.list ? k.total : k.main}</span></span>
      <span class="pname">${esc(d.name)}</span>
      <span class="psub">${esc(sub)}</span>
      ${o.chips || ''}
      <span class="ppill${p ? '' : ' none'}">${p ? App.money(p.total) : Prices.state === 'loading' ? 'Calculando…' : 'Sin precio'}</span>
    </a>`;
  }
  const pileNew = () => `<a class="pitem pnew" href="#mazo/nuevo"><span class="pile" aria-hidden="true"><span class="ptop">${App.ICONS.plus}</span></span><span class="pname">Nuevo mazo o lista</span></a>`;
  // texto de efecto con las palabras clave resaltadas
  const effect = t => esc(t).replace(/\[([^\]]{1,40})\]/g, '<span class="kwe">[$1]</span>').replace(/\n/g, '<br>');

  // copias de una carta en un mazo: el total y cuántas hay de cada versión (por producto de TCGplayer)
  function qtyIn(deck, num) {
    const byPid = new Map(); let total = 0;
    if (deck) for (const l of deck.cards) {
      if (l.num !== num) continue;
      total += l.qty;
      const pid = String(linePid(l) || '');
      byPid.set(pid, (byPid.get(pid) || 0) + l.qty);
    }
    return { total, byPid, of: pid => byPid.get(String(pid)) || 0 };
  }
  const vname = e => { const v = e ? Prices.variant(e) : ''; return v ? `“${v}”` : 'común'; };

  // agrega o saca una copia de una versión de una carta (key: pid|subtipo de TCGplayer; sin key, la automática).
  // En los mazos cuida el líder (uno solo) y el máximo de 4 copias sumando todas las versiones; las listas no tienen límites.
  // Devuelve cuántas copias de esa carta quedan en total.
  function changeQty(deck, num, delta, key) {
    num = String(num).toUpperCase();
    const list = Decks.isList(deck);
    const leader = !list && isLeaderCard(num);
    const name = Prices.cardName(num) || num;
    const opts = Prices.options(num);
    const auto = Prices.choose(opts, null);
    const want = key ? opts.find(o => o.key === key) || null : null;
    const pickOf = e => (!e || (auto && auto.key === e.key) ? null : e.key);
    const lines = deck.cards.filter(c => c.num === num);
    const total = lines.reduce((t, c) => t + c.qty, 0);
    // la línea de esa versión: la que la eligió, o una automática que hoy cae en ese mismo producto
    const lineFor = e => (e
      ? lines.find(l => (l.pick || null) === pickOf(e)) || lines.find(l => { const x = lineEntry(l); return x && x.pid === e.pid; })
      : lines.find(l => !l.pick) || lines[lines.length - 1]);
    let notice = '';
    if (delta > 0) {
      if (leader) {
        const old = deck.cards.find(c => c.num !== num && isLeaderCard(c.num));
        if (old) notice = `Cambiaste el líder por ${name}`;
        const pick = want ? pickOf(want) : (lines[0] ? lines[0].pick : null);
        if (!old && lines.length === 1 && (lines[0].pick || null) === pick) return total;
        if (!old && total) notice = `Tu líder pasa a la versión ${vname(want)}`;
        deck.cards = [{ num, qty: 1, pick }, ...deck.cards.filter(c => c.num !== num && c !== old)];
      } else {
        const max = list ? 99 : 4;
        if (total >= max) { App.toast(list ? 'Llegaste al máximo de 99 copias de una carta' : 'Un mazo puede tener hasta 4 copias de cada carta, sumando todas sus versiones'); return total; }
        const l = lineFor(want);
        if (l) l.qty += 1;
        else {
          // va al lado de las otras versiones de la misma carta, si las hay
          const at = deck.cards.reduce((i, c, j) => (c.num === num ? j + 1 : i), deck.cards.length);
          deck.cards.splice(at, 0, { num, qty: 1, pick: want ? pickOf(want) : null });
        }
      }
    } else {
      const l = lineFor(want);
      if (!l) return total;
      l.qty -= 1;
    }
    deck.cards = Decks.tidy(deck.cards);
    Decks.update(deck);
    if (notice) App.toast(notice);
    return Decks.qtyOf(deck, num);
  }

  // ediciones (grupos de TCGplayer): primero colecciones, después mazos de inicio y al final promos y eventos; lo más nuevo arriba
  const KIND_NAME = ['Colecciones', 'Mazos de inicio', 'Promos y eventos'];
  function sets() {
    const kind = g => {
      const a = String(g.abbr || '').toUpperCase().trim();
      if (/\s(RE|PRE|ANN)$/.test(a) || /^OP-(PR|DD|RP)$/.test(a)) return 2;
      if (/^(ST|SD|LT)-?\d/.test(a)) return 1;
      return 0;
    };
    return [...Prices.groups.values()]
      .map(g => ({ id: String(g.id), kind: kind(g), date: g.date || '', gid: +g.id, abbr: g.abbr, label: String(g.name || '').startsWith(g.abbr) ? g.name : `${g.abbr} · ${g.name}` }))
      .sort((a, b) => a.kind - b.kind || b.date.localeCompare(a.date) || b.gid - a.gid);
  }

  // todas las versiones (un producto de TCGplayer cada una) con los datos de su carta; se arma una vez por carga de datos
  let vcache = null;
  function versions() {
    const stamp = `${Prices.updated}|${Prices.count}|${Cards.updated}|${Cards.list.length}`;
    if (vcache && vcache.stamp === stamp) return vcache;
    const order = new Map(sets().map((s, i) => [s.id, i]));
    const list = [];
    for (const [pid, entries] of Prices.byPid) {
      const e0 = entries[0];
      const c = Cards.get(e0.num);
      if (!c) continue;
      const label = Prices.variant(e0);
      const v = { pid, num: e0.num, c, entries, group: e0.group, base: c.pid === pid, label, rarity: e0.rarity };
      v.qn = Cards.norm(`${c.name} ${e0.name} ${c.num} ${c.subtypes.join(' ')} ${label} ${e0.group.abbr}`);
      v.ord = order.has(String(e0.group.id)) ? order.get(String(e0.group.id)) : 9999;
      list.push(v);
    }
    list.sort((a, b) => a.ord - b.ord || a.num.localeCompare(b.num) || (a.base ? 0 : 1) - (b.base ? 0 : 1) || a.pid - b.pid);
    vcache = { stamp, list, byPid: new Map(list.map(v => [v.pid, v])) };
    return vcache;
  }

  return { img, dots, effect, basePid, fromPrice, isLeaderCard, changeQty, qtyIn, lineEntry, linePid, leaderImg, colorBand, pileItem, pileNew, sets, versions, KIND_NAME, COLOR_CSS };
})();

/* Meta de torneos (data/meta.json, lo baja la tarea diaria de onepiece.gg): para cada líder, sus cartas más jugadas
   en mazos de torneo de los últimos 30 días. Sirve para recomendar qué cartas se juegan con cada carta. */
const Meta = (() => {
  let data = null, state = 'idle', p = null;
  const MIN_DECKS = 5; // con menos mazos el dato es muy flojo para recomendar
  function load() {
    if (p) return p;
    state = 'loading';
    p = fetch('data/meta.json', { cache: 'no-cache' })
      .then(r => (r.ok ? r.json() : null))
      .then(j => { data = j && j.leaders ? j : null; state = data ? 'ok' : 'missing'; })
      .catch(() => { state = data ? 'ok' : 'error'; p = null; })
      .then(() => { App.emit('meta'); return data; });
    return p;
  }
  const leader = num => (data && data.leaders[num]) || null;
  // líderes que juegan esta carta, del que más la usa al que menos (por cantidad de mazos que la llevan)
  function leadersFor(num) {
    if (!data) return [];
    const out = [];
    for (const [L, info] of Object.entries(data.leaders)) {
      if (info.decks < MIN_DECKS) continue;
      const c = info.cards.find(x => x[0] === num);
      if (c) out.push({ num: L, info, weight: c[1], copies: c[2], score: info.decks * c[1] });
    }
    return out.sort((a, b) => b.score - a.score);
  }
  // cartas que suelen ir con esta: las más jugadas de los líderes que la usan, pesadas por cuántos mazos las llevan juntas
  function together(num, max = 12) {
    const ls = leadersFor(num).slice(0, 4);
    const acc = new Map();
    let total = 0;
    for (const l of ls) {
      total += l.score;
      for (const [n, w, copies] of l.info.cards) {
        if (n === num) continue;
        const o = acc.get(n) || { num: n, score: 0, copies: 0, cw: 0 };
        o.score += l.score * w; o.copies += (copies || 0) * l.score * w; o.cw += l.score * w;
        acc.set(n, o);
      }
    }
    return [...acc.values()].map(o => ({ num: o.num, share: total ? o.score / total : 0, copies: o.cw ? Math.round(o.copies / o.cw) : null }))
      .sort((a, b) => b.share - a.share).slice(0, max);
  }
  // todos los líderes con mazos de torneo, del más jugado al menos jugado
  const ranked = () => (data ? Object.entries(data.leaders).filter(([, i]) => i.decks > 0).map(([num, info]) => ({ num, info }))
    .sort((a, b) => b.info.share - a.info.share || b.info.decks - a.info.decks) : []);
  const pct = v => `${(Math.round((+v || 0) * 10) / 10).toLocaleString('es-AR')}%`; // parte del meta, que ya viene en %
  const leaderName = num => App.Prices.cardName(num) || (App.Cards.get(num) || {}).name || (leader(num) || {}).name || num;
  return { load, leader, leadersFor, together, ranked, pct, leaderName, MIN_DECKS, get data() { return data; }, get state() { return state; } };
})();

/* ---------- índice ---------- */
App.register({
  id: 'cartas', title: 'Cartas', short: 'Cartas', nav: true, tab: true, home: true, icon: App.ICONS.cartas,
  desc: 'Todas las cartas y sus versiones (paralelas, manga, SP...) con imagen y precio. Filtrá por edición, color, tipo o costo.',
  status() { const n = App.Cards.list.length; return n ? `${n.toLocaleString('es-AR')} cartas` : 'Índice de cartas'; },
  init(el) {
    this.el = el;
    const saved = App.store.get('bitacora-indice-v2', {});
    this.f = { q: '', set: saved.set || '', ver: saved.ver || '', colors: [], type: '', cost: '' };
    this.limit = 60; this.deck = null;
    el.innerHTML = `
      <div class="vhead"><div><h1>Cartas</h1><p id="ci-status"></p></div></div>
      <div id="ci-builder"></div>
      <div class="card filters">
        <label class="sr" for="ci-q">Buscar</label>
        <input class="field big" id="ci-q" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Nombre, número, tripulación, texto o versión">
        <div class="frow">
          <label class="fsel wide"><span>Edición</span><select class="field" id="ci-set"></select></label>
          <label class="fsel"><span>Versión</span><select class="field" id="ci-ver"><option value="">Todas</option><option value="comun">Solo la común</option><option value="alt">Solo artes alternativos</option></select></label>
          <label class="fsel"><span>Tipo</span><select class="field" id="ci-type"><option value="">Todos</option>${App.Cards.TYPES.map(t => `<option value="${t}">${App.Cards.typeEs(t)}</option>`).join('')}</select></label>
          <label class="fsel"><span>Costo</span><select class="field" id="ci-cost"><option value="">Todos</option>${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<option value="${n}">${n}</option>`).join('')}<option value="10">10 o más</option></select></label>
        </div>
        <div class="fsel"><span id="ci-colors-l">Color: hasta 2, como un líder</span>
          <div class="colors" role="group" aria-labelledby="ci-colors-l">${App.Cards.COLORS.map(c => `<button type="button" class="cchip" data-color="${c}" aria-pressed="false"><i class="dot" style="background:${CardUI.COLOR_CSS[c]}"></i>${App.Cards.colorEs(c)}</button>`).join('')}</div>
        </div>
      </div>
      <p class="note" id="ci-count" aria-live="polite"></p>
      <div class="cgrid" id="ci-grid"></div>
      <button type="button" class="add" id="ci-more" hidden>Ver más cartas</button>`;
    let timer = null;
    const $ = s => el.querySelector(s);
    const keep = () => App.store.set('bitacora-indice-v2', { set: this.f.set, ver: this.f.ver });
    $('#ci-q').addEventListener('input', e => { this.f.q = e.target.value; this.limit = 60; clearTimeout(timer); timer = setTimeout(() => this.render(), 150); });
    $('#ci-set').addEventListener('change', e => { this.f.set = e.target.value; this.setTouched = true; this.limit = 60; keep(); this.render(); });
    $('#ci-ver').addEventListener('change', e => { this.f.ver = e.target.value; this.limit = 60; keep(); this.render(); });
    $('#ci-type').addEventListener('change', e => { this.f.type = e.target.value; this.limit = 60; this.render(); });
    $('#ci-cost').addEventListener('change', e => { this.f.cost = e.target.value; this.limit = 60; this.render(); });
    el.addEventListener('click', e => {
      const t = e.target;
      const cb = t.closest('.cchip');
      if (cb) {
        // hasta 2 colores (lo máximo que tiene un líder): con un tercero se va el primero que elegiste
        const col = cb.dataset.color, cur = this.f.colors;
        this.f.colors = cur.includes(col) ? cur.filter(x => x !== col) : [...cur, col].slice(-2);
        this.autoColors = false; this.limit = 60; this.render(); return;
      }
      if (t.closest('#ci-more')) { this.limit += 60; this.render(); return; }
      const q = t.closest('[data-q]');
      if (q && this.deck) {
        const tile = q.closest('.ctile');
        CardUI.changeQty(this.deck, tile.dataset.num, +q.dataset.q, tile.dataset.key);
        // al elegir el líder, el índice pasa a mostrar sus colores
        if (CardUI.isLeaderCard(tile.dataset.num)) { this.renderBuilder(); this.render(); return; }
        this.paint(tile.dataset.num); this.renderBuilder(); return;
      }
    });
    const again = () => { if (App.currentId() === 'cartas') this.render(); };
    App.on('cards', again); App.on('prices', again); App.on('settings', again);
  },
  show(param) {
    const deck = param && param.startsWith('mazo:') ? Decks.get(param.slice(5)) : null;
    // al salir del modo armado se van los colores que había puesto el líder
    if (!deck && this.autoColors) { this.f.colors = []; this.autoColors = false; }
    if (!deck || !this.deck || deck.id !== this.deck.id) this.autoFor = null;
    this.deck = deck;
    App.Cards.load();
    this.renderBuilder();
    this.render();
  },
  renderBuilder() {
    const box = this.el.querySelector('#ci-builder');
    if (!this.deck) { box.innerHTML = ''; return; }
    const k = Decks.counts(this.deck);
    const lname = k.leader ? (App.Prices.cardName(k.leader.num) || k.leader.num) : '';
    const info = k.list ? App.plural(k.total, 'carta', 'cartas') : `${k.main} de 50 cartas, ${lname ? `líder ${App.esc(lname)}` : 'sin líder'}`;
    box.innerHTML = `<div class="builder">
      <span class="blead">${CardUI.leaderImg(this.deck)}</span>
      <div><small>${k.list ? 'Armando la lista' : 'Armando el mazo'}</small><b>${App.esc(this.deck.name)}</b><span>${info}</span></div>
      <a class="btn primary" href="#mazo/${encodeURIComponent(this.deck.id)}">Listo</a>
    </div>`;
  },
  // cantidades del mazo en las cartas visibles: cada versión muestra sus copias; el borde punteado
  // marca que esa carta está en el mazo en otra versión
  tileState(num) { return CardUI.qtyIn(this.deck, num); },
  paint(num) {
    const s = this.tileState(num);
    this.el.querySelectorAll(`.ctile[data-num="${CSS.escape(num)}"]`).forEach(tile => {
      const own = s.of(tile.dataset.pid);
      tile.querySelector('.qv').textContent = own;
      tile.classList.toggle('in', own > 0);
      tile.classList.toggle('also', !own && s.total > 0);
      tile.querySelector('[data-q="-1"]').disabled = !own;
    });
  },
  // en modo armado, el filtro de color arranca con los colores del líder (y cambia si cambiás de líder)
  leaderColors() {
    if (!this.deck) return;
    const L = Decks.leader(this.deck), c = L && App.Cards.get(L.num);
    const lc = c && c.colors.length ? c.colors.slice(0, 2) : null;
    const sig = lc ? lc.join('/') : '';
    if (!lc || sig === this.autoFor) return;
    if (this.autoColors || !this.f.colors.length || this.autoFor == null) { this.f.colors = lc; this.autoColors = true; }
    this.autoFor = sig;
  },
  render() {
    const el = this.el, C = App.Cards, P = App.Prices, { esc, money } = App;
    const $ = s => el.querySelector(s);
    const ready = C.state === 'ok' && P.state === 'ok';
    const loading = C.state === 'loading' || P.state === 'loading' || P.state === 'idle';
    const status = ready ? `${C.list.length.toLocaleString('es-AR')} cartas y ${P.byPid.size.toLocaleString('es-AR')} versiones. ${P.statusText()}.`
      : loading ? 'Cargando el índice…'
      : C.state === 'missing' || P.state === 'missing' ? 'Todavía no están los datos de las cartas: corré la tarea “Publicar app y precios” en GitHub.'
      : 'No pude cargar el índice. Revisá tu conexión.';
    $('#ci-status').textContent = status;
    if (!ready) { $('#ci-grid').innerHTML = ''; $('#ci-count').textContent = ''; $('#ci-more').hidden = true; return; }
    this.leaderColors();

    const sets = CardUI.sets();
    const valid = id => id === 'todas' || sets.some(s => s.id === id);
    if (!this.f.set || !valid(this.f.set)) this.f.set = (sets.find(s => s.kind === 0) || sets[0] || { id: 'todas' }).id;
    const selSet = $('#ci-set');
    if (selSet.dataset.n !== String(sets.length)) {
      selSet.innerHTML = `<option value="todas">Todas las ediciones</option>` + CardUI.KIND_NAME.map((name, k) => {
        const g = sets.filter(s => s.kind === k);
        return g.length ? `<optgroup label="${esc(name)}">${g.map(s => `<option value="${esc(s.id)}">${esc(s.label)}</option>`).join('')}</optgroup>` : '';
      }).join('');
      selSet.dataset.n = String(sets.length);
    }
    const q = this.f.q.trim();
    // al buscar, si no elegiste edición a mano, busca en todas
    const set = q && !this.setTouched ? 'todas' : this.f.set;
    selSet.value = set;
    $('#ci-ver').value = this.f.ver; $('#ci-type').value = this.f.type; $('#ci-cost').value = this.f.cost;
    if ($('#ci-q').value !== this.f.q) $('#ci-q').value = this.f.q;
    el.querySelectorAll('.cchip').forEach(b => b.setAttribute('aria-pressed', String(this.f.colors.includes(b.dataset.color))));
    $('#ci-colors-l').textContent = this.autoColors && this.deck ? 'Color: los de tu líder (podés cambiarlos)' : 'Color: hasta 2, como un líder';

    const words = C.norm(q).split(' ').filter(Boolean);
    const { list: all } = CardUI.versions();
    let list = all.filter(v => {
      const c = v.c;
      return (set === 'todas' || String(v.group.id) === set) &&
        (!this.f.ver || (this.f.ver === 'comun' ? v.base : !v.base)) &&
        (!this.f.colors.length || this.f.colors.some(x => c.colors.includes(x))) &&
        (!this.f.type || c.type === this.f.type) &&
        (this.f.cost === '' || (this.f.cost === '10' ? (c.cost ?? -1) >= 10 : c.cost === +this.f.cost)) &&
        (!words.length || words.every(w => v.qn.includes(w) || c.qt.includes(w)));
    });
    if (words.length || set === 'todas') {
      // primero las que coinciden por nombre o número (después las que coinciden por el texto del efecto),
      // y las versiones de una misma carta juntas, con la común adelante
      const vc = CardUI.versions();
      const inName = v => (words.length && !words.every(w => v.qn.includes(w)) ? 1 : 0);
      const cardOrd = v => { const b = vc.byPid.get(v.c.pid); return b ? b.ord : v.ord; };
      list.sort((a, b) => inName(a) - inName(b) || cardOrd(a) - cardOrd(b) || a.num.localeCompare(b.num) || (a.base ? 0 : 1) - (b.base ? 0 : 1) || a.ord - b.ord || a.pid - b.pid);
    }
    const total = list.length;
    const alts = list.filter(v => !v.base).length;
    const where = set === 'todas' ? ' en todas las ediciones' : '';
    $('#ci-count').textContent = !total ? 'No hay cartas con esos filtros.'
      : `${total.toLocaleString('es-AR')} ${total === 1 ? 'carta' : 'cartas'}${where}${alts && this.f.ver !== 'alt' ? ` (${alts.toLocaleString('es-AR')} ${alts === 1 ? 'es versión alternativa' : 'son versiones alternativas'})` : ''}`;

    const deck = this.deck;
    const states = new Map();
    const stateOf = num => { if (!states.has(num)) states.set(num, this.tileState(num)); return states.get(num); };
    $('#ci-grid').innerHTML = list.slice(0, this.limit).map(v => {
      const c = v.c;
      const e = P.best(v.entries);
      const pr = e ? P.value(e).v : null;
      const href = `#carta/${encodeURIComponent(`${v.num}~${v.pid}${deck ? '@' + deck.id : ''}`)}`;
      const s = deck ? stateOf(v.num) : null;
      const own = s ? s.of(v.pid) : 0;
      const cls = !s ? '' : own ? ' in' : s.total ? ' also' : '';
      return `<div class="ctile${cls}" data-num="${esc(v.num)}" data-pid="${v.pid}" data-key="${esc(e ? e.key : '')}">
        <a class="cimg" href="${href}" aria-label="${esc(c.name)} ${esc(v.num)}${v.base ? '' : ' ' + esc(v.label)}">${CardUI.img(v.pid, c.name)}${v.base ? '' : `<span class="vbadge">${esc(v.label)}</span>`}</a>
        <div class="cmeta"><b>${esc(c.name)}</b><small>${CardUI.dots(c.colors)}${esc(v.num)}${v.base ? '' : ` · ${esc(v.group.abbr)}`}</small><span class="cprice${pr == null ? ' miss' : ''}">${pr == null ? 'sin precio' : money(pr)}</span></div>
        ${deck ? `<div class="cqty"><button type="button" data-q="-1" aria-label="Sacar una de esta versión"${own ? '' : ' disabled'}>−</button><span class="qv">${own}</span><button type="button" data-q="1" aria-label="Agregar una de esta versión">+</button></div>` : ''}
      </div>`;
    }).join('');
    $('#ci-more').hidden = total <= this.limit;
  },
});

/* ---------- ficha de una carta: #carta/<número>[~<versión>][@<mazo>] ---------- */
App.register({
  id: 'carta', title: 'Carta', navAs: 'cartas', icon: App.ICONS.cartas,
  init(el) {
    this.el = el;
    el.addEventListener('click', e => {
      const q = e.target.closest('[data-q]');
      if (!q) return;
      const deck = this.deck || Decks.get(el.querySelector('#cd-deck')?.value);
      if (!deck) { App.toast('Primero creá un mazo o una lista en la pestaña Mazos'); return; }
      const box = q.closest('[data-key]');
      const num = (box && box.dataset.num) || this.num;
      const n = CardUI.changeQty(deck, num, +q.dataset.q, box && box.dataset.key ? box.dataset.key : null);
      if (!this.deck) App.toast(n ? `Tenés ${n}× en “${deck.name}”` : `La sacaste de “${deck.name}”`);
      this.render();
    });
    el.addEventListener('change', e => { if (e.target.id === 'cd-deck') { this.target = e.target.value; this.render(); } });
    const again = () => { if (App.currentId() === 'carta') this.render(); };
    App.on('cards', again); App.on('prices', again); App.on('settings', again); App.on('meta', again);
  },
  show(param) {
    Meta.load();
    const m = String(param || '').match(/^([^~@]+)(?:~(\d+))?(?:@(.+))?$/) || [];
    this.num = String(m[1] || '').toUpperCase();
    this.pid = m[2] ? +m[2] : null;
    this.deck = m[3] ? Decks.get(m[3]) : null;
    App.Cards.load();
    this.render();
  },
  link(pid) { return `#carta/${encodeURIComponent(`${this.num}${pid ? '~' + pid : ''}${this.deck ? '@' + this.deck.id : ''}`)}`; },
  // recomendaciones a partir del meta de torneos: con un líder, sus cartas más jugadas; con otra carta,
  // los líderes que la juegan y las cartas que suelen ir con ella
  recsHTML(c) {
    const { esc, Prices } = App;
    const num = this.num, deck = this.deck, M = Meta.data;
    if (!M) return ''; // todavía no cargó o no hay datos: la ficha sigue igual
    const src = M.source || {};
    const pct = w => `${Math.round(w * 100)}%`;
    const link = n => `#carta/${encodeURIComponent(`${n}${deck ? '@' + deck.id : ''}`)}`;
    const nameOf = n => Prices.cardName(n) || (App.Cards.get(n) || {}).name || n;
    const tile = (n, line) => {
      const q = deck ? CardUI.qtyIn(deck, n).total : 0;
      return `<div class="rtile">
        <a class="cimg" href="${link(n)}" aria-label="${esc(nameOf(n))}">${CardUI.img(CardUI.basePid(n), nameOf(n))}</a>
        <span class="rmeta"><b>${esc(nameOf(n))}</b><small>${esc(line)}</small></span>
        ${deck ? `<div class="cqty sm" data-num="${esc(n)}" data-key=""><button type="button" data-q="-1" aria-label="Sacar una"${q ? '' : ' disabled'}>−</button><span class="qv">${q}</span><button type="button" data-q="1" aria-label="Agregar una">+</button></div>` : ''}
      </div>`;
    };
    const copies = x => (x ? `${x}× ` : '');
    const foot = slug => `<p class="fhint">Datos de torneos de los últimos 30 días${src.set ? ` (formato ${esc(src.set)})` : ''}, de <a href="${slug ? `https://onepiece.gg/meta/${encodeURIComponent(slug)}/` : esc(src.url || 'https://onepiece.gg/meta/')}" target="_blank" rel="noopener">onepiece.gg</a>. Actualizado el ${esc(App.fdate(M.updated))}.</p>`;
    const L = Meta.leader(num);
    if (L && (!c || c.type === 'Leader')) {
      if (!L.cards.length) return '';
      return `<div class="card recs">
        <h2>Lo que más se juega con este líder</h2>
        <p class="note">En ${L.decks} ${L.decks === 1 ? 'mazo' : 'mazos'} de torneo con ${esc(nameOf(num))}${L.share ? `, que es el ${String(L.share).replace('.', ',')}% del meta` : ''}. Cada carta dice cuántas copias suele llevar y en qué parte de los mazos aparece.</p>
        <div class="rgrid">${L.cards.map(([n, w, cp]) => tile(n, `${copies(cp)}en el ${pct(w)}`)).join('')}</div>
        <p class="note"><a href="#meta/${encodeURIComponent(num)}">Ver este líder en Meta</a>, con el resto de los líderes del formato.</p>
        ${foot(L.slug)}
      </div>`;
    }
    if (c && c.type === 'Leader') return ''; // líder sin datos de torneo
    const ls = Meta.leadersFor(num);
    if (!ls.length) {
      return `<div class="card recs"><h2>Recomendaciones</h2><p class="note">Esta carta no está entre las más jugadas de ningún líder en los torneos recientes, así que no hay recomendaciones para ella.</p>${foot('')}</div>`;
    }
    const tog = Meta.together(num);
    return `<div class="card recs">
      <h2>Se juega con estos líderes</h2>
      <ul class="lrows">${ls.slice(0, 5).map(l => `<li><a class="lrow" href="${link(l.num)}">
        <span class="vimg">${CardUI.img(CardUI.basePid(l.num), nameOf(l.num))}</span>
        <span class="vinfo"><b>${esc(nameOf(l.num))}</b><small>${esc(l.num)}, ${l.info.decks} mazos de torneo</small></span>
        <span class="lpct"><b>${pct(l.weight)}</b><small>${l.copies ? `${l.copies} ${l.copies === 1 ? 'copia' : 'copias'}` : 'de sus mazos'}</small></span>
      </a></li>`).join('')}</ul>
      <p class="note">El porcentaje es la parte de los mazos de ese líder que la juegan.</p>
      ${tog.length ? `<h2>Suele ir con</h2><p class="note">Lo que más aparece en los mazos de esos líderes, con las copias que suelen llevar.</p><div class="rgrid">${tog.map(t => tile(t.num, `${copies(t.copies)}en el ${pct(t.share)}`)).join('')}</div>` : ''}
      ${foot(ls[0].info.slug)}
    </div>`;
  },
  render() {
    const { esc, money, Prices, Cards, PRICE_LABEL, PRICE_ORDER, settings } = App;
    const num = this.num, c = Cards.get(num), deck = this.deck;
    const opts = Prices.options(num);
    const name = (c && c.name) || Prices.cardName(num) || num;
    const back = deck ? `<a class="back" href="#mazo/${encodeURIComponent(deck.id)}">${App.ICONS.back}${esc(deck.name)}</a>` : `<a class="back" href="#cartas">${App.ICONS.back}Cartas</a>`;
    if (!c && !opts.length) {
      this.el.innerHTML = `${back}<div class="card"><p class="note">${Cards.state === 'loading' || Prices.state === 'loading' ? 'Cargando…' : `No encontré la carta ${esc(num)}.`}</p></div>`;
      return;
    }
    // el mazo donde suman los + y −: el que estás armando, o el que elijas en la lista
    const decks = Decks.all();
    const target = deck || Decks.get(this.target && decks.some(d => d.id === this.target) ? this.target : (decks[0] && decks[0].id));
    const q = CardUI.qtyIn(target, num);
    const shown = this.pid && Prices.byPid.has(this.pid) ? Prices.best(Prices.byPid.get(this.pid)) : null;
    const firstLine = target && target.cards.find(l => l.num === num);
    const bigPid = (shown && shown.pid) || (firstLine && CardUI.linePid(firstLine)) || CardUI.basePid(num);
    const bigEntry = Prices.byPid.has(bigPid) ? Prices.best(Prices.byPid.get(bigPid)) : null;
    const shownLabel = shown ? Prices.variant(shown) : '';
    const facts = c ? [
      Cards.typeEs(c.type),
      c.colors.map(x => Cards.colorEs(x)).join(' / '),
      c.cost != null ? `Costo ${c.cost}` : '',
      c.life != null ? `Vida ${c.life}` : '',
      c.power != null ? `Poder ${c.power}` : '',
      c.counter != null ? `Counter +${c.counter}` : '',
      c.attribute ? c.attribute : '',
    ].filter(Boolean) : [];
    const stepper = (n, key, big) => `<div class="cqty${big ? ' big' : ''}" data-key="${esc(key || '')}"><button type="button" data-q="-1" aria-label="Sacar una de esta versión"${n ? '' : ' disabled'}>−</button><span class="qv">${n}</span><button type="button" data-q="1" aria-label="Agregar una de esta versión">+</button></div>`;
    // qué versiones tenés: "3 común y 1 Paralela"
    const mix = [...q.byPid].filter(([, n]) => n).map(([pid, n]) => {
      const e = Prices.byPid.has(+pid) ? Prices.best(Prices.byPid.get(+pid)) : null;
      return `${n} ${e && Prices.variant(e) ? Prices.variant(e) : 'común'}`;
    });
    const have = q.total ? `Tenés ${q.total}${mix.length > 1 ? `: ${mix.slice(0, -1).join(', ')} y ${mix[mix.length - 1]}` : ''}.` : 'Todavía no la sumaste.';
    const add = deck
      ? `<div class="indeck"><span>En <b>${esc(deck.name)}</b><small>${esc(have)} El + y el − suman o sacan esta versión.</small></span>${stepper(q.of(bigPid), bigEntry && bigEntry.key, true)}</div>`
      : decks.length
        ? `<div class="indeck"><label class="fsel"><span>Agregar a</span><select class="field" id="cd-deck">${decks.map(d => `<option value="${esc(d.id)}"${target && d.id === target.id ? ' selected' : ''}>${esc(d.name)}</option>`).join('')}</select><small>${esc(have)}</small></label>${stepper(q.of(bigPid), bigEntry && bigEntry.key, true)}</div>`
        : `<p class="note">Creá un mazo o una lista en la pestaña Mazos para agregar cartas.</p>`;

    // versiones: una fila por producto de TCGplayer, de la más barata a la más cara
    const sel = settings.priceType;
    const seen = new Set();
    const rows = opts.slice().sort((a, b) => (Prices.value(a).v ?? Infinity) - (Prices.value(b).v ?? Infinity)).filter(e => {
      if (seen.has(e.pid)) return false; seen.add(e.pid); return true;
    }).map(e0 => Prices.best(Prices.byPid.get(e0.pid)) || e0);
    const prints = rows.map(e => {
      const col = k => `<span class="${k === sel ? 'sel' : ''}">${PRICE_LABEL[k]} <b>${money(e[k])}</b></span>`;
      const cur = e.pid === bigPid;
      return `<li class="print${cur ? ' cur' : ''}${target ? ' withq' : ''}">
        <a href="${this.link(e.pid)}" aria-label="Ver esta versión">${CardUI.img(e.pid, e.name)}</a>
        <span class="pn"><span>${esc(Prices.variant(e) || 'Común')}${cur ? ' <em>· la que estás viendo</em>' : ''}</span><small>${esc(e.group.name || e.group.abbr)}${e.rarity ? ' · ' + esc(e.rarity) : ''}${e.sub && e.sub !== 'Normal' ? ' · ' + esc(e.sub) : ''}</small></span>
        <span class="pp">${PRICE_ORDER.map(col).join('')}<a href="${Prices.url(e)}" target="_blank" rel="noopener">Ver en TCGplayer</a></span>
        ${target ? stepper(q.of(e.pid), e.key) : ''}
      </li>`;
    }).join('');

    this.el.innerHTML = `${back}
      <div class="cdetail">
        <div class="cd-img">${CardUI.img(bigPid, name, 400)}</div>
        <div class="card cd-info">
          <div class="rhead"><code>${esc(num)}</code>${c ? CardUI.dots(c.colors) : ''}${shownLabel ? `<span class="vtag">${esc(shownLabel)}</span>` : ''}</div>
          <h1 class="cd-name">${esc(name)}</h1>
          ${facts.length ? `<div class="facts">${facts.map(f => `<span>${esc(f)}</span>`).join('')}</div>` : ''}
          ${c && c.subtypes.length ? `<p class="subt">${c.subtypes.map(esc).join(' · ')}</p>` : ''}
          ${c && c.text ? `<div class="ctext">${CardUI.effect(c.text)}</div>` : ''}
          ${add}
        </div>
      </div>
      ${this.recsHTML(c)}
      <div class="card">
        <h2>Versiones y precios</h2>
        <p class="hint">${target ? `Sumá cada versión por separado: por ejemplo, 3 comunes y 1 paralela${target ? ` en “${esc(target.name)}”` : ''}.` : 'Tocá una imagen para ver esa versión más grande.'}</p>
        ${opts.length ? `<ul class="prints">${prints}</ul>` : '<p class="note">TCGplayer no tiene precios para esta carta.</p>'}
      </div>`;
  },
});
