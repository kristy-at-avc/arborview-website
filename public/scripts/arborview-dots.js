/*!
 * <arborview-dots> — animated Arborview logomark (dot or square grid, light version)
 * Drop-in web component. No dependencies.
 *
 * Usage:
 *   <script src="arborview-dots.js" defer><\/script>
 *   <arborview-dots style="width:240px"></arborview-dots>
 *
 * Attributes (all optional):
 *   shape   "dots" (default) or "squares". Squares keep a grid of tiny squares
 *           everywhere and grow the mark out of it.
 *   grid    "false" (squares only) hides the background grid: squares appear
 *           only where the mark is, growing from nothing.
 *   cell    Grid spacing in px. Default 12. Try 24 for big, chunky squares.
 *   color   Fill colour. Default #228C3F (Arborview green).
 *   start   "empty" (default): fills in on load, then loops.
 *           "full": opens on the finished mark, then loops.
 *   loop    "false" plays the fill-in once and stops on the full mark.
 *   label   Accessible name. Default "Arborview Capital".
 *
 * The element is square and transparent: it sizes to its width and sits on
 * whatever background is behind it. It pauses when off screen or in a hidden
 * tab, and shows the static full mark when the visitor prefers reduced motion.
 */
(() => {
  if (customElements.get('arborview-dots')) return;

  /* ---------- Mark geometry (units 0–127) ---------- */
  const U = 127;
  const LEAVES = [[107.5, 0.5, 66.5, 42.5], [63.5, 46.5, 18.5, 85.5], [67.5, 44.5, 107.5, 87.5]], LEAF_W = 28;
  const WEDGE = { cx: -8.3, cy: 60.2, r: 72.8, x: 65.6, y: 76, tip: 70 };
  const WN = (() => {
    const bx = WEDGE.cx + Math.sqrt(WEDGE.r ** 2 - (WEDGE.y - WEDGE.cy) ** 2), dx = bx - WEDGE.x, dy = WEDGE.y - WEDGE.tip, l = Math.hypot(dx, dy);
    return [-dy / l, dx / l];
  })();
  function sdBox(x, y) {
    const qx = x - 63.25, qy = y - 63.25, r = (qx < 0 && qy < 0) || (qx > 0 && qy > 0) ? 56 : 0, ax = Math.abs(qx) - 62.75 + r, ay = Math.abs(qy) - 62.75 + r;
    return Math.hypot(Math.max(ax, 0), Math.max(ay, 0)) + Math.min(Math.max(ax, ay), 0) - r;
  }
  function sdLeaf(x, y, ax, ay, bx, by) {
    const L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L, mx = (ax + bx) / 2, my = (ay + by) / 2, w = LEAF_W, R = (L * L / 4 + w * w / 4) / w, d = R - w / 2;
    const px = Math.abs((x - mx) * -uy + (y - my) * ux), py = Math.abs((x - mx) * ux + (y - my) * uy), b = L / 2;
    return ((py - b) * d > px * b) ? Math.hypot(px, py - b) : Math.hypot(px + d, py) - R;
  }
  // Signed distance to the mark: positive inside, in mark units
  function S(x, y) {
    let d = sdBox(x, y);
    for (const l of LEAVES) d = Math.max(d, -sdLeaf(x, y, ...l));
    const w = Math.max(WEDGE.r - Math.hypot(x - WEDGE.cx, y - WEDGE.cy), x - WEDGE.x, (x - WEDGE.x) * WN[0] + (y - WEDGE.tip) * WN[1]);
    return -Math.max(d, -w);
  }

  /* ---------- Dot grid: dots near an edge shrink to fit, never clip ---------- */
  function grid(cssSize, squares, bare, pitch = 12) {
    const n = Math.max(8, Math.min(40, Math.round(cssSize / pitch))), c = U / n, cells = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i + .5) * c, y = (j + .5) * c, s = S(x, y);
      const h1 = Math.sin(i * 127.1 + j * 311.7) * 43758.5453, h2 = Math.sin(i * 269.5 + j * 183.3) * 43758.5453;
      const a = h1 - Math.floor(h1), b = h2 - Math.floor(h2);
      if (squares) {
        // half-size: tiny outside the mark, full inside, in-between at the edge
        const hmin = bare ? 0 : c * 0.11, h = Math.max(hmin, Math.min(c * 0.40, (s - Math.max(0.3, c * 0.06)) / 1.3));
        if (bare && (i === n - 1 || j === n - 1) && h < c * .2) continue;
        if (bare && (h * cssSize / U < 0.6 || (pitch >= 20 && h < c * 0.40 * 0.3))) continue;
        cells.push({ x, y, h, hmin, a, b });
      } else {
        const r = Math.min(c * 0.40, s - Math.max(0.3, c * 0.07));
        if (r * cssSize / U < 0.55) continue;
        cells.push({ x, y, r, a, b });
      }
    }
    return cells;
  }

  /* ---------- Timing ---------- */
  const LOOP = 10.5, FPS = 14, STEP = 3 / FPS;   // fill ~3.6 s · hold · empty ~2.4 s · stepped at 14 fps
  const FULL_AT = 5.2;                            // a moment when every dot is showing

  class ArborviewDots extends HTMLElement {
    static get observedAttributes() { return ['color', 'label', 'shape', 'grid', 'cell']; }
    constructor() {
      super();
      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = '<style>:host{display:inline-block;aspect-ratio:1;width:160px;position:relative;line-height:0}canvas{width:100%;height:100%;display:block}</style><canvas part="canvas"></canvas>';
      this.cv = root.querySelector('canvas');
      this.ctx = this.cv.getContext('2d');
      this.t = 0; this.last = 0; this.visible = true; this.raf = 0; this.cells = null; this.size = 0;
      this.tick = this.tick.bind(this);
    }
    connectedCallback() {
      this.setAttribute('role', 'img');
      this.setAttribute('aria-label', this.getAttribute('label') || 'Arborview Capital');
      this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
      this.t = this.getAttribute('start') === 'full' ? FULL_AT : 0;
      this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this);
      this.io = new IntersectionObserver(es => { this.visible = es[0].isIntersecting; this.kick(); }); this.io.observe(this);
      this.onVis = () => this.kick(); document.addEventListener('visibilitychange', this.onVis);
      this.onMotion = () => { this.draw(); this.kick(); }; this.reduced.addEventListener?.('change', this.onMotion);
      this.resize();
    }
    disconnectedCallback() {
      cancelAnimationFrame(this.raf); this.raf = 0;
      this.ro?.disconnect(); this.io?.disconnect();
      document.removeEventListener('visibilitychange', this.onVis);
      this.reduced?.removeEventListener?.('change', this.onMotion);
    }
    attributeChangedCallback(name, _, v) {
      if (name === 'label' && this.isConnected) this.setAttribute('aria-label', v || 'Arborview Capital');
      if (name === 'color') this.draw();
      if ((name === 'shape' || name === 'grid' || name === 'cell') && this.size) { this.cells = grid(this.size, this.squares, this.bare, this.pitch); this.draw(); }
    }
    resize() {
      const css = this.getBoundingClientRect().width; if (!css) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1), px = Math.round(css * dpr);
      if (this.cv.width !== px) { this.cv.width = this.cv.height = px; }
      if (Math.abs(css - this.size) > 0.5) { this.size = css; this.cells = grid(css, this.squares, this.bare, this.pitch); }
      this.draw(); this.kick();
    }
    get squares() { return this.getAttribute('shape') === 'squares'; }
    get pitch() { const v = parseFloat(this.getAttribute('cell')); return v > 2 ? v : 12; }
    get bare() { return this.squares && this.getAttribute('grid') === 'false'; }
    get finished() { return this.getAttribute('loop') === 'false' && this.t >= FULL_AT && !this.hasAttribute('ambient'); }
    kick() {
      const run = this.visible && !document.hidden && !this.reduced?.matches && !this.finished;
      if (run && !this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this.tick); }
      if (!run && this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
    }
    tick(now) {
      this.t += Math.min(0.1, (now - this.last) / 1000); this.last = now;
      if (this.finished) { this.t = FULL_AT; this.draw(); this.raf = 0; return; }
      this.draw();
      this.raf = requestAnimationFrame(this.tick);
    }
    draw() {
      if (!this.cells) return;
      const x = this.ctx, P = this.cv.width, k = P / U;
      x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, P, P); x.setTransform(k, 0, 0, k, 0, 0);
      const t = this.reduced?.matches || (this.getAttribute('loop') === 'false' && this.t >= FULL_AT) ? FULL_AT : this.t;
      const tt = Math.floor((((t % LOOP) + LOOP) % LOOP) * FPS) / FPS;
      if (this.squares) return this.drawSquares(tt);
      const buckets = [[], [], []];
      for (const e of this.cells) {
        const tin = 0.3 + e.a * 3.6, tout = 7.0 + e.b * 2.4;
        const o = Math.min(1, Math.max(0, (tt - tin) / STEP + 1 / 3)) - Math.min(1, Math.max(0, (tt - tout) / STEP + 1 / 3));
        if (o <= 0.01) continue;
        const q = Math.min(2, Math.round(o * 3) - 1); if (q >= 0) buckets[q].push(e);
      }
      x.fillStyle = this.getAttribute('color') || '#228C3F';
      [.34, .67, 1].forEach((alpha, q) => {
        if (!buckets[q].length) return;
        x.globalAlpha = alpha; x.beginPath();
        for (const e of buckets[q]) { x.moveTo(e.x + e.r, e.y); x.arc(e.x, e.y, e.r, 0, Math.PI * 2); }
        x.fill();
      });
      x.globalAlpha = 1;
    }
    drawSquares(tt) {
      // squares grow in three size steps instead of fading; drawn on whole device pixels for crisp edges
      const x = this.ctx, P = this.cv.width, k = P / U;
      x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, P, P);
      x.fillStyle = this.getAttribute('color') || '#228C3F'; x.beginPath();
      for (const e of this.cells) {
        let p = 0;
        if (e.h > e.hmin + 1e-6) {
          const tin = 0.3 + e.a * 3.6, tout = 7.0 + e.b * 2.4;
          p = Math.min(1, Math.max(0, (tt - tin) / STEP + 1 / 3)) - Math.min(1, Math.max(0, (tt - tout) / STEP + 1 / 3));
          p = Math.round(p * 3) / 3;
        }
        // Quiet independent movement after the initial reveal, without looping the full mark.
        if (this.hasAttribute('ambient') && !this.reduced?.matches && this.t > FULL_AT + 2 && e.a < 0.09) {
          const elapsed = this.t - FULL_AT, period = 16 + e.b * 18;
          const phase = (elapsed + e.b * period) % period;
          if (phase < 3.6) p *= 1 - .35 * Math.sin(Math.PI * phase / 3.6) ** 2 * Math.min(1, (elapsed - 2) / 2);
        }
        const h = e.hmin + (e.h - e.hmin) * p;
        if (h <= 0) continue;
        const x0 = Math.round((e.x - h) * k), x1 = Math.round((e.x + h) * k), y0 = Math.round((e.y - h) * k), y1 = Math.round((e.y + h) * k);
        x.rect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
      }
      x.fill();
    }
  }
  customElements.define('arborview-dots', ArborviewDots);
})();
