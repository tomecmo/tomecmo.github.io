/* Puncture demo on the start page: a drawn ultrasound image, a needle and the pressure at its tip.
   Everything here is a simulation. No library, no network. */
{
  const scan = document.querySelector('.scan canvas'), strip = document.querySelector('.strip canvas');
  const out = document.querySelector('.strip output'), num = out.querySelector('b'), word = out.querySelector('span');
  const buttons = [...document.querySelectorAll('.seg button')];
  let still = matchMedia('(prefers-reduced-motion: reduce)').matches;     /* paused, by the system setting or by the button */
  const g = scan.getContext('2d'), s = strip.getContext('2d');
  const W = 1160, H = 1010, AX = 580, AY = -20, R0 = 200, R1 = 1010, HALF = 33 * Math.PI / 180;
  const vein = { x: 425, y: 640, rx: 98, ry: 68 }, artery = { x: 770, y: 610, r: 58 };
  const entry = { x: 430, y: 210 };
  const aims = { artery: [770, 606], vein: [425, 632], tissue: [634, 448] };
  const colour = { artery: '#ff6f61', vein: '#8ec0f2', tissue: '#9fb2be' };
  const SYS = 112, DIA = 75, BPM = 72;

  scan.width = W; scan.height = H;

  /* speckle: noise in beam coordinates, stretched sideways with depth like a real sector image */
  const back = document.createElement('canvas'); back.width = W; back.height = H;
  {
    const b = back.getContext('2d'), im = b.createImageData(W, H), d = im.data;
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const NR = 300, NT = 170, n = new Float32Array(NR * NT); for (let i = 0; i < n.length; i++) n[i] = rnd();
    const at = (r, t) => { const i = r | 0, j = t | 0, u = r - i, v = t - j, k = i * NT + j;
      return (n[k] * (1 - v) + n[k + 1] * v) * (1 - u) + (n[k + NT] * (1 - v) + n[k + NT + 1] * v) * u; };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const dx = x - AX, dy = y - AY, r = Math.hypot(dx, dy), t = Math.atan2(dx, dy);
      if (r < R0 || r > R1 || Math.abs(t) > HALF) continue;
      const q = (r - R0) / (R1 - R0), a = (t / HALF + 1) / 2;
      let v = at(q * (NR - 3), a * (NT - 3)) * .62 + at((q * 1.7 * (NR - 3)) % (NR - 3), (a * 1.6 * (NT - 3)) % (NT - 3)) * .38;
      v = Math.pow(v, 2.1) * 235 * (1.02 - .62 * q);
      v += 150 * Math.exp(-q * 70) + 34 * Math.exp(-(((q - .055) / .008) ** 2));       /* gel surface */
      for (const [cx, w, base] of [[vein.x, vein.rx, vein.y], [artery.x, artery.r, artery.y]]) {
        const s0 = Math.abs((t - Math.atan2(cx - AX, base - AY)) * r) / w;               /* brighter behind fluid */
        if (y > base && s0 < .95) v *= 1 + .75 * (1 - s0 ** 4) * Math.exp(-(y - base) / 330);
        else if (y > base && s0 < 1.13) v *= .5;                                         /* edge shadow */
      }
      const fade = Math.min(1, (1 - Math.abs(t) / HALF) / .035, (R1 - r) / 26), k = (y * W + x) * 4;
      d[k] = v * .93; d[k + 1] = v * .985; d[k + 2] = v * 1.04; d[k + 3] = 255 * Math.max(0, fade);
    }
    b.putImageData(im, 0, 0);
  }

  let tip = [...aims.artery], goal = [...aims.artery], where = 'artery', phase = .3, level = 95;

  /* one arterial beat, 0 to 1: steep rise, run-off, dicrotic notch */
  const tail = p => Math.exp(-(p - .14) * 2.1) - .09 * Math.exp(-(((p - .40) / .022) ** 2)) + .07 * Math.exp(-(((p - .47) / .04) ** 2));
  const rest = tail(1);
  const beat = p => p < .14 ? (1 - Math.cos(Math.PI * p / .14)) / 2 : (tail(p) - rest) / (1 - rest);
  const pressure = p => where === 'artery' ? DIA + (SYS - DIA) * Math.max(0, beat(p))
    : where === 'vein' ? 8 + 2.2 * Math.sin(2 * Math.PI * p) + 1.1 * Math.sin(4 * Math.PI * p + 1) : 0;

  const find = ([x, y]) => Math.hypot(x - artery.x, y - artery.y) < artery.r - 4 ? 'artery'
    : ((x - vein.x) / (vein.rx - 4)) ** 2 + ((y - vein.y) / (vein.ry - 4)) ** 2 < 1 ? 'vein' : 'tissue';

  /* no backflow: is the way still ahead, through a vessel, or past both? */
  const advice = ([x, y]) => {
    for (let i = 1; i < 60; i++) if (find([entry.x + (x - entry.x) * i / 60, entry.y + (y - entry.y) * i / 60]) !== 'tissue') return 'through';
    return y > 590 ? 'past' : 'tissue';
  };

  function tube(x, y, rx, ry) {
    g.beginPath(); g.ellipse(x, y, rx + 9, ry + 9, 0, 0, 7); g.fillStyle = '#0c151b'; g.fill();
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fillStyle = '#020609'; g.fill();
    g.lineCap = 'round';                                 /* the wall reflects most where the beam hits it square */
    for (const [a, b, al, lw] of [[1.18, 1.82, .95, 7], [.18, .82, .8, 7], [0, 2, .3, 4]]) {
      g.beginPath(); g.ellipse(x, y, rx + 5, ry + 5, 0, a * Math.PI, b * Math.PI);
      g.strokeStyle = `rgba(232,240,244,${al})`; g.lineWidth = lw; g.stroke();
    }
  }
  function draw() {
    g.clearRect(0, 0, W, H); g.drawImage(back, 0, 0);
    const k = Math.max(0, beat(phase)), dx = tip[0] - entry.x, dy = tip[1] - entry.y, len = Math.hypot(dx, dy) || 1;
    const press = where !== 'vein' ? Math.exp(-(((tip[0] - vein.x) / 70) ** 2) - (((tip[1] - (vein.y - vein.ry - 14)) / 26) ** 2)) : 0;
    tube(vein.x, vein.y + press * 12, vein.rx + press * 6, vein.ry - press * 16);
    tube(artery.x, artery.y, artery.r + 5.5 * k, artery.r + 5.5 * k);
    const ux = dx / len, uy = dy / len;
    /* reverberation lines under the shaft */
    for (let i = 3; i > 0; i--) { g.beginPath(); g.moveTo(entry.x + ux * 60 - uy * i * 13, entry.y + uy * 60 + ux * i * 13);
      g.lineTo(tip[0] - ux * 40 - uy * i * 13, tip[1] - uy * 40 + ux * i * 13); g.strokeStyle = `rgba(225,236,242,${.17 / i})`; g.lineWidth = 4; g.stroke(); }
    /* needle, hub outside the image */
    const bx = entry.x - ux * 62, by = entry.y - uy * 62;
    g.beginPath(); g.moveTo(bx, by); g.lineTo(...tip); g.strokeStyle = '#eef4f7'; g.lineWidth = 7; g.lineCap = 'butt'; g.stroke();
    g.beginPath(); g.arc(tip[0], tip[1], 6.5, 0, 7); g.fillStyle = '#fff'; g.fill();
    g.save(); g.translate(bx, by); g.rotate(Math.atan2(uy, ux)); g.beginPath(); g.roundRect(-74, -21, 78, 42, 9);
    g.fillStyle = '#12222d'; g.fill();
    const fill = where === 'artery' ? .45 + .55 * k : where === 'vein' ? .5 : 0;
    if (fill) { g.save(); g.clip(); g.fillStyle = colour[where]; g.fillRect(4 - 78 * fill, -21, 78 * fill, 42); g.restore(); }
    g.strokeStyle = '#dbe6ec'; g.lineWidth = 3; g.stroke(); g.restore();
  }

  /* pressure strip */
  let sw = 0, sh = 0, tw = 0, sx = 0, last = null;
  let top = 60; const yOf = v => sh - 12 - (v / 118) * (sh - 12 - top), speed = 170;
  const grid = (a, b) => { s.save(); s.beginPath(); s.rect(a, 0, b - a, sh); s.clip(); s.clearRect(a, 0, b - a, sh);
    s.font = '500 13px Barlow, sans-serif'; s.textAlign = 'right';
    for (const v of [0, 50, 100]) { const y = Math.round(yOf(v)); s.fillStyle = '#1b3442'; s.fillRect(a, y, b - a, 1); s.fillStyle = '#8fa5b3'; s.fillText(v, sw - 8, y - 4); }
    s.restore(); };
  const mark = (x, v) => { if (last && x > last[0]) { s.beginPath(); s.moveTo(...last); s.lineTo(x, yOf(v)); s.strokeStyle = colour[where]; s.lineWidth = 2.5; s.lineJoin = s.lineCap = 'round'; s.stroke(); } last = [x, yOf(v)]; };
  function size() {
    top = Math.max(60, out.offsetTop + out.offsetHeight + 12);
    const r = strip.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
    sw = r.width; sh = r.height; tw = sw - 38;     /* the scale stands right of the trace */ strip.width = sw * d; strip.height = sh * d; s.setTransform(d, 0, 0, d, 0, 0);
    grid(0, sw); last = null; for (let x = 0; x <= tw; x += 2) mark(x, pressure(((x / speed) * BPM / 60) % 1));
    sx = tw * .62; phase = ((sx / speed) * BPM / 60) % 1; level = pressure(phase); last = [sx, yOf(level)];
  }
  let told = '';
  function tell() {
    const now = find(tip), say = now === 'tissue' ? advice(tip) : now; if (say === told) return;     /* the readout is announced, so write it only when it changes */
    told = say; if (now !== where) { where = now; if (still) size(); }
    out.style.setProperty('--c', colour[where]); word.textContent = out.dataset[say];
    num.textContent = where === 'artery' ? `${SYS}/${DIA} mmHg` : where === 'vein' ? '8 mmHg' : '0 mmHg';
    buttons.forEach(b => b.setAttribute('aria-pressed', b.value === where));
  }
  function aim(x, y) {
    const r = Math.min(R1 - 60, Math.max(R0 + 90, Math.hypot(x - AX, y - AY))), t = Math.max(-HALF * .9, Math.min(HALF * .9, Math.atan2(x - AX, y - AY)));
    goal = [AX + r * Math.sin(t), Math.max(entry.y + 60, AY + r * Math.cos(t))];
    if (still) { tip = [...goal]; tell(); draw(); }
  }
  const at = e => { const r = scan.getBoundingClientRect(); aim((e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height); };
  scan.addEventListener('pointerdown', e => { at(e); if (e.pointerType === 'mouse') scan.setPointerCapture(e.pointerId); });
  scan.addEventListener('pointermove', e => { if (e.buttons) at(e); });
  buttons.forEach(b => b.addEventListener('click', () => aim(...aims[b.value])));

  let seen = true, t0 = performance.now();
  new IntersectionObserver(e => { seen = e.at(-1).isIntersecting; t0 = performance.now(); }).observe(document.querySelector('.hero'));
  function loop(t) {
    const dt = Math.max(0, Math.min(.05, (t - t0) / 1000)); t0 = t;
    if (!still && seen && !document.hidden) {
      const e = 1 - Math.exp(-dt * 7); tip[0] += (goal[0] - tip[0]) * e; tip[1] += (goal[1] - tip[1]) * e; tell();
      phase = (phase + dt * BPM / 60) % 1; level += (pressure(phase) - level) * (1 - Math.exp(-dt * 45));
      sx += dt * speed; if (sx > tw) { sx = 0; last = null; }
      grid(sx, Math.min(tw + 4, sx + 34)); mark(sx, level); draw();
    }
    requestAnimationFrame(loop);
  }
  new ResizeObserver(size).observe(strip.parentElement);
  const pauses = [...document.querySelectorAll('.pause')];
  function motion() {
    document.documentElement.classList.toggle('paused', still); document.documentElement.classList.toggle('moving', !still);
    pauses.forEach(b => { const d = b.dataset; b.hidden = false; b.querySelector('span').textContent = still ? d.play : d.pause; b.setAttribute('aria-label', still ? d.playAll : d.pauseAll); });
  }
  pauses.forEach(b => b.addEventListener('click', () => { still = !still; motion(); if (still) { tip = [...goal]; tell(); draw(); } }));

  /* a drawing is a keyboard stop only while it scrolls sideways */
  const plates = new ResizeObserver(l => l.forEach(({ target: p }) => p.scrollWidth > p.clientWidth + 1 ? p.tabIndex = 0 : p.removeAttribute('tabindex')));
  document.querySelectorAll('.plate').forEach(p => plates.observe(p));

  motion(); size(); tell(); draw(); requestAnimationFrame(loop);
}
