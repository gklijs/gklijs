// The part you see. The rules are in run.js, nothing in here decides anything.
import { FAST, JUMP, SLOW, STEP, STREET, TAKEDOWN, THROW, TOP, aim, createCity, goonAt, metres, newRun, replay, score, step } from './run.js';

const BAT = new Path2D('M0 -11L3.5 -18L6 -8C12 -6 20 -9 21 -19C36 -15 47 -5 50 10C43 3 36 3 31 10C26 3 17 3 13 12C9 9 3 12 0 22C-3 12 -9 9 -13 12C-17 3 -26 3 -31 10C-36 3 -43 3 -50 10C-47 -5 -36 -15 -21 -19C-20 -9 -12 -6 -6 -8L-3.5 -18L0 -11z');
const STORE = 'rooftops';
// Runs stored by an older version of the rules would replay differently, so they're dropped.
const RULES = 2;
const VIEW_H = 620;

const CSS = `
.rooftops{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:#0b0d13;color:#f4f0ea;overflow:hidden;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;user-select:none;-webkit-user-select:none}
.rooftops canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:pointer}
.rooftops .hud{position:absolute;left:20px;top:14px;pointer-events:none;font-family:"Big Shoulders Display",system-ui,sans-serif;line-height:1}
.rooftops .hud b{display:block;font-size:44px;font-weight:800;font-variant-numeric:tabular-nums}
.rooftops .hud span{font:13px/1.5 ui-monospace,Menlo,Consolas,monospace;color:#c9c3cf}
.rooftops .hud em{display:block;margin-top:4px;font-style:normal;font-size:22px;font-weight:700;color:#ffb454}.rooftops .hud em.none{color:#8a8f9e}
.rooftops .pad{position:absolute;left:12px;bottom:12px;display:none;gap:12px}
.rooftops .pad button{width:72px;height:72px;padding:0;font-size:28px;border-radius:50%;background:#14171fcc;touch-action:none}
.rooftops .pad button.on{border-color:#ffb454;color:#ffb454}
@media (pointer:coarse){.rooftops.on .pad{display:flex}.rooftops.on ol{bottom:96px}}
.rooftops .leave{position:absolute;right:16px;top:16px}
.rooftops ol{position:absolute;left:12px;bottom:12px;margin:0;padding:0;list-style:none;pointer-events:none;font:12.5px/1.6 ui-monospace,Menlo,Consolas,monospace;color:#f4f0ea;background:#0b0d13d9;border-radius:4px}
.rooftops ol:not(:empty){padding:8px 12px}
.rooftops li{opacity:.5;white-space:pre}.rooftops li:nth-last-child(2){opacity:.75}.rooftops li:last-child{opacity:1}
.rooftops li i{font-style:normal;color:#ffb454}
.rooftops .panel{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(440px,calc(100% - 32px));max-height:calc(100% - 32px);overflow:auto;box-sizing:border-box;padding:28px;background:#14171ff2;border:1px solid #3a3f4e;border-radius:6px;user-select:text;-webkit-user-select:text}
.rooftops .panel[hidden]{display:none}
.rooftops h2{margin:0 0 10px;font:800 40px/1 "Big Shoulders Display",system-ui,sans-serif}
.rooftops p{margin:0 0 14px}.rooftops .small{margin:18px 0 0;font-size:14px;color:#a9aebd}
.rooftops .result{font:700 24px/1.2 "Big Shoulders Display",system-ui,sans-serif;color:#ffb454}
.rooftops .row{display:flex;flex-wrap:wrap;gap:10px}
.rooftops button{font-family:inherit;font-size:16px;font-weight:600;line-height:1;min-height:44px;padding:0 18px;border-radius:4px;border:1px solid #59607a;background:#14171f;color:#f4f0ea;cursor:pointer}
.rooftops button:hover{border-color:#ffb454}.rooftops button.go{background:#ffb454;border-color:#ffb454;color:#14110c}
.rooftops button:focus-visible{outline:3px solid #fff;outline-offset:2px}
@media (max-height:460px){.rooftops ol{display:none}.rooftops .panel{padding:18px}.rooftops h2{font-size:30px}}
`;

/** One city per night, and a night lasts from noon to noon. */
function tonight() {
    const d = new Date(Date.now() - 12 * 3600 * 1000);
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

function load(night) {
    try {
        const kept = JSON.parse(localStorage.getItem(STORE));
        const taught = kept?.taught === true;
        const runs = kept?.night === night && kept?.rules === RULES && Array.isArray(kept.runs) ? kept.runs : [];
        return { night, rules: RULES, taught, runs: runs.filter((r) => r && Number.isFinite(r.score) && Array.isArray(r.events)) };
    } catch { /* no storage, or something else wrote to it: start the night fresh */ }
    return { night, rules: RULES, taught: false, runs: [] };
}

function save(log) {
    try { localStorage.setItem(STORE, JSON.stringify(log)); } catch { /* the run still counts, it just won't be remembered */ }
}

const best = (log) => log.runs.reduce((a, r) => (a && a.score >= r.score ? a : r), null);

export function open() {
    if (document.querySelector('.rooftops')) return;
    const night = tonight();
    const log = load(night);
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const box = document.createElement('dialog');
    box.className = 'rooftops';
    box.setAttribute('aria-labelledby', 'rooftops-title');
    box.innerHTML = `<style>${CSS}</style><canvas></canvas>
        <div class="hud"><b>0 m</b><span></span><em></em></div><ol aria-hidden="true"></ol>
        <div class="pad"><button type="button" data-key="slow" aria-label="Slower">◀</button><button type="button" data-key="fast" aria-label="Faster">▶</button></div>
        <div class="panel"></div><button type="button" class="leave">Leave</button>`;
    document.body.append(box);
    const canvas = box.querySelector('canvas');
    const g = canvas.getContext('2d');
    const panel = box.querySelector('.panel');
    const list = box.querySelector('ol');
    const meter = box.querySelector('.hud b');
    const record = box.querySelector('.hud span');
    const carry = box.querySelector('.hud em');

    let mode = 'ready';
    let city, run, events, ghost, tape;
    let input, queue, look, frame, last, spare;
    const held = { jump: false, fast: false, slow: false };
    let view = { w: 1, h: 1, scale: 1, top: 0 };

    function begin(next, replayed) {
        city = createCity(night);
        run = newRun();
        events = [];
        queue = [];
        input = 0;
        spare = 0;
        look = { x: run.x, y: run.y, camY: 0, lead: 0, shown: 0, rope: 0, cape: newCape(run), ghostCape: newCape(run) };
        tape = replayed ? { events: replayed, i: 0 } : null;
        const top = next === 'running' && best(log);
        ghost = top ? { run: newRun(), events: top.events, i: 0, input: 0 } : null;
        list.replaceChildren();
        mode = next;
        panel.hidden = next !== 'ready';
        box.classList.toggle('on', next === 'running');
        // An arrow already held when the run starts counts from the first step.
        if (next === 'running') queue.push(buttons());
        const b = best(log);
        record.textContent = replayed ? 'replaying from events' : b ? `best tonight: ${b.score} points` : 'first run tonight';
        if (next !== 'ready') canvas.focus();
    }

    function tick() {
        if (tape) {
            while (tape.i < tape.events.length && tape.events[tape.i][0] <= run.tick) input = tape.events[tape.i++][1];
        } else if (queue.length) {
            const next = queue.shift();
            if (next !== input) { input = next; events.push([run.tick, input]); }
        }
        look.x = run.x;
        look.y = run.y;
        step(run, city, input);
        if (ghost && !ghost.run.over) {
            while (ghost.i < ghost.events.length && ghost.events[ghost.i][0] <= ghost.run.tick) ghost.input = ghost.events[ghost.i++][1];
            step(ghost.run, city, ghost.input);
        }
        if (run.over) finish();
    }

    function finish() {
        mode = 'over';
        box.classList.remove('on');
        const points = score(run);
        const found = run.taken.size;
        const downed = run.downed.size;
        const before = best(log);
        let words;
        if (tape) {
            words = 'Rebuilt from the stored events, and it ended the same way. It always will.';
        } else {
            log.runs.push({ score: points, events });
            log.taught ||= metres(run) >= 100;
            save(log);
            const again = replay(createCity(night), events);
            const same = again.x === run.x && again.y === run.y && score(again) === points;
            words = `This run is ${events.length} stored event${events.length === 1 ? '' : 's'} and nothing else.`
                + (same ? ` I just rebuilt it from them, and it ended ${run.cause ? 'with the same hit' : 'in the same alley'}.` : '');
        }
        const isBest = !tape && (!before || points > before.score);
        const kept = tape ? tape.events : events;
        const title = run.cause === 'a playing card' ? 'Dealt out' : run.cause ? 'The Joker’s crew got you' : 'The alley got you';
        setTimeout(() => {
            if (mode !== 'over' || !box.open) return;
            show(`<h2 id="rooftops-title">${title}</h2>
                <p class="result">${metres(run)} m, ${found} batarang${found === 1 ? '' : 's'}${downed ? `, ${downed} henchm${downed === 1 ? 'a' : 'e'}n down` : ''}, ${points} points${isBest && before ? '. Best tonight' : ''}</p>
                <p>${words} ${tape ? '' : 'Go again and you race the ghost of your best run.'}</p>
                <div class="row"><button type="button" class="go">Again</button><button type="button" class="tape">Replay from events</button></div>
                <p class="small">Why does Batman prefer event sourcing? He never rewrites history, he only appends to it.</p>`);
            panel.querySelector('.go').onclick = () => begin('running');
            panel.querySelector('.tape').onclick = () => begin('replaying', kept);
        }, 450);
    }

    function show(html) {
        panel.innerHTML = html;
        panel.hidden = false;
        panel.querySelector('.go').focus();
    }

    /** One of the three buttons went down or up. Every change is queued, so a quick tap still counts. */
    function set(key, on) {
        if (on && key === 'jump' && mode === 'ready') { begin('running'); return; }
        if (held[key] === on) return;
        held[key] = on;
        box.querySelector(`.pad [data-key="${key}"]`)?.classList.toggle('on', on);
        if (mode === 'running') queue.push(buttons());
    }
    const buttons = () => (held.jump ? JUMP : 0) | (held.fast ? FAST : 0) | (held.slow ? SLOW : 0);
    const letGo = () => { for (const key in held) set(key, false); };
    const KEYS = { Space: 'jump', ArrowUp: 'jump', KeyW: 'jump', ArrowRight: 'fast', KeyD: 'fast', ArrowLeft: 'slow', KeyA: 'slow' };

    box.addEventListener('keydown', (e) => {
        const key = KEYS[e.code];
        if (!key) return;
        // Someone still holding the button when the run ends shouldn't start the next one.
        if (e.repeat) { e.preventDefault(); return; }
        if (e.target.closest('button') && mode !== 'running') return;
        e.preventDefault();
        set(key, true);
    });
    box.addEventListener('keyup', (e) => {
        const key = KEYS[e.code];
        if (!key) return;
        e.preventDefault();
        set(key, false);
    });
    canvas.tabIndex = -1;
    canvas.style.outline = 'none';
    canvas.addEventListener('pointerdown', (e) => {
        if (e.button) return;
        e.preventDefault();
        canvas.setPointerCapture(e.pointerId);
        set('jump', true);
    });
    canvas.addEventListener('pointerup', () => set('jump', false));
    canvas.addEventListener('pointercancel', () => set('jump', false));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    for (const pad of box.querySelectorAll('.pad button')) {
        const key = pad.dataset.key;
        pad.addEventListener('pointerdown', (e) => { e.preventDefault(); pad.setPointerCapture(e.pointerId); set(key, true); });
        pad.addEventListener('pointerup', () => set(key, false));
        pad.addEventListener('pointercancel', () => set(key, false));
        pad.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    addEventListener('blur', letGo);
    addEventListener('resize', resize);
    box.querySelector('.leave').onclick = () => box.close();
    box.addEventListener('close', () => {
        cancelAnimationFrame(frame);
        removeEventListener('blur', letGo);
        removeEventListener('resize', resize);
        document.documentElement.style.overflow = '';
        box.remove();
    });

    function resize() {
        const w = innerWidth;
        const h = innerHeight;
        const dpr = Math.min(2, devicePixelRatio || 1);
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        const scale = Math.min(h / VIEW_H, w / 640);
        view = { w: w / scale, h: h / scale, scale: scale * dpr, top: (h / scale - VIEW_H) * 0.6 };
    }

    function loop(now) {
        frame = requestAnimationFrame(loop);
        const dt = Math.min(0.1, (now - last) / 1000 || 0);
        last = now;
        if (mode === 'running' || mode === 'replaying') {
            spare += dt;
            while (spare >= STEP && !run.over) { spare -= STEP; tick(); }
        }
        const moving = mode === 'running' || mode === 'replaying';
        const mix = moving ? spare / STEP : 1;
        const at = { x: look.x + (run.x - look.x) * mix, y: look.y + (run.y - look.y) * mix, t: run.tick - 1 + mix };
        look.rope = run.perch >= 0 ? Math.min(1, look.rope + dt * 9) : 0;
        const lift = Math.min(0, at.y - 110 + view.top);
        look.camY += (lift - look.camY) * Math.min(1, dt * 6);
        // At a sprint the camera looks further ahead, so there's time to see what's coming. With
        // the Joker dealing, it also pans to keep him in sight, as far as the screen allows.
        let lead = Math.max(-0.05, Math.min(1, run.vx / TOP)) * 0.14;
        const j = dealer(run, city);
        if (j) lead = Math.max(lead, Math.min(0.3 - 70 / view.w, 0.3 - (view.w - (j.x - at.x) - 60) / view.w));
        look.lead += (lead - look.lead) * Math.min(1, dt * 2);
        blow(look.cape, at.x, at.y, run, dt, now);
        if (ghost) blow(look.ghostCape, ghost.run.x, ghost.run.y, ghost.run, dt, now);
        draw(g, { view, city, run, ghost, look, at, now, calm, moving, teach: mode === 'running' && !log.taught });

        if (moving || mode === 'over') {
            meter.textContent = `${metres(run)} m`;
            carry.textContent = `${run.carried} batarang${run.carried === 1 ? '' : 's'}`;
            carry.className = run.carried ? '' : 'none';
            for (; look.shown < run.facts.length; look.shown++) {
                const f = run.facts[look.shown];
                const li = document.createElement('li');
                const type = document.createElement('i');
                type.textContent = f.type;
                li.append(String(look.shown + 1).padStart(3, '0') + ' ', type, ' ' + f.data);
                list.append(li);
                if (list.children.length > 5) list.firstChild.remove();
            }
        }
    }

    resize();
    begin('ready');
    show(`<h2 id="rooftops-title">You found the searchlight</h2>
        <p>Press to jump. In the air, hold to grapple the nearest gargoyle, and let go on the way up to fly. → runs faster, ← slows you down.</p>
        <p>The Joker’s crew is out tonight. Jump on a henchman, or run through him flat out. A hit costs every batarang you carry, and a hit without any ends the run.</p>
        <p>Space, click or tap to jump. The arrows or A and D set the pace, and on a phone the buttons at the bottom left.</p>
        <div class="row"><button type="button" class="go">Into the night</button></div>
        <p class="small">The city is new every night. Your runs stay in your browser.</p>`);
    panel.querySelector('.go').onclick = () => begin('running');
    document.documentElement.style.overflow = 'hidden';
    box.showModal();
    panel.querySelector('.go').focus();
    last = performance.now();
    frame = requestAnimationFrame(loop);
}

/* ---------- the cape: six points on a string ---------- */

function newCape(run) {
    return Array.from({ length: 6 }, (_, i) => ({ x: run.x - 5 - i * 5, y: run.y - 24 + i, px: run.x - 5 - i * 5, py: run.y - 24 + i }));
}

function blow(cape, x, y, run, dt, now) {
    const s = Math.min(1 / 30, dt || 1 / 60);
    cape[0].x = x - 5;
    cape[0].y = y - 25;
    const flutter = Math.sin(now / 70) * 260;
    for (let i = 1; i < cape.length; i++) {
        const p = cape[i];
        const vx = (p.x - p.px) * 0.9;
        const vy = (p.y - p.py) * 0.9;
        p.px = p.x;
        p.py = p.y;
        p.x += vx - (run.vx * 1.6 + 160) * s * s;
        p.y += vy + (420 + flutter * (i / 5)) * s * s;
        const q = cape[i - 1];
        const dx = p.x - q.x;
        const dy = p.y - q.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        p.x = q.x + (dx / d) * 6.5;
        p.y = q.y + (dy / d) * 6.5;
    }
}

/* ---------- drawing ---------- */

const noise = (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };

const houses = (() => {
    const p = new Path2D();
    let x = 0;
    for (let i = 0; x < 1600; i++) {
        const w = Math.min(1600 - x, 34 + noise(i) * 30);
        const top = -(60 + noise(i + 50) * 60);
        const kind = noise(i + 99);
        p.moveTo(x, 400);
        p.lineTo(x, top);
        if (kind < 0.5) { // the stepped gables of Den Bosch
            for (let n = 0; n < 3; n++) { p.lineTo(x + (w * (n + 1)) / 7, top - n * 8); p.lineTo(x + (w * (n + 1)) / 7, top - (n + 1) * 8); }
            for (let n = 3; n > 0; n--) { p.lineTo(x + (w * (7 - n)) / 7, top - n * 8); p.lineTo(x + (w * (7 - n)) / 7, top - (n - 1) * 8); }
        } else {
            p.lineTo(x + w / 2, top - w * 0.55);
        }
        p.lineTo(x + w, top);
        p.lineTo(x + w, 400);
        x += w;
    }
    return p;
})();

let cathedral;
function sintJan() {
    if (cathedral === undefined) {
        const d = document.getElementById('sint-jan')?.getAttribute('d');
        cathedral = d ? new Path2D(d) : null;
    }
    return cathedral;
}

function draw(g, s) {
    const { view, city, run, ghost, look, at, now, calm, moving, teach } = s;
    const camX = at.x - view.w * (0.3 - look.lead);
    const offY = view.top - look.camY;
    const { w, h } = view;
    g.setTransform(view.scale, 0, 0, view.scale, 0, 0);

    const horizon = offY + 430;
    const sky = g.createLinearGradient(0, 0, 0, Math.max(200, horizon));
    sky.addColorStop(0, '#0a0d16');
    sky.addColorStop(0.45, '#1a1b2e');
    sky.addColorStop(0.8, '#5b2f2c');
    sky.addColorStop(1, '#c0622f');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);

    g.fillStyle = '#f4f0ea';
    for (let i = 0; i < 60; i++) {
        g.globalAlpha = 0.2 + noise(i + 7) * 0.5;
        g.fillRect((noise(i) * 1700 - camX * 0.01 + 1e5) % 1700, noise(i + 300) * (offY + 200), 1.4, 1.4);
    }
    g.globalAlpha = 1;

    // The signal is on, that's why we're here.
    const mx = w * 0.72;
    const my = Math.max(70, offY + 95 + look.camY * 0.6);
    const halo = g.createRadialGradient(mx, my, 20, mx, my, 150);
    halo.addColorStop(0, '#ffe2ae66');
    halo.addColorStop(1, '#ffe2ae00');
    g.fillStyle = halo;
    g.fillRect(mx - 150, my - 150, 300, 300);
    g.fillStyle = '#f7dfb4';
    g.beginPath();
    g.arc(mx, my, 46, 0, 7);
    g.fill();
    bat(g, mx, my, 0.74, '#231a26');

    g.fillStyle = '#3a2430';
    g.fillRect(0, horizon + 60, w, h);
    layer(g, camX * 0.06, w, horizon + 10, '#3a2430', 1600, houses);
    const dom = sintJan();
    if (dom) layer(g, camX * 0.09 - 260, w, horizon + 26, '#2b1f2b', 2600, dom, 1.25);
    towers(g, camX * 0.35, w, h, offY);

    g.save();
    g.translate(-camX, offY);
    const left = camX - 80;
    const right = camX + w + 80;
    const target = moving && run.perch < 0 ? aim(run, city) : -1;
    city.perches.forEach((p, i) => { if (p.x > left && p.x < right) perch(g, p, h, i === target || i === run.perch); });

    const haze = g.createLinearGradient(0, STREET - 150, 0, STREET + 40);
    haze.addColorStop(0, '#f0883e00');
    haze.addColorStop(1, '#f0883e55');
    g.fillStyle = haze;
    g.fillRect(left, STREET - 150, w + 160, h + 600);

    for (const r of city.roofs) if (r.x + r.w > left && r.x < right) roof(g, r, h);

    city.bats.forEach((b, i) => {
        if (b.x < left || b.x > right || run.taken.has(i)) return;
        bat(g, b.x, b.y + (calm ? 0 : Math.sin(now / 300 + i) * 3), 0.27, '#ffb454');
    });

    city.goons.forEach((goon, i) => {
        if (goon.x < left - 100 || goon.x > right + 100) return;
        const fell = run.downed.get(i);
        if (fell !== undefined && at.t - fell > 100) return;
        henchman(g, goonAt(goon, fell ?? at.t), goon.y, goon, fell === undefined ? -1 : at.t - fell, at.t, calm);
    });
    city.jokers.forEach((j, i) => {
        if (j.x < left - 200 || j.x > right + 100) return;
        const fled = run.fled.get(i);
        if (fled !== undefined && at.t - fled > 90) return;
        joker(g, j, fled === undefined ? -1 : at.t - fled, run.spotted.has(i) ? at.t - run.lastThrow : 999, at, calm);
    });
    for (const c of run.cards) card(g, c, at.t, calm);
    // When the screen is too narrow for both of you, this says where the cards come from.
    const j = dealer(run, city);
    if (j && j.x > right - 90) {
        g.font = '800 20px "Big Shoulders Display", system-ui, sans-serif';
        g.textAlign = 'right';
        g.fillStyle = '#6fd04f';
        g.fillText('HA ▶', right - 92, j.y - 30);
    }

    if (ghost && !ghost.run.over) {
        g.globalAlpha = 0.35;
        figure(g, ghost.run.x, ghost.run.y, ghost.run, city, look.ghostCape, 1, '#8fb7e0');
        g.globalAlpha = 1;
    }
    // Blinking after a hit, while nothing can hurt you.
    if (run.tick < run.safe && !run.over) g.globalAlpha = Math.floor(now / 90) % 2 ? 0.3 : 0.85;
    figure(g, at.x, at.y, run, city, look.cape, look.rope, null);
    g.globalAlpha = 1;
    if (teach) hint(g, run, city, target, at);
    g.restore();

    if (!calm) {
        g.strokeStyle = '#c9d6ea2e';
        g.lineWidth = 1;
        g.beginPath();
        for (let i = 0; i < 70; i++) {
            const speed = 700 + noise(i) * 300;
            const y = (noise(i + 20) * h + (now / 1000) * speed) % (h + 40) - 20;
            const x = (((noise(i + 40) * (w + 200) - camX * 0.8 - y * 0.2) % (w + 200)) + w + 200) % (w + 200) - 100;
            g.moveTo(x, y);
            g.lineTo(x - 3, y + 15);
        }
        g.stroke();
    }
}

/** Says what to do next, until someone has had one decent run. */
function hint(g, run, city, target, at) {
    let words, x, y;
    const near = run.perch < 0 && danger(run, city, at);
    if (run.perch >= 0) {
        const p = city.perches[run.perch];
        words = run.vx > 0 && at.x > p.x + run.rope * 0.4 ? 'let go!' : 'keep holding';
        x = at.x;
        y = at.y - 56;
    } else if (near) {
        ({ words, x, y } = near);
    } else if (run.roofed) {
        const r = city.roofs.find((r) => at.x < r.x + r.w && at.x > r.x - 20);
        if (!r || r.x + r.w - at.x > 240) return;
        words = 'press';
        x = r.x + r.w - 14;
        y = r.y - 64;
    } else if (target >= 0) {
        words = 'hold';
        x = city.perches[target].x - 4;
        y = city.perches[target].y - 34;
    } else {
        return;
    }
    g.font = '800 26px "Big Shoulders Display", system-ui, sans-serif';
    g.textAlign = 'center';
    g.lineWidth = 5;
    g.lineJoin = 'round';
    g.strokeStyle = '#0b0d13';
    g.strokeText(words, x, y);
    g.fillStyle = '#ffb454';
    g.fillText(words, x, y);
}

/** The Joker who is dealing cards right now, if any. */
function dealer(run, city) {
    for (let i = 0; i < city.jokers.length; i++) {
        const dx = city.jokers[i].x - run.x;
        if (dx > THROW) return null;
        if (dx > 0 && !run.fled.has(i)) return city.jokers[i];
    }
    return null;
}

/** Teaching the crew: the nearest card or henchman coming at you, and what to do about it. */
function danger(run, city, at) {
    for (const c of run.cards) {
        const dx = c.x - at.x;
        if (dx > 30 && dx < 260 && c.vx < 0) return c.high ? { words: 'stay down', x: c.x, y: c.y - 22 } : { words: 'jump!', x: c.x, y: c.y - 22 };
    }
    if (!run.roofed) return null;
    for (let i = 0; i < city.goons.length; i++) {
        const goon = city.goons[i];
        const dx = goonAt(goon, at.t) - at.x;
        if (run.downed.has(i) || Math.abs(goon.y - run.y) > 4 || dx < 20 || dx > 230) continue;
        return { words: run.vx >= TAKEDOWN ? 'go through him' : 'jump on him', x: goonAt(goon, at.t), y: goon.y - 52 };
    }
    return null;
}

function bat(g, x, y, size, color) {
    g.save();
    g.translate(x, y);
    g.scale(size, size);
    g.fillStyle = color;
    g.fill(BAT);
    g.restore();
}

function layer(g, cam, w, y, color, every, path, size = 1) {
    g.fillStyle = color;
    for (let x = -(((cam % every) + every) % every); x < w; x += every) {
        g.save();
        g.translate(x, y);
        g.scale(size, size);
        g.fill(path);
        g.restore();
    }
}

function towers(g, cam, w, h, offY) {
    const slot = 150;
    for (let i = Math.floor(cam / slot) - 1; i * slot < cam + w; i++) {
        const n = noise(i + 1000);
        const tw = 60 + noise(i + 2000) * 70;
        const x = i * slot - cam + n * 40;
        const y = offY + 190 + noise(i + 3000) * 190;
        g.fillStyle = '#1f1824';
        g.fillRect(x, y, tw, h);
        if (n > 0.6) g.fillRect(x + tw / 2 - 1.5, y - 34, 3, 34);
        g.fillStyle = '#a8612a';
        g.globalAlpha = 0.55;
        for (let k = 0; k < 9; k++) {
            const f = noise(i * 31 + k);
            if (f > 0.35) g.fillRect(x + 9 + Math.floor(f * 97 % 1 * ((tw - 18) / 13)) * 13, y + 14 + k * 21, 5, 8);
        }
        g.globalAlpha = 1;
    }
}

function perch(g, p, h, lit) {
    g.fillStyle = '#2c2230';
    g.fillRect(p.x + 16, p.y - 26, 46, h + 400);
    g.fillRect(p.x + 11, p.y - 30, 56, 7);
    g.fillRect(p.x + 11, p.y + 14, 56, 5);
    g.fillStyle = '#ffb454';
    for (let i = 0; i < 6; i++) if (noise(p.x + i) > 0.55) g.fillRect(p.x + 26 + (i % 2) * 15, p.y + 34 + i * 24, 6, 10);
    // The gargoyle, leaning out over the street.
    g.fillStyle = lit ? '#ffb454' : '#6d5a66';
    g.beginPath();
    g.moveTo(p.x + 18, p.y + 12);
    g.lineTo(p.x + 6, p.y + 7);
    g.lineTo(p.x - 5, p.y + 4);
    g.lineTo(p.x - 3, p.y);
    g.lineTo(p.x - 7, p.y - 3);
    g.lineTo(p.x - 1, p.y - 7);
    g.lineTo(p.x + 1, p.y - 13);
    g.lineTo(p.x + 5, p.y - 7);
    g.lineTo(p.x + 13, p.y - 17);
    g.lineTo(p.x + 18, p.y - 6);
    g.closePath();
    g.fill();
}

function roof(g, r, h) {
    g.fillStyle = '#0b0d13';
    g.fillRect(r.x, r.y, r.w, h + 400);
    if (r.look < 0.35) {
        g.fillRect(r.x + r.w * 0.3, r.y - 20, 16, 20);
        g.fillRect(r.x + r.w * 0.3 - 2, r.y - 23, 20, 4);
    } else if (r.look < 0.6) {
        g.fillRect(r.x + r.w * 0.7, r.y - 46, 2, 46);
        g.fillRect(r.x + r.w * 0.7 - 7, r.y - 38, 16, 2);
    } else if (r.look < 0.8) {
        g.fillRect(r.x + r.w * 0.55, r.y - 30, 34, 20);
        g.fillRect(r.x + r.w * 0.55 + 4, r.y - 10, 3, 10);
        g.fillRect(r.x + r.w * 0.55 + 27, r.y - 10, 3, 10);
    }
    g.fillStyle = '#f0883e';
    g.fillRect(r.x, r.y, r.w, 2);
    for (let y = r.y + 20, row = 0; y < r.y + 260; y += 24, row++) {
        for (let x = r.x + 16, col = 0; x < r.x + r.w - 18; x += 22, col++) {
            const n = noise(r.x + row * 17 + col * 3.7);
            if (n > 0.8) { g.fillStyle = n > 0.96 ? '#9fc3e6' : n > 0.88 ? '#ffb454' : '#7a4a24'; g.fillRect(x, y, 7, 11); }
        }
    }
}

function figure(g, x, y, run, city, cape, reach, tint) {
    const p = run.perch >= 0 ? city.perches[run.perch] : null;
    const rim = tint || '#f0883e';
    if (p) {
        const hx = x + 5;
        const hy = y - 30;
        g.strokeStyle = tint || '#e8e2da';
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(hx, hy);
        g.lineTo(hx + (p.x - hx) * reach, hy + (p.y - hy) * reach);
        g.stroke();
    }

    g.fillStyle = tint || '#0d0f16';
    g.strokeStyle = rim;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(cape[0].x + 6, cape[0].y - 1);
    for (let i = 1; i < cape.length; i++) g.lineTo(cape[i].x, cape[i].y - 2 - i * 0.4);
    const tip = cape[cape.length - 1];
    g.lineTo(tip.x + 4, tip.y + 6);
    g.lineTo(tip.x + 3, tip.y + 13);
    for (let i = cape.length - 2; i > 0; i--) g.lineTo(cape[i].x + 3, cape[i].y + 5 + i * 2.4);
    g.lineTo(x + 2, y - 10);
    g.closePath();
    g.fill();
    g.stroke();

    g.save();
    g.translate(x, y);
    if (p) g.rotate(Math.max(-0.5, Math.min(0.5, (p.x - x) / 420)));
    else if (!run.roofed) g.rotate(Math.max(-0.12, Math.min(0.35, run.vy / 1500)));
    const stride = run.roofed ? Math.sin(x * 0.11) * 5 : 0;
    const suit = tint || '#2b3040';
    const dark = tint || '#171a24';
    // Boots and legs, blocky like the one on the photo.
    g.fillStyle = dark;
    g.fillRect(-6 + stride, -11 + Math.max(0, -stride) * 0.3, 6, 11 - Math.max(0, stride) * 0.6);
    g.fillRect(0 - stride, -11 + Math.max(0, stride) * 0.3, 6, 11 - Math.max(0, -stride) * 0.6);
    g.fillStyle = suit;
    g.beginPath();
    g.moveTo(-6, -11);
    g.lineTo(-5, -25);
    g.lineTo(5, -25);
    g.lineTo(6, -11);
    g.fill();
    g.fillStyle = tint || '#ffb454';
    g.fillRect(-6, -13, 12, 2.6);
    // Arm: up the rope, or swinging along.
    g.strokeStyle = suit;
    g.lineWidth = 3.6;
    g.beginPath();
    g.moveTo(3, -22);
    if (p) g.lineTo(6, -32); else g.lineTo(6 - stride * 0.8, -14);
    g.stroke();
    // Cowl, ears, jaw, and the look.
    g.fillStyle = dark;
    g.beginPath();
    g.moveTo(-6, -25);
    g.lineTo(-6, -42);
    g.lineTo(-2.5, -36.5);
    g.lineTo(3, -36.5);
    g.lineTo(6, -42);
    g.lineTo(6.5, -25);
    g.fill();
    g.strokeStyle = rim;
    g.lineWidth = 0.9;
    g.stroke();
    if (!tint) {
        g.fillStyle = '#e8b48c';
        g.fillRect(0.5, -29, 6, 3.4);
        g.fillStyle = '#ffffff';
        g.fillRect(2.4, -33, 3.6, 1.7);
    }
    g.restore();
}

/** One of the Joker's henchmen: a clown mask on a big lad in a dark jacket. */
function henchman(g, x, y, goon, down, t, calm) {
    g.save();
    g.translate(x, y);
    const facing = Math.cos(t * STEP * goon.pace + goon.phase) >= 0 ? 1 : -1;
    if (down >= 0) {
        // Knocked flat, then gone.
        g.globalAlpha = Math.max(0, 1 - down / 100);
        g.rotate(Math.min(1.5, down / 12) * -facing);
    }
    g.scale(facing, 1);
    const walk = down >= 0 || calm ? 0 : Math.sin(t * 0.22) * 4;
    g.fillStyle = '#1b2a22';
    g.fillRect(-7 + walk, -10, 6, 10);
    g.fillRect(1 - walk, -10, 6, 10);
    g.fillStyle = '#2f4a3a';
    g.fillRect(-9, -26, 18, 17);
    g.fillStyle = '#7d3c98';
    g.fillRect(-9, -13, 18, 3);
    // The mask: white face, red nose, and a grin that isn't his.
    g.fillStyle = '#f1ece4';
    g.beginPath();
    g.arc(0, -32, 7.5, 0, 7);
    g.fill();
    g.fillStyle = '#8fd16a';
    g.fillRect(-10, -37, 4, 5);
    g.fillRect(6, -37, 4, 5);
    g.fillStyle = '#d63a3a';
    g.beginPath();
    g.arc(5, -32, 2.2, 0, 7);
    g.fill();
    g.strokeStyle = '#d63a3a';
    g.lineWidth = 1.4;
    g.beginPath();
    g.arc(1, -31, 4.2, 0.3, 2.6);
    g.stroke();
    g.fillStyle = '#14110c';
    if (down >= 0) {
        g.font = '700 9px system-ui, sans-serif';
        g.textAlign = 'center';
        g.fillText('x  x', 0, -32);
    } else {
        g.fillRect(-2.5, -35.5, 1.8, 1.8);
        g.fillRect(2, -35.5, 1.8, 1.8);
    }
    g.restore();
}

/** The Joker himself, on a roof ahead, dealing cards. He never stays to be caught. */
function joker(g, j, fled, sinceThrow, at, calm) {
    g.save();
    let x = j.x;
    let y = j.y;
    if (fled >= 0) {
        // Off over the roofs, laughing.
        const f = fled / 90;
        x += f * 420;
        y -= Math.sin(Math.min(1, f * 1.6) * Math.PI) * 120 - f * 40;
        g.globalAlpha = Math.max(0, 1 - f);
    }
    g.translate(x, y);
    const throwing = sinceThrow < 24;
    // Long legs, a long purple coat, green hair.
    g.fillStyle = '#3d1f5c';
    g.fillRect(-6, -18, 4, 18);
    g.fillRect(2, -18, 4, 18);
    g.fillStyle = '#6b35a0';
    g.beginPath();
    g.moveTo(-10, -12);
    g.lineTo(-7, -40);
    g.lineTo(7, -40);
    g.lineTo(10, -12);
    g.fill();
    g.fillStyle = '#e07b2a';
    g.fillRect(-3, -39, 6, 18);
    g.strokeStyle = '#6b35a0';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(-5, -37);
    if (throwing) g.lineTo(-18, -44 + sinceThrow * 0.4); else g.lineTo(-9, -22);
    g.stroke();
    g.fillStyle = '#f4f1ec';
    g.beginPath();
    g.ellipse(0, -48, 6.5, 8, 0, 0, 7);
    g.fill();
    g.fillStyle = '#6fd04f';
    g.beginPath();
    g.moveTo(-7, -50);
    for (let i = 0; i <= 6; i++) g.lineTo(-7 + i * 2.4, -58 - (i % 2 ? 6 : 1));
    g.lineTo(7, -50);
    g.fill();
    g.strokeStyle = '#d63a3a';
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(-1, -46, 4.6, 0.2, 2.9);
    g.stroke();
    g.fillStyle = '#14110c';
    g.fillRect(-4, -51, 2, 2);
    g.fillRect(1, -51, 2, 2);
    g.restore();

    if (throwing || fled >= 0) {
        const f = fled >= 0 ? fled : sinceThrow;
        g.save();
        g.globalAlpha = Math.max(0, 1 - f / (fled >= 0 ? 90 : 30));
        g.font = '800 20px "Big Shoulders Display", system-ui, sans-serif';
        g.textAlign = 'center';
        g.fillStyle = '#6fd04f';
        g.fillText(fled >= 0 ? 'HA HA HA' : 'HA', x, y - 70 - (calm ? 0 : f * 0.4));
        g.restore();
    }
}

/** A playing card, spinning. The high ones are hearts, so they're easy to tell apart. */
function card(g, c, t, calm) {
    g.save();
    g.translate(c.x, c.y);
    g.rotate(calm ? 0.3 : (t - c.from) * 0.35);
    g.fillStyle = '#f4f1ec';
    g.fillRect(-5, -7, 10, 14);
    g.fillStyle = c.high ? '#d63a3a' : '#14110c';
    g.beginPath();
    g.arc(0, 0, 2.6, 0, 7);
    g.fill();
    g.restore();
}
