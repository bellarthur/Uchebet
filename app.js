(function () {
    const $ = s => document.querySelector(s);
    const $$ = s => Array.from(document.querySelectorAll(s));

    const STORAGE_PREFIX = 'uchebets_';
    const sget = (k, d) => { try { return JSON.parse(localStorage.getItem(STORAGE_PREFIX + k)) ?? d } catch { return d } };
    const sset = (k, v) => localStorage.setItem(STORAGE_PREFIX + k, JSON.stringify(v));

    // --- Demo data ---
    const SPORTS = ["Soccer", "Basketball", "Tennis", "Cricket"];
    const seedEvents = () => ([
        ev('Soccer', 'Aug 30, 18:00', 'Accra United', 'Tema City', 1.95, 3.60, 3.40),
        ev('Soccer', 'Aug 31, 16:30', 'Kumasi Royals', 'Cape Coast FC', 1.75, 3.90, 4.20),
        ev('Basketball', 'Aug 29, 20:00', 'Lions', 'Falcons', 1.65, 2.25),
        ev('Basketball', 'Aug 30, 21:00', 'Rockets', 'Wolves', 1.88, 1.92),
        ev('Tennis', 'Sep 1, 13:00', 'A. Boateng', 'D. Mensah', 1.70, 2.10),
        ev('Cricket', 'Sep 2, 10:00', 'Lagos Thunder', 'Abuja Kings', 1.85, 2.05)
    ]);
    function ev(sport, start, teamA, teamB, oddA, oddB, draw) {
        return { id: crypto.randomUUID(), sport, start: new Date(start).toISOString(), teamA, teamB, odds: { A: oddA, B: oddB, D: draw || null }, status: 'open' }
    }

    // --- State ---
    let state = sget('state', null) || {
        balance: 500,
        tx: [],
        events: sget('events', null) || seedEvents(),
        bets: [],
        selectedSport: 'All',
        betslip: [], // {eventId, pick:'A'|'B'|'D', price}
        parlayMode: false,
    };

    // --- Elements ---
    const sportsList = $('#sportsList');
    const eventsContainer = $('#eventsContainer');
    const eventsTitle = $('#eventsTitle');
    const betslipItems = $('#betslipItems');
    const combinedOdds = $('#combinedOdds');
    const potentialWin = $('#potentialWin');
    const stakeInput = $('#stakeInput');
    const parlayToggle = $('#parlayToggle');
    const betModeLabel = $('#betModeLabel');

    function init() {
        renderSports();
        renderEvents();
        renderBetslip();
        bindUI();
        updateBalanceUI();
        ensureAgeGate();
    }

    function bindUI() {
        $('#clearSlipBtn').addEventListener('click', () => { state.betslip = []; save(); renderBetslip(); });
        $('#placeBetBtn').addEventListener('click', placeBet);
        parlayToggle.checked = state.parlayMode; updateBetMode();
        parlayToggle.addEventListener('change', () => { state.parlayMode = parlayToggle.checked; save(); updateBetMode(); renderBetslip(); });
        $('#walletBtn').addEventListener('click', () => $('#walletModal').showModal());
        $('#betsBtn').addEventListener('click', () => { renderBets(); $('#betsModal').showModal(); });
        $('#adminBtn').addEventListener('click', () => { renderAdmin(); $('#adminModal').showModal(); });
        $('#helpBtn').addEventListener('click', () => $('#helpModal').showModal());

        $('#faucetBtn').addEventListener('click', () => { credit(100, 'Demo top‑up'); });
        $('#resetWalletBtn').addEventListener('click', () => { state.balance = 0; logTx('Reset balance'); save(); updateBalanceUI(); });

        $('#createEventBtn').addEventListener('click', createEventFromForm);
        $('#settleRandomBtn').addEventListener('click', settleRandom);
        $('#wipeDataBtn').addEventListener('click', () => { if (confirm('Wipe all demo data?')) { localStorage.clear(); location.reload(); } });

        $('#searchInput').addEventListener('input', renderEvents);

        $$('.modal .close').forEach(b => b.addEventListener('click', e => e.target.closest('dialog').close()));

        $$('.stake-presets .chip').forEach(chip => chip.addEventListener('click', () => {
            const v = Number(chip.dataset.val || 0); stakeInput.value = Math.min(500, Number(stakeInput.value || 0) + v); updatePayouts();
        }));

        stakeInput.addEventListener('input', updatePayouts);
    }

    function ensureAgeGate() {
        if (!sget('age_ok', false)) {
            const dlg = $('#ageModal');
            dlg.showModal();
            $('#ageYes').addEventListener('click', () => { sset('age_ok', true); dlg.close(); });
        }
    }

    function save() { sset('state', state); sset('events', state.events); }

    // --- Rendering ---
    function renderSports() {
        sportsList.innerHTML = '';
        const all = document.createElement('li');
        all.className = state.selectedSport === 'All' ? 'active' : '';
        all.innerHTML = `<span>All Sports</span><span class="count">${state.events.filter(e => e.status === 'open').length}</span>`;
        all.addEventListener('click', () => { state.selectedSport = 'All'; renderSports(); renderEvents(); save(); });
        sportsList.appendChild(all);

        SPORTS.forEach(sp => {
            const li = document.createElement('li');
            li.className = state.selectedSport === sp ? 'active' : '';
            const count = state.events.filter(e => e.sport === sp && e.status === 'open').length;
            li.innerHTML = `<span>${sp}</span><span class="count">${count}</span>`;
            li.addEventListener('click', () => { state.selectedSport = sp; renderSports(); renderEvents(); save(); });
            sportsList.appendChild(li);
        });
    }

    function renderEvents() {
        const q = $('#searchInput').value.trim().toLowerCase();
        const filtered = state.events
            .filter(e => state.selectedSport === 'All' || e.sport === state.selectedSport)
            .filter(e => e.status === 'open')
            .filter(e => `${e.teamA} ${e.teamB}`.toLowerCase().includes(q))
            .sort((a, b) => new Date(a.start) - new Date(b.start));

        eventsTitle.textContent = state.selectedSport === 'All' ? 'Events' : `${state.selectedSport} Events`;

        eventsContainer.innerHTML = '';
        if (!filtered.length) {
            eventsContainer.innerHTML = `<div class="muted">No events found.</div>`; return;
        }

        filtered.forEach(e => {
            const row = document.createElement('div');
            row.className = 'event';
            const time = new Date(e.start).toLocaleString();
            const drawBtn = e.odds.D ? `<button class="btn odd" data-pick="D" data-id="${e.id}"><span>Draw</span><strong>${fmtOdd(e.odds.D)}</strong></button>` : '';
            row.innerHTML = `
        <div class="teams">
          <strong>${e.teamA} vs ${e.teamB}</strong>
          <span class="meta">${e.sport} • ${time}</span>
        </div>
        <div class="odds">
          <button class="btn odd" data-pick="A" data-id="${e.id}"><span>${e.teamA}</span><strong>${fmtOdd(e.odds.A)}</strong></button>
          <button class="btn odd" data-pick="B" data-id="${e.id}"><span>${e.teamB}</span><strong>${fmtOdd(e.odds.B)}</strong></button>
          ${drawBtn}
        </div>
        <div></div>
        <div></div>
      `;
            row.querySelectorAll('.odd').forEach(b => b.addEventListener('click', () => addToSlip(e.id, b.dataset.pick)));
            eventsContainer.appendChild(row);
        });
    }

    function renderBetslip() {
        betslipItems.innerHTML = '';
        if (!state.betslip.length) {
            betslipItems.classList.add('empty');
            betslipItems.textContent = 'No selections yet.';
            combinedOdds.textContent = '—';
            potentialWin.textContent = '—';
            return;
        }
        betslipItems.classList.remove('empty');

        state.betslip.forEach(sel => {
            const e = state.events.find(x => x.id === sel.eventId);
            if (!e) return;
            const wrap = document.createElement('div');
            wrap.className = 'selection';
            const pickName = sel.pick === 'A' ? e.teamA : sel.pick === 'B' ? e.teamB : 'Draw';
            wrap.innerHTML = `
        <div class="info">
          <strong>${pickName} @ ${fmtOdd(sel.price)}</strong>
          <span class="tag">${e.teamA} vs ${e.teamB} • ${e.sport}</span>
        </div>
        <button class="btn small remove">Remove</button>
      `;
            wrap.querySelector('.remove').addEventListener('click', () => { state.betslip = state.betslip.filter(x => x !== sel); save(); renderBetslip(); });
            betslipItems.appendChild(wrap);
        });

        updatePayouts();
    }

    function updateBetMode() {
        betModeLabel.textContent = state.parlayMode ? 'Parlay' : 'Single';
    }

    function updatePayouts() {
        if (!state.betslip.length) { combinedOdds.textContent = '—'; potentialWin.textContent = '—'; return; }
        const odds = state.parlayMode ? state.betslip.reduce((acc, s) => acc * s.price, 1) : state.betslip[0].price;
        const stake = clamp(Number(stakeInput.value || 0), 1, 500);
        combinedOdds.textContent = fmtOdd(odds);
        potentialWin.textContent = `$${(stake * odds).toFixed(2)}`;
    }

    function addToSlip(eventId, pick) {
        const e = state.events.find(x => x.id === eventId);
        if (!e || e.status !== 'open') return;
        const price = pick === 'A' ? e.odds.A : pick === 'B' ? e.odds.B : e.odds.D;
        if (!state.parlayMode) { state.betslip = []; }
        if (state.parlayMode && state.betslip.some(s => s.eventId === eventId)) return alert('Event already in parlay.');
        state.betslip.push({ eventId, pick, price });
        save(); renderBetslip();
    }

    function placeBet() {
        const stake = clamp(Number(stakeInput.value || 0), 1, 500);
        if (!state.betslip.length) return alert('Add at least one selection.');
        if (state.balance < stake) return alert('Insufficient balance. Use Wallet to top up demo credits.');

        const bet = {
            id: crypto.randomUUID(),
            placedAt: new Date().toISOString(),
            type: state.parlayMode ? 'Parlay' : 'Single',
            stake,
            legs: state.betslip.map(sel => ({ ...sel })),
            combinedOdds: state.parlayMode ? state.betslip.reduce((a, s) => a * s.price, 1) : state.betslip[0].price,
            status: 'open',
        };
        state.bets.push(bet);
        state.betslip = [];
        debit(stake, `Bet ${bet.type}`);
        save();
        renderBetslip();
        alert('Bet placed! Check My Bets.');
    }

    function renderBets() {
        const list = $('#betsList');
        list.innerHTML = '';
        if (!state.bets.length) { list.innerHTML = '<li class="muted">No bets yet.</li>'; return; }

        state.bets.slice().reverse().forEach(b => {
            const li = document.createElement('li');
            li.className = 'bet';
            const winReturn = (b.stake * b.combinedOdds).toFixed(2);
            const legsText = b.legs.map(l => legText(l)).join(' • ');
            li.innerHTML = `
        <div class="row"><strong>${b.type}</strong><span>${new Date(b.placedAt).toLocaleString()}</span></div>
        <div class="legs">${legsText}</div>
        <div class="row"><span>Stake: $${b.stake.toFixed(2)} | Odds: ${fmtOdd(b.combinedOdds)}</span><strong>Status: ${statusBadge(b.status)}</strong></div>
        ${b.status === 'won' ? `<div class="row"><strong>Return: $${winReturn}</strong></div>` : ''}
      `;
            list.appendChild(li);
        });
    }

    function legText(l) {
        const e = state.events.find(x => x.id === l.eventId);
        const pickName = l.pick === 'A' ? e?.teamA : l.pick === 'B' ? e?.teamB : 'Draw';
        return `${e?.teamA} vs ${e?.teamB} → ${pickName} @ ${fmtOdd(l.price)}`;
    }

    function statusBadge(s) {
        if (s === 'won') return `<span style="color:var(--ok)">WON</span>`;
        if (s === 'lost') return `<span style="color:var(--danger)">LOST</span>`;
        if (s === 'void') return `<span style="color:var(--muted)">VOID</span>`;
        return `<span style="color:var(--accent)">OPEN</span>`;
    }

    // --- Wallet ---
    function updateBalanceUI() {
        $('#balanceValue').textContent = `$${state.balance.toFixed(2)}`;
        const txList = $('#txList');
        txList.innerHTML = '';
        state.tx.slice().reverse().forEach(t => {
            const li = document.createElement('li');
            li.className = 'tx';
            li.innerHTML = `<span>${t.note}</span><span>${t.sign}$${Math.abs(t.amount).toFixed(2)}</span>`;
            txList.appendChild(li);
        });
    }
    function logTx(note, amount = 0) {
        state.tx.push({ id: crypto.randomUUID(), at: new Date().toISOString(), amount, sign: amount >= 0 ? '+' : '−', note });
        save(); updateBalanceUI();
    }
    function credit(amount, note) { state.balance += amount; logTx(note ?? 'Credit', amount); }
    function debit(amount, note) { state.balance -= amount; logTx(note ?? 'Debit', -amount); }

    // --- Admin ---
    function renderAdmin() {
        const sportSel = $('#adminSport');
        sportSel.innerHTML = SPORTS.map(s => `<option>${s}</option>`).join('');
        const wrap = $('#adminEvents');
        wrap.innerHTML = '';
        state.events.slice().reverse().forEach(e => {
            const div = document.createElement('div');
            div.className = 'admin-card';
            div.innerHTML = `
        <div>
          <strong>${e.sport}</strong> — ${e.teamA} vs ${e.teamB}
          <div class="muted">${new Date(e.start).toLocaleString()} • ${e.status.toUpperCase()}</div>
        </div>
        <div class="mini">
          <input type="number" step="0.01" value="${e.odds.A}" data-id="${e.id}" data-field="A"/>
          <input type="number" step="0.01" value="${e.odds.B}" data-id="${e.id}" data-field="B"/>
          ${e.odds.D ? `<input type="number" step="0.01" value="${e.odds.D}" data-id="${e.id}" data-field="D"/>` : ''}
          <button class="btn small" data-action="save" data-id="${e.id}">Save</button>
          <button class="btn small btn-ghost" data-action="toggle" data-id="${e.id}">${e.status === 'open' ? 'Close' : 'Open'}</button>
          <button class="btn small btn-ghost" data-action="settleA" data-id="${e.id}">A wins</button>
          <button class="btn small btn-ghost" data-action="settleB" data-id="${e.id}">B wins</button>
          ${e.odds.D ? `<button class="btn small btn-ghost" data-action="settleD" data-id="${e.id}">Draw</button>` : ''}
        </div>
      `;
            wrap.appendChild(div);
        });

        wrap.querySelectorAll('input[type="number"]').forEach(inp => {
            inp.addEventListener('change', () => {
                const e = state.events.find(x => x.id === inp.dataset.id);
                const f = inp.dataset.field; e.odds[f] = clamp(parseFloat(inp.value) || 1.01, 1.01, 100);
                save(); renderEvents(); renderBetslip();
            });
        });

        wrap.querySelectorAll('button').forEach(btn => {
            btn.addEventListener('click', () => {
                const e = state.events.find(x => x.id === btn.dataset.id);
                const act = btn.dataset.action;
                if (act === 'save') { save(); renderEvents(); alert('Saved'); }
                if (act === 'toggle') { e.status = e.status === 'open' ? 'closed' : 'open'; save(); renderEvents(); renderAdmin(); }
                if (act === 'settleA') settleEvent(e, 'A');
                if (act === 'settleB') settleEvent(e, 'B');
                if (act === 'settleD') settleEvent(e, 'D');
            });
        });
    }

    function createEventFromForm() {
        const sport = $('#adminSport').value;
        const start = $('#adminStart').value;
        const A = $('#adminTeamA').value.trim();
        const B = $('#adminTeamB').value.trim();
        const oA = clamp(parseFloat($('#adminOddsA').value) || 1.01, 1.01, 100);
        const oB = clamp(parseFloat($('#adminOddsB').value) || 1.01, 1.01, 100);
        if (!sport || !start || !A || !B) return alert('Fill all fields.');
        state.events.push({ id: crypto.randomUUID(), sport, start: new Date(start).toISOString(), teamA: A, teamB: B, odds: { A: oA, B: oB, D: null }, status: 'open' });
        save(); renderEvents(); renderAdmin();
        alert('Event created');
    }

    function settleRandom() {
        const openBets = state.bets.filter(b => b.status === 'open');
        if (!openBets.length) return alert('No open bets.');
        openBets.forEach(b => {
            const won = Math.random() < 0.5; // demo logic
            b.status = won ? 'won' : 'lost';
            if (won) { credit(b.stake * b.combinedOdds, `Winnings (${b.type})`); }
        });
        save(); updateBalanceUI(); renderBets(); alert('Random settlement complete.');
    }

    function settleEvent(event, outcome) {
        event.status = 'closed'; save(); renderEvents();
        state.bets.filter(b => b.status === 'open').forEach(b => {
            let allKnown = true, allWin = true, anyLost = false;
            b.legs.forEach(l => {
                const evMatch = l.eventId === event.id;
                if (evMatch) {
                    if (l.pick === outcome) l.result = 'won'; else l.result = 'lost';
                }
                if (!l.result) allKnown = false;
                if (l.result === 'lost') { anyLost = true; allWin = false; }
                if (l.result === 'won' && allWin) { /* keep */ }
            });
            if (anyLost) { b.status = 'lost'; }
            else if (allKnown && allWin) { b.status = 'won'; credit(b.stake * b.combinedOdds, `Winnings (${b.type})`); }
        });
        save(); updateBalanceUI(); renderBets(); renderAdmin();
    }

    // --- Utils ---
    function fmtOdd(n) { return Number(n).toFixed(2) }
    function clamp(n, min, max) { return Math.max(min, Math.min(max, n)) }

    // Kickoff
    init();
})();