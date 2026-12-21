/* Meta: los líderes más jugados en torneos y las cartas que suele llevar cada uno.
   Los datos son los de data/meta.json (onepiece.gg, los baja la tarea diaria) que carga Meta en cartas.js.
   #meta = la lista de líderes · #meta/<número del líder> = sus cartas más jugadas. */
App.register({
  id: 'meta', title: 'Meta', short: 'Meta', nav: true, icon: App.ICONS.meta,
  desc: 'Los líderes más jugados en torneos y las cartas que suele llevar cada uno.',
  init(el) {
    this.el = el; this.all = false;
    const again = () => { if (App.currentId() === 'meta') this.render(); };
    ['meta', 'cards', 'prices', 'settings', 'decks'].forEach(ev => App.on(ev, again));
    el.addEventListener('click', e => {
      if (e.target.closest('[data-act="all"]')) { this.all = true; this.render(); return; }
      if (e.target.closest('[data-act="mkdeck"]')) this.makeDeck();
    });
  },
  show(param) {
    this.num = param ? String(param).toUpperCase() : null;
    Meta.load(); App.Cards.load();
    this.render();
  },
  // de dónde salen los datos, en una línea
  source() {
    const { esc, fdate } = App;
    const M = Meta.data || {}, s = M.source || {};
    const range = s.from && s.to ? `, del ${fdate(s.from)} al ${fdate(s.to)}` : '';
    return `${s.set ? `Formato ${esc(s.set)}: ` : ''}${s.decks ? `${s.decks.toLocaleString('es-AR')} mazos` : 'mazos'}${s.events ? ` de ${App.plural(s.events, 'torneo', 'torneos')}` : ' de torneo'}${esc(range)}. Datos de <a href="${esc(s.url || 'https://onepiece.gg/meta/')}" target="_blank" rel="noopener">onepiece.gg</a>, actualizados el ${esc(fdate(M.updated))}.`;
  },
  render() {
    const { esc } = App;
    if (!Meta.data) {
      const t = Meta.state === 'loading' || Meta.state === 'idle' ? 'Cargando el meta…'
        : 'Todavía no hay datos del meta. Se bajan una vez por día con los precios.';
      this.el.innerHTML = `<div class="vhead"><div><h1>Meta</h1></div></div><div class="card"><p class="note">${t}</p></div>`;
      return;
    }
    if (this.num) return this.renderLeader();
    const all = Meta.ranked();
    const max = all.length ? all[0].info.share || 1 : 1;
    const shown = this.all ? all : all.slice(0, 15);
    const rows = shown.map((l, i) => {
      const c = App.Cards.get(l.num), name = Meta.leaderName(l.num);
      return `<li><a class="mrow" href="#meta/${encodeURIComponent(l.num)}">
        <span class="mrank">${i + 1}</span>
        <span class="mimg">${CardUI.img(CardUI.basePid(l.num), name)}</span>
        <span class="minfo"><b>${esc(name)}</b><small>${c ? CardUI.dots(c.colors) : ''}${esc(l.num)} · ${App.plural(l.info.decks, 'mazo', 'mazos')}</small>
          <span class="mbar" aria-hidden="true"><i style="width:${Math.max(3, Math.round(100 * l.info.share / max))}%"></i></span></span>
        <span class="mshare">${esc(Meta.pct(l.info.share))}</span>
      </a></li>`;
    }).join('');
    this.el.innerHTML = `
      <div class="vhead"><div><h1>Meta</h1><p>Los líderes más jugados en los torneos del último mes. Tocá uno para ver las cartas que suele llevar.</p></div></div>
      <p class="note">${this.source()}</p>
      <ol class="mlist">${rows}</ol>
      ${!this.all && all.length > shown.length ? `<button type="button" class="add" data-act="all">Ver los ${all.length} líderes</button>` : ''}
      <p class="note">El porcentaje es la parte de los mazos de torneo que juega ese líder.</p>`;
  },
  renderLeader() {
    const { esc, ICONS, Prices } = App;
    const num = this.num, info = Meta.leader(num), c = App.Cards.get(num);
    const back = `<a class="back" href="#meta">${ICONS.back}Meta</a>`;
    if (!info) { this.el.innerHTML = `${back}<div class="card"><p class="note">${esc(num)} no está entre los líderes del meta de este mes.</p></div>`; return; }
    const name = Meta.leaderName(num);
    const rank = Meta.ranked().findIndex(l => l.num === num) + 1;
    const pctW = w => `${Math.round(w * 100)}%`;
    const tiles = info.cards.map(([n, w, cp]) => {
      const nm = Meta.leaderName(n);
      const p = Prices.cheapest(n), v = p ? Prices.value(p).v : null;
      return `<a class="mcard" href="#carta/${encodeURIComponent(n)}">
        <span class="cimg">${CardUI.img(CardUI.basePid(n), nm)}${cp ? `<span class="qbadge">${cp}×</span>` : ''}</span>
        <b>${esc(nm)}</b><small>En el ${pctW(w)}</small>${v != null ? `<span class="cprice" title="La versión más barata">${esc(App.money(v))}</span>` : ''}
      </a>`;
    }).join('');
    this.el.innerHTML = `${back}
      <div class="dhero">
        <span class="hcard" aria-hidden="true"><i></i><span class="ptop">${CardUI.img(CardUI.basePid(num), name, 400)}</span></span>
        <div class="dh-text">
          <h1 class="deck-title">${esc(name)}</h1>
          <p class="dsub">${c ? CardUI.dots(c.colors) : ''}${esc(num)}${c && c.colors.length ? ` · ${esc(c.colors.map(App.Cards.colorEs).join('/'))}` : ''}</p>
          <span class="big">${esc(Meta.pct(info.share))}</span>
          <p class="src">${rank ? `${rank}.º más jugado, ` : ''}${App.plural(info.decks, 'mazo', 'mazos')} de torneo</p>
        </div>
      </div>
      <div class="dact">
        <button type="button" class="btn primary" data-act="mkdeck">${ICONS.plus}Armar un mazo con esta base</button>
        <a class="btn" href="#carta/${encodeURIComponent(num)}">Ficha del líder</a>
      </div>
      <section class="card">
        <h2>Lo que más se juega con ${esc(name)}</h2>
        <p class="note">En qué parte de los mazos aparece cada carta, cuántas copias suele llevar y lo que sale su versión más barata. Tocá una para ver su ficha.</p>
        <div class="mgrid">${tiles}</div>
        <p class="fhint">${this.source()}${info.slug ? ` <a href="https://onepiece.gg/meta/${encodeURIComponent(info.slug)}/" target="_blank" rel="noopener">Ver este líder en onepiece.gg</a>.` : ''}</p>
      </section>`;
  },
  // mazo nuevo con el líder y sus cartas más jugadas, con las copias que suelen llevar (después se completa a 50)
  makeDeck() {
    const num = this.num, info = Meta.leader(num);
    if (!info) return;
    const cards = [{ num, qty: 1 }].concat(info.cards.filter(([n]) => n !== num).map(([n, , cp]) => ({ num: n, qty: Math.max(1, Math.min(4, Math.round(cp || 1))) })));
    const d = Decks.add(Decks.make(`${Meta.leaderName(num)} (base del meta)`, cards));
    const n = Decks.counts(d).main;
    App.toast(`Armaste la base con ${App.plural(n, 'carta', 'cartas')}. Completala hasta 50.`);
    App.go('mazo', d.id);
  },
});
