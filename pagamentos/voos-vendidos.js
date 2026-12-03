(() => {
  const $ = id => document.getElementById(id);
  const money = n => dinheiro.format(n);
  const date = iso => iso.split('-').reverse().join('/');
  const login = $('flightLogin'), area = $('privateFlights');
  let token = '';
  try { token = sessionStorage.getItem('sessaoVoos') || ''; } catch {}
  function setToken(value) {
    token = value;
    try {
      if (value) sessionStorage.setItem('sessaoVoos',value);
      else sessionStorage.removeItem('sessaoVoos');
    } catch {}
    login.hidden = Boolean(value);
    area.hidden = !value;
    if (!value) list.replaceChildren();
  }
  async function call(path, options = {}) {
    const headers = new Headers(options.headers);
    if (token) headers.set('Authorization', 'Bearer ' + token);
    const response = await fetch('https://voafacil-gestao.onrender.com/api/' + path,
      {...options, headers, credentials:'omit', cache:'no-store'});
    if (!response.ok) {
      if (response.status === 401) setToken('');
      const error = await response.json().catch(() => ({}));
      throw Error(error.error || 'Não foi possível concluir. Tente novamente.');
    }
    return response;
  }
  async function api(path, method='GET', data) {
    const options = data ? {method, headers:{'Content-Type':'application/json'},body:JSON.stringify(data)} : {method};
    return (await call(path,options)).json();
  }
  const form = $('soldForm'), notice = $('soldMessage'), list = $('buyerList');
  const manual = $('manualFlight'), choose = $('chooseTicket'), ticket = $('soldTicket');
  let requestId = 0;
  function startDraft() {
    form.reset();
    form.classList.remove('hide');
    notice.textContent = '';
    form.elements.buyer.focus();
  }
  function showGroups(rows) {
    const groups = new Map();
    for (const row of rows) {
      if (!groups.has(row.group)) groups.set(row.group, []);
      groups.get(row.group).push(row);
    }
    list.replaceChildren();
    for (const [key, entries] of groups) {
      const card = document.createElement('article');
      const name = document.createElement('h2');
      name.textContent = entries[0].buyer;
      const flights = document.createElement('ul');
      let cents = 0;
      for (const row of entries) {
        const item = document.createElement('li');
        item.textContent = date(row.date) + ' · Localizador ' + row.locator + '\n' + row.passengers + '\n' + money(row.sold);
        flights.append(item);
        cents += Math.round(Number(row.sold) * 100);
      }
      const total = document.createElement('p');
      total.textContent = 'Total das compras: ' + money(cents / 100);
      const pdf = document.createElement('button');
      pdf.type = 'button';
      pdf.onclick = async () => {
        pdf.disabled = true;
        try {
          const response = await call('sold-flights/summary.pdf?' + new URLSearchParams({buyer:key}));
          const url = URL.createObjectURL(await response.blob());
          const link = document.createElement('a');
          link.href = url;
          link.download = 'Resumo VoaFácil - ' + entries[0].buyer + '.pdf';
          document.body.append(link); link.click(); link.remove();
          setTimeout(() => URL.revokeObjectURL(url),60000);
        } catch (e) { notice.textContent = e.message; }
        finally { pdf.disabled = false; }
      };
      pdf.textContent = 'Exportar resumo em PDF';
      card.append(name, flights, total, pdf);
      list.append(card);
    }
    if (!rows.length) list.textContent = 'Nenhum voo vendido.';
  }
  async function refresh() {
    const id = ++requestId;
    list.textContent = 'Carregando vendas…';
    try {
      const rows = await api('sold-flights');
      if (id === requestId) showGroups(rows);
    } catch (e) { if (id === requestId) list.textContent = e.message; }
  }
  function openTab() {
    if (location.hash !== '#voos-vendidos') return;
    setToken(token);
    if (token) refresh();
  }
  login.onsubmit = async event => {
    event.preventDefault();
    const button = login.querySelector('button');
    button.disabled = true;
    notice.textContent = 'Entrando…';
    try {
      const result = await api('panel-login','POST',Object.fromEntries(new FormData(login)));
      setToken(result.token); login.reset(); notice.textContent = ''; await refresh();
    } catch (e) { notice.textContent = e.message; }
    finally { button.disabled = false; }
  };
  window.addEventListener('hashchange',openTab);
  openTab();
  manual.onclick = startDraft;
  choose.onclick = () => { ticket.value = ''; ticket.click(); };
  $('cancelFlight').onclick = () => { form.classList.add('hide'); notice.textContent = ''; };
  ticket.onchange = async () => {
    if (!ticket.files.length) return;
    startDraft();
    const payload = new FormData();
    payload.append('file', ticket.files[0]);
    notice.textContent = 'Lendo PDF…';
    for (const el of [manual, choose, ...form.elements]) el.disabled = true;
    try {
      const res = await call('import-ticket', {method:'POST', body:payload});
      const data = await res.json();
      if (!res.ok) throw Error(data.error || 'Falha na leitura do PDF.');
      const draft = data.draft || {};
      for (const field of ['buyer','passengers','date','sold','locator']) {
        form.elements[field].value = draft[field] || '';
      }
      form.elements.sold.value = form.elements.sold.value.replace('.', ',');
      form.elements.passengers.value ||= data.passenger || '';
      form.elements.locator.value ||= data.locator || '';
      notice.textContent = 'Confira os dados e complete os campos em branco antes de salvar.';
    } catch (e) { notice.textContent = e.message + ' Preencha os dados manualmente.'; }
    finally { for (const el of [manual, choose, ...form.elements]) el.disabled = false; }
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector('[type=submit]');
    if (button.disabled) return;
    const entry = Object.fromEntries(new FormData(form));
    const value = entry.sold.trim();
    if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(value)) {
      notice.textContent = 'Informe um valor como 1.250,50.'; return;
    }
    entry.sold = value.replace(/\./g, '').replace(',', '.');
    button.disabled = true;
    try {
      await api('sold-flights', 'POST', entry);
      form.classList.add('hide');
      notice.textContent = 'Venda salva.';
      await refresh();
    } catch (e) { notice.textContent = e.message; }
    finally { button.disabled = false; }
  };
})();
