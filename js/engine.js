// Wrapper around Stockfish (UCI in a Web Worker) with an analysis queue.
// Every returned score is from WHITE's point of view.

const GRACE_MS = 4000; // extra time after the budget before an analysis counts as stuck

export class Engine {
  constructor(url) {
    this.url = url;
    this.handlers = new Set();
    this.jobs = [];
    this.current = null;
    this.spawn();
  }

  spawn() {
    this.worker = new Worker(this.url);
    this.worker.onmessage = (e) => {
      const text = typeof e.data === 'string' ? e.data : String(e.data);
      for (const line of text.split('\n')) {
        for (const h of [...this.handlers]) h(line.trim());
      }
    };
    this.failed = new Promise((_, reject) => {
      this.worker.onerror = (e) => reject(new Error(e.message || 'Stockfish could not start.'));
    });
    this.failed.catch(() => {}); // after init an error is handled by the timeout below, not left unhandled
  }

  /** Kill a stuck worker and start a fresh one. */
  async restart() {
    this.worker.terminate();
    this.handlers.clear();
    this.spawn();
    try {
      await this.init();
    } catch (e) {
      console.error(e);
    }
  }

  send(cmd) {
    this.worker.postMessage(cmd);
  }

  /** Resolves with the first matching line, or null after `timeout` ms. */
  waitFor(pred, timeout = 0) {
    return new Promise((resolve) => {
      let timer;
      const h = (line) => {
        if (pred(line)) {
          clearTimeout(timer);
          this.handlers.delete(h);
          resolve(line);
        }
      };
      this.handlers.add(h);
      if (timeout) {
        timer = setTimeout(() => {
          this.handlers.delete(h);
          resolve(null);
        }, timeout);
      }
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
   * Analyse a position.
   * @returns {Promise<{fen, bestmove, lines: {move, pv, score, depth}[]} | null>} null if cancelled
   */
  analyze(fen, { depth = 14, multipv = 1, movetime = 0 } = {}) {
    return new Promise((resolve) => {
      this.jobs.push({ fen, depth, multipv, movetime, resolve, cancelled: false });
      this._pump();
    });
  }

  /** Cancel everything queued and stop the current analysis. */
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
    const budget = (job.movetime || 20000) + GRACE_MS;
    let bm = await this.waitFor((l) => l.startsWith('bestmove'), budget);
    if (!bm) {
      // Over budget: ask it to stop, and if it still won't answer, replace the worker.
      this.send('stop');
      bm = await this.waitFor((l) => l.startsWith('bestmove'), 1500);
      if (!bm) {
        console.warn('Stockfish stopped responding; restarting it.');
        await this.restart();
      }
    }
    this.handlers.delete(onInfo);

    const bestmove = bm ? bm.split(' ')[1] : lines.get(1)?.move;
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
