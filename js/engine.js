// Înveliș peste Stockfish (UCI într-un Web Worker), cu o coadă de analize.
// Toate scorurile returnate sunt din perspectiva ALBULUI.

export class Engine {
  constructor(url) {
    this.worker = new Worker(url);
    this.handlers = new Set();
    this.jobs = [];
    this.current = null;
    this.worker.onmessage = (e) => {
      const text = typeof e.data === 'string' ? e.data : String(e.data);
      for (const line of text.split('\n')) {
        for (const h of [...this.handlers]) h(line.trim());
      }
    };
    this.failed = new Promise((_, reject) => {
      this.worker.onerror = (e) => reject(new Error(e.message || 'Stockfish nu a putut porni.'));
    });
  }

  send(cmd) {
    this.worker.postMessage(cmd);
  }

  waitFor(pred) {
    return new Promise((resolve) => {
      const h = (line) => {
        if (pred(line)) {
          this.handlers.delete(h);
          resolve(line);
        }
      };
      this.handlers.add(h);
    });
  }

  async init() {
    const boot = (async () => {
      this.send('uci');
      await this.waitFor((l) => l === 'uciok');
      this.send('setoption name Hash value 32');
      this.send('isready');
      await this.waitFor((l) => l === 'readyok');
    })();
    await Promise.race([boot, this.failed]);
  }

  /**
   * Analizează o poziție.
   * @returns {Promise<{fen, bestmove, lines: {move, pv, score, depth}[]} | null>} null dacă a fost anulată
   */
  analyze(fen, { depth = 14, multipv = 1, movetime = 0 } = {}) {
    return new Promise((resolve) => {
      this.jobs.push({ fen, depth, multipv, movetime, resolve, cancelled: false });
      this._pump();
    });
  }

  /** Anulează tot ce e în coadă și oprește analiza curentă. */
  cancelAll() {
    for (const j of this.jobs) j.resolve(null);
    this.jobs = [];
    if (this.current) {
      this.current.cancelled = true;
      this.send('stop');
    }
  }

  async _pump() {
    if (this.current || this.jobs.length === 0) return;
    const job = (this.current = this.jobs.shift());
    const stm = job.fen.split(' ')[1];
    const lines = new Map();

    const onInfo = (line) => {
      if (!line.startsWith('info ') || !line.includes(' pv ')) return;
      const t = line.split(' ');
      const get = (key) => {
        const i = t.indexOf(key);
        return i >= 0 ? t[i + 1] : undefined;
      };
      if (t.includes('lowerbound') || t.includes('upperbound')) return;
      const k = Number(get('multipv') || 1);
      const depth = Number(get('depth') || 0);
      const si = t.indexOf('score');
      if (si < 0) return;
      const kind = t[si + 1];
      const val = Number(t[si + 2]);
      let score = kind === 'mate' ? { mate: val } : { cp: val };
      if (stm === 'b') score = negate(score);
      const pv = t.slice(t.indexOf('pv') + 1).filter(Boolean);
      lines.set(k, { move: pv[0], pv, score, depth });
    };
    this.handlers.add(onInfo);

    this.send(`setoption name MultiPV value ${job.multipv}`);
    this.send(`position fen ${job.fen}`);
    this.send(`go depth ${job.depth}${job.movetime ? ` movetime ${job.movetime}` : ''}`);
    const bm = await this.waitFor((l) => l.startsWith('bestmove'));
    this.handlers.delete(onInfo);

    const bestmove = bm.split(' ')[1];
    const result = {
      fen: job.fen,
      bestmove: bestmove && bestmove !== '(none)' ? bestmove : null,
      lines: [...lines.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]),
    };
    this.current = null;
    job.resolve(job.cancelled ? null : result);
    this._pump();
  }
}

export function negate(score) {
  return score.mate !== undefined ? { mate: -score.mate } : { cp: -score.cp };
}
