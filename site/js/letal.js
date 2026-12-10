/* Calculadora de letal.
   Pantalla: el veredicto fijo arriba, la mesa (rival, tus atacantes y tus DON!!) con botones de un toque,
   y dos paneles (<dialog class="sheet">): uno para editar un atacante y otro con cómo juega el mazo rival
   (se carga una vez por partida). El plan completo está en #letal/plan en el celular; desde 1180 px va
   en la columna de la derecha. El cálculo lo hace letal-engine.js dentro de letal-worker.js. */
function initLetal(view) {
  const KEY = 'optcg-letal-v1';
  // topes: el motor guarda la mano en un rango que llega hasta 31 cartas (defendSeq)
  const LIM = { life: 10, hand: 30, blockers: 5, don: 10, freeDon: 10, remove: 5, power: 20000, buff: 15000, chars: 5, events: 4 };
  const ROLE = { amenaza: 'Amenaza', motor: 'Motor', blocker: 'Blocker', otro: 'Otro' };
  const ROLE_HINT = { amenaza: 'Te pega fuerte el turno que viene', motor: 'Le da cartas, DON!! o remoción cada turno', blocker: 'Bloqueó y se va a reactivar', otro: 'No te preocupa mucho' };
  const PROFILE = { fuerte: 'Muchos 2000', normal: 'Normal', debil: 'Pocos 2000' };
  const TRIGGERS = { ninguno: 'Ninguno', pocos: 'Pocos', algunos: 'Algunos', muchos: 'Muchos' };
  const THREAT = { no: 'No', quizas: 'Quizás', si: 'Sí' };
  const TONE = { seguro: 'ok', casi: 'ok', probable: 'good', riesgo: 'warn', no: 'bad', sobra: 'bad', sinalcance: 'bad', sinatacantes: 'bad' };
  const { esc, ICONS } = App;
  const $ = s => view.querySelector(s);
  const pl = (n, a, b) => (n === 1 ? a : b);
  const num = (v, d) => (v !== '' && v != null && Number.isFinite(+v) ? +v : d);
  const clampI = (v, lo, hi, d) => Math.min(hi, Math.max(lo, Math.round(num(v, d))));
  const range = (a, b) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);
  const kk = v => `${Math.round(v / 100) / 10}k`; // los poderes se muestran en miles: 7000 → 7k
  const shortName = n => String(n).replace(/^Personaje\s+/i, 'Pj ');
  const clone = o => JSON.parse(JSON.stringify(o));
  let seq = 0;
  const uid = () => 'i' + Date.now().toString(36) + (seq++).toString(36);
  const LV = l => (Engine.LEVELS[l] || Engine.LEVELS[0]).label;
  const LVT = l => TONE[(Engine.LEVELS[l] || Engine.LEVELS[0]).code] || 'bad';
  const ICON_TURN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 0 1 14-5.3L20 9"/><path d="M20 4v5h-5"/><path d="M20 12a8 8 0 0 1-14 5.3L4 15"/><path d="M4 20v-5h5"/></svg>';

  // ---------- datos ----------
  const atk = (name, power, extra = {}) => ({ id: uid(), name, power, buff: 0, canAttack: true, da: false, ub: false, ban: false, isLeader: false, ...extra });
  function example() {
    return {
      v: 1,
      opp: { life: 2, leaderPower: 5000, hand: 3, don: 0, blockers: 1, profile: 'normal', events: 1, eventValue: 3000, eventCost: 1, leaderFx: false, leaderFxValue: 4000, leaderFxDiscard: true, triggers: 'algunos' },
      me: {
        attackers: [atk('Líder', 5000, { buff: 6000, isLeader: true }), atk('Personaje 1', 6000), atk('Personaje 2', 5000), atk('Personaje 3', 5000)],
        freeDon: 5, removeBlockers: 1, oppThreat: 'quizas', betterNext: false,
      },
      board: [{ id: uid(), name: 'Personaje rival', power: 7000, role: 'amenaza' }],
    };
  }
  function blank() {
    return {
      v: 1,
      opp: { life: 4, leaderPower: 5000, hand: 5, don: 0, blockers: 0, profile: 'normal', events: 0, eventValue: 3000, eventCost: 1, leaderFx: false, leaderFxValue: 4000, leaderFxDiscard: true, triggers: 'algunos' },
      me: { attackers: [atk('Líder', 5000, { isLeader: true })], freeDon: 0, removeBlockers: 0, oppThreat: 'quizas', betterNext: false },
      board: [],
    };
  }
  function norm(s) {
    const b = blank();
    const o = { ...b.opp, ...(s.opp || {}) };
    const m = { ...b.me, ...(s.me || {}) };
    o.life = clampI(o.life, 0, LIM.life, 4);
    o.leaderPower = clampI(o.leaderPower, 0, LIM.power, 5000);
    o.hand = clampI(o.hand, 0, LIM.hand, 5);
    o.don = clampI(o.don, 0, LIM.don, 0);
    o.blockers = clampI(o.blockers, 0, LIM.blockers, 0);
    o.events = clampI(o.events, 0, LIM.events, 0);
    o.eventValue = clampI(o.eventValue, 1000, 10000, 3000);
    o.eventCost = clampI(o.eventCost, 0, 3, 1);
    o.leaderFx = !!o.leaderFx;
    o.leaderFxValue = clampI(o.leaderFxValue, 1000, 10000, 4000);
    o.leaderFxDiscard = o.leaderFxDiscard !== false;
    if (!PROFILE[o.profile]) o.profile = 'normal';
    if (!TRIGGERS[o.triggers]) o.triggers = 'algunos';
    m.freeDon = clampI(m.freeDon, 0, LIM.freeDon, 0);
    m.removeBlockers = clampI(m.removeBlockers, 0, LIM.remove, 0);
    if (!THREAT[m.oppThreat]) m.oppThreat = 'quizas';
    m.betterNext = !!m.betterNext;
    m.attackers = Array.isArray(s.me && s.me.attackers)
      ? s.me.attackers.map(a => ({ id: a.id || uid(), name: String(a.name ?? 'Personaje').slice(0, 24), power: clampI(a.power, 0, LIM.power, 5000), buff: clampI(a.buff, 0, LIM.buff, 0), canAttack: a.canAttack !== false, da: !!a.da, ub: !!a.ub, ban: !!a.ban, isLeader: !!a.isLeader }))
      : b.me.attackers;
    const board = (Array.isArray(s.board) ? s.board : []).map(c => ({ id: c.id || uid(), name: String(c.name ?? 'Personaje rival').slice(0, 24), power: clampI(c.power, 0, 15000, 5000), role: ROLE[c.role] ? c.role : 'otro' }));
    return { v: 1, opp: o, me: m, board };
  }
  function load() {
    try { const raw = localStorage.getItem(KEY); if (raw) return norm(JSON.parse(raw)); } catch (e) { /* sin almacenamiento */ }
    return null;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* sin almacenamiento */ } }

  let state = load() || example();
  // lo que no se guarda: qué está abierto
  const ui = { handEdit: false, mesa: false, ctx: false, open: { scen: true }, sheet: null, sel: 0, plan: false };
  const get = path => path.split('.').reduce((o, k) => (o == null ? o : o[k]), state);
  const set = (path, v) => { const ks = path.split('.'); const last = ks.pop(); const t = ks.reduce((o, k) => (o == null ? o : o[k]), state); if (t != null) t[last] = v; };

  // ---------- piezas ----------
  // data-k: identificador estable de cada control, para devolverle el foco después de volver a dibujar
  const chip = (path, v, label, type = 'n', extra = '') => {
    const on = String(get(path)) === String(v);
    return `<button type="button" class="ch" data-act="set" data-path="${path}" data-v="${v}" data-t="${type}" data-k="${path}=${v}" aria-pressed="${on}"${extra}>${label}</button>`;
  };
  const chips = (path, values, fmt = String, type = 'n') => `<div class="hs" data-hs="${path}">${values.map(v => chip(path, v, fmt(v), type)).join('')}</div>`;
  const row = (label, hint, body) => `<div class="lt-row"><div class="lt-lbl"><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</div>${body}</div>`;

  function rivalSummary() {
    const o = state.opp, p = [PROFILE[o.profile].toLowerCase()];
    if (o.events) p.push(`${o.events} ${pl(o.events, 'evento', 'eventos')}`);
    if (o.leaderFx) p.push(`líder +${kk(o.leaderFxValue)}`);
    return p.join(' · ');
  }

  function inHTML() {
    const o = state.opp, m = state.me;
    // rival
    const pips = range(1, Math.max(5, o.life)).map(i => `<button type="button" class="pip${i <= o.life ? ' on' : ''}" data-act="life" data-v="${i}" data-k="life${i}" aria-pressed="${i <= o.life}" aria-label="${i} ${pl(i, 'vida', 'vidas')}"></button>`).join('')
      + (o.life < LIM.life ? '<button type="button" class="pip add" data-act="life-add" data-k="life+" aria-label="Sumar una vida">+</button>' : '');
    const more = o.hand > 10 || ui.handEdit;
    const hand = `<div class="hs" data-hs="opp.hand">${range(0, 10).map(v => chip('opp.hand', v, v)).join('')}<button type="button" class="ch" data-act="hand-more" data-k="hand+" aria-pressed="${more}" aria-expanded="${ui.handEdit}" aria-label="Más de 10 cartas">${o.hand > 10 ? o.hand : '+'}</button></div>`;
    let h = `<section class="card lt-card" aria-labelledby="h-rival">
      <header><h2 id="h-rival">Rival</h2><button type="button" class="lt-link" data-act="rival" data-k="rival">Su mazo: ${esc(rivalSummary())} ›</button></header>
      ${row('Vidas', `<span class="big">${o.life}</span>`, `<div class="pips">${pips}</div>`)}
      ${row('Poder del líder', 'con sus efectos', chips('opp.leaderPower', range(3, 12).map(x => x * 1000), kk))}
      ${row('Mano', 'cartas', hand)}
      ${ui.handEdit ? `<div class="lt-more"><label for="lt-hand">Más de 10:</label><input class="field" id="lt-hand" inputmode="numeric" autocomplete="off" maxlength="2" placeholder="11" value="${o.hand > 10 ? o.hand : ''}"><button type="button" class="btn small primary" data-act="hand-done" data-k="hand-done">Listo</button></div>` : ''}
      ${row('Blockers', 'activos', chips('opp.blockers', range(0, LIM.blockers)))}
      ${row('DON!! activos', 'pagan eventos', chips('opp.don', range(0, LIM.don)))}
    </section>`;

    // tus atacantes
    const chars = m.attackers.filter(a => !a.isLeader).length;
    const tiles = m.attackers.map((a, i) => {
      const kw = [a.da && 'Doble', a.ub && 'Imbloqueable', a.ban && 'Banish', !a.canAttack && 'No ataca'].filter(Boolean).map(x => `<span>${x}</span>`).join('');
      const det = a.buff ? `${kk(a.power)} + ${kk(a.buff)}` : 'sin buff';
      const nm = a.isLeader ? (a.name || 'Líder') : shortName(a.name);
      return `<button type="button" class="tile${a.canAttack ? '' : ' off'}" data-act="atk" data-i="${i}" data-k="atk-${a.id}" aria-label="${esc(a.name)}: ${a.power + a.buff}. Editar">
        <span class="t-name${a.isLeader ? ' lead' : ''}">${esc(nm)}</span><span class="t-pow">${kk(a.power + a.buff)}</span><span class="t-det">${det}</span>${kw ? `<span class="t-kw">${kw}</span>` : ''}</button>`;
    }).join('');
    const adds = (chars < LIM.chars ? '<button type="button" class="tile add" data-act="add-atk" data-k="add-atk" aria-label="Agregar personaje">+ Agregar</button>' : '')
      + (m.attackers.some(a => a.isLeader) ? '' : '<button type="button" class="tile add" data-act="add-leader" data-k="add-leader">+ Líder</button>');
    const toks = range(1, LIM.freeDon).map(i => `<button type="button" class="tok${i <= m.freeDon ? ' on' : ''}" data-act="don" data-v="${i}" data-k="don${i}" aria-pressed="${i <= m.freeDon}" aria-label="${i} DON!!"></button>`).join('');
    h += `<section class="card lt-card" aria-labelledby="h-atk">
      <header><h2 id="h-atk">Tus atacantes</h2><small>Tocá uno para editarlo</small></header>
      <div class="tiles">${tiles}${adds}</div>
      <div class="lt-don"><div class="lt-don-h"><b>DON!! libres para repartir</b><span class="n">${m.freeDon}</span></div><div class="toks">${toks}</div></div>
      ${row('Blockers que le sacás', 'antes de atacar', chips('me.removeBlockers', range(0, LIM.remove)))}
    </section>`;

    // opcionales
    const boardSum = state.board.length ? state.board.map(c => `${c.name} ${kk(c.power)}`).join(', ') : 'Nada cargado';
    const board = state.board.map((c, i) => `<div class="bch">
        <div class="bch-top"><b>${esc(c.name)}</b>
          <button type="button" class="rd" data-act="bpow" data-i="${i}" data-d="-1" data-k="bpow-${c.id}" aria-label="Restar poder a ${esc(c.name)}">−</button>
          <span class="val">${kk(c.power)}</span>
          <button type="button" class="rd" data-act="bpow" data-i="${i}" data-d="1" data-k="bpow+${c.id}" aria-label="Sumar poder a ${esc(c.name)}">+</button>
          <button type="button" class="del" data-act="bdel" data-i="${i}" data-k="bdel-${c.id}" aria-label="Quitar ${esc(c.name)}">×</button></div>
        ${chips(`board.${i}.role`, Object.keys(ROLE), k => ROLE[k], 's')}
      </div>`).join('');
    const ctxSum = `¿Te mata el turno que viene? ${THREAT[m.oppThreat]}${m.betterNext ? ' · tu turno viene mejor' : ''}`;
    h += `<section class="card lt-opt" aria-label="Opcionales">
      <button type="button" class="fold" data-act="fold" data-f="mesa" data-k="fold-mesa" aria-expanded="${ui.mesa}"><span><b>Su mesa <small>· opcional</small></b><span class="sum">${esc(boardSum)}</span></span><span class="chev" aria-hidden="true">${ui.mesa ? '−' : '+'}</span></button>
      ${ui.mesa ? `<div class="fold-in"><p class="note">Solo personajes descansados: te digo a cuál conviene pegarle si no vas por la vida.</p>${board}<button type="button" class="add" data-act="add-board" data-k="add-board">+ Personaje descansado</button></div>` : ''}
      <hr class="rule">
      <button type="button" class="fold" data-act="fold" data-f="ctx" data-k="fold-ctx" aria-expanded="${ui.ctx}"><span><b>Contexto <small>· opcional</small></b><span class="sum">${esc(ctxSum)}</span></span><span class="chev" aria-hidden="true">${ui.ctx ? '−' : '+'}</span></button>
      ${ui.ctx ? `<div class="fold-in">
        <b>¿Te puede matar en su próximo turno?</b>${chips('me.oppThreat', Object.keys(THREAT), k => THREAT[k], 's')}
        <label class="switch" for="lt-better"><span class="lbl"><span class="t">Tu próximo turno viene mejor</span><small>Más DON!!, un buff o remoción que hoy no tenés</small></span><input type="checkbox" id="lt-better" data-path="me.betterNext"${m.betterNext ? ' checked' : ''}><span class="track" aria-hidden="true"></span></label>
      </div>` : ''}
    </section>`;
    return h;
  }

  function sheetHTML() {
    const o = state.opp;
    if (ui.sheet === 'atk') {
      const i = ui.sel, a = state.me.attackers[i];
      if (!a) return '';
      const p = `me.attackers.${i}`;
      const flag = (key, label) => `<button type="button" class="chip" data-act="flip" data-path="${p}.${key}" data-k="${p}.${key}" aria-pressed="${!!a[key]}">${label}</button>`;
      const odd = a.power > 12000 || a.power % 1000 !== 0;
      return `<form method="dialog" class="sheet-in">
        <span class="grab" aria-hidden="true"></span>
        <h2 class="sr" id="lt-sheet-t">Editar ${esc(a.name)}</h2>
        <div class="sh-head">
          <label>${a.isLeader ? 'Líder' : 'Nombre'} (opcional)<input class="name" id="lt-aname" data-path="${p}.name" maxlength="24" autocomplete="off" value="${esc(a.name)}"></label>
          <div class="sh-total"><small>Ataca con</small><b>${kk(a.power + a.buff)}</b></div>
        </div>
        <div class="sh-sec"><h3>Poder <small>base más los DON!! que ya le pusiste</small></h3>
          <div class="pgrid">${range(1, 12).map(x => chip(`${p}.power`, x * 1000, kk(x * 1000))).join('')}</div>
          <div class="sh-fine">${odd ? `Ahora: <b>${kk(a.power)}</b> · ` : ''}Otro valor:
            <button type="button" class="rd" data-act="step" data-path="${p}.power" data-d="-1000" data-max="${LIM.power}" data-k="pw-" aria-label="Restar 1000">−</button>
            <button type="button" class="rd" data-act="step" data-path="${p}.power" data-d="1000" data-max="${LIM.power}" data-k="pw+" aria-label="Sumar 1000">+</button></div>
        </div>
        <div class="sh-sec"><h3>Buff de este turno <small>efectos, como el +6000 del líder</small></h3>
          ${chips(`${p}.buff`, range(0, 10).map(x => x * 1000), x => (x ? `+${kk(x)}` : '0'))}</div>
        <div class="sh-sec"><h3>Efectos</h3>
          <div class="chips">${flag('canAttack', 'Puede atacar')}${flag('da', 'Doble ataque')}${flag('ub', 'No se puede bloquear')}${flag('ban', 'Banish')}</div></div>
        <div class="sh-act">
          ${state.me.attackers.length > 1 ? `<button type="button" class="btn ghost danger" data-act="del-atk" data-k="del-atk">Quitar</button>` : ''}
          <button class="btn primary" value="ok">Listo</button>
        </div>
      </form>`;
    }
    if (ui.sheet === 'rival') {
      const lfx = `<div class="hs" data-hs="lfx">${[0, 1000, 2000, 3000, 4000, 5000].map(v => {
        const on = v ? o.leaderFx && o.leaderFxValue === v : !o.leaderFx;
        return `<button type="button" class="ch" data-act="lfx" data-v="${v}" data-k="lfx${v}" aria-pressed="${on}">${v ? `+${kk(v)}` : 'No'}</button>`;
      }).join('')}</div>`;
      const sec = (t, hint, body) => `<div class="sh-sec"><h3>${t}${hint ? ` <small>${hint}</small>` : ''}</h3>${body}</div>`;
      return `<form method="dialog" class="sheet-in">
        <span class="grab" aria-hidden="true"></span>
        <div><h2 id="lt-sheet-t">Cómo juega su mazo</h2><p class="note">Lo cargás una vez: queda para toda la partida, aunque pases de turno.</p></div>
        ${sec('Su mano suele traer', 'qué tan seguido juega counters de 2000', chips('opp.profile', Object.keys(PROFILE), k => PROFILE[k], 's'))}
        ${sec('Eventos de counter', 'cuántos sospechás que tiene en la mano', chips('opp.events', range(0, LIM.events)))}
        ${o.events > 0 ? sec('Cada evento suma', '', chips('opp.eventValue', [2000, 3000, 4000], x => `+${kk(x)}`)) + sec('Y cuesta', 'en DON!!', chips('opp.eventCost', range(0, 3), x => `${x} DON!!`)) : ''}
        ${sec('Su líder se defiende', 'efecto de una vez por turno, ej. Barbablanca OP17-001: +4000 descartando', lfx)}
        ${o.leaderFx ? sec('¿Le cuesta descartar?', '', chips('opp.leaderFxDiscard', [true, false], x => (x ? 'Descarta 1 carta' : 'Gratis'), 'b')) : ''}
        ${sec('Triggers peligrosos en su mazo', 'los que te sacan un atacante o le ponen un blocker', chips('opp.triggers', Object.keys(TRIGGERS), k => TRIGGERS[k], 's'))}
        <div class="sh-act"><button class="btn primary" value="ok">Listo</button></div>
      </form>`;
    }
    return '';
  }

  // vuelve a dibujar un bloque sin perder el foco ni hasta dónde corriste cada fila de botones
  function paint(root, html) {
    const a = document.activeElement;
    const key = a && root.contains(a) && a.dataset ? a.dataset.k : null;
    const sc = {};
    root.querySelectorAll('.hs[data-hs]').forEach(x => { sc[x.dataset.hs] = x.scrollLeft; });
    root.innerHTML = html;
    root.querySelectorAll('.hs[data-hs]').forEach(x => { if (sc[x.dataset.hs]) x.scrollLeft = sc[x.dataset.hs]; });
    if (key) { const n = root.querySelector(`[data-k="${CSS.escape(key)}"]`); if (n) n.focus({ preventScroll: true }); }
  }
  const renderIn = () => paint($('#lt-in'), inHTML());
  const renderSheet = () => { if (ui.sheet) paint($('#lt-sheet'), sheetHTML()); };
  function refresh() { renderIn(); renderSheet(); changed(); }

  // ---------- paneles ----------
  function openSheet(kind, i) {
    const d = $('#lt-sheet');
    ui.sheet = kind; ui.sel = i || 0;
    d.innerHTML = sheetHTML();
    if (typeof d.showModal === 'function') { if (!d.open) d.showModal(); } else d.setAttribute('open', '');
    const f = d.querySelector('[aria-pressed="true"]') || d.querySelector('button');
    if (f) f.focus({ preventScroll: true });
  }
  function closeSheet() { const d = $('#lt-sheet'); if (d.open) { if (typeof d.close === 'function') d.close(); else { d.removeAttribute('open'); onSheetClose(); } } }
  function onSheetClose() {
    const back = ui.sheet === 'atk' ? `[data-k="atk-${(state.me.attackers[ui.sel] || {}).id}"]` : ui.sheet === 'rival' ? '[data-k="rival"]' : null;
    ui.sheet = null;
    $('#lt-sheet').innerHTML = '';
    renderIn();
    const n = back && $(back);
    if (n) n.focus({ preventScroll: true });
  }

  // ---------- acciones ----------
  function replace(next, msg) {
    const prev = clone(state);
    state = next; ui.handEdit = false; closeSheet(); refresh();
    App.toast(msg, 'Deshacer', () => { state = prev; refresh(); });
  }
  function nextTurn() {
    const n = clone(state);
    n.me.attackers.forEach(a => { a.buff = 0; a.canAttack = true; });
    n.me.removeBlockers = 0;
    n.board = [];
    replace(n, 'Turno siguiente: borré los buffs y su mesa. Su mazo queda igual.');
  }
  function goPlan() {
    if (window.matchMedia('(min-width: 1180px)').matches) {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      $('#resultado').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    } else App.go('letal', 'plan');
  }

  view.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b || !view.contains(b)) return;
    const act = b.dataset.act, i = +b.dataset.i, v = b.dataset.v;
    const o = state.opp, m = state.me;
    switch (act) {
      case 'set': {
        const t = b.dataset.t;
        set(b.dataset.path, t === 's' ? v : t === 'b' ? v === 'true' : +v);
        if (b.dataset.path === 'opp.hand') ui.handEdit = false;
        break;
      }
      case 'flip': set(b.dataset.path, !get(b.dataset.path)); break;
      case 'step': set(b.dataset.path, Math.min(+b.dataset.max, Math.max(0, num(get(b.dataset.path), 0) + +b.dataset.d))); break;
      case 'life': o.life = o.life === +v ? +v - 1 : +v; break;
      case 'life-add': o.life = Math.min(LIM.life, o.life + 1); break;
      case 'don': m.freeDon = m.freeDon === +v ? +v - 1 : +v; break;
      case 'hand-more': ui.handEdit = !ui.handEdit; renderIn(); if (ui.handEdit) { const n = $('#lt-hand'); if (n) n.focus(); } return;
      case 'hand-done': ui.handEdit = false; renderIn(); { const n = $('[data-k="hand+"]'); if (n) n.focus(); } return;
      case 'lfx': o.leaderFx = +v > 0; if (+v) o.leaderFxValue = +v; break;
      case 'atk': openSheet('atk', i); return;
      case 'rival': openSheet('rival'); return;
      case 'add-atk': {
        const n = m.attackers.filter(a => !a.isLeader).length + 1;
        m.attackers.push(atk(`Personaje ${n}`, 5000));
        refresh(); openSheet('atk', m.attackers.length - 1); return;
      }
      case 'add-leader': m.attackers.unshift(atk('Líder', 5000, { isLeader: true })); refresh(); openSheet('atk', 0); return;
      case 'del-atk': {
        const gone = m.attackers.splice(ui.sel, 1)[0];
        closeSheet(); refresh();
        const at = ui.sel;
        App.toast(`Quitaste a ${gone.name}`, 'Deshacer', () => { const list = state.me.attackers; list.splice(Math.min(at, list.length), 0, gone); refresh(); });
        return;
      }
      case 'bpow': state.board[i].power = Math.min(15000, Math.max(0, state.board[i].power + 1000 * +b.dataset.d)); break;
      case 'bdel': state.board.splice(i, 1); break;
      case 'add-board': state.board.push({ id: uid(), name: `Personaje rival ${state.board.length + 1}`, power: 5000, role: 'amenaza' }); break;
      case 'fold': ui[b.dataset.f] = !ui[b.dataset.f]; renderIn(); return;
      case 'plan': goPlan(); return;
      case 'next': nextTurn(); return;
      case 'new': replace(blank(), 'Empezaste una partida nueva.'); return;
      case 'example': replace(example(), 'Cargué el ejemplo.'); return;
      default: return;
    }
    refresh();
  });

  view.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'lt-hand') {
      const d = t.value.replace(/\D/g, '');
      if (d !== t.value) t.value = d;
      if (d === '') return;
      state.opp.hand = Math.min(LIM.hand, +d);
      changed();
    } else if (t.id === 'lt-aname') {
      set(t.dataset.path, t.value);
      save(); // el nombre no cambia el cálculo: solo se redibuja la ficha al cerrar el panel
    }
  });
  view.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'lt-hand') { if (+t.value > LIM.hand) t.value = LIM.hand; renderIn(); }
    else if (t.matches('input[type="checkbox"][data-path]')) { set(t.dataset.path, t.checked); refresh(); }
  });
  view.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.id === 'lt-hand') { e.preventDefault(); ui.handEdit = false; renderIn(); const n = $('[data-k="hand+"]'); if (n) n.focus(); }
  });
  // qué secciones del plan dejaste abiertas
  view.addEventListener('toggle', e => { const d = e.target; if (d.matches && d.matches('details[data-sec]')) ui.open[d.dataset.sec] = d.open; }, true);

  // ---------- cálculo ----------
  let worker = null, reqId = 0, timer = null, watchdog = null;
  function makeWorker() {
    try {
      const w = new Worker('js/letal-worker.js');
      w.onmessage = e => {
        if (e.data.id !== reqId) return;
        clearTimeout(watchdog);
        if (e.data.error) showError(e.data.error); else render(e.data.out);
      };
      w.onerror = ev => { if (ev && ev.preventDefault) ev.preventDefault(); worker = null; clearTimeout(watchdog); runLocal(); };
      return w;
    } catch (err) { return null; }
  }
  function changed() {
    save();
    $('#lt-verdict').classList.add('busy');
    clearTimeout(timer); timer = setTimeout(run, 160);
  }
  function run() {
    reqId++;
    const payload = clone(state);
    if (worker) {
      worker.postMessage({ id: reqId, state: payload });
      clearTimeout(watchdog);
      const mine = reqId;
      watchdog = setTimeout(() => { if (mine === reqId && worker) { worker.terminate(); worker = null; runLocal(payload); } }, 6000);
    } else runLocal(payload);
  }
  function runLocal(payload) {
    try { render(Engine.analyze(payload || clone(state))); } catch (err) { showError(String(err && err.message || err)); }
  }
  function showError(msg) {
    const v = $('#lt-verdict');
    v.className = 'lt-verdict tone-bad';
    v.innerHTML = '<span class="lv-top"><span class="lv-lab">No pude calcular</span></span><span class="lv-sub">Revisá los números cargados.</span>';
    $('#res-body').innerHTML = `<p class="note">No pude calcular esta situación (${esc(msg)}). Revisá los números cargados.</p>`;
  }

  // ---------- resultado ----------
  function render(out) {
    const s = state;
    const code = out.info.code;
    const tone = TONE[code] || 'bad';
    const t = out.trigger;
    const fromLife = t ? t.k : 0;
    let sub;
    if (code === 'sinatacantes') sub = 'Marcá al menos un atacante que pueda atacar este turno.';
    else if (code === 'sinalcance') sub = `Ningún ataque llega a los ${out.L} de su líder.`;
    else if (code === 'sobra') sub = 'Le alcanza con vidas y blockers: no necesita gastar cartas.';
    else sub = `Necesita ${out.need} ${pl(out.need, 'counter', 'counters')} de 2000 · tiene ${out.have} ${pl(out.have, 'carta', 'cartas')}${fromLife ? `, más hasta ${fromLife} de la vida` : ''}`;

    // barra del veredicto
    const steps = (out.order || []).map((i, n) => {
      const r = out.rows[i];
      return `<span class="lv-step${r.connects ? '' : ' miss'}">${n + 1}. ${esc(r.isLeader ? 'Líder' : shortName(r.name))} ${kk(r.p)}${r.don ? ` <span class="d">+${r.don}</span>` : ''}</span>`;
    }).join('');
    const v = $('#lt-verdict');
    v.className = `lt-verdict tone-${tone}`;
    v.innerHTML = `<span class="lv-top"><span class="lv-lab">${esc(out.info.label)}</span><span class="lv-go">Ver plan</span></span><span class="lv-sub">${esc(sub)}</span>${steps ? `<span class="hs lv-plan">${steps}</span>` : ''}`;
    $('#lt-live').textContent = `${out.info.label}. ${sub}`;

    let h = `<div class="verdict tone-${tone}"><div class="v-label">${esc(out.info.label)}</div><div class="v-sub">${esc(sub)}</div></div>`;
    h += `<div class="advice"><strong>${esc(out.advice.title)}</strong><span>${esc(out.advice.text)}</span></div>`;

    // plan de ataque
    if (out.rows && out.rows.length) {
      const removed = Math.min(s.me.removeBlockers, s.opp.blockers);
      let li = '';
      if (removed > 0) li += `<li class="pre"><span class="ord">0</span><div><div class="who">Antes de atacar</div><div class="math">Sacale ${removed} blocker${removed > 1 ? 's' : ''} en tu fase principal.</div></div></li>`;
      out.order.forEach((i, n) => {
        const r = out.rows[i];
        const kws = [r.da && 'Doble', r.ub && 'Imbloqueable', r.ban && 'Banish'].filter(Boolean).map(k => `<span class="kw">${k}</span>`).join(' ');
        const math = r.don ? `${r.base} <span class="don">+${r.don} DON!!</span> = <b>${r.p}</b>` : `<b>${r.p}</b>`;
        const ask = r.connects
          ? `<div class="ask"><b>pide ${r.r}</b>mín. ${r.minCards} ${pl(r.minCards, 'carta', 'cartas')}</div>`
          : `<div class="ask miss"><b>no llega</b>faltan ${r.needForHit} DON!!</div>`;
        li += `<li><span class="ord">${n + 1}</span><div><div class="who">${esc(r.name)} ${kws}</div><div class="math">${math}</div></div>${ask}</li>`;
      });
      const notes = [];
      if (s.me.freeDon > 0) notes.push('Dale los DON!! a cada uno justo antes de su ataque: si el rival gasta de más, reacomodá los que quedan.');
      if (out.res.Beff > 0) notes.push(`Le ${out.res.Beff > 1 ? 'quedan' : 'queda'} ${out.res.Beff} blocker${out.res.Beff > 1 ? 's' : ''}: va a bloquear tu ataque más grande que pueda bloquear.`);
      h += `<div class="block"><h3>Orden y reparto de DON!!</h3><ol class="plan">${li}</ol>${notes.map(x => `<p class="note">${esc(x)}</p>`).join('')}</div>`;
    }

    // secciones plegables
    const sec = (id, title, peek, body) => `<details class="lt-sec" data-sec="${id}"${ui.open[id] ? ' open' : ''}><summary><b>${title}</b>${peek ? `<small>${peek}</small>` : ''}</summary><div>${body}</div></details>`;

    if (out.scen && out.scen.length) {
      const li = out.scen.map(x => `<li><div class="d"><b>${x.name}</b><small>${esc(x.desc)}</small></div><span class="pill tone-${x.dies ? 'ok' : 'bad'}">${x.dies ? 'Muere' : 'Zafa'}</span></li>`).join('');
      const dies = out.scen.filter(x => x.dies).length;
      h += sec('scen', 'Según lo que tenga en la mano', `muere en ${dies} de ${out.scen.length}`, `<ul class="lines">${li}</ul><p class="note">Lo que saca de la vida solo le sirve para los ataques que vienen después.</p>`);
    }

    const risks = [];
    if (t && t.f > 0 && t.k > 0 && out.rows) {
      risks.push(`Va a dar vuelta hasta ${t.k} ${pl(t.k, 'carta', 'cartas')} de vida: ~${Math.round(t.p * 100)}% de que salga un trigger que te complique.`);
      if (out.ifBlocker !== undefined) risks.push(`Si un trigger le pone un blocker: <b>${LV(out.ifBlocker)}</b>.`);
      if (out.ifKO) risks.push(`Si un trigger te saca a ${esc(out.ifKO.name)}: <b>${LV(out.ifKO.level)}</b>.`);
      if (out.rows.some(r => r.connects && !r.ban)) risks.push('Los ataques con Banish no dan vuelta triggers ni le dan cartas.');
    }
    const scn = out.res && out.res.scn;
    if (scn && s.opp.events > 0) risks.push(scn.ne > 0 ? `Con sus DON!! activos puede pagar ${scn.ne} evento${scn.ne > 1 ? 's' : ''} de +${s.opp.eventValue}.` : 'No le alcanzan los DON!! activos para pagar eventos de counter.');
    if (s.opp.leaderFx) risks.push(`Su líder suma +${s.opp.leaderFxValue} una vez en tu turno${s.opp.leaderFxDiscard ? ', descartando 1 carta' : ''}.`);
    if (risks.length) h += sec('risk', 'Riesgos y detalles', `${risks.length}`, `<ul class="bul">${risks.map(x => `<li>${x}</li>`).join('')}</ul>`);

    if (out.whatIf && out.level <= 3 && out.rows) {
      const body = out.whatIf.length
        ? `<ul class="lines">${out.whatIf.map(w => `<li><span>${esc(w.text)}</span><span class="pill tone-${LVT(w.level)}">${LV(w.level)}</span></li>`).join('')}</ul>`
        : '<p class="note">Ni sacarle otro blocker, ni 2 DON!! más, ni un atacante extra alcanzan solos. Probablemente necesitás un turno más de daño.</p>';
      h += sec('what', 'Qué cambiaría el resultado', out.whatIf.length ? `${out.whatIf.length} ${pl(out.whatIf.length, 'opción', 'opciones')}` : 'nada alcanza solo', body);
    }

    if (out.defense && out.defense.length) {
      const li = out.defense.map(d => {
        const r = d.row;
        let what;
        if (d.act === 'take') what = `Se lo come (−${r.da ? 2 : 1} ${r.da ? 'vidas' : 'vida'})`;
        else if (d.act === 'block') what = 'Lo bloquea';
        else {
          const parts = [];
          if (d.eu) parts.push(`${d.eu} evento${d.eu > 1 ? 's' : ''}`);
          if (d.lu) parts.push('efecto del líder');
          if (d.twos) parts.push(`${d.twos} de 2000`);
          what = `Lo frena con ${parts.join(' + ')}`;
        }
        return `<li><div class="d"><b>${esc(r.name)}</b><small>${r.p} · pide ${r.r}</small></div><span>${esc(what)}</span></li>`;
      }).join('');
      h += sec('def', 'Cómo se defendería', '', `<ul class="lines">${li}</ul><p class="note">Su mejor defensa con todas cartas de 2000, sin contar lo que saca de la vida.</p>`);
    }

    if (s.board.length && out.targets) {
      const li = out.targets.map(x => {
        const c = x.t;
        const act = x.pick
          ? `Atacalo con ${esc(x.pick.a.name)}${x.pick.don ? ` + ${x.pick.don} DON!!` : ''} (${x.pick.p}). Para salvarlo gasta ${x.save}.`
          : `Ninguno de tus atacantes llega a ${c.power} con los DON!! que tenés.`;
        return `<li style="flex-direction:column"><div class="d"><b>${esc(c.name)} · ${c.power}</b><small>${ROLE[c.role]}: ${ROLE_HINT[c.role].toLowerCase()}</small></div><span>${act}</span></li>`;
      }).join('');
      const extra = [];
      const rest = out.leftForLeader.map(a => esc(a.name));
      if (rest.length) extra.push(`El resto va al líder: ${rest.join(', ')}.`);
      if (out.cardsGiven > 0) extra.push(`Si vas por la vida y no lo matás, le das hasta ${out.cardsGiven} ${pl(out.cardsGiven, 'carta', 'cartas')}.`);
      if (out.level >= 3) extra.push('Tenés letal: esto es por si preferís no arriesgar.');
      h += sec('mesa', 'Si no vas por el letal: su mesa', `${s.board.length} ${pl(s.board.length, 'personaje', 'personajes')}`, `<ul class="lines">${li}</ul>${extra.map(x => `<p class="note">${x}</p>`).join('')}`);
    } else if (out.level <= 1) {
      h += '<p class="note">¿No llegás? Cargá sus personajes descansados en “Su mesa” y te digo a cuál conviene pegarle.</p>';
    }

    h += `<details class="lt-sec" data-sec="how"${ui.open.how ? ' open' : ''}><summary><b>Cómo calcula</b></summary><div>
      <p>Un ataque entra si su poder es igual o mayor que el del defensor. Para frenarlo, el rival necesita (tu poder − su poder) + 1000 de counter.</p>
      <p>Prueba todos los repartos de tus DON!! libres y se queda con el que más le cuesta frenar. El rival elige su mejor defensa: se come golpes mientras le alcance la vida, bloquea con lo que tenga y frena el resto con counters, eventos y el efecto de su líder.</p>
      <p>Atacás en el orden de la lista: personajes de menor a mayor y el líder al final. Lo que saca de la vida solo le sirve para los ataques que vienen después, por eso conviene empezar por los ataques chicos.</p>
      <p>Probable: con una mano normal no llega. Casi seguro: ni con todas cartas de 2000. Seguro: ni siquiera si lo que saca de la vida también es de 2000. Los triggers no entran en el veredicto: aparecen aparte como riesgo.</p>
    </div></details>`;

    $('#res-body').innerHTML = h;
  }

  // ---------- arranque ----------
  view.innerHTML = `
    <div class="vhead lt-head">
      <div><h1>Calculadora de letal</h1><p>Cargá la mesa y te dice si llegás, cómo repartir los DON!! y en qué orden atacar.</p></div>
      <div class="vact">
        <button type="button" class="btn small" data-act="next">${ICON_TURN}Turno siguiente</button>
        <details class="menu">
          <summary class="icon-btn" aria-label="Más opciones" title="Más opciones">${ICONS.more}</summary>
          <div class="menu-list">
            <button type="button" data-act="new">${ICONS.plus}Nueva partida</button>
            <button type="button" data-act="example">${ICONS.copy}Cargar el ejemplo</button>
          </div>
        </details>
      </div>
    </div>
    <div class="lt-sticky"><button type="button" class="lt-verdict tone-bad busy" id="lt-verdict" data-act="plan"><span class="lv-top"><span class="lv-lab">Calculando…</span></span></button></div>
    <p class="sr" id="lt-live" role="status" aria-live="polite"></p>
    <div class="letal-grid">
      <div class="letal-in" id="lt-in"></div>
      <div class="letal-out"><section class="card result" id="resultado" aria-labelledby="h-res"><h2 id="h-res">El plan</h2><div id="res-body"><p class="calc">Calculando…</p></div></section></div>
    </div>
    <dialog class="sheet" id="lt-sheet" aria-labelledby="lt-sheet-t"></dialog>`;
  const dlg = $('#lt-sheet');
  dlg.addEventListener('close', onSheetClose);
  dlg.addEventListener('click', e => { if (e.target === dlg) closeSheet(); }); // tocar afuera cierra
  renderIn();
  worker = makeWorker();
  run();

  return {
    // #letal/plan: en el celular muestra solo el plan, con "volver" en la barra de arriba
    show(param) {
      ui.plan = param === 'plan';
      view.classList.toggle('lt-plan', ui.plan);
      const old = view.querySelector(':scope > .back');
      if (ui.plan && !old) view.insertAdjacentHTML('afterbegin', `<a class="back" href="#letal">${ICONS.back}Volver a la mesa</a>`);
      if (!ui.plan && old) old.remove();
      window.scrollTo(0, 0);
    },
    hide() { closeSheet(); },
  };
}

App.register({
  id: 'letal', title: 'Calculadora de letal', short: 'Letal', nav: true, tab: true, home: true, icon: App.ICONS.letal,
  desc: 'Cargá la mesa y te dice si llegás, cómo repartir los DON!! y en qué orden atacar.',
  init(el) { this.api = initLetal(el); },
  show(param) { this.api.show(param); },
  hide() { this.api.hide(); },
});
