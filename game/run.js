// You found the source. The game is on the page too: look for a searchlight that's off.
//
// The interesting part is how a run is kept. `step` is a pure function of the state and
// which buttons are down, at a fixed 120 steps per second. So the only things worth storing
// are the moments the buttons changed. Everything else is a fold over those events: the ghost
// of your best run and the replay both come from the stored events, not from recorded
// positions. That goes for the Joker's crew too: they only ever react to the run.

export const STEP = 1 / 120;
export const STREET = 560;

/** The buttons, as bits of the input that `step` gets. */
export const JUMP = 1;
export const FAST = 2;
export const SLOW = 4;

const GRAVITY = 1500;
const REACH = 390;
const REEL = 150;
const LEDGE = 110;
const HALF = 9;
export const TOP = 580; // flat out on a roof
const BACK = 160; // walking back, carefully
export const TAKEDOWN = 550; // fast enough to bowl a henchman over: it takes a proper sprint
const SAFE = 180; // steps of blinking after a hit
export const THROW = 760; // how far ahead the Joker starts dealing

/* ---------- the city: a pure function of the seed ---------- */

function random(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function createCity(seed) {
    const rnd = random(seed);
    const between = (a, b) => a + (b - a) * rnd();
    const city = { seed, roofs: [{ x: -400, w: 1000, y: 380, look: 0.3 }], perches: [], bats: [], goons: [], jokers: [] };
    let end = 600;
    let y = 380;
    let joker = 3400;

    city.extend = (until) => {
        while (end < until) {
            const hard = Math.min(1, end / 36000);
            // The first gap is a jump, so nobody dies before they know which button to press.
            const leap = end > 900 && rnd() < 0.45 + hard * 0.42;
            const gap = leap ? between(230 + hard * 70, 290 + hard * 460) : between(95, 135 + hard * 25);
            const nextY = Math.round(Math.max(320, Math.min(440, y + between(-50 + (1 - hard) * 40, 60))));

            if (leap) {
                const count = gap > 480 ? 2 : 1;
                for (let i = 0; i < count; i++) {
                    const x = end + (gap * (i + 0.5)) / count + between(-25, 15);
                    const py = Math.min(y, nextY) - between(195, 240);
                    city.perches.push({ x, y: py, look: rnd() });
                    // Hang the batarangs on the arc of a decent swing.
                    for (const a of [-0.5, 0, 0.5]) {
                        city.bats.push({ x: x + Math.sin(a) * 175, y: py + Math.cos(a) * 175 });
                    }
                }
            } else {
                city.bats.push({ x: end + gap / 2, y: Math.min(y, nextY) - 85 });
            }

            const x = end + gap;
            const w = between(300 - hard * 90, 560 - hard * 200);
            if (rnd() < 0.4) city.bats.push({ x: x + w / 2, y: nextY - 26 });
            city.roofs.push({ x, w, y: nextY, look: rnd() });

            // The crew waits a little way in, so everyone has a few batarangs before the first hit.
            if (x > joker && w >= 280) {
                city.jokers.push({ x: x + w - 60, y: nextY });
                joker = x + between(3000, 4600) - hard * 1400;
            } else if (x > 1800 && w >= 230 && rnd() < 0.3 + hard * 0.4) {
                city.goons.push({ x: x + w * 0.55, y: nextY, range: Math.min(w * 0.3, 85), phase: rnd() * 6.3, pace: between(1.3, 2.1) });
            }

            end += gap + w;
            y = nextY;
        }
    };
    city.extend(3000);
    return city;
}

/** Where a henchman is at a moment: they pace their roof, the same way in every run. */
export const goonAt = (goon, tick) => goon.x + Math.sin(tick * STEP * goon.pace + goon.phase) * goon.range;

/* ---------- one run: state, and the step that folds the next moment into it ---------- */

export function newRun() {
    return {
        tick: 0, x: 60, y: 380, vx: 270, vy: 0, held: false, roofed: true, far: 60,
        perch: -1, rope: 0, over: false, cause: null, taken: new Set(), carried: 0, safe: 0,
        downed: new Map(), spotted: new Set(), fled: new Map(), cards: [], thrown: 0, nextCard: 0, lastThrow: -999,
        facts: [],
    };
}

export const metres = (run) => Math.max(0, Math.floor((run.far - 60) / 40));
export const score = (run) => metres(run) + run.taken.size * 5 + run.downed.size * 10 + run.fled.size * 15;

/** The gargoyle the grapple would go for right now, or -1. */
export function aim(run, city) {
    let best = -1;
    let bestCost = Infinity;
    for (let i = 0; i < city.perches.length; i++) {
        const p = city.perches[i];
        const dx = p.x - run.x;
        const dy = run.y - 20 - p.y;
        if (dx < -40 || dx > REACH || dy < 30 || dx * dx + dy * dy > REACH * REACH) continue;
        const cost = Math.abs(dx - 110);
        if (cost < bestCost) { bestCost = cost; best = i; }
    }
    return best;
}

export function step(run, city, input) {
    if (run.over) return run;
    const fact = (type, data) => run.facts.push({ tick: run.tick, type, data });
    const down = (input & JUMP) !== 0;
    // Both arrows at once cancel out.
    const fast = (input & FAST) !== 0 && (input & SLOW) === 0;
    const slow = (input & SLOW) !== 0 && (input & FAST) === 0;
    const pressed = down && !run.held;
    const released = !down && run.held;
    run.held = down;
    run.tick++;
    city.extend(run.x + 2600);

    // Leave the arrows alone and the run keeps a steady pace, which creeps up as you go.
    const cruise = Math.min(430, 270 + run.far / 90);

    if (released && run.perch >= 0) {
        run.perch = -1;
        run.vy = Math.min(run.vy, 0) * 1.06 + Math.max(run.vy, 0) - 170;
        fact('RopeReleased', Math.round(Math.sqrt(run.vx * run.vx + run.vy * run.vy)) + ' px/s');
    }
    if (pressed && run.roofed) {
        run.vy = -540;
        run.roofed = false;
        fact('RoofLeft', 'jump');
    }
    // Holding the button through a jump fires the grapple at the top of it.
    if (down && !run.roofed && run.perch < 0 && (pressed || run.vy > -160)) {
        const i = aim(run, city);
        if (i >= 0) {
            const p = city.perches[i];
            const dx = run.x - p.x;
            const dy = run.y - 20 - p.y;
            run.perch = i;
            run.rope = Math.sqrt(dx * dx + dy * dy);
            fact('GrappleFired', 'gargoyle ' + (i + 1));
        }
    }

    const floor = roofUnder(run, city);
    if (run.roofed) {
        const want = fast ? TOP : slow ? -BACK : cruise;
        run.vx += (want - run.vx) * (fast ? 0.012 : slow ? 0.05 : 0.03);
        run.x += run.vx * STEP;
        const now = roofUnder(run, city);
        if (!now) { run.roofed = false; run.vy = 0; }
        else if (now === floor) run.y = now.y;
    } else {
        run.vy += GRAVITY * STEP;
        if (run.perch >= 0) {
            // A little push along the swing, so a clumsy catch still gets somewhere.
            run.vx += ((run.vx >= 0 ? 400 : -60) + (fast ? 220 : slow ? -260 : 0)) * STEP;
            run.rope = Math.max(120, run.rope - REEL * STEP);
        } else {
            run.vx += (fast ? 220 : slow ? -320 : 0) * STEP;
            if (run.vy > 420) run.vy = 420; // that's what the cape is for
        }
        const before = run.y;
        run.x += run.vx * STEP;
        run.y += run.vy * STEP;
        if (run.perch >= 0) swing(run, city.perches[run.perch]);
        land(run, city, before, fact);
    }
    // There's nothing behind the start but a long way down, so that's where walking back stops.
    if (run.x < -380) { run.x = -380; run.vx = Math.max(0, run.vx); }
    run.far = Math.max(run.far, run.x);

    for (let i = 0; i < city.bats.length; i++) {
        const b = city.bats[i];
        if (b.x < run.x - 40 || b.x > run.x + 40 || run.taken.has(i)) continue;
        if (Math.abs(b.y - (run.y - 20)) < 34 && Math.abs(b.x - run.x) < 26) {
            run.taken.add(i);
            run.carried++;
            fact('BatarangFound', run.carried + ' carried');
        }
    }

    crew(run, city, fact);

    if (!run.over && run.y > STREET + 60) {
        run.over = true;
        run.perch = -1;
        fact('AlleyReached', metres(run) + ' m');
    }
    return run;
}

/* ---------- the Joker's crew ---------- */

function crew(run, city, fact) {
    const blinking = run.tick < run.safe;
    const speed = Math.sqrt(run.vx * run.vx + run.vy * run.vy);

    for (let i = 0; i < city.goons.length; i++) {
        const goon = city.goons[i];
        if (goon.x > run.x + 200) break; // they're in order along the street
        if (run.downed.has(i) || goon.x < run.x - 200) continue;
        const gx = goonAt(goon, run.tick);
        // Overlap of the two bodies: Batman's boots at run.y, his ears 40 higher, a henchman 34 tall.
        if (Math.abs(gx - run.x) > 19 || run.y < goon.y - 34 || run.y - 40 > goon.y) continue;
        if (!run.roofed && run.vy > 0 && run.y < goon.y - 14) {
            run.downed.set(i, run.tick);
            run.vy = -480; // and off you bounce
            fact('HenchmanDown', 'from above');
        } else if (run.vx > 0 && speed >= TAKEDOWN) {
            run.downed.set(i, run.tick);
            run.vx *= 0.85;
            fact('HenchmanDown', 'at ' + Math.round(speed) + ' px/s');
        } else if (!blinking) {
            hit(run, 'a henchman', fact);
            if (run.over) return;
        }
    }

    for (let i = 0; i < city.jokers.length; i++) {
        const j = city.jokers[i];
        const dx = j.x - run.x;
        if (dx > 1000) break;
        if (run.fled.has(i) || dx < -400) continue;
        if (dx < 160) {
            run.fled.set(i, run.tick);
            fact('JokerFled', 'ha ha ha');
            continue;
        }
        if (dx > THROW) continue;
        if (!run.spotted.has(i)) {
            run.spotted.add(i);
            run.nextCard = run.tick + 40;
            fact('JokerSpotted', Math.round(dx / 40) + ' m ahead');
        }
        if (run.tick >= run.nextCard) {
            const hard = Math.min(1, j.x / 36000);
            // Most cards fly at your chest, so jump them. Some fly high, so stay down.
            const high = random(city.seed + i * 7919 + run.thrown * 104729)() < 0.3;
            const hx = j.x - 10;
            const hy = j.y - 32;
            const tx = run.x;
            const ty = run.y - (high ? 72 : 22);
            const d = Math.sqrt((tx - hx) ** 2 + (ty - hy) ** 2) || 1;
            const v = 330 + hard * 140;
            run.cards.push({ x: hx, y: hy, vx: ((tx - hx) / d) * v, vy: ((ty - hy) / d) * v, high, from: run.tick });
            run.thrown++;
            run.lastThrow = run.tick;
            // You run into the cards, so they arrive closer together than he throws them. This
            // spacing leaves time to land between two of them, at a steady pace anyway.
            run.nextCard = run.tick + Math.round(250 - hard * 80);
        }
    }

    const kept = [];
    for (const c of run.cards) {
        c.x += c.vx * STEP;
        c.y += c.vy * STEP;
        if (!blinking && !run.over && Math.abs(c.x - run.x) < 12 && c.y > run.y - 44 && c.y < run.y + 2) {
            hit(run, 'a playing card', fact);
            continue;
        }
        if (c.x > run.x - 700 && run.tick - c.from < 600) kept.push(c);
    }
    run.cards = kept;
}

/** Like rings: a hit costs every batarang you carry, and a hit without any ends the run. */
function hit(run, what, fact) {
    if (run.carried > 0) {
        fact('HitTaken', `${what}, ${run.carried} batarang${run.carried === 1 ? '' : 's'} dropped`);
        run.carried = 0;
        run.safe = run.tick + SAFE;
        if (run.roofed) {
            run.vx = -140;
            run.vy = -360;
            run.roofed = false;
        } else {
            // Knocked back over a gap would be the alley as well, so in the air a hit only
            // costs speed, and you keep hold of the rope.
            run.vx *= 0.7;
            run.vy = Math.min(run.vy, -150);
        }
    } else {
        run.over = true;
        run.cause = what;
        run.perch = -1;
        fact('Caught', 'by ' + what);
    }
}

/* ---------- moving through the city ---------- */

function roofUnder(run, city) {
    return city.roofs.find((r) => run.x + HALF > r.x && run.x - HALF < r.x + r.w);
}

function swing(run, p) {
    const dx = run.x - p.x;
    const dy = run.y - 20 - p.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d <= run.rope) return;
    const nx = dx / d;
    const ny = dy / d;
    run.x = p.x + nx * run.rope;
    run.y = p.y + ny * run.rope + 20;
    const outward = run.vx * nx + run.vy * ny;
    if (outward > 0) { run.vx -= outward * nx; run.vy -= outward * ny; }
    const speed = Math.sqrt(run.vx * run.vx + run.vy * run.vy);
    if (speed > 760) { run.vx *= 760 / speed; run.vy *= 760 / speed; }
}

function land(run, city, before, fact) {
    const r = roofUnder(run, city);
    if (!r || run.y < r.y) return;
    // Boots within reach of the edge count as a landing, anything lower is a wall.
    if (before <= r.y + 26 && run.vy >= 0) {
        run.y = r.y;
        run.vy = 0;
        // Landing keeps your speed, so a good swing turns into a sprint. Walking back stays a walk.
        run.vx = run.vx < 0 ? Math.max(run.vx, -BACK) : Math.max(run.vx, 180);
        run.roofed = true;
        run.perch = -1;
        fact('RoofReached', metres(run) + ' m');
    } else if (run.vx > 0 && run.x < r.x + r.w / 2 && run.y < r.y + LEDGE) {
        run.y = r.y;
        run.vy = 0;
        run.vx = 90; // hauling yourself up costs all your speed
        run.roofed = true;
        run.perch = -1;
        fact('LedgeGrabbed', 'barely');
    } else if (run.vx > 0 && run.x < r.x + r.w / 2) {
        run.x = r.x - HALF - 1;
        run.vx *= -0.25;
        if (run.perch >= 0) run.perch = -1;
        fact('WallHit', 'ouch');
    } else if (run.vx < 0 && run.x > r.x + r.w / 2) {
        // Backing into the building behind you.
        run.x = r.x + r.w + HALF + 1;
        run.vx = 0;
        if (run.perch >= 0) run.perch = -1;
        fact('WallHit', 'backwards');
    }
}

/* ---------- a run as events ---------- */

/** Rebuild a run from its events: [tick, input] pairs, in the order they happened. */
export function replay(city, events, until = Infinity) {
    const run = newRun();
    let i = 0;
    let input = 0;
    while (!run.over && run.tick < until) {
        while (i < events.length && events[i][0] <= run.tick) input = events[i++][1];
        step(run, city, input);
        if (run.tick > 120 * 60 * 30) break;
    }
    return run;
}
