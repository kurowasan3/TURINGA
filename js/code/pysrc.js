// Python の実行・トレースをする Python のプログラム（Pyodide の CPython の中で動く。CPython 3.12 以上でも動く）
//   sys.settrace で1行ごとに止まり，フレームと，そこから指されるオブジェクトを書き写す。形は cruntime.js のトレースと同じ。
export const FILE_VERSION = '0.1.1';
export const PY = String.raw`
import sys, io, ast, json, time, types, collections, traceback, re
_FILE = '<main>'
class _Stop(BaseException): pass
class _Out(io.TextIOBase):
    def __init__(self, lim): self.b = []; self.n = 0; self.lim = lim
    def writable(self): return True
    def write(self, s):
        self.b.append(s); self.n += len(s)
        if self.n > self.lim: raise _Stop('出力が多すぎます')
        return len(s)
    def value(self): return ''.join(self.b)

_PRIM = (int, float, bool, type(None), complex)
def _prim(x):
    if x is None: return {'v': 'None', 'nn': 1}
    if x is True or x is False: return {'v': int(x), 'b': 1}
    if isinstance(x, int): return {'v': x if abs(x) < 2**53 else str(x)[:200]}
    if isinstance(x, float): return {'v': x if x == x and abs(x) != float('inf') else repr(x), 'f': 1}
    return {'v': repr(x)[:80]}

class _Snap:
    def __init__(self, cap, caph): self.cap, self.caph = cap, caph
    def val(self, x, q):
        if isinstance(x, _PRIM): return _prim(x)
        if isinstance(x, str): return {'k': 'str', 'v': x[:400], 'n': len(x)}
        if isinstance(x, (types.FunctionType, types.BuiltinFunctionType, types.MethodType, type)): return {'v': '関数' if not isinstance(x, type) else 'クラス', 'fnv': 1}
        if isinstance(x, tuple) and len(x) <= 8 and all(isinstance(y, _PRIM) or isinstance(y, str) for y in x):
            return {'k': 'arr', 'cls': 'tuple', 'n': len(x), 'el': [self.val(y, q) for y in x]}
        i = id(x)
        if i not in q[0]: q[0][i] = x; q[1].append(i)
        return {'p': i, 'to': type(x).__name__}
    def obj(self, x, q):
        V, c = self.val, self.cap
        t = type(x).__name__
        def it(y): return [V(v, q) for _, v in zip(range(c), y)]
        if isinstance(x, (list, tuple, collections.deque, bytearray, bytes, range)): return {'k': 'arr', 'cls': t, 'n': len(x), 'el': it(x)}
        if isinstance(x, (set, frozenset)):
            try: y = sorted(x)
            except TypeError: y = x
            return {'k': 'set', 'n': len(x), 'el': it(y)}
        if isinstance(x, dict): return {'k': 'map', 'n': len(x), 'el': [{'k': 'st', 'ty': '', 'f': [['first', V(a, q)], ['second', V(b, q)]]} for _, (a, b) in zip(range(c), x.items())]}
        d = getattr(x, '__dict__', None)
        if d is None and hasattr(type(x), '__slots__'): d = {k: getattr(x, k) for k in type(x).__slots__ if hasattr(x, k)}
        if d is not None and not isinstance(x, types.ModuleType) and type(x).__module__ == '__main__': return {'k': 'st', 'ty': t, 'f': [[k, V(v, q)] for k, v in list(d.items())[:c]]}
        return {'v': repr(x)[:80]}

def _hide(k, v): return k.startswith('__') or isinstance(v, (types.ModuleType, types.FunctionType, types.BuiltinFunctionType, type)) or k in ('is_sorted', '_')

def _static(tree):
    loops, recs = [], []
    def src(n):
        try: return ast.unparse(n)
        except Exception: return ''
    def walk(n, d, fn):
        for c in ast.iter_child_nodes(n):
            if isinstance(c, (ast.FunctionDef, ast.Lambda)):
                nm = getattr(c, 'name', 'ラムダ')
                k = sum(1 for z in ast.walk(c) if isinstance(z, ast.Call) and ((isinstance(z.func, ast.Name) and z.func.id == nm) or (isinstance(z.func, ast.Attribute) and z.func.attr == nm)))
                if k: recs.append({'n': nm, 'l': c.lineno, 'calls': k})
                walk(c, 0, nm)
            elif isinstance(c, ast.For): loops.append({'l': c.lineno, 'kind': 'for', 'head': src(c.iter), 'depth': d, 'fn': fn}); walk(c, d + 1, fn)
            elif isinstance(c, ast.While): loops.append({'l': c.lineno, 'kind': 'while', 'head': src(c.test), 'depth': d, 'fn': fn}); walk(c, d + 1, fn)
            elif isinstance(c, (ast.ListComp, ast.SetComp, ast.GeneratorExp, ast.DictComp)):
                for i, g in enumerate(c.generators): loops.append({'l': c.lineno, 'kind': 'for', 'head': src(g.iter), 'depth': d + i, 'fn': fn})
                walk(c, d + len(c.generators), fn)
            else: walk(c, d, fn)
    walk(tree, 0, 'main')
    return {'loops': loops, 'recs': recs}

class _No(Exception): pass
_FN = {'min': min, 'max': max, 'abs': abs, 'len': len, 'int': int, 'float': float, 'ord': ord, 'sum': sum, 'range': range, 'bool': bool}
_NUM = (int, float, bool)
class _Flow:
    # 1つの文が読み書きするマスと変数を，実行の直前に求める。副作用がないと分かる式だけを計算し，少しでも分からなければ「不明」にする
    def __init__(self, tree):
        self.at = {}; self.ser = {}; self.nf = 0   # フレームの通し番号（id は使い回されるので）
        for s in ast.walk(tree):
            if not isinstance(s, ast.stmt) or isinstance(s, (ast.FunctionDef, ast.ClassDef)): continue
            body = getattr(s, 'body', None); end = max(body[0].lineno - 1, s.lineno) if isinstance(body, list) and body else s.end_lineno
            for l in range(s.lineno, end + 1): self.at.setdefault(l, []).append(s)
    def ev(self, n, env, f, R):
        E = lambda x: self.ev(x, env, f, R)
        self.k += 1
        if self.k > 4000: raise _No
        t = type(n)
        if t is ast.Constant: return n.value
        if t is ast.Name:
            if n.id in env: return env[n.id]
            if n.id in f.f_locals: v = f.f_locals[n.id]
            elif n.id in f.f_globals: v = f.f_globals[n.id]
            else: raise _No
            R.append('%d/%s' % (self.ser.get(id(f), 0), n.id)); return v
        if t is ast.Subscript:
            lo = len(R); b = E(n.value); mi = len(R); i = E(n.slice); self.drop(R, lo if type(b) is list else mi, len(R))   # 番地を求めるために読んだ分
            if type(b) not in (list, str, tuple) or type(i) is not int or not -len(b) <= i < len(b): raise _No
            if type(b) is list: R.append('%d:%d' % (id(b), i % len(b)))
            return b[i]
        if t is ast.BinOp:
            a, b = E(n.left), E(n.right)
            if type(a) not in _NUM or type(b) not in _NUM: raise _No
            o = type(n.op)
            if o is ast.Add: return a + b
            if o is ast.Sub: return a - b
            if o is ast.Mult: return a * b
            if o in (ast.FloorDiv, ast.Mod, ast.Div) and b: return a // b if o is ast.FloorDiv else a % b if o is ast.Mod else a / b
            raise _No
        if t is ast.UnaryOp:
            a = E(n.operand)
            if type(a) not in _NUM: raise _No
            o = type(n.op); return not a if o is ast.Not else -a if o is ast.USub else +a if o is ast.UAdd else ~a
        if t is ast.BoolOp:
            z = len(R)
            for x in n.values:
                self.drop(R, z, len(R)); v = E(x)
                if type(v) not in _NUM: raise _No
                if bool(v) != isinstance(n.op, ast.And): return v
            return v
        if t is ast.Compare:
            a = E(n.left)
            for o, x in zip(n.ops, n.comparators):
                b = E(x); o = type(o)
                if not (type(a) in _NUM and type(b) in _NUM or type(a) is str and type(b) is str): raise _No
                if o is ast.Eq: r = a == b
                elif o is ast.NotEq: r = a != b
                elif o is ast.Lt: r = a < b
                elif o is ast.LtE: r = a <= b
                elif o is ast.Gt: r = a > b
                elif o is ast.GtE: r = a >= b
                else: raise _No
                if not r: return False
                a = b
            return True
        if t is ast.IfExp:
            lo = len(R); c = E(n.test); self.drop(R, lo, len(R)); return E(n.body) if c else E(n.orelse)
        if t is ast.Tuple: return tuple(E(x) for x in n.elts)
        if t in (ast.GeneratorExp, ast.ListComp):
            if len(n.generators) != 1: raise _No
            g = n.generators[0]; lo = len(R); it = E(g.iter); self.drop(R, lo, len(R)); sg = []
            if type(it) is not range or len(it) > 400 or type(g.target) is not ast.Name or g.is_async: raise _No
            r = []
            for v in it:
                e2 = dict(env); e2[g.target.id] = v
                lo = len(R); c = all(self.ev(c, e2, f, R) for c in g.ifs); self.drop(R, lo, len(R))
                if c: lo = len(R); r.append(self.ev(n.elt, e2, f, R)); sg.append((lo, len(R)))
            self.seg = sg; return r
        if t is ast.Call and type(n.func) is ast.Name and n.func.id in _FN and not n.keywords and n.func.id not in f.f_locals and n.func.id not in f.f_globals:
            a, sg, l0 = [], [], len(R)
            for x in n.args: lo = len(R); self.seg = None; a.append(E(x)); sg.append((lo, len(R)))
            if len(a) == 1 and type(a[0]) in (list, tuple): sg = self.seg if type(n.args[0]) in (ast.GeneratorExp, ast.ListComp) else None
            q = a[0] if len(a) == 1 and type(a[0]) in (list, tuple) else a
            if n.func.id == 'len':
                if len(a) != 1 or type(a[0]) not in (list, str, tuple): raise _No
            elif n.func.id in ('int', 'float', 'ord'):
                if len(a) != 1 or type(a[0]) not in _NUM + (str,): raise _No
            elif not a or len(q) > 400 or not all(type(x) in _NUM for x in q): raise _No
            elif q is not a and type(q) is list and sg is None: self.drop(R, l0, len(R)); sg = [(len(R) + i, len(R) + i + 1) for i in range(len(q))]; R.extend('%d:%d' % (id(q), i) for i in range(len(q)))
            try: v = _FN[n.func.id](*a)
            except Exception: raise _No
            if n.func.id in ('len', 'range'): self.drop(R, l0, len(R))
            elif n.func.id in ('min', 'max'):   # 選ばれなかった側を除く（同じ値なら，Python と同じく先のもの）
                if sg is None: self.dr.append(None)
                else:
                    k = next((i for i, x in enumerate(q) if x is v or x == v), 0)
                    for i, (lo, hi) in enumerate(sg):
                        if i != k: self.drop(R, lo, hi)
            return v
        raise _No
    def drop(self, R, lo, hi):
        if R is self.main and lo < hi: self.dr.append((lo, hi))
    def outside(self, s, f):
        # 計算はできないが，数・文字列と，入力などの組み込み関数だけを使う文：表とは関係のない値。使った変数の名前を返す
        if isinstance(s, ast.For): ts, v = [s.target], s.iter
        elif isinstance(s, ast.Assign): ts, v = s.targets, s.value
        else: return None
        if not all(isinstance(z, (ast.Name, ast.Tuple, ast.expr_context)) for t in ts for z in ast.walk(t)): return None
        r = []
        for z in ast.walk(v):
            if isinstance(z, (ast.NamedExpr, ast.Lambda, ast.comprehension, ast.Await)): return None
            if not isinstance(z, ast.Name): continue
            for d in (f.f_locals, f.f_globals):
                if z.id in d:
                    if not isinstance(d[z.id], _NUM + (str,)): return None
                    r.append('%d/%s' % (self.ser.get(id(f), 0), z.id)); break
            else:
                if z.id not in ('input', 'int', 'float', 'str', 'map', 'range', 'list', 'tuple', 'reversed', 'enumerate', 'zip', 'abs', 'len', 'ord', 'chr'): return None
        return r
    def names(self, s):
        W = []
        def go(n):
            if isinstance(n, ast.Name) and isinstance(n.ctx, (ast.Store, ast.Del)): W.append(n.id)
            for c in ast.iter_child_nodes(n):
                if not isinstance(c, ast.stmt) or c.lineno == s.lineno: go(c)
        go(s); return W
    def __call__(self, f, l):
        ss = self.at.get(l, [])
        if not ss: return None
        self.k = 0; R, W = [], []; self.main, self.dr, self.seg = R, [], None
        try:
            if len(ss) != 1: raise _No
            s = ss[0]
            if isinstance(s, (ast.If, ast.While)) and s.body[0].lineno > l:
                return ([], [], 0) if not any(isinstance(z, (ast.Call, ast.NamedExpr)) for z in ast.walk(s.test)) else ([], self.names(s), 1)
            if isinstance(s, (ast.Pass, ast.Break, ast.Continue)): return ([], [], 0)
            if not isinstance(s, (ast.Assign, ast.AugAssign)) or s.end_lineno != s.lineno: raise _No
            aug = isinstance(s, ast.AugAssign)
            def tgt(t):
                if type(t) is ast.Name:
                    W.append('%d/%s' % (self.ser.get(id(f), 0), t.id))
                    if aug: R.append(W[-1])
                elif type(t) is ast.Subscript:
                    b, i = self.ev(t.value, {}, f, []), self.ev(t.slice, {}, f, [])
                    if type(b) is not list or type(i) is not int or not -len(b) <= i < len(b): raise _No
                    W.append('%d:%d' % (id(b), i % len(b)))
                    if aug: R.append(W[-1])
                elif type(t) is ast.Tuple:
                    # a, d[a] = … のように，先に入れた変数を後の添字に使うと，実行の前には決まらない
                    if any(type(x) is not ast.Name for x in t.elts) and any(type(x) is ast.Name for x in t.elts): raise _No
                    for x in t.elts: tgt(x)
                else: raise _No
            for t in ([s.target] if aug else s.targets): tgt(t)
            if len(W) > 1 and not aug and len(s.targets) > 1: raise _No
            self.ev(s.value, {}, f, R)
            sr = None if None in self.dr or len(R) > 400 else list(dict.fromkeys(x for i, x in enumerate(R) if not any(lo <= i < hi for lo, hi in self.dr)))
            return (list(dict.fromkeys(R))[:400], W, 0, sr)
        except _No:
            if len(ss) == 1:
                r = self.outside(ss[0], f)
                if r is not None: return (r, ['%d/%s' % (self.ser.get(id(f), 0), x) for x in self.names(ss[0])], 0)
            return ([], ['%d/%s' % (self.ser.get(id(f), 0), x) for s in ss for x in self.names(s)], 1)

def _run(src, stdin='', mode='run', max_steps=2000, max_out=4000000, cap=400, caph=300, time_limit=10):
    res = {'ok': True, 'out': '', 'err': '', 'warns': [], 'steps': [], 'inv': [], 'ops': 0, 'heap': 0, 'stack': 0, 'leaks': [], 'dirs': []}
    lines = src.split('\n')
    inv = {}
    for i, s in enumerate(lines):
        m = re.match(r'^(.*?)#\s*@(inv|view)\s+(.*)$', s)
        if not m: continue
        if m.group(2) == 'view': res['dirs'].append({'l': i + 1, 'v': m.group(3).strip()}); continue
        j = i + 1
        if not m.group(1).strip():
            while j < len(lines) and (not lines[j].strip() or lines[j].strip().startswith('#')): j += 1
        else: j = i
        try: inv.setdefault(j + 1, []).append({'l': i + 1, 'src': m.group(3).strip(), 'c': compile(m.group(3).strip(), '<inv>', 'eval'), 'n': 0, 'ng': 0, 'at': []})
        except SyntaxError as e: res['ok'] = False; res['error'] = {'kind': 'compile', 'msg': '不変条件の式が正しくありません：' + str(e.msg), 'line': i + 1}; return res
    try:
        tree = ast.parse(src, _FILE); code = compile(tree, _FILE, 'exec'); res['static'] = _static(tree)
    except SyntaxError as e:
        res['ok'] = False; res['error'] = {'kind': 'compile', 'msg': '文法の誤り：' + str(e.msg), 'line': e.lineno or 1, 'col': e.offset}; return res
    out, err = _Out(max_out), _Out(100000)
    if 'random' in sys.modules: sys.modules['random'].seed()   # 実行のたびに控えたメモリへ戻すので，乱数の種だけは毎回変える
    g = {'__name__': '__main__', '__builtins__': __builtins__, 'is_sorted': lambda a, lo=0, hi=None: all(a[i] <= a[i + 1] for i in range(lo, (len(a) if hi is None else hi) - 1))}
    mod = types.ModuleType('__main__'); mod.__dict__.update(g); g = mod.__dict__
    old = sys.stdin, sys.stdout, sys.stderr, sys.modules.get('__main__')
    sn = _Snap(cap, caph); steps = res['steps']; cnt = [0]; t0 = time.perf_counter()
    def check(f, l):
        for v in inv.get(l, ()):
            v['n'] += 1
            try: ok = bool(eval(v['c'], f.f_globals, dict(f.f_locals)))
            except Exception as e: ok = False; v['err'] = type(e).__name__ + ': ' + str(e)
            if not ok:
                v['ng'] += 1
                if len(v['at']) < 20: v['at'].append(len(steps) if mode == 'trace' else v['n'])
    flow = _Flow(tree) if mode == 'trace' else None; pend = {}
    def snap(f, ev, l, rv=None):
        fs = []; q = ({}, [])
        z = f
        while z:
            if z.f_code.co_filename == _FILE: fs.append(z)
            z = z.f_back
        fs.reverse(); fr = []; glob = []
        for z in fs:
            top = z.f_code.co_name == '<module>'
            vs = [[k, sn.val(v, q), type(v).__name__] for k, v in list(z.f_locals.items()) if not _hide(k, v) and not k.startswith('.')]
            n = z.f_code.co_argcount
            nm = {'<module>': 'main', '<lambda>': 'ラムダ', '<listcomp>': '内包表記', '<genexpr>': '内包表記'}.get(z.f_code.co_name, z.f_code.co_name)
            fr.append({'fn': nm, 'fp': id(z), 'l': l if z is f else z.f_lineno, 'v': vs, 'ps': list(z.f_code.co_varnames[:n])})
        hp = []; i = 0
        while i < len(q[1]) and i < caph:
            a = q[1][i]; i += 1; x = q[0][a]
            hp.append({'a': a, 'ty': type(x).__name__, 'v': sn.obj(x, q)})
        o = {'l': l, 'fr': fr, 'g': glob, 'hp': hp, 'on': out.n, 'N': cnt[0], 'rd': [], 'wr': []}
        z = pend.pop(id(f), None) if ev != 'call' else None
        o['rc'], o['wc'] = (z[0], z[1]) if z else ([], [])
        if z and z[2]: o['rx'] = 1
        if z and len(z) > 3: o['sr'] = z[3]
        if ev: o['ev'] = ev
        if ev == 'ret' and rv is not None: o['rv'] = repr(rv)[:60]
        steps.append(o)
        if len(steps) >= max_steps: res['truncated'] = True; raise _Stop('max')
    def tr(f, ev, arg):
        if f.f_code.co_filename != _FILE: return None
        if ev == 'call' and flow: flow.nf += 1; flow.ser[id(f)] = flow.nf
        if ev == 'line':
            cnt[0] += 1
            if inv: check(f, f.f_lineno)
            if mode == 'trace':
                snap(f, None, f.f_lineno)
                if f.f_code.co_name == '<module>' or not f.f_code.co_name.startswith('<'):
                    z = flow(f, f.f_lineno)
                    if z: pend[id(f)] = z
            elif not cnt[0] & 4095 and time.perf_counter() - t0 > time_limit: raise _Stop('time')
        elif mode == 'trace' and f.f_code.co_name not in ('<module>',) and not f.f_code.co_name.startswith('<'):
            if ev == 'call': snap(f, 'call', f.f_lineno)
            elif ev == 'return': snap(f, 'ret', f.f_lineno, arg)
        return tr
    tm = None
    if mode == 'mem':
        try:
            import tracemalloc as tm; tm.start()
        except Exception: tm = None
    try:
        sys.stdin, sys.stdout, sys.stderr = io.StringIO(stdin), out, err; sys.modules['__main__'] = mod
        if mode in ('trace', 'count') or (inv and mode == 'run'): sys.settrace(tr)
        exec(code, g)
    except _Stop as e:
        if str(e) != 'max': res['ok'] = False; res['error'] = {'kind': 'limit', 'msg': '時間の上限を超えました（無限ループか，計算量が大きすぎます）' if str(e) == 'time' else str(e), 'line': 0}
    except SystemExit as e: res['code'] = e.code if isinstance(e.code, int) else 0
    except BaseException as e:
        sys.settrace(None)
        tb = [x for x in traceback.extract_tb(e.__traceback__) if x.filename == _FILE]
        J = {'MemoryError': 'メモリが足りません（使えるのは全部で約500MBまで）', 'IndexError': '添字が範囲外です', 'KeyError': 'その鍵は辞書にありません', 'ZeroDivisionError': '0 で割りました', 'NameError': '名前が定義されていません', 'TypeError': '型が合いません', 'RecursionError': '再帰が深すぎます（上限 1000 段ほど。止まらない再帰かもしれません）', 'ValueError': '値が正しくありません', 'AttributeError': 'その属性はありません', 'EOFError': '入力が足りません（input() が読むものがありません）', 'AssertionError': 'assert の条件が成り立ちません', 'ModuleNotFoundError': 'そのモジュールは使えません（標準ライブラリだけが入っています）', 'UnboundLocalError': '値を入れる前の変数を使いました'}
        n = type(e).__name__
        res['ok'] = False; res['error'] = {'kind': 'runtime', 'msg': J.get(n, '実行時エラー') + '（' + n + (': ' + str(e) if str(e) else '') + '）', 'line': tb[-1].lineno if tb else 0}
        res['where'] = [x.name for x in tb[-8:]]
    finally:
        sys.settrace(None); sys.stdin, sys.stdout, sys.stderr = old[:3]
        if old[3] is not None: sys.modules['__main__'] = old[3]
    if tm: res['heap'] = tm.get_traced_memory()[1]; tm.stop()
    res['ms'] = (time.perf_counter() - t0) * 1000
    res['out'], res['err'], res['ops'] = out.value(), err.value(), cnt[0]
    res['inv'] = [{k: v for k, v in x.items() if k != 'c'} for l in inv.values() for x in l]
    return res

def _api(s):
    a = json.loads(s); return json.dumps(_run(**a), ensure_ascii=False)
`;
