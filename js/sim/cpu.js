// CPU：RISC-V（RV32I の一部と mul）のアセンブラと実行，5段パイプラインの時間割，キャッシュ
export const FILE_VERSION = '0.1.1';
const ABI = ['zero', 'ra', 'sp', 'gp', 'tp', 't0', 't1', 't2', 's0', 's1', 'a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 's10', 's11', 't3', 't4', 't5', 't6'];
export const regName = (i) => ABI[i];
const R = { add: (a, b) => a + b | 0, sub: (a, b) => a - b | 0, and: (a, b) => a & b, or: (a, b) => a | b, xor: (a, b) => a ^ b, sll: (a, b) => a << (b & 31), srl: (a, b) => a >>> (b & 31) | 0, sra: (a, b) => a >> (b & 31), slt: (a, b) => +(a < b), sltu: (a, b) => +(a >>> 0 < b >>> 0), mul: (a, b) => Math.imul(a, b) };
const B = { beq: (a, b) => a === b, bne: (a, b) => a !== b, blt: (a, b) => a < b, bge: (a, b) => a >= b, bltu: (a, b) => a >>> 0 < b >>> 0, bgeu: (a, b) => a >>> 0 >= b >>> 0 };
const DATA = 0x1000;
export function assemble(src) {
  const ins = [], lab = {}, data = []; let seg = 'text';
  const err = (l, m) => { throw new Error(`${l}行目：${m}`); };
  // 32ビットの値：符号つき・符号なしのどちらの書き方も使える
  const w32 = (v, x, l) => { if (!Number.isInteger(v) || v < -(2 ** 31) || v >= 2 ** 32) err(l, `数「${x}」は32ビットに入る整数ではありません`); return v | 0; };
  const rows = src.split('\n').map((s, i) => ({ s: s.replace(/[#;].*|\/\/.*/, '').trim(), l: i + 1 }));
  for (const r of rows) { let m; while ((m = /^([A-Za-z_.]\w*):\s*/.exec(r.s))) { if (m[1] in lab) err(r.l, `ラベル ${m[1]} が2回あります`); lab[m[1]] = seg === 'text' ? ins.length * 4 : DATA + data.length * 4; r.s = r.s.slice(m[0].length); } if (!r.s) continue; if (r.s === '.data' || r.s === '.text') { seg = r.s.slice(1); continue; } if ((m = /^\.word\s+(.*)$/.exec(r.s))) { m[1].split(',').forEach(x => data.push(w32(x.trim() ? Number(x) : NaN, x.trim(), r.l))); continue; } if ((m = /^\.(?:zero|space)\s+(\d+)$/.exec(r.s))) { for (let i = 0; i < m[1] / 4; i++) data.push(0); continue; } if (r.s[0] === '.') continue;
    const [op, ...q] = r.s.replace(/,/g, ' ').split(/\s+/); ins.push({ op: op.toLowerCase(), a: q, l: r.l, t: r.s }); if (op === 'la' || op === 'li') ins.at(-1).wide = 1; }
  const reg = (x, l) => { if (x === 'fp') return 8; const i = ABI.indexOf(x); if (i >= 0) return i; const m = /^x(\d+)$/.exec(x || ''); if (m && m[1] < 32) return +m[1]; return err(l, `レジスタ「${x ?? ''}」が正しくありません`); }; const imm = (x, l) => { if (x in lab) return lab[x]; const v = Number(x); if (x === undefined || !Number.isInteger(v)) err(l, `数「${x ?? ''}」が正しくありません`); return v; };
  const up = (x, l) => { const v = imm(x, l); if (v < 0 || v > 0xFFFFF) err(l, `lui の値 ${v} は20ビット（0〜1048575）に入りません`); return v; };
  const off = (x, l) => { const v = imm(x, l); if (!(x in lab) && (v < -2048 || v > 2047)) err(l, `ずれ ${v} は12ビット（-2048〜2047）に入りません`); return v; };
  const prog = ins.map((z, i) => { const { op, a, l } = z, o = { l, t: z.t, pc: i * 4 }; const tgt = (x) => { if (!(x in lab)) err(l, `ラベル ${x} がありません`); return lab[x]; };
    if (op in R) return { ...o, k: 'R', op, rd: reg(a[0], l), rs1: reg(a[1], l), rs2: reg(a[2], l) }; const im = /^(add|and|or|xor|sll|srl|sra|slt)i$/.exec(op); if (im) { const v = imm(a[2], l); if (/^s[lr][la]$/.test(im[1]) && (v < 0 || v > 31)) err(l, `シフト幅 ${v} は 0〜31 にします`); if (v < -2048 || v > 2047) err(l, `即値 ${v} は12ビット（-2048〜2047）に入りません`); return { ...o, k: 'I', op: im[1], rd: reg(a[0], l), rs1: reg(a[1], l), imm: v }; }
    if (op === 'li' || op === 'la' || op === 'lui') return { ...o, k: 'L', rd: reg(a[0], l), imm: op === 'lui' ? up(a[1], l) << 12 : w32(imm(a[1], l), a[1], l) }; if (op === 'mv') return { ...o, k: 'I', op: 'add', rd: reg(a[0], l), rs1: reg(a[1], l), imm: 0 }; if (op === 'nop') return { ...o, k: 'I', op: 'add', rd: 0, rs1: 0, imm: 0 }; if (op === 'neg') return { ...o, k: 'R', op: 'sub', rd: reg(a[0], l), rs1: 0, rs2: reg(a[1], l) };
    if (op === 'lw' || op === 'sw') { const m = /^(-?\w*)\((\w+)\)$/.exec(a[1] || ''); if (!m) err(l, `${op} は「${op} レジスタ, ずれ(レジスタ)」と書きます`); const b = { rs1: reg(m[2], l), imm: m[1] ? off(m[1], l) : 0 }; return op === 'lw' ? { ...o, k: 'LW', rd: reg(a[0], l), ...b } : { ...o, k: 'SW', rs2: reg(a[0], l), ...b }; }
    if (op in B) return { ...o, k: 'B', op, rs1: reg(a[0], l), rs2: reg(a[1], l), to: tgt(a[2]) }; const sw = { bgt: 'blt', ble: 'bge' }[op]; if (sw) return { ...o, k: 'B', op: sw, rs1: reg(a[1], l), rs2: reg(a[0], l), to: tgt(a[2]) }; const z0 = { beqz: 'beq', bnez: 'bne', bltz: 'blt', bgez: 'bge' }[op]; if (z0) return { ...o, k: 'B', op: z0, rs1: reg(a[0], l), rs2: 0, to: tgt(a[1]) };
    if (op === 'j') return { ...o, k: 'J', rd: 0, to: tgt(a[0]) }; if (op === 'jal') return { ...o, k: 'J', rd: a.length > 1 ? reg(a[0], l) : 1, to: tgt(a.at(-1)) }; if (op === 'call') return { ...o, k: 'J', rd: 1, to: tgt(a[0]) }; if (op === 'ret') return { ...o, k: 'JR', rd: 0, rs1: 1, imm: 0 }; if (op === 'jr') return { ...o, k: 'JR', rd: 0, rs1: reg(a[0], l), imm: 0 }; if (op === 'ecall' || op === 'ebreak') return { ...o, k: 'E', op }; return err(l, `命令「${op}」は使えません`); });
  return { prog, lab, data };
}
export function newCPU(P) { const m = new Map(); P.data.forEach((v, i) => m.set(DATA + i * 4, v)); const x = new Array(32).fill(0); x[2] = 0x8000; return { pc: 0, x, m, out: '', n: 0, halt: !P.prog.length, log: [] }; }
// 1命令進める。どの部品が何を扱ったかを返す
export function stepCPU(P, s) {
  if (s.halt) return null; const i = P.prog[s.pc >> 2]; if (!i) { s.halt = true; return null; } const a = i.rs1 !== undefined ? s.x[i.rs1] : 0, b = i.rs2 !== undefined ? s.x[i.rs2] : 0; const t = { i, pc: s.pc, a, b, next: s.pc + 4 }; const rd = (r) => { if (!s.m.has(r) && (r & 3 || r < 0)) throw new Error(`${i.l}行目：番地 ${r} は読み書きできません（4の倍数にします）`); if (r & 3) throw new Error(`${i.l}行目：番地 ${r} は4の倍数ではありません`); };
  switch (i.k) { case 'R': t.alu = R[i.op](a, b); t.wb = t.alu; break; case 'I': t.alu = R[i.op](a, i.imm); t.wb = t.alu; break; case 'L': t.alu = i.imm; t.wb = i.imm; break; case 'LW': t.alu = a + i.imm | 0; rd(t.alu); t.mem = { a: t.alu, r: 1 }; t.wb = s.m.get(t.alu) ?? 0; break; case 'SW': t.alu = a + i.imm | 0; rd(t.alu); t.mem = { a: t.alu, w: 1, v: b }; s.m.set(t.alu, b); break; case 'B': t.alu = a - b | 0; t.taken = B[i.op](a, b); if (t.taken) t.next = i.to; break; case 'J': t.wb = s.pc + 4; t.next = i.to; t.taken = true; break; case 'JR': t.wb = s.pc + 4; t.next = a + i.imm & ~1; t.taken = true; break; case 'E': if (i.op === 'ebreak' || s.x[17] === 10) s.halt = true; else { s.out += s.x[17] === 11 ? String.fromCharCode(s.x[10]) : s.x[10] + (s.x[17] === 1 ? '' : '\n'); t.print = s.x[10]; } break; default: }
  if (i.rd) { s.x[i.rd] = t.wb | 0; t.rd = i.rd; } s.pc = t.next; s.n++; s.log.push(t); if (s.pc >> 2 >= P.prog.length) s.halt = true; return t;
}
export function runCPU(P, max = 20000) { const s = newCPU(P); while (!s.halt && s.n < max) stepCPU(P, s); return s; }
// 5段パイプライン（IF ID EX MEM WB）。分岐は EX で決まり，分岐しないと予測して先を取り込む
// 捨てるのは，分岐が EX にいるとき IF と ID にいる2命令（分岐自身が待った分は stall に数える）。いつも サイクル数＝命令数＋4＋stall＋flush
export function pipeline(log, { forward = true } = {}) {
  const rows = []; let pI = null;
  log.forEach((t, k) => {
    const i = t.i, use = [i.rs1, i.rs2].filter(r => r); const prev = rows[k - 1]; let IF = prev ? prev.ID : 1, why = '', flush = 0; if (prev && pI.taken) { flush = 2; IF = prev.EX + 1; }
    const ID = Math.max(IF + 1, prev ? prev.EX : 0); let EX = ID + 1;
    for (let j = k - 1; j >= 0 && j >= k - 4; j--) { const q = log[j].i; if (!q.rd || !use.includes(q.rd)) continue; if (rows.slice(j + 1, k).some((_, z) => log[j + 1 + z].i.rd === q.rd)) continue; const need = forward ? rows[j].EX + (q.k === 'LW' ? 2 : 1) : rows[j].EX + 3; if (need > EX) { EX = need; why = `${regName(q.rd)} を待つ（${q.k === 'LW' ? 'ロードの結果' : '前の命令の結果'}）`; } else if (forward && EX - rows[j].EX <= 2 && !why) why = `${regName(q.rd)} をフォワーディング`; }
    rows.push({ t, IF, ID, EX, MEM: EX + 1, WB: EX + 2, stall: EX - ID - 1, flush, why }); pI = t;
  });
  const cyc = rows.length ? rows.at(-1).WB : 0; return { rows, cycles: cyc, cpi: rows.length ? cyc / rows.length : 0, stalls: rows.reduce((s, r) => s + r.stall, 0), flushes: rows.reduce((s, r) => s + r.flush, 0) };
}
// キャッシュ。addrs：バイト番地の並び。blocks：ブロックの総数，ways：連想度，line：1ブロックのバイト数
export function cache(addrs, { blocks = 8, ways = 1, line = 16, policy = 'LRU' } = {}) {
  const sets = blocks / ways, S = Array.from({ length: sets }, () => []), full = [], seen = new Set(); let t = 0;
  const steps = addrs.map(a => { t++; const b = Math.floor(a / line), ix = b % sets, tag = Math.floor(b / sets), s = S[ix]; const h = s.find(e => e.tag === tag); const fi = full.indexOf(b); const inFull = fi >= 0; if (inFull) full.splice(fi, 1); full.push(b); if (full.length > blocks) full.shift(); let ev = null, type = 'hit'; if (h) { h.u = t; } else { type = !seen.has(b) ? 'cold' : inFull ? 'conflict' : 'capacity'; if (s.length >= ways) { const v = s.reduce((x, y) => ((policy === 'FIFO' ? x.i <= y.i : x.u <= y.u) ? x : y)); ev = v.tag; s.splice(s.indexOf(v), 1); } s.push({ tag, u: t, i: t, b }); } seen.add(b); return { a, b, set: ix, tag, off: a % line, hit: !!h, type, ev, snap: S.map(z => z.map(e => ({ tag: e.tag, b: e.b }))) }; });
  const hits = steps.filter(s => s.hit).length; return { steps, hits, rate: addrs.length ? hits / addrs.length : 0, sets };
}
export const CPU_PRESETS = [
  ['配列の合計', '.data\na: .word 3, 1, 4, 1, 5, 9\n.text\n    la   t0, a        # 配列の先頭\n    li   t1, 6        # 残りの個数\n    li   a0, 0        # 合計\nloop:\n    lw   t2, 0(t0)\n    add  a0, a0, t2   # 直前の lw の結果を使う\n    addi t0, t0, 4\n    addi t1, t1, -1\n    bnez t1, loop\n    ecall             # a0 を表示'],
  ['再帰で階乗', '    li   a0, 5\n    call fact\n    ecall\n    ebreak\nfact:\n    addi sp, sp, -8\n    sw   ra, 4(sp)\n    sw   a0, 0(sp)\n    li   t0, 1\n    ble  a0, t0, base\n    addi a0, a0, -1\n    call fact\n    lw   t1, 0(sp)\n    mul  a0, a0, t1\n    j    done\nbase:\n    li   a0, 1\ndone:\n    lw   ra, 4(sp)\n    addi sp, sp, 8\n    ret'],
  ['フィボナッチ（くり返し）', '    li   t0, 0\n    li   t1, 1\n    li   t2, 10\nloop:\n    add  t3, t0, t1\n    mv   t0, t1\n    mv   t1, t3\n    addi t2, t2, -1\n    bnez t2, loop\n    mv   a0, t0\n    ecall'],
  ['ハザードを見る', '    li   t0, 4096\n    li   t1, 7\n    sw   t1, 0(t0)\n    add  t2, t1, t1   # t1 は2つ前の結果\n    add  t3, t2, t1   # t2 は直前の結果\n    lw   t4, 0(t0)\n    add  t5, t4, t3   # ロードの直後に使う\n    beq  t5, t5, skip # 必ず分岐する\n    addi t6, zero, 99 # 取り込まれるが捨てられる\nskip:\n    mv   a0, t5\n    ecall'],
];
