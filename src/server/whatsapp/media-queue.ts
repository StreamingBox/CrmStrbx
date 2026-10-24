type Job = {
  key: string;
  background: boolean;
  run: () => Promise<unknown>;
  promise: Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
};

/** Evita cientos de descargas simultáneas al importar un historial. */
export class MediaDownloadQueue {
  private active = 0;
  private jobs = new Map<string, Job>();
  private waiting: Job[] = [];
  constructor(private readonly concurrency = 3) {
    if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error("Concurrencia inválida");
  }

  enqueue<T>(key: string, run: () => Promise<T>, background = false): Promise<T> {
    const existing = this.jobs.get(key);
    if (existing) {
      if (!background) existing.background = false;
      return existing.promise as Promise<T>;
    }
    let resolve!: (value: unknown) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<unknown>((yes, no) => { resolve = yes; reject = no; });
    const job: Job = { key, run, background, promise, resolve, reject };
    this.jobs.set(key, job);
    this.waiting.push(job);
    this.drain();
    return promise as Promise<T>;
  }

  private drain() {
    while (this.active < this.concurrency && this.waiting.length > 0) {
      const urgent = this.waiting.findIndex((job) => !job.background);
      const [job] = this.waiting.splice(urgent >= 0 ? urgent : 0, 1);
      if (!job) break;
      this.active++;
      void Promise.resolve().then(job.run).then(job.resolve, job.reject).finally(() => {
        this.active--;
        this.jobs.delete(job.key);
        this.drain();
      });
    }
  }
}
