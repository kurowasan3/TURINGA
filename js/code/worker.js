// 実行用の Web Worker。止まらないプログラムは，呼び出し側が Worker ごと止める（runner.js）
import { runJob } from './engine.js';
self.onmessage = async (e) => {
  const { id, job } = e.data;
  try {
    const n = await runJob(job, (m) => self.postMessage({ id, ...m }), (i, r) => self.postMessage({ id, i, r }));
    self.postMessage({ id, done: n.length });
  } catch (err) { self.postMessage({ id, fail: String(err?.message || err) }); }
};
