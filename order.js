// Lokální prototyp. Nevolá server, dopravce, poštu ani platební bránu.
(() => {
  'use strict';
  const KEY = 'roman-preview-v1';
  const SHIPPING = 13900; // Všechny uložené částky jsou v haléřích.
  const example = {
    name: 'Jana Ukázková', email: 'jana@example.com',
    street: 'Ukázková 12', city: 'Praha', zip: '110 00'
  };
  const states = {
    pending: 'Čeká na potvrzení', accepted: 'Čeká na zásilku', received: 'Převzato',
    proposal: 'K odsouhlasení', discuss: 'K domluvě', approved: 'Cena schválena', grinding: 'Broušení',
    ready: 'K zaplacení', paid: 'Zaplaceno', sent: 'Odesláno', declined: 'Nepřijato'
  };
  const local = new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 2 });
  const money = n => local.format(n / 100) + ' Kč';
  const date = n => new Date(n).toLocaleString('cs-CZ', { dateStyle: 'medium', timeStyle: 'short' });
  const escape = s => String(s ?? '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
  function costs(items) {
    const qty = items.reduce((sum, i) => sum + i.qty, 0);
    const raw = items.reduce((sum, i) => sum + Math.round(10 * i.cm) * 50 * i.qty, 0);
    const discount = qty >= 6 ? Math.round(raw / 10) : 0;
    return { qty, raw, discount, service: raw - discount };
  }
  const service = o => o.adjusted ?? costs(o.items).service;
  const due = o => service(o) + SHIPPING;
  const full = o => due(o) + (o.gift || 0);
  const summary = o => o.items.map(i => `${i.qty} × ${local.format(i.cm)} cm`).join(' / ');
  const contact = o => `<strong>${escape(o.name)}</strong><br>${escape(o.email)}<br>${escape(o.street)}, ${escape(o.zip)} ${escape(o.city)}`;
  const start = () => ({ items: [{ cm: 18, qty: 2 }] });
  let draft = start();
  function makeOrder(fields, id, state='pending') {
    return { ...fields, id, state, log: [{ state, at: Date.now() }] };
  }
  function seed() {
    return { paused: false, orders: [makeOrder({ ...example, ...start(), sample:true }, 'R-1001', 'ready')] };
  }
  let volatile = false;
  function load() {
    try {
      const cached = JSON.parse(sessionStorage.getItem(KEY));
      if (cached && Array.isArray(cached.orders)) return cached;
    } catch { volatile = true; }
    return seed();
  }
  let db = load();
  const announce = () => document.dispatchEvent(new CustomEvent('roman:capacity', { detail:{ paused:db.paused } }));
  window.romanPaused = () => db.paused;
  function persist() {
    try { sessionStorage.setItem(KEY, JSON.stringify(db)); volatile = false; }
    catch { volatile = true; }
    announce();
  }
  const find = id => db.orders.find(o => o.id === id);
  function nextId() {
    return 'R-' + (1001 + db.orders.length);
  }
  function move(o, state) {
    o.state = state;
    o.log.push({ state, at: Date.now(), fee: service(o), proposal: o.proposal, note: o.note });
    persist();
  }

  const dlg = document.createElement('dialog');
  dlg.className = 'ro-dialog';
  dlg.setAttribute('aria-labelledby', 'ro-title');
  document.body.appendChild(dlg);
  const select = selector => dlg.querySelector(selector);
  const phone = matchMedia('(max-width: 600px), (max-width: 1000px) and (max-height: 520px)');
  const coarsePointer = matchMedia('(pointer:coarse)');
  const viewport = window.visualViewport;
  // The amount shown next to the mobile action is the same element as in the
  // desktop bill, so neither the price nor the screen reader announcement doubles.
  function showTotal() {
    const sticky = select('.ro-summary');
    if (!sticky) return;
    const total = select('.ro-bill .ro-total');
    if (total) sticky.replaceChildren(total);
    else sticky.replaceChildren();
  }
  // Keep the content scrollable between the title bar and the next step on phones.
  // The submitter remains connected to its original form via the form attribute.
  function layoutStep() {
    if (!dlg.open) return;
    const body = select('.ro-inner');
    const form = select('form');
    const footer = select('.ro-actions');
    if (['knives','address','review','pay'].includes(screen) && footer) {
      if (phone.matches) {
        if (form) {
          form.id = 'ro-step';
          footer.querySelector('[type=submit]').setAttribute('form', form.id);
        }
        dlg.append(footer);
        if (!select('.ro-summary') && screen !== 'address') {
          const sum = document.createElement('div');
          sum.className = 'ro-summary';
          sum.setAttribute('aria-live','polite');
          footer.prepend(sum);
          showTotal();
        }
      } else if (footer.parentNode === dlg) {
        const sum = select('.ro-summary');
        if (sum) {
          const total = sum.querySelector('.ro-total');
          if (total) select('.ro-bill').append(total);
          sum.remove();
        }
        if (form) form.append(footer);
        else body.insertBefore(footer,select('.ro-demo'));
      }
    }
    updateViewport();
  }
  function updateViewport() {
    if (!dlg.open || !viewport) return;
    // At pinch zoom, leave normal browser panning and magnification intact.
    if (viewport.scale !== 1 || (!phone.matches && !coarsePointer.matches)) {
      dlg.style.removeProperty('--ro-top');
      dlg.style.removeProperty('--ro-height');
      dlg.classList.remove('ro-short','ro-tiny');
      return;
    }
    // Let dvh follow rotation and browser toolbars. Only override it when
    // the keyboard covers part of the layout viewport (e.g. on iOS).
    if (viewport.height < window.innerHeight - 1) {
      dlg.style.setProperty('--ro-top', viewport.offsetTop+'px');
      dlg.style.setProperty('--ro-height', viewport.height+'px');
    } else {
      dlg.style.removeProperty('--ro-top');
      dlg.style.removeProperty('--ro-height');
    }
    dlg.classList.toggle('ro-short', viewport.height < 500);
    dlg.classList.toggle('ro-tiny', viewport.height < 260);
    const input = document.activeElement;
    if (input?.matches('.ro-dialog input:not([type=radio]),.ro-dialog select')) {
      requestAnimationFrame(() => {
        if (input === document.activeElement) input.scrollIntoView({block:'nearest',behavior:'instant'});
      });
    }
  }
  phone.addEventListener('change', layoutStep);
  let viewportFrame;
  function scheduleViewport() {
    if (!dlg.open || viewportFrame) return;
    viewportFrame = requestAnimationFrame(() => { viewportFrame = null; updateViewport(); });
  }
  window.addEventListener('resize', scheduleViewport);
  viewport?.addEventListener('resize', scheduleViewport);
  viewport?.addEventListener('scroll', scheduleViewport);
  const paths = {
    close:'M5 5l14 14M19 5 5 19', forward:'M3 12h17M13 5l7 7-7 7',
    back:'M21 12H4M11 5l-7 7 7 7', plus:'M4 12h16M12 4v16', minus:'M4 12h16',
    ok:'M4 12l5 5L20 6', pause:'M7 5v14M17 5v14',
    csv:'M12 3v12M7 10l5 5 5-5M4 15v5h16v-5', copy:'M8 8h12v13H8zM15 5V3H4v13h1'
  };
  const icon = key => key ? `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[key]}"/></svg>` : '';
  const btn = (act, label, style='sub', glyph='', attrs='', group='ro') =>
    `<button class="ro-${style}" type="button" data-${group}="${act}" ${attrs}>${['back','plus'].includes(glyph) ? icon(glyph)+label : label+icon(glyph)}</button>`;
  const submit = (label, glyph='forward') => `<button type="submit" class="ro-main">${label}${icon(glyph)}</button>`;
  const actions = html => `<div class="ro-actions">${html}</div>`;
  const note = html => `<p class="ro-note">${html}</p>`;
  const line = (label, value, cls='') => `<div class="ro-line ${cls}"><span>${label}</span><strong>${value}</strong></div>`;
  function bill(o, label='Celkem', gift=null) {
    const fee = costs(o.items);
    return `<div class="ro-bill">
      ${o.adjusted != null ? line('Schválená cena broušení',money(service(o))) :
        line('Broušení',money(fee.raw)) + (fee.discount ? line('Sleva 10 %','−'+money(fee.discount),'ro-accent') : '')}
      ${line('Doprava zpět (odhad)',money(SHIPPING))}
      ${gift != null ? line('Podpora rodiny',money(gift)) : ''}
      ${line(label,money(due(o) + (gift || 0)),'ro-total')}
    </div>`;
  }
  let screen, current, admin, query='', filter='', opener;
  function view(key, caption, heading, content, wide=false) {
    screen = key;
    dlg.dataset.screen = key;
    dlg.classList.toggle('ro-wide', wide);
    dlg.innerHTML = `
      <div class="ro-head"><span class="ro-tag">${caption}</span>${btn('close','','icon','close','aria-label="Zavřít"')}</div>
      <div class="ro-inner">
        <h2 tabindex="-1" id="ro-title">${heading}</h2>
        ${volatile ? '<p class="ro-warn" role="alert">Úložiště není dostupné. Změny vydrží jen do obnovení stránky.</p>' : ''}
        ${content}
        <p class="ro-demo">Ukázka · Použijte fiktivní údaje. Vše zůstává v této kartě.</p>
      </div>`;
    if (!dlg.open) {
      opener = document.activeElement;
      dlg.showModal();
    }
    layoutStep();
    dlg.scrollTop = 0;
    select('#ro-title').focus({preventScroll:true});
  }

  // Objednávka ve třech krocích.
  function paused() {
    view('paused','Objednávky','Teď mám plno.',
      '<p>Chci se v klidu věnovat nožům, které už v dílně mám. Zkuste to prosím později. Děkuji za pochopení.</p>' +
      actions(btn('customer','Moje zakázky','main','forward') + btn('close','Zavřít','text')));
  }
  // Decimal keypads may produce either separator regardless of browser locale.
  function decimal(field) {
    const raw = field.value.trim().replace(',', '.');
    const amount = Number(raw);
    const digits = Number(field.dataset.precision);
    const valid = /^(?:\d+|\d*\.\d+)$/.test(raw) &&
      (raw.split('.')[1]?.length || 0) <= digits &&
      amount >= Number(field.dataset.min) && amount <= Number(field.dataset.max);
    const range = local.format(Number(field.dataset.min))+' až '+local.format(Number(field.dataset.max));
    const hint = digits === 1 ? 'Délku zadejte na desetiny, např. 18,5.' : 'Částku zadejte nejvýše na dvě desetinná místa.';
    field.setCustomValidity(valid || !raw ? '' : 'Povolený rozsah je '+range+'. '+hint);
    if (!raw && field.value) field.setCustomValidity('Vyplňte prosím toto pole.');
    return valid ? amount : NaN;
  }
  const quote = document.querySelector('#price-calc');
  const measure = document.querySelector('.measure button');
  let activeRow = 0;
  function rows(inline=false) {
    const prefix = inline ? 'price-' : '';
    const control = (action, i, label) => btn(action,'','icon',action==='remove'?'close':action,
      `data-i="${i}" aria-label="${label} ${i+1}"`,inline?'rate':'ro');
    return draft.items.map((item, i) => `<div class="ro-item" data-row="${i}">
      <label>Délka ostří
        <span class="ro-length"><input required type="text" inputmode="decimal" data-min="0.1" data-max="100" data-precision="1" value="${escape(String(item.cm).replace('.',','))}" name="${prefix}cm-${i}" aria-label="Délka ostří v centimetrech, řádek ${i+1}"><span>cm</span></span>
      </label>
      <div><label for="${prefix}ro-n${i}">Počet kusů</label>
        <div class="ro-count">
          ${control('minus',i,'Odebrat kus na řádku')}
          <input required type="number" inputmode="numeric" min="1" max="99" value="${escape(item.qty)}" name="${prefix}qty-${i}" id="${prefix}ro-n${i}" aria-label="Počet kusů, řádek ${i+1}">
          ${control('plus',i,'Přidat kus na řádku')}
        </div>
      </div>
      ${draft.items.length > 1 ? control('remove',i,'Odstranit řádek') : ''}
    </div>`).join('');
  }
  function measureGuide() {
    return `<details class="ro-guide"><summary>Jak změřit ostří?</summary>
      <svg viewBox="0 0 310 96" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M10 19 Q8 18 10 14 L12 10 Q13 8 17 8 L104 8 L104 23 C94 18 50 21 29 24 Q16 29 12 26Z"/>
        <circle cx="27" cy="16.5" r="2"/><circle cx="58" cy="15" r="2"/><circle cx="89" cy="15" r="2"/>
        <path d="M104 8 L166 8 Q252 8 301 29 C262 47 225 53 131 53 L127 28 Q126 23 119 23 H104"/>
        <path d="M131 53 C225 53 262 47 301 29" stroke="var(--ro-copper)" stroke-width="3.5"/>
        <g stroke="var(--ro-accent)">
          <path d="M131 62V88M301 38V88" stroke-dasharray="3 4"/>
          <path d="M131 80H301 M137 74L131 80L137 86 M295 74L301 80L295 86"/>
        </g>
      </svg>
      ${note('Změřte vzdálenost od paty ostří ke špičce. Rukojeť nepočítejte. Rozměr se dá zadat na desetinu centimetru.')}
    </details>`;
  }
  function knives() {
    if (db.paused) return paused();
    view('knives','01 / 03   Objednávka','Vaše nože',`
      <p>Kuchyňské nože brousím za <strong>5 Kč za cm</strong> ostří. Od šesti kusů získáte 10% slevu na broušení.</p>
      ${measureGuide()}
      <form data-form="knives">
        <div id="ro-rows">${rows()}</div>
        ${btn('add','Přidat jinou délku','text','plus')}
        <div id="ro-bill" aria-live="polite">${bill(draft,'Odhad ceny')}</div>
        ${note('Dopravu do dílny si hradíte sami. Platíte až po nabroušení.')}
        ${actions(submit('Doručení')+btn('customer','Moje zakázky','text'))}
      </form>`);
    recalc();
  }
  // Both entry points edit the same draft, including the discount across lengths.
  function recalc(root=dlg) {
    let valid = true;
    root.querySelectorAll('.ro-item').forEach((row, i) => {
      const item = draft.items[i];
      const cm = row.querySelector('.ro-length input'), n = row.querySelector('.ro-count input');
      const length = decimal(cm);
      item.cm = cm.value;
      item.qty = n.value;
      if (!cm.validity.valid || !n.validity.valid) valid = false;
      else { item.cm = length; item.qty = n.valueAsNumber; }
      const [minus, plus] = row.querySelectorAll('.ro-count button');
      minus.disabled = n.value <= 1;
      plus.disabled = n.value >= 99;
    });
    const hint = note('Délku zadejte v rozmezí 0,1 až 100 cm s přesností na milimetry a počet od 1 do 99 kusů.');
    if (root===quote) {
      updateMeasure();
      quote.querySelector('#price-summary').innerHTML = valid ? quoteSummary() : hint;
      return valid;
    }
    select('#ro-bill').innerHTML = valid ? bill(draft,'Odhad ceny') : hint;
    showTotal();
    return valid;
  }
  function editRow(root, action, i) {
    if (action==='plus' || action==='minus') {
      const field = root.querySelector(`[data-row="${i}"] .ro-count input`);
      if (action==='plus') field.stepUp(); else field.stepDown();
      if (root===quote) activeRow = i;
      return recalc(root);
    }
    if (action==='add') draft.items.push({cm:12,qty:1});
    else draft.items.splice(i,1);
    const inline = root===quote;
    const focus = action==='add' ? draft.items.length-1 : Math.min(i,draft.items.length-1);
    root.querySelector(inline?'#price-rows':'#ro-rows').innerHTML = rows(inline);
    if (inline) activeRow = focus;
    recalc(root);
    const field = root.querySelector(`[data-row="${focus}"] .ro-length input`);
    field.focus();
    field.select();
  }
  function quoteSummary() {
    const fee = costs(draft.items);
    return line(`Broušení · ${fee.qty} ks`,money(fee.raw)) +
      (fee.discount ? line('Sleva 10 %','−'+money(fee.discount),'price-saving') : line('Sleva od 6 kusů','10 %')) +
      line('Doprava zpět (odhad)',money(SHIPPING)) +
      line('Odhad ceny',money(due(draft)),'price-total');
  }
  function updateMeasure() {
    const cm = quote.elements['price-cm-'+activeRow];
    const label = cm.validity.valid ? local.format(decimal(cm))+' cm' : '– cm';
    measure.querySelector('span').textContent = label;
    measure.setAttribute('aria-label',`Upravit délku ostří, řádek ${activeRow+1}, ${label}`);
  }
  function syncQuote() {
    activeRow = Math.min(activeRow,draft.items.length-1);
    quote.querySelector('#price-rows').innerHTML = rows(true);
    recalc(quote);
  }
  measure.addEventListener('click', () => {
    const input = quote.elements['price-cm-'+activeRow];
    input.focus();
    input.select();
  });
  quote.addEventListener('focusin', ({target}) => {
    const row = target.closest('.ro-item');
    if (!row) return;
    activeRow = Number(row.dataset.row);
    updateMeasure();
  });
  quote.addEventListener('input', () => recalc(quote));
  quote.addEventListener('click', ({target}) => {
    const button = target.closest('[data-rate]');
    if (button) editRow(quote,button.dataset.rate,Number(button.dataset.i));
  });
  quote.addEventListener('submit', event => {
    event.preventDefault();
    if (!recalc(quote)) return quote.reportValidity();
    if (db.paused) return paused();
    current = null;
    admin = false;
    query = filter = '';
    address();
    opener = quote.querySelector('[type=submit]');
  });
  document.addEventListener('roman:capacity', () => {
    quote.querySelector('.btn span').textContent = db.paused ? 'Příjem objednávek pozastaven' : 'Pokračovat k doručení';
  });
  syncQuote();
  function address() {
    const field = (id, label, attrs='') => `<label>${label}<input required maxlength="120" name="${id}" value="${escape(draft[id])}" ${attrs}></label>`;
    view('address','02 / 03   Doručení','Kam nože vrátím?',`
      <p>Použijte prosím jen ukázková data. Objednávku nikam neodesíláme.</p>
      ${btn('sample','Vyplnit ukázkové údaje','text','plus')}
      <form data-form="address" autocomplete="off">
        <div class="ro-fields">
          ${field('name','Jméno a příjmení','autocapitalize="words"')}
          ${field('email','E-mail','type="email" inputmode="email" autocapitalize="off" spellcheck="false" placeholder="jana@example.com"')}
          ${field('street','Ulice a číslo domu','autocapitalize="words"')}
          <div class="ro-address">
            ${field('city','Obec','autocapitalize="words"')}
            ${field('zip','PSČ','inputmode="numeric" enterkeyhint="done" pattern="[0-9]{3} ?[0-9]{2}" title="Pět číslic, například 110 00"')}
          </div>
        </div>
        ${actions(submit('Zkontrolovat')+btn('knives','Zpět','text','back'))}
      </form>`);
  }
  function review() {
    view('review','03 / 03   Kontrola','Je vše správně?',`
      <p>${contact(draft)}</p>
      <h3>Kuchyňské nože</h3><p>${summary(draft)}</p>
      ${bill(draft,'Odhad ceny')}
      ${note('Než nože pošlete, počkejte prosím, až zakázku potvrdím. Případnou změnu ceny vám dám ke schválení.')}
      ${actions(btn('create','Vytvořit zkušební objednávku','main','ok')+btn('address','Zpět','text','back'))}`);
  }
  function create() {
    if (db.paused) return paused();
    const o = makeOrder(draft,nextId());
    draft = start();
    db.orders.unshift(o);
    persist();
    detail(o,false);
  }

  // Přehledy, evidence a zákaznické sledování.
  function list(isAdmin) {
    admin = isAdmin;
    current = null;
    const toggle = db.paused ? btn('pause','Obnovit příjem','main','ok') : btn('pause','Pozastavit příjem','sub','pause');
    const filters = `<div class="ro-search">
      <label>Najít zakázku<input type="search" enterkeyhint="search" autocapitalize="off" spellcheck="false" name="query" placeholder="Jméno, e-mail nebo kód" value="${escape(query)}"></label>
      <label>Stav<select name="filter"><option value="">Všechny stavy</option>
        ${Object.entries(states).map(([v,s])=>`<option value="${v}" ${filter===v ? 'selected':''}>${s}</option>`).join('')}
      </select></label>
    </div>`;
    view('list', admin ? 'Správa dílny' : 'Sledování zakázek', admin ? 'Zakázky' : 'Moje zakázky',`
      ${admin ? `<div class="ro-capacity"><strong>${db.paused ? 'Příjem pozastaven' : 'Příjem otevřen'}</strong>${toggle}</div>${filters}` :
        note('Zakázky z tohoto prohlížeče včetně cvičného příkladu. Otevřete řádek pro více informací.')}
      <div id="ro-list" aria-live="polite"></div>
      ${actions(admin ? btn('csv','Exportovat výběr do CSV','sub','csv') + btn('customer','Pohled zákazníka','text') :
        btn('knives','Nová objednávka','main','plus')+btn('admin','Správa dílny','text'))}`, true);
    refresh();
  }
  const normalize = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  function filtered() {
    return db.orders.filter(o => !admin || ((!filter || o.state===filter) &&
      normalize([o.name,o.id,o.email,o.tracking].join(' ')).includes(normalize(query.trim()))));
  }
  function refresh() {
    const orders = filtered();
    if (admin) select('[data-ro="csv"]').disabled = !orders.length;
    select('#ro-list').innerHTML = orders.length ? orders.map(o =>
      `<button type="button" data-ro="detail" data-id="${escape(o.id)}" class="ro-record">
        <span><small>${escape(o.id)}${o.sample ? ' · Příklad' : ''}</small><strong>${escape(o.name)}</strong></span>
        <span><small>${states[o.state]}</small>${money(full(o))}</span>${icon('forward')}
      </button>`).join('') : note('Nic jsme nenašli. Změňte hledaný výraz nebo filtr.');
  }
  function packing(o) {
    return `<h3>Ukázkové údaje k odeslání</h3>
      <p>Romanova dílna, Vzorová 0, 000 00 Jílové<br><strong>Na tuto fiktivní adresu nic neposílejte.</strong></p>
      <ol><li>U dopravce nejprve ověřte, že takovou zásilku přijme.</li>
      <li>U každého nože zajistěte celé ostří i špičku pevným krytem, který nemůže sklouznout.</li>
      <li>Do pevné krabice přiložte kód <strong>${escape(o.id)}</strong>. Výplní zamezte pohybu nožů a krabici pevně zalepte.</li></ol>`;
  }
  function proposal(o) {
    return `<p>${escape(o.note)}</p><div class="ro-bill">
      ${line('Dosavadní cena s dopravou',money(due(o)))}
      ${line('Návrh s dopravou',money(o.proposal + SHIPPING),'ro-total')}</div>` +
      (admin ? note('Počkejte na souhlas zákazníka.') :
        actions(btn('agree','Schvaluji novou cenu','main','ok') + btn('disagree','Nesouhlasím','sub')));
  }
  function editor(o) {
    return `<details ${o.state==='discuss' ? 'open' : ''}><summary>Upravit cenu po přeměření</summary>
      <form data-form="proposal">
        <div class="ro-fields">
          <label>Cena broušení po slevě, bez dopravy (Kč)
            <input type="text" inputmode="decimal" data-precision="2" data-min="0.01" data-max="9999999" required name="fee" value="${String(service(o)/100).replace('.',',')}"></label>
          <label>Vysvětlení pro zákazníka<input name="note" required maxlength="180" placeholder="Např. oba nože měří 20 cm."></label>
        </div>${actions(submit('Předložit ke schválení'))}
      </form></details>`;
  }
  function next(o) {
    const act = (key,label) => btn(key,label,'main','forward');
    switch (o.state) {
      case 'pending': return admin ? actions(act('accept','Potvrdit kapacitu') + btn('decline','Nepřijmout','sub')) :
        '<p>Zakázku mám zapsanou. S odesláním nožů prosím počkejte na mé potvrzení.</p>';
      case 'accepted': return admin ? actions(act('received','Zapsat převzetí zásilky')) : packing(o);
      case 'received': return admin ? editor(o) + actions(act('grind','Začít brousit')) : '<p>Nože jsou u mě v dílně. Teď je přeměřím.</p>';
      case 'approved': return admin ? actions(act('grind','Začít brousit')) : '<p>Děkuji za potvrzení nové ceny. Můžu se pustit do broušení.</p>';
      case 'proposal': return proposal(o);
      case 'discuss': return admin ? editor(o) + actions(act('original','Ponechat původní cenu')) :
        '<p>Novou cenu jste odmítli. Dokud se nedomluvíme, broušení počká.</p>';
      case 'grinding': return admin ? actions(act('finish','Dokončit broušení')) : '<p>Pracuji na vašich nožích. Jakmile budou hotové, objeví se tu možnost platby.</p>';
      case 'ready': return admin ? actions(act('pay','Přejít k platbě zákazníka')+btn('manual','Zapsat přijatou platbu')) :
        actions(act('pay','Přejít k platbě'));
      case 'paid': return admin ? `<form data-form="ship"><label>Číslo zásilky<input name="tracking" required maxlength="60" placeholder="Např. DEMO123"></label>${actions(submit('Zapsat odeslání'))}</form>` :
        '<p>Děkuji. Platba je v ukázce zaznamenaná. Připravím nože na cestu domů.</p>';
      case 'sent': return `<p>Číslo zpáteční zásilky<br><strong>${escape(o.tracking)}</strong></p>`;
      case 'declined': return '<p>Na tuto zakázku teď bohužel nemám kapacitu. Nože prosím neposílejte.</p>';
    }
  }
  function detail(o,isAdmin) {
    current = o;
    admin = isAdmin;
    const timeline = o.log.map(e => `<li>${states[e.state]} · ${date(e.at)}
      ${e.state==='proposal' ? `<br>${money(e.fee)} → ${money(e.proposal)} bez dopravy. ${escape(e.note)}` : ''}</li>`).join('');
    view('detail', `${admin ? 'Správa dílny' : 'Zakázka'}   ${escape(o.id)}${o.sample ? ' · Příklad' : ''}`,states[o.state],`
      ${admin ? `<p>${contact(o)}</p>` : ''}
      ${next(o)}
      <h3>Kuchyňské nože</h3>
      <p>${summary(o)}</p>
      ${bill(o, o.gift != null ? 'Zaplaceno' : o.state==='proposal' ? 'Dosavadní cena' : 'Celkem', o.gift)}
      ${admin ? '<details><summary>Zpráva zákazníkovi</summary><p id="ro-letter"></p>'+btn('copy','Kopírovat text','sub','copy')+'<p class="ro-note" role="status" id="ro-copy"></p></details>' :
        `<details><summary>Doručení zpět</summary><p>${contact(o)}</p></details>`}
      <details><summary>Historie zakázky</summary><ol>${timeline}</ol></details>
      ${actions(btn('list','Přehled','sub','back') + btn('role',admin ? 'Pohled zákazníka' : 'Otevřít ve správě','text'))}`);
    if (admin) select('#ro-letter').textContent = letter(o);
  }
  function letter(o) {
    const text = {
      pending:'Děkuji za objednávku. Než nože odešlete, počkejte prosím na mé potvrzení.',
      accepted:`Mám volnou kapacitu. V detailu zakázky najdete pokyny k balení a adresu. Do balíku přidejte kód ${o.id}.`,
      received:'Zásilku jsem převzal. Teď nože přeměřím.',
      approved:`Děkuji za souhlas s upravenou cenou ${money(due(o))} včetně zpáteční dopravy. Pustím se do práce.`,
      proposal:`${o.note} Navrhuji celkem ${money(o.proposal + SHIPPING)} včetně zpáteční dopravy místo původních ${money(due(o))}. V detailu zakázky mi prosím dejte vědět, zda s úpravou souhlasíte.`,
      discuss:'Rozumím, že s návrhem nesouhlasíte. S broušením počkám, než se domluvíme.',
      grinding:'Začínám brousit vaše nože. Jakmile budou hotové, ozvu se.',
      ready:`Máte nabroušeno. V detailu zakázky můžete zaplatit ${money(due(o))} včetně zpáteční dopravy. Děkuji.`,
      paid:`Děkuji za platbu ${money(full(o))}. Připravím zásilku na cestu k vám.`,
      sent:`Nože jsou na cestě zpět. Číslo zásilky je ${o.tracking}.`,
      declined:'Bohužel teď nemám volnou kapacitu. Nože mi prosím neposílejte. Děkuji za pochopení.'
    };
    return `Zakázka ${o.id}\n\nDobrý den,\n\n${text[o.state]}\n\nRoman`;
  }

  // Platba je přípustná až po dokončení broušení.
  function payment(o, manual=false) {
    if (!o) {
      return view('again','Platba','Vše je zaplaceno',note('Žádná zakázka teď nečeká na platbu. Můžete vytvořit další cvičný příklad.') +
        actions(btn('again','Vyzkoušet novou platbu','main','forward')+btn('customer','Moje zakázky','text')));
    }
    if (o.state!=='ready') return detail(o,admin);
    current = o;
    const choices = [0,50,100,200,'custom'].map(v => `<label><input type="radio" name="support" value="${v}" ${v===0 ? 'checked':''}>
      <span>${v==='custom' ? 'Vlastní' : money(v*100)}</span></label>`).join('');
    const fields = manual ?
      `<label>Přijatá částka včetně dopravy (Kč)<input type="text" name="paid" inputmode="decimal" required data-min="${due(o)/100}" data-precision="2" data-max="99999999" value="${String(due(o)/100).replace('.',',')}"></label>${note('Částka nad cenu zakázky se zapíše jako dobrovolná podpora rodiny.')}` :
      `<fieldset><legend>Dobrovolná podpora rodiny</legend>
        ${note('Pokud chcete, můžete přidat něco pro mou rodinu. I za běžnou cenu se vašim nožům věnuji se stejnou péčí.')}
        <div class="ro-choices">${choices}</div>
        <label id="ro-custom" hidden>Vlastní částka navíc (Kč)<input disabled required type="text" inputmode="decimal" data-precision="2" data-min="0" data-max="9999999" name="custom"></label>
      </fieldset>`;
    view('pay',`${escape(o.id)}   ${o.sample ? 'Cvičná platba' : 'Platba'}`,manual ? 'Zapsat platbu' : 'Máte nabroušeno.',`
      <p>Kuchyňské nože · ${summary(o)}</p>
      <form data-form="pay">
        ${fields}
        <div id="ro-bill" aria-live="polite">${bill(o,'Celkem',0)}</div>
        ${note('Platba je simulovaná. Žádné peníze se nestrhnou.')}
        ${actions(submit(manual ? 'Zapsat platbu' : 'Simulovat platbu','ok')+btn('back','Detail zakázky','text','back'))}
      </form>`);
  }
  function support() {
    const form = select('form').elements;
    if (form.paid) return Math.round(decimal(form.paid) * 100) - due(current);
    return Math.round((form.custom.disabled ? Number(form.support.value) : decimal(form.custom)) * 100);
  }
  function download() {
    const fields = ['Kód','Stav','Jméno','E-mail','Ulice','Obec','PSČ','Ostří','Broušení Kč','Zpět Kč','Návrh broušení Kč','Podpora Kč','Zaplaceno Kč','Číslo zásilky','Poslední změna'];
    const cz = v => v == null ? '' : (v/100).toFixed(2).replace('.',',');
    const data = filtered().map(o => [o.id,states[o.state],o.name,o.email,o.street,o.city,o.zip,summary(o),
      cz(service(o)),cz(SHIPPING),cz(o.proposal),cz(o.gift),o.gift == null ? '' : cz(full(o)),o.tracking,date(o.log.at(-1).at)]);
    const cell = v => {
      let s = String(v ?? '').replace(/[\r\n\t]/g,' ');
      if (/^\s*[=+@-]/.test(s)) s = "'"+s;
      return '"' + s.replace(/"/g,'""') + '"';
    };
    const csv = [fields,...data].map(row => row.map(cell).join(';')).join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\ufeff',csv], { type:'text/csv;charset=utf-8' }));
    link.download = 'roman-zakazky.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href),30000);
  }

  // Události z jednoho dialogu. Každý přechod mění pouze otevřenou zakázku.
  dlg.addEventListener('input', ({target:t}) => {
    t.setCustomValidity?.('');
    if (screen==='knives') return recalc();
    if (t.name==='fee') decimal(t);
    if (screen==='address') draft[t.name] = t.value;
    if (screen==='list') {
      if (t.name==='query') query=t.value;
      if (t.name==='filter') filter=t.value;
      refresh();
    }
    if (screen==='pay') {
      if (t.name==='support') {
        const custom = select('[name="custom"]');
        custom.disabled = select('#ro-custom').hidden = t.value!=='custom';
        if (!custom.disabled) custom.focus();
      }
      const amount = support();
      select('#ro-bill').innerHTML = Number.isFinite(amount) && amount >= 0 ?
        bill(current,'Celkem',amount) : note('Zadejte platnou částku.');
      showTotal();
    }
  });
  dlg.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.target;
    for (const field of form.querySelectorAll('input[required]:enabled')) {
      if (!field.value.trim()) {
        field.setCustomValidity('Vyplňte prosím toto pole.');
        return field.reportValidity();
      }
    }
    const values = Object.fromEntries(new FormData(form));
    for (const field of form.querySelectorAll('input[data-precision]:enabled')) {
      values[field.name] = decimal(field);
      if (!Number.isFinite(values[field.name])) return field.reportValidity();
    }
    const o = current;
    switch(form.dataset.form) {
        case 'knives': return recalc() ? address() : form.reportValidity();
      case 'address':
        for (const [k,v] of Object.entries(values)) draft[k] = v.trim();
        return review();
      case 'proposal':
        if (!admin || !['received','discuss'].includes(o.state)) return;
        if (Math.round(Number(values.fee)*100)===service(o)) {
          form.elements.fee.setCustomValidity('Zadejte odlišnou cenu, nebo ponechte původní.');
          return form.elements.fee.reportValidity();
        }
        o.proposal = Math.round(Number(values.fee)*100);
        o.note = values.note.trim();
        move(o,'proposal');
        return detail(o,true);
      case 'pay':
        if (o.state!=='ready') return;
        o.gift = support();
        move(o,'paid');
        return detail(o,admin);
      case 'ship':
        if (!admin || o.state!=='paid') return;
        o.tracking = values.tracking.trim();
        move(o,'sent');
        return detail(o,true);
    }
  });
  dlg.addEventListener('click', async event => {
    const button = event.target.closest('button[data-ro]');
    if (!button) return;
    const { ro:action, i, id } = button.dataset;
    const o = current;
    const route = s => { move(o,s); detail(o,admin); };
    switch(action) {
      case 'close': return dlg.close();
      case 'knives': return knives();
      case 'add': case 'remove': case 'plus': case 'minus':
        return editRow(dlg,action,Number(i));
      case 'sample':
        Object.assign(draft,example);
        for (const [k,v] of Object.entries(example)) {
          const field = select(`[name="${k}"]`);
          field.value = v;
          field.setCustomValidity('');
        }
        return (phone.matches ? select('[type="submit"]') : select('[name="name"]')).focus();
      case 'address': return address();
      case 'create': return create();
      case 'list': return list(admin);
      case 'admin': return list(true);
      case 'customer': return list(false);
      case 'detail': return detail(find(id),admin);
      case 'role': return detail(o,!admin);
      case 'back': return detail(o,admin);
      case 'pause':
        db.paused = !db.paused;
        persist();
        list(true);
        return select('[data-ro="pause"]').focus();
      case 'csv': return download();
      case 'accept': return route('accepted');
      case 'decline': return route('declined');
      case 'received': return route('received');
      case 'agree':
        o.adjusted = o.proposal;
        delete o.proposal;
        return route('approved');
      case 'disagree':
        delete o.proposal;
        return route('discuss');
      case 'original': return route('received');
      case 'grind': return route('grinding');
      case 'finish': return route('ready');
      case 'manual': return payment(o,true);
      case 'pay': admin=false; return payment(o);
      case 'again':
        db.orders.unshift(makeOrder({...example,...start(),sample:true},nextId(),'ready'));
        persist();
        return payment(db.orders[0]);
      case 'copy': {
        const result = select('#ro-copy');
        try {
          await navigator.clipboard.writeText(letter(o));
          result.textContent = 'Text je ve schránce.';
        } catch { result.textContent = 'Označte prosím text zprávy a zkopírujte ho ručně.'; }
      }
    }
  });
  const routes = ['objednat','sprava','platba','zakazky'];
  window.romanOpen = target => {
    if (!routes.includes(target)) return;
    query = filter = '';
    current = null;
    admin = false;
    if (target==='objednat') return knives();
    if (target==='platba') return payment(db.orders.find(o => o.state==='ready'));
    return list(target==='sprava');
  };
  document.addEventListener('click', event => {
    const link = event.target.closest('[data-open]');
    if (!link || !routes.includes(link.dataset.open) || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    window.romanOpen(link.dataset.open);
  });
  dlg.addEventListener('close', () => {
    if (dlg.open) return;
    syncQuote();
    if (routes.includes(location.hash.slice(1))) {
      try { history.replaceState(history.state,'',location.href.split('#')[0]); }
      catch { location.hash=''; }
    }
    const returnTo = opener?.getClientRects().length ? opener : document.querySelector('.top .toggle');
    returnTo?.focus({preventScroll:true});
  });
  window.addEventListener('hashchange', () => {
    const key = location.hash.slice(1);
    if (routes.includes(key)) window.romanOpen(key);
    else if (dlg.open) dlg.close();
  });
  window.addEventListener('storage', event => {
    if (event.key!==KEY && event.key!==null) return;
    db = load();
    announce();
    if (!dlg.open) return;
    if (screen==='list') list(admin);
    else if (['pay','detail'].includes(screen)) {
      const updated = find(current.id);
      if (updated) detail(updated,admin); else list(admin);
    } else if (screen==='paused' && !db.paused) knives();
    else if (['knives','address','review'].includes(screen) && db.paused) paused();
  });
  announce();
  window.romanOpen(location.hash.slice(1));
})();
