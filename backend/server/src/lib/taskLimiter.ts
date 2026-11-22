/** Bound active work without creating one connection attempt per queued job. */
export class TaskLimiter {
  private active = 0;
  private waiting: (() => void)[] = [];
  constructor(private readonly concurrency: number) {
    if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error('Concurrency must be a positive integer.');
  }
  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.active >= this.concurrency) await new Promise<void>(resolve => this.waiting.push(resolve));
    else this.active++;
    try { return await work(); }
    finally { const next = this.waiting.shift(); if (next) next(); else this.active--; }
  }
  get stats(): { active: number; waiting: number } { return { active: this.active, waiting: this.waiting.length }; }
}
