// 内蔵の C/C++ 実行系（後半）：仮想メモリ・標準ライブラリ・実行・トレース
//   番地：0x1000〜 グローバルと文字列／1MB〜 ヒープ／いちばん上の 8MB がスタック。
//   SH（影のメモリ）：0=使えない 1=値が入っている 2=解放済み 3=確保したがまだ値がない 4=まだ宣言に来ていない変数（トレースで隠す）
import { compileC, CErr, SCAN, tname, size, isLinear, isTree, isMap, isStr, agg } from './cparse.js';
export { CErr, compileC };
export const FILE_VERSION = '0.1.4';

const MEM = 64 << 20, STK = 8 << 20, HEAP0 = 1 << 20;
let pool = null;
function buffers() {
  if (!pool) { const b = new ArrayBuffer(MEM); pool = { b, U8: new Uint8Array(b), SH: new Uint8Array(MEM), hi: MEM, lo: MEM }; } else { pool.U8.fill(0, 0, pool.hi); pool.SH.fill(0, 0, pool.hi); pool.U8.fill(0, pool.lo); pool.SH.fill(0, pool.lo); }
  return pool;
}

const RT = String.raw`
const {b,U8,SH}=H.pool, I8=new Int8Array(b),I16=new Int16Array(b),U16=new Uint16Array(b),I32=new Int32Array(b),U32=new Uint32Array(b),F32=new Float32Array(b),F64=new Float64Array(b),B64=new BigInt64Array(b),BU64=new BigUint64Array(b);
const TY=H.types,SZ=TY.map(H.size),OPS=H.ops,EQS=H.eqs,DTR=H.dtors;
let N=0,L=0,SP=H.MEM,HP=H.HEAP0,LIM=2e6,DEPTH=0,live=0,peakH=0,minSP=H.MEM,cpp=0;
const FS=[],ST={},BLK=new Map(),LAM=[null],CO=[null];
let OUT=[],OUTN=0,ERR='',PR=6,FX=0,SW=0,SF=' ',IN=H.stdin,IP=0,OKIN=1;
const TRC=H.trace,RD=[],WR=[];
class RE extends Error{constructor(m,k){super(m);this.line=L;this.kind=k||'runtime';}}
const fail=(m)=>{throw new RE(m);};
const WARN=H.warns,wk=new Set();
const warn=(m,l)=>{l=l||L;const k=m+l;if(!wk.has(k)&&wk.size<20){wk.add(k);WARN.push({l,m});}};
const hex=(a)=>'0x'+a.toString(16);
function bad(a,n){
  if(a>=0&&a<4096)fail(a===0?'NULL ポインタの先を読み書きしました（セグメンテーション違反）':'正しくない番地 '+hex(a)+' を読み書きしました（NULL に近い番地です）');
  if(a%n)fail('番地 '+hex(a)+' は '+n+' バイト境界にそろっていません');
  const s=SH[a];if(s&&s!==2&&!SH[a+n-1])part(a,n);
  if(s>=3){warn('値を入れる前の変数・領域を読みました（中身は決まっていません）');return;}
  if(s===2)fail('解放済みのメモリ '+hex(a)+' を使いました（use after free）');
  if(a>=H.MEM-H.STK)fail('スタックの範囲外 '+hex(a)+' を読み書きしました（配列の添字のはみ出しか，終わった関数の変数を指すポインタです）');
  fail('確保していないメモリ '+hex(a)+' を読み書きしました（配列の範囲外かもしれません）');
}
const badw=(a,n)=>{if(SH[a]<3||a%n)bad(a,n);if(!SH[a+n-1])part(a,n);};
const part=(a,n)=>fail('番地 '+hex(a)+' からの '+n+' バイトが，確保した範囲をはみ出しています（malloc の大きさに sizeof を掛け忘れていませんか）');
// n バイトをまとめて使う前の検査（memset・memcpy・構造体の代入）
const span=(a,n,w)=>{if(a<4096)bad(a,1);const s=SH[a];if(s===0||s===2)bad(a,1);const u=SH.subarray(a,a+n);if(u.indexOf(0)>=0)fail(w+'が確保した範囲をはみ出しています');if(u.indexOf(2)>=0)fail(w+'が解放済みのメモリを使いました（use after free）');};
// 文字列リテラルの場所（書きかえは未定義動作）
const RO=H.ro,GE=H.gend,rom=()=>fail('文字列リテラルは書きかえられません（未定義動作です）。書きかえるなら char s[] = "…" と配列にします');
const R=(a)=>{if(TRC)RD.push(a);};
// 読んだが，値にはならなかったもの（max・min で負けた側，?: の条件，番地の計算）の範囲。da は，式を計算している間に読んだ分をすべて印づける
const DRP=[],dr=(a,b)=>{if(a<b)DRP.push(a,b);},da=(n,v)=>{dr(n,RD.length);return v;},kept=(m)=>{if(m>64)return null;const o=[];for(let k=0;k<m;k++){let x=1;for(let j=0;j<DRP.length;j+=2)if(k>=DRP[j]&&k<DRP[j+1]){x=0;break;}if(x)o.push(RD[k]);}return o;};
const li1=(a)=>{if(SH[a]!==1)bad(a,1);R(a);return I8[a];},lu1=(a)=>{if(SH[a]!==1)bad(a,1);R(a);return U8[a];},li2=(a)=>{if(SH[a]!==1||a&1||!SH[a+1])bad(a,2);R(a);return I16[a>>1];},lu2=(a)=>{if(SH[a]!==1||a&1||!SH[a+1])bad(a,2);R(a);return U16[a>>1];};
const li4=(a)=>{if(SH[a]!==1||a&3||!SH[a+3])bad(a,4);R(a);return I32[a>>2];},lu4=(a)=>{if(SH[a]!==1||a&3||!SH[a+3])bad(a,4);R(a);return U32[a>>2];},li8=(a)=>{if(SH[a]!==1||a&7||!SH[a+7])bad(a,8);R(a);return B64[a>>3];},lu8=(a)=>{if(SH[a]!==1||a&7||!SH[a+7])bad(a,8);R(a);return BU64[a>>3];};
const lf4=(a)=>{if(SH[a]!==1||a&3||!SH[a+3])bad(a,4);R(a);return F32[a>>2];},lf8=(a)=>{if(SH[a]!==1||a&7||!SH[a+7])bad(a,8);R(a);return F64[a>>3];},lp=(a)=>{if(SH[a]!==1||a&7||!SH[a+7])bad(a,8);R(a);return F64[a>>3];};
const mk=(a,n)=>{if(a<GE&&RO[a])rom();if(SH[a]!==1){badw(a,n);SH.fill(1,a,a+n);}else if(a%n)bad(a,n);if(TRC)WR.push(a);};
const si1=(a,v)=>{mk(a,1);return I8[a]=v;},su1=(a,v)=>{mk(a,1);return U8[a]=v;},si2=(a,v)=>{mk(a,2);return I16[a>>1]=v;},su2=(a,v)=>{mk(a,2);return U16[a>>1]=v;},si4=(a,v)=>{mk(a,4);return I32[a>>2]=v;},su4=(a,v)=>{mk(a,4);return U32[a>>2]=v;};
const si8=(a,v)=>{mk(a,8);return B64[a>>3]=v;},su8=(a,v)=>{mk(a,8);return BU64[a>>3]=v;},sf4=(a,v)=>{mk(a,4);return F32[a>>2]=v;},sf8=(a,v)=>{mk(a,8);return F64[a>>3]=v;},sp=(a,v)=>{mk(a,8);return F64[a>>3]=v;};
// 番地・関数・イテレータは F64 で持つ（2^53 までの整数を正確に表せる）
const z0=(a,n)=>{U8.fill(0,a,a+n);SH.fill(1,a,a+n);return a;};
const dcl=(a,n)=>{SH.fill(3,a,a+n);};
const kil=(a,n)=>{SH.fill(4,a,a+n);};
const redz=(a,n)=>{SH.fill(0,a-16,a);SH.fill(0,a+n,a+n+16);};   // 配列の前後に，触ると分かるすきまを置く
function enter(id,fr,l){
  if(SP-fr<H.MEM-H.STK)fail('スタックオーバーフロー：関数の呼び出しが深すぎるか，関数の中の配列が大きすぎます');
  SP-=fr;if(SP<minSP)minSP=SP;SH.fill(TRC?4:3,SP,SP+fr);FS.push({id,fp:SP,fr,l});DEPTH++;return SP;
}
function leave(fp){const f=FS.pop();SH.fill(0,fp,fp+f.fr);SP=fp+f.fr;DEPTH--;}
let TF=0;const tmpf=(n)=>{if(!TF)TF=hal(65536,'cpp');return TF;};
function tick(){if(N>LIM){LIM=N+2e6;if(N>H.maxOps)throw new RE('計算の回数が上限（'+H.maxOps.toLocaleString('en')+' 回）を超えました（無限ループか，計算量が大きすぎます）','limit');if(H.now()>H.deadline)throw new RE('時間の上限を超えました（無限ループか，計算量が大きすぎます）','limit');}}
const ov4=(r,l)=>{if(r!==(r|0)&&Number.isFinite(r)){warn('int の計算があふれました（'+r+'）。C では未定義の動作です。long long を使います',l);}return r|0;};
const mul4=(x,y,l)=>{const r=x*y;if(r>2147483647||r<-2147483648){warn('int の掛け算があふれました（'+x+' × '+y+'）。long long を使います',l);return Math.imul(x,y);}return r|0;};
const md4=(x,y,l)=>{if(y===-1&&x===-2147483648)warn('INT_MIN % -1 は商があふれるので，C では未定義の動作です',l);return x%y|0;};
const shl4=(x,y,l)=>{sh(y,l);if(x<0)warn('負の数 '+x+' の左シフトは，C では未定義の動作です',l);else if(y>=0&&y<32&&x*2**y>2147483647)warn('int の左シフトがあふれました（'+x+' << '+y+'）。C では未定義の動作です。unsigned を使います',l);return x<<y;};
const sh8=(y,l)=>{if(y<0n||y>63n)warn('シフトの幅 '+y+' が型の幅を超えています',l);return y&63n;};
const shl8=(x,y,l)=>{if(x<0n)warn('負の数 '+x+' の左シフトは，C では未定義の動作です',l);else if(y>=0n&&y<64n&&x<<y>9223372036854775807n)warn('long long の左シフトがあふれました。C では未定義の動作です',l);return x;};
const ov8=(r,l)=>{const v=BigInt.asIntN(64,r);if(v!==r)warn('long long の計算があふれました',l);return v;};
const nz=(y,l)=>{if(y==0){L=l;fail('0 で割りました');}return y;};
const sh=(y,l)=>{if(y<0||y>31)warn('シフトの幅 '+y+' が型の幅を超えています',l);return y;};
const f2u=(x)=>{const t=Math.trunc(x);if(!(t>=0&&t<4294967296))warn('小数 '+x+' は unsigned int に入りません（変換の結果は決まっていません）');return t>>>0;};
const f2i=(x)=>{const t=Math.trunc(x);if(!(t>=-2147483648&&t<=2147483647))warn('小数 '+x+' は int に入りません');return Math.trunc(x)|0;};
const f2I=(x,u)=>{const t=Math.trunc(x);if(!(u?t>=0&&t<2**64:t>=-(2**63)&&t<2**63))warn('小数 '+x+' は long long に入りません（変換の結果は決まっていません）');return Number.isFinite(t)?BigInt(t):0n;};
const ati=(s,l)=>{const m=/^\s*([+-]?\d+)/.exec(s),v=m?Number(m[1]):0;if(v!==(v|0))warn('atoi：'+m[1]+' は int に入りません',l);return v|0;};
const ix=(i,n,l)=>{if(i<0||i>=n){L=l;fail('配列の添字 '+i+' は範囲外です（要素は '+n+' 個，使えるのは 0〜'+(n-1)+'）');}return i;};
// ---- 文字列
const cstr=(a)=>{let s='';if(a<4096)bad(a,1);for(;;a++){if(SH[a]!==1)bad(a,1);const c=U8[a];if(!c)return s;s+=String.fromCharCode(c);if(s.length>1e7)fail('文字列の終わり \\0 が見つかりません');}};
const scp=(a,s)=>{for(let i=0;i<s.length;i++)su1(a+i,s.charCodeAt(i));su1(a+s.length,0);return a;};
const sarr=(a,n,s)=>{z0(a,n);for(let i=0;i<s.length&&i<n;i++)U8[a+i]=s.charCodeAt(i);};
const sget=(a)=>{const d=F64[a>>3],n=I32[a+8>>2];N+=n>>3;let s='';for(let i=0;i<n;i+=4096)s+=String.fromCharCode.apply(null,U8.subarray(d+i,d+Math.min(n,i+4096)));return s;};
const sset=(a,s)=>{if(SH[a]!==1)z0(a,24);const n=s.length;if(n>I32[a+12>>2])grow(a,1,n,1);const d=F64[a>>3];for(let i=0;i<n;i++)U8[d+i]=s.charCodeAt(i);if(n)SH.fill(1,d,d+n);I32[a+8>>2]=n;N+=n>>3;if(TRC)WR.push(a);return a;};
const sadd=(a,s)=>{const n=I32[a+8>>2],m=n+s.length;if(m>I32[a+12>>2])grow(a,1,Math.max(m,2*n),1);const d=F64[a>>3]+n;for(let i=0;i<s.length;i++)U8[d+i]=s.charCodeAt(i);SH.fill(1,d,d+s.length);I32[a+8>>2]=m;N+=s.length;if(TRC)WR.push(d);return a;};
const ssub=(a,i,n,l)=>{const s=sget(a);if(i>s.length){L=l;fail('substr の始まり '+i+' が文字列の長さ '+s.length+' を超えています');}return n===undefined||n<0?s.slice(i):s.substr(i,n);};
const sins=(a,i,t)=>{const s=sget(a);sset(a,s.slice(0,i)+t+s.slice(i));};const serb=(a,i,n)=>{const s=sget(a);sset(a,s.slice(0,i)+s.slice(i+n));};
const cst0=(a)=>{const n=I32[a+8>>2];if(n+1>I32[a+12>>2])grow(a,1,n+1,1);const d=F64[a>>3];U8[d+n]=0;SH[d+n]=1;return d;};
const scmp=(x,y)=>x<y?-1:x>y?1:0;const schr=(a,c)=>{const i=cstr(a).indexOf(String.fromCharCode(c&255));return i<0?0:a+i;};
// ---- ヒープ
function hal(n,kind,ty,l){
  n=Math.max(n,0);const s=Math.ceil(n/16)*16||16;if(HP+s+16>H.MEM-H.STK-65536)fail('メモリが足りません（ヒープの上限 55MB を超えました）');
  const a=HP;HP+=s+16;live+=n;if(live>peakH)peakH=live;SH.fill(3,a,a+n);BLK.set(a,{n,kind,ty:ty??-1,l});return a;
}
function hfr(a){const k=BLK.get(a);SH.fill(2,a,a+k.n);live-=k.n;k.dead=1;if(k.kind==='cpp'||!TRC)BLK.delete(a);if(a+(Math.ceil(k.n/16)*16||16)+16===HP&&k.kind==='cpp'){SH.fill(0,a,a+k.n);HP=a;}}
const big=(n)=>{n=Number(n);if(n<0||n>5e7)fail('確保する大きさ '+n+' バイトが正しくありません');return n;};
const mal=(n,l)=>hal(big(n),'malloc',-1,l),cal=(n,l)=>{const a=hal(big(n),'malloc',-1,l);z0(a,Number(n));return a;};
const rea=(a,n,l)=>{const r=hal(big(n),'malloc',a?BLK.get(a)?.ty:-1,l);if(a){const k=BLK.get(a);if(!k||k.dead)fail('realloc に渡したポインタが正しくありません');const m=Math.min(k.n,Number(n));U8.copyWithin(r,a,a+m);SH.copyWithin(r,a,a+m);hfr(a);}return r;};
const nw=(t,s,l)=>hal(s,'new',t,l);
const nwa=(t,n,s,l,z,dc)=>{n=big(n);const a=hal(n*s,'new[]',t,l);if(z)z0(a,n*s);if(dc){for(let i=0;i<n;i++)dc(a+i*s);}N+=n;return a;};
function del(a,how,l,t){
  if(!a)return;L=l;const k=BLK.get(a);const w=how===2?'free':how?'delete[]':'delete';
  if(!k||k.kind==='cpp'){if(SH[a]===2)fail('同じメモリを2回解放しました（double free）：'+hex(a));fail(w+' に，確保した先頭ではない番地 '+hex(a)+' を渡しました');}
  if(k.dead)fail('同じメモリを2回解放しました（double free）：'+hex(a));
  const want={malloc:'free','new':'delete','new[]':'delete[]'}[k.kind];if(w!==want)warn(k.kind+' で確保したメモリは '+want+' で解放します（'+w+' を使っています）',l);
  if(t!==undefined&&how<2){const s=SZ[t];for(let i=0;i<(how?k.n/s:1);i++)dsT(t,a+i*s);}
  hfr(a);
}
const tyb=(a,t)=>{const k=BLK.get(a);if(k&&k.ty<0)k.ty=t;return a;};
const neg=(n,w)=>{if(n<0)fail(w+' の大きさ '+n+' が正しくありません');};
const mset=(a,v,n)=>{neg(n,'memset');if(n){if(a<GE&&RO[a])rom();span(a,n,'memset ');U8.fill(v,a,a+n);SH.fill(1,a,a+n);N+=n>>2;if(TRC)WR.push(a);}return a;};
const mcpy=(a,c,n,mv)=>{neg(n,mv?'memmove':'memcpy');if(n){const w=mv?'memmove ':'memcpy ';if(a<GE&&RO[a])rom();span(a,n,w);span(c,n,w);if(!mv&&a!==c&&a<c+n&&c<a+n)warn('memcpy の写す元と先が重なっています（未定義動作です。memmove を使います）');U8.copyWithin(a,c,c+n);SH.copyWithin(a,c,c+n);N+=n>>2;if(TRC){WR.push(a);RD.push(c);}}return a;};
const rep=(a,n,s,f)=>{for(let i=0;i<n;i++)f(a+i*s);};
// ---- 型ごとの値の扱い（TY の番号で）
const K=TY.map(t=>t.k==='int'?(t.u?'u':'i')+t.s:t.k==='flt'?'f'+t.s:H.agg(t)?'A':'p');
const LD={i1:li1,u1:lu1,i2:li2,u2:lu2,i4:li4,u4:lu4,i8:li8,u8:lu8,f4:lf4,f8:lf8,p:lp,A:(a)=>a},STO={i1:si1,u1:su1,i2:si2,u2:su2,i4:si4,u4:su4,i8:si8,u8:su8,f4:sf4,f8:sf8,p:sp};
const ld=(t)=>LD[K[t]],put=(t,a,v)=>{if(K[t]==='A')cpT(t,a,v);else STO[K[t]](a,v);},AT=(t)=>H.tid(t);
const raw=(d,s,n)=>{U8.copyWithin(d,s,s+n);SH.copyWithin(d,s,s+n);if(TRC){WR.push(d);RD.push(s);}};
const POD=TY.map(t=>H.pod(t)),LIN=TY.map(t=>H.isLinear(t)),TRE=TY.map(t=>H.isTree(t));
const EL=TY.map(t=>t.of?AT(t.of):-1),FL=TY.map(t=>t.k==='struct'&&t.fields?t.fields.map(f=>[f.off,AT(f.t)]):null),KT=TY.map(t=>H.isTree(t)?AT(t.args[0]):-1),VT=TY.map(t=>H.isMap(t)?AT(t.args[1]):-1),VO=TY.map(t=>H.isMap(t)?t.node.fields[1].off:0);
function inT(t,a){const y=TY[t];if(LIN[t])z0(a,24);else if(TRE[t]){z0(a,8);}else if(y.k==='arr')for(let i=0;i<y.n;i++)inT(EL[t],a+i*SZ[EL[t]]);else if(FL[t])for(const[o,f]of FL[t]){if(POD[f])continue;inT(f,a+o);}return a;}
// まとまった値の写し元・写し先の検査（NULL・解放済み・範囲外）
const okA=(t,a)=>{const s=SH[a];if(s===0||s===2)bad(a,1);const e=SH[a+SZ[t]-1];if(!e)part(a,SZ[t]);};
function cpT(t,a,c){   // a は未使用の場所
  okA(t,c);
  if(POD[t]){N+=SZ[t]>>3;raw(a,c,SZ[t]);return a;}
  if(LIN[t]){const e=EL[t],s=SZ[e],n=I32[c+8>>2],src=F64[c>>3]+I32[c+16>>2]*s;z0(a,24);if(n){grow(a,s,n,1);const d=F64[a>>3];if(POD[e])raw(d,src,n*s);else for(let i=0;i<n;i++)cpT(e,d+i*s,src+i*s);I32[a+8>>2]=n;N+=n;}return a;}
  if(TRE[t]){z0(a,8);const m=co(c);if(m)for(const x of nodes(m))mput(t,a,ld(EL[t])(x));return a;}
  const y=TY[t];if(y.k==='arr')for(let i=0,s=SZ[EL[t]];i<y.n;i++)cpT(EL[t],a+i*s,c+i*s);else{raw(a,c,SZ[t]);for(const[o,f]of FL[t])if(!POD[f])cpT(f,a+o,c+o);}return a;
}
function mvT(t,a,c){if(POD[t])raw(a,c,SZ[t]);else{raw(a,c,SZ[t]);wip(t,c);}return a;}
function wip(t,c){if(LIN[t]||TRE[t])U8.fill(0,c,c+SZ[t]);else{const y=TY[t];if(y.k==='arr')for(let i=0;i<y.n;i++)wip(EL[t],c+i*SZ[EL[t]]);else if(FL[t])for(const[o,f]of FL[t])if(!POD[f])wip(f,c+o);}}
function dsT(t,a){
  if(SH[a]!==1)return;
  if(LIN[t]){const d=F64[a>>3];if(!d)return;const e=EL[t],s=SZ[e];if(!POD[e]){const n=I32[a+8>>2],h=I32[a+16>>2];for(let i=0;i<n;i++)dsT(e,d+(h+i)*s);}hfr(d);U8.fill(0,a,a+24);return;}
  if(TRE[t]){const m=co(a);if(m){for(const x of nodes(m)){dsT(EL[t],x);hfr(x);}CO[F64[a>>3]]=null;F64[a>>3]=0;}return;}
  const y=TY[t];if(y.k==='struct'){const f=DTR[y.id];if(f)FNS[f](a);}
  if(y.k==='arr')for(let i=0;i<y.n;i++)dsT(EL[t],a+i*SZ[EL[t]]);else if(FL[t])for(const[o,f]of FL[t])if(!POD[f]||TY[f].dtor)dsT(f,a+o);
}
function asT(t,a,c){okA(t,a);okA(t,c);if(a===c)return a;if(POD[t]){raw(a,c,SZ[t]);N+=SZ[t]>>3;return a;}if(SH[a]!==1)return cpT(t,a,c);const tmp=hal(SZ[t],'cpp');cpT(t,tmp,c);dsN(t,a);raw(a,tmp,SZ[t]);hfr(tmp);return a;}
function dsN(t,a){if(LIN[t]||TRE[t])dsT(t,a);else{const y=TY[t];if(y.k==='arr')for(let i=0;i<y.n;i++)dsN(EL[t],a+i*SZ[EL[t]]);else if(FL[t])for(const[o,f]of FL[t])if(!POD[f])dsN(f,a+o);}}
let RA=0;const rt=(t,c,mv)=>{if(!RA)RA=hal(65536,'cpp');if(mv)mvT(t,RA,c);else cpT(t,RA,c);return RA;};const rv=(n,a,c)=>{raw(a,c,n);return a;};
// 比較（x, y は値。まとまった型は番地）
const LTF=[];
function ltf(t){return LTF[t]||(LTF[t]=mkl1(t));}
function mkl1(t){const y=TY[t];
  if(K[t]!=='A')return(x,z)=>x<z;if(H.isStr(y))return(x,z)=>sget(x)<sget(z);
  if(y.k==='struct'){if(OPS[y.id])return(x,z)=>FNS[OPS[y.id]](x,z);if(!y.pair)fail(y.n+' の大小の比べ方（operator<）が定義されていません');return(x,z)=>{for(const[o,f]of FL[t]){const p=ld(f)(x+o),q=ld(f)(z+o);if(ltf(f)(p,q))return true;if(ltf(f)(q,p))return false;}return false;};}
  if(LIN[t]){const e=EL[t],s=SZ[e];return(x,z)=>{const n=I32[x+8>>2],m=I32[z+8>>2],p=vbe(x,s),q=vbe(z,s);for(let i=0;i<n&&i<m;i++){const u=ld(e)(p+i*s),v=ld(e)(q+i*s);if(ltf(e)(u,v))return true;if(ltf(e)(v,u))return false;}return n<m;};}
  fail('この型は比べられません');}
const gtf=(t)=>{const f=ltf(t);return(x,y)=>f(y,x);};
function eqT(t,x,z){const y=TY[t];if(K[t]!=='A')return x===z;if(H.isStr(y))return sget(x)===sget(z);if(y.k==='struct'){if(EQS[y.id])return!!FNS[EQS[y.id]](x,z);return FL[t].every(([o,f])=>eqT(f,ld(f)(x+o),ld(f)(z+o)));}if(LIN[t]){const e=EL[t],s=SZ[e],n=I32[x+8>>2];if(n!==I32[z+8>>2])return false;const p=vbe(x,s),q=vbe(z,s);for(let i=0;i<n;i++)if(!eqT(e,ld(e)(p+i*s),ld(e)(q+i*s)))return false;return true;}const f=ltf(t);return!f(x,z)&&!f(z,x);}
// ---- 連続したコンテナ {data, size, cap, head}
function grow(a,s,c,exact){const n=I32[a+8>>2],h=I32[a+16>>2],o=F64[a>>3],cap=exact?c:Math.max(c,2*I32[a+12>>2],1);const d=hal(cap*s,'cpp');if(o){if(n){U8.copyWithin(d,o+h*s,o+(h+n)*s);SH.copyWithin(d,o+h*s,o+(h+n)*s);}hfr(o);N+=n;}F64[a>>3]=d;I32[a+12>>2]=cap;I32[a+16>>2]=0;}
const chk=(a)=>{if(SH[a]!==1)bad(a,8);};
const vbe=(a,s)=>{chk(a);return F64[a>>3]+I32[a+16>>2]*s;};
const vat=(a,i,s,l)=>{chk(a);const n=I32[a+8>>2];if(i<0||i>=n){L=l;fail(n?'添字 '+i+' は範囲外です（要素は '+n+' 個，使えるのは 0〜'+(n-1)+'）':'空のコンテナの要素を使おうとしました');}return F64[a>>3]+(I32[a+16>>2]+i)*s;};
const csz=(t,a)=>{chk(a);if(LIN[t])return I32[a+8>>2];const m=co(a);return m?m.n:0;};
function ccl(t,a){chk(a);if(TRE[t]){dsT(t,a);return a;}const e=EL[t],s=SZ[e];if(!POD[e]){const d=vbe(a,s),n=I32[a+8>>2];for(let i=0;i<n;i++)dsT(e,d+i*s);}I32[a+8>>2]=0;I32[a+16>>2]=0;return a;}
function vpu(t,a,v){chk(a);const e=EL[t],s=SZ[e],n=I32[a+8>>2];let tv=v;if(I32[a+16>>2]+n+1>I32[a+12>>2]){const d=F64[a>>3];const self=K[e]==='A'&&v>=d&&v<d+I32[a+12>>2]*s;if(self){tv=hal(s,'cpp');cpT(e,tv,v);}grow(a,s,n+1);}const x=F64[a>>3]+(I32[a+16>>2]+n)*s;if(SH[x]!==1)SH.fill(3,x,x+s);put(e,x,tv);I32[a+8>>2]=n+1;N++;}
const vpo=(t,a,l)=>{chk(a);const n=I32[a+8>>2];if(!n){L=l;fail('空のコンテナから取り出そうとしました');}const e=EL[t],x=vbe(a,SZ[e])+(n-1)*SZ[e];if(!POD[e])dsT(e,x);SH.fill(3,x,x+SZ[e]);I32[a+8>>2]=n-1;};
const vsh=(t,a,l)=>{chk(a);const n=I32[a+8>>2];if(!n){L=l;fail('空のキューから取り出そうとしました');}const e=EL[t],x=vbe(a,SZ[e]);if(!POD[e])dsT(e,x);SH.fill(3,x,x+SZ[e]);I32[a+16>>2]++;I32[a+8>>2]=n-1;};
const vpf=(t,a,v)=>{const s=SZ[EL[t]];if(I32[a+16>>2]>0){I32[a+16>>2]--;I32[a+8>>2]++;put(EL[t],vbe(a,s),v);}else{const c=I32[a+12>>2],n=I32[a+8>>2],nc=Math.max(4,2*c),d=hal(nc*s,'cpp'),h=nc-n-1>>1,o=F64[a>>3];if(o){U8.copyWithin(d+(h+1)*s,o,o+n*s);SH.copyWithin(d+(h+1)*s,o,o+n*s);}put(EL[t],d+h*s,v);if(o)hfr(o);F64[a>>3]=d;I32[a+12>>2]=nc;I32[a+16>>2]=h;I32[a+8>>2]=n+1;}N++;};
const vrv=(t,a,n)=>{if(n>I32[a+12>>2])grow(a,SZ[EL[t]],n,1);};
function vrs(t,a,n,v){if(n<0)fail('大きさ '+n+' が正しくありません');const e=EL[t],s=SZ[e];let m=I32[a+8>>2];if(n>m){if(I32[a+16>>2]+n>I32[a+12>>2])grow(a,s,n,1);const d=vbe(a,s);if(v===undefined){z0(d+m*s,(n-m)*s);if(!POD[e])for(let i=m;i<n;i++)H.dflt(e,FNS)(d+i*s);}else if(K[e]==='A')for(let i=m;i<n;i++)cpT(e,d+i*s,v);else{SH.fill(1,d+m*s,d+n*s);for(let i=m;i<n;i++)STO[K[e]](d+i*s,v);}N+=n-m;}else if(!POD[e]){const d=vbe(a,s);for(let i=n;i<m;i++)dsT(e,d+i*s);}I32[a+8>>2]=n;if(TRC)WR.push(a);}
const cadd=(t,a,v)=>{if(LIN[t])vpu(t,a,v);else if(/^multi/.test(TY[t].cls)||!mhas(t,a,VT[t]>=0?ld(KT[t])(v):v))mput(t,a,v);};
const cran=(t,a,e,x,y)=>{const s=SZ[e];for(;x<y;x+=s)cadd(t,a,ld(e)(x));};
const crit=(t,a,e,x,y)=>{for(const n of rgN(x,y))cadd(t,a,ld(e)(n));};
function vin(t,a,q,v){const e=EL[t],s=SZ[e],i=(q-vbe(a,s))/s,n=I32[a+8>>2];const x=K[e]==='A'?cpT(e,hal(s,'cpp'),v):v;if(I32[a+16>>2]+n+1>I32[a+12>>2])grow(a,s,n+1);const d=vbe(a,s);U8.copyWithin(d+(i+1)*s,d+i*s,d+n*s);SH.copyWithin(d+(i+1)*s,d+i*s,d+n*s);SH.fill(3,d+i*s,d+(i+1)*s);put(e,d+i*s,x);I32[a+8>>2]=n+1;N+=n-i;return d+i*s;}
const vinr=(t,a,q,x,y)=>{const s=SZ[EL[t]];let i=(q-vbe(a,s))/s;const vs=[];for(;x<y;x+=s)vs.push(ld(EL[t])(x));for(const v of vs)vin(t,a,vbe(a,s)+i++*s,v);};
function ver(t,a,q,r){const e=EL[t],s=SZ[e],d=vbe(a,s),n=I32[a+8>>2];if(!r)r=q+s;if(q<d||r>d+n*s)fail('erase の位置が範囲外です');if(!POD[e])for(let x=q;x<r;x+=s)dsT(e,x);U8.copyWithin(q,r,d+n*s);SH.copyWithin(q,r,d+n*s);const m=n-(r-q)/s;SH.fill(3,d+m*s,d+n*s);I32[a+8>>2]=m;N+=n-(q-d)/s;return q;}
function pqp(t,a,v,lt){vpu(t,a,v);const e=EL[t],s=SZ[e],d=vbe(a,s),g=ld(e);let i=I32[a+8>>2]-1;while(i){const p=i-1>>1;N++;if(!lt(g(d+p*s),g(d+i*s)))break;xch(d+p*s,d+i*s,s);i=p;}}
function pqo(t,a,lt,l){const e=EL[t],s=SZ[e],n=I32[a+8>>2]-1;if(n>0)xch(vbe(a,s),vbe(a,s)+n*s,s);vpo(t,a,l);const d=vbe(a,s),g=ld(e);let i=0;for(;;){let c=2*i+1;if(c>=n)break;N+=2;if(c+1<n&&lt(g(d+c*s),g(d+(c+1)*s)))c++;if(!lt(g(d+i*s),g(d+c*s)))break;xch(d+i*s,d+c*s,s);i=c;}}
const xb=new Uint8Array(1<<16);
const xch=(a,c,n)=>{if(n>65536)fail('大きすぎる入れ替えです');xb.set(U8.subarray(a,a+n));const s=SH[a];U8.copyWithin(a,c,c+n);U8.set(xb.subarray(0,n),c);SH.fill(SH[c],a,a+n);SH.fill(s,c,c+n);if(TRC)WR.push(a,c);};
const swb=(a,c,n)=>{if(a!==c)xch(a,c,n);N+=3;};
// ---- set・map：要素ごとにヒープに置き，並び（または見出し）を CO で持つ
const co=(a)=>CO[F64[a>>3]]||null;
const nodes=(m)=>m.ord?m.l:[...m.h.values()].flat();
const mko=(t,a)=>{let m=co(a);if(!m){const y=TY[t];m={ord:!/^unordered/.test(y.cls),multi:/^multi/.test(y.cls),l:[],h:new Map(),n:0};CO.push(m);F64[a>>3]=CO.length-1;SH.fill(1,a,a+8);}return m;};
const kv=(t,v)=>{const e=KT[t];return K[e]==='A'?(H.isStr(TY[e])?sget(v):hk(e,v)):v;};
const hk=(e,v)=>K[e]!=='A'?String(v):H.isStr(TY[e])?JSON.stringify(sget(v)):FL[e]?'{'+FL[e].map(([o,f])=>hk(f,ld(f)(v+o)))+'}':'['+Array.from({length:I32[v+8>>2]},(_,i)=>hk(EL[e],ld(EL[e])(vbe(v,SZ[EL[e]])+i*SZ[EL[e]])))+']';
const clt=(t)=>{const y=TY[t],c=y.cmp;if(!c)return ltf(KT[t]);if(c.k==='greater')return gtf(KT[t]);const f=FNS[H.pqc[c.id]];return(x,z)=>f(0,x,z);};
function lob(t,m,k,up){const f=m.f||(m.f=clt(t)),g=ld(KT[t]);let lo=0,hi=m.l.length;while(lo<hi){const c=lo+hi>>1;N++;const q=g(m.l[c]);if(up?!f(k,q):f(q,k))lo=c+1;else hi=c;}return lo;}
function fin(t,a,k){const m=co(a);if(!m||!m.n)return 0;N++;if(!m.ord){const r=m.h.get(kv(t,k));return r?r[0]:0;}const i=lob(t,m,k);return i<m.l.length&&!m.f(k,ld(KT[t])(m.l[i]))?m.l[i]:0;}
function mput(t,a,v){const m=mko(t,a),e=EL[t],x=hal(SZ[e],'cpp');put(e,x,v);const k=ld(KT[t])(x);if(m.ord)m.l.splice(lob(t,m,k,1),0,x);else{const h=kv(t,k),r=m.h.get(h);if(r)r.push(x);else m.h.set(h,[x]);}m.n++;N++;return x;}
const mhas=(t,a,k)=>fin(t,a,k)!==0,mfi=fin;
const mcnt=(t,a,k)=>{const m=co(a);if(!m)return 0;if(!m.ord)return(m.h.get(kv(t,k))||[]).length;return lob(t,m,k,1)-lob(t,m,k);};
function mat(t,a,k,l){chk(a);let x=fin(t,a,k);if(!x){if(l){L=l;fail('at：その鍵はありません');}const m=mko(t,a),e=EL[t];x=hal(SZ[e],'cpp');z0(x,SZ[e]);const kt=KT[t];if(K[kt]==='A'){cpT(kt,x,k);}else STO[K[kt]](x,k);const V=VT[t];if(!POD[V]||TY[V].k==='struct')H.dflt(V,FNS)(x+VO[t]);const kk=ld(kt)(x);if(m.ord)m.l.splice(lob(t,m,kk,1),0,x);else m.h.set(kv(t,kk),[x]);m.n++;}return x+VO[t];}
const mins=(t,a,v,s)=>{const m=mko(t,a),k=VT[t]>=0?ld(KT[t])(v):v;let x=m.multi?0:fin(t,a,k);const nw=!x;if(nw)x=mput(t,a,v);z0(s,16);F64[s>>3]=x;U8[s+8]=nw?1:0;return s;};
const mre=(t,m,x)=>{if(m.ord)m.l.splice(m.l.indexOf(x),1);else{const k=kv(t,ld(KT[t])(x)),r=m.h.get(k);r.splice(r.indexOf(x),1);if(!r.length)m.h.delete(k);}m.n--;dsT(EL[t],x);hfr(x);};
const mer=(t,a,k)=>{const m=co(a);let c=0,x;while(m&&(x=fin(t,a,k))){mre(t,m,x);c++;}return c;};
const mei=(t,a,x)=>{if(!x)fail('erase に end() は渡せません');const m=co(a),r=itn(x,1);mre(t,m,x);return r;};
const mbe=(a,i)=>{const m=co(a);return m&&m.n?nodes(m).at(i):0;};const mlb=(t,a,k,up)=>{const m=co(a);if(!m)return 0;return m.l[lob(t,m,k,up)]||0;};
const itn=(x,d)=>{if(!x&&d>0)fail('end() より先へは進めません');for(const m of CO){if(!m)continue;const l=nodes(m),i=x?l.indexOf(x):-1;if(i>=0)return l[i+d]||0;if(!x&&d<0&&l.length)return l.at(-1);}return 0;};
const itp=(a,d)=>{const o=lp(a);sp(a,itn(o,d));return o;};
const rgN=(x,y)=>{for(const m of CO){if(!m)continue;const l=nodes(m),i=l.indexOf(x);if(i>=0){const j=y?l.indexOf(y):l.length;return l.slice(i,j);}}return[];};
const rgA=(a,n,s)=>Array.from({length:n},(_,i)=>a+i*s);
function*rgC(t,a,s){if(TRE[t]){const m=co(a);if(m)yield*nodes(m).slice();return;}for(let i=0;i<I32[a+8>>2];i++)yield F64[a>>3]+(I32[a+16>>2]+i)*s;}
// ---- アルゴリズム
function srt(t,a,e,lt){const s=SZ[t],n=(e-a)/s;if(n<0)fail('sort の範囲が逆です');const g=ld(t);const cmp=(x,y)=>{N+=2;return lt(x,y)?-1:lt(y,x)?1:0;};if(K[t]!=='A'){const v=[];for(let i=0;i<n;i++)v.push(g(a+i*s));v.sort(cmp);for(let i=0;i<n;i++)STO[K[t]](a+i*s,v[i]);}else{const v=rgA(a,n,s).sort(cmp),buf=U8.slice(a,e);for(let i=0;i<n;i++)U8.set(buf.subarray(v[i]-a,v[i]-a+s),a+i*s);if(TRC)for(let i=0;i<n;i++)WR.push(a+i*s);}}
const qsc=(f,t)=>{const c=lamf(f);if(K[t]==='A')return(x,y)=>c(x,y)<0;const s=SZ[t],p=hal(s,'cpp'),q=hal(s,'cpp');return(x,y)=>{SH.fill(3,p,p+s);SH.fill(3,q,q+s);STO[K[t]](p,x);STO[K[t]](q,y);return c(p,q)<0;};};
const rvs=(s,a,e)=>{for(e-=s;a<e;a+=s,e-=s){xch(a,e,s);N+=3;}};const fil=(t,a,e,v)=>{const s=SZ[t];for(;a<e;a+=s){if(K[t]==='A')asT(t,a,v);else STO[K[t]](a,v);N++;}};const iot=(t,a,e,v)=>{for(;a<e;a+=SZ[t]){STO[K[t]](a,SZ[t]===8?v:Number(v));v++;N++;}};
// w：初期値の型の大きさ（符号なしは 0）。C++ の accumulate は，足すたびに初期値の型に直す
const acc=(t,a,e,v,w,l)=>{for(;a<e;a+=SZ[t]){const x=ld(t)(a);v=K[t][0]==='f'?f2I(Number(v)+x):v+BigInt(x);if(w===4){const z=BigInt.asIntN(32,v);if(z!==v)warn('accumulate の合計が int であふれました（初期値を 0LL にします）',l);v=z;}else if(w)v=ov8(v,l);N++;}return v;},accf=(t,a,e,v)=>{for(;a<e;a+=SZ[t]){v+=Number(ld(t)(a));N++;}return v;};
const lbd=(t,a,e,v,up,lt)=>{const s=SZ[t];let lo=0,hi=(e-a)/s;while(lo<hi){const m=lo+hi>>1,x=ld(t)(a+m*s);N+=2;if(up?!lt(v,x):lt(x,v))lo=m+1;else hi=m;}return a+lo*s;};
const bsr=(t,a,e,v)=>{const r=lbd(t,a,e,v,false,ltf(t));return r<e&&!ltf(t)(v,ld(t)(r));};
const mxe=(t,a,e,mx)=>{let r=a;for(let x=a;x<e;x+=SZ[t]){N++;const p=ld(t)(x),q=ld(t)(r);if(mx?ltf(t)(q,p):ltf(t)(p,q))r=x;}return r;};
const fnd=(t,a,e,v)=>{for(;a<e;a+=SZ[t]){N++;if(eqT(t,ld(t)(a),v))return a;}return e;},cnt=(t,a,e,v)=>{let c=0;for(;a<e;a+=SZ[t]){N++;if(eqT(t,ld(t)(a),v))c++;}return c;};
const unq=(t,a,e)=>{if(a>=e)return e;let r=a;const s=SZ[t];for(let x=a+s;x<e;x+=s){N++;if(!eqT(t,ld(t)(r),ld(t)(x))){r+=s;if(r!==x)asT2(t,r,x);}}return r+s;};const asT2=(t,a,c)=>{if(K[t]==='A')asT(t,a,c);else STO[K[t]](a,ld(t)(c));};
const npm=(t,a,e)=>{const s=SZ[t],g=ld(t),f=ltf(t);let i=e-2*s;while(i>=a&&!f(g(i),g(i+s)))i-=s;if(i<a){rvs(s,a,e);return false;}let j=e-s;while(!f(g(i),g(j)))j-=s;xch(i,j,s);rvs(s,i+s,e);N+=(e-i)/s;return true;};
const issr=(a,t,lo,hi)=>{for(let i=lo;i+1<hi;i++)if(ld(t)(a+i*SZ[t])>ld(t)(a+(i+1)*SZ[t]))return false;return true;};
const gcd8=(x,y,l)=>{const p=x<0n?-x:x,q=y<0n?-y:y;let a=p,c=q;while(c){[a,c]=[c,a%c];N++;}return l?(a?p/a*q:0n):a;};
const ab8=(x)=>x<0n?-x:x,rnd=(x)=>x<0?-Math.round(-x):Math.round(x),pop=(x)=>{let c=0;x>>>=0;while(x){x&=x-1;c++;}return c;},pop8=(x)=>{x=BigInt.asUintN(64,x);let c=0;while(x){x&=x-1n;c++;}return c;},ctz=(x)=>31-Math.clz32(x&-x);
let SEED=20260101;const rnd32=()=>{SEED=Math.imul(SEED,1103515245)+12345|0;return(SEED>>>1)&2147483647;};
const qf=(a,e,all,f)=>{for(let i=a;i<e;i++)if(!!f(i)!==all)return!all;return all;};
// ---- 関数の値
const FNS={};const fnp=(i)=>0x400000+i*16;const mkl=(i,env)=>{LAM.push({i,env});return 0x40000000+(LAM.length-1)*16;};
const lamf=(v)=>{if(!v)fail('中身のない関数を呼び出しました');if(v>=0x40000000){const x=LAM[(v-0x40000000)/16];const f=FNS['f'+x.i];return(...a)=>f(x.env,...a);}const f=FNS['f'+(v-0x400000)/16];if(!f)fail('関数ではない番地を呼び出しました');return f;};
// ---- 入出力
const W=(s)=>{if(SW>s.length){s=SF.repeat(SW-s.length)+s;}SW=0;OUTN+=s.length;if(OUTN>H.maxOut)throw new RE('出力が多すぎます','limit');OUT.push(s);return s.length;},WE=(s)=>{if(ERR.length<1e5)ERR+=s;return s.length;};
const fx=(v)=>{FX=v;},prc=(n)=>{PR=n;},stw=(n)=>{SW=n;},stf=(c)=>{SF=String.fromCharCode(c);};
const inf=(x)=>Number.isNaN(x)?'nan':x===Infinity?'inf':x===-Infinity?'-inf':null;
// toExponential も，ちょうど中間の値を 0 から遠い方に丸める。偶数への丸めに直す
const tex=(x,d)=>{if(Object.is(x,-0))return'-'+tex(0,d);const s=x.toExponential(Math.min(d,100));if(d>40)return s;const m=/^(-?\d)\.?(\d*)(e.*)$/.exec(x.toExponential(100)),g=m[2];if(g[d]!=='5'||/[1-9]/.test(g.slice(d+1)))return s;const q=m[1]+(d?'.'+g.slice(0,d):'');return Number(q.at(-1))%2===0?q+m[3]:s;};
const fmg=(x,p,alt)=>{const q=inf(x);if(q)return q;p=p||1;if(x===0)return(Object.is(x,-0)?'-0':'0')+(alt&&p>1?'.'+'0'.repeat(p-1):'');const e=Number(x.toExponential(Math.min(p-1,100)).split('e')[1]);let s=e<-4||e>=p?tex(x,p-1):hfix(x,Math.max(0,Math.min(100,p-1-e)));if(!alt&&/\./.test(s))s=s.replace(/\.?0*(?=e|$)/,'');/* 小数点より後ろの 0 だけを削る。指数の 0（e-10）は削らない */return s.replace(/e([+-])(\d)$/,'e$10$2');};
const tfx=(x,p)=>{if(Object.is(x,-0))return'-'+tfx(0,p);const q=inf(x);if(q)return q;if(Math.abs(x)>=1e21)return BigInt(x).toString()+(p?'.'+'0'.repeat(p):'');return hfix(x,p);};
// toFixed は正しい丸め（近い方）だが，ちょうど中間の値は 0 から遠い方に丸める。C は偶数への丸めなので合わせる
const hfix=(x,p)=>{const s=x.toFixed(Math.min(p,100));if(p>20)return s;const t=x*Math.pow(10,p);if(Math.abs(t)<4503599627370496&&Math.abs(t%1)===0.5&&(t/Math.pow(10,p))===x&&Number.isInteger(t*2)){const f=Math.floor(t),r=f%2===0?f:f+1;if(exactHalf(x,p))return(r===0&&x<0?'-':'')+(r/Math.pow(10,p)).toFixed(p);}return s;};
const exactHalf=(x,p)=>{const m=x.toFixed(Math.min(100,p+30)).split('.')[1]||'';return m[p]==='5'&&/^0*$/.test(m.slice(p+1));};
const fl=(x)=>FX?tfx(x,PR):fmg(x,PR);
function fmt(f,as,l,ts){L=l;const s=cstr(f);let k=0;return s.replace(/%([-+ 0#]*)(\*|\d+)?(?:\.(\*|\d+))?(hh|h|ll|l|z|t|j|L)?([diuoxXcsfFeEgGp%])/g,(m,fl0,w,p,ln,c)=>{
  if(c==='%')return'%';if(w==='*')w=Number(as[k++]);if(p==='*')p=Number(as[k++]);if(k>=as.length)fail('printf の書式より引数が少なくなっています');const ty=ts&&ts[k];let v=as[k++],r;w=Number(w||0);const P=p===undefined?undefined:Number(p);
  if(ty){if('diuxXoc'.includes(c)){if(ty==='f'){warn('printf の %'+(ln||'')+c+' に小数を渡しています（%f を使います）');v=Math.trunc(v);}else if(ty==='l'&&!ln)warn('printf で long long を表示するには %lld を使います');else if(ty==='i'&&ln==='ll')warn('printf の %ll'+c+' に int を渡しています（%'+c+' を使います）');}else if('fFeEgG'.includes(c)&&ty!=='f'){warn('printf の %'+c+' に整数を渡しています（%d を使います）');v=Number(v);}else if(c==='s'&&ty!=='p')fail('printf の %s に文字列ではないものを渡しました');}
  switch(c){
    case'd':case'i':{const b=BigInt(v);r=(ln&&ln[0]!=='h'?b:BigInt.asIntN(ln==='hh'?8:ln==='h'?16:32,b)).toString();if(P!==undefined){const n=r[0]==='-';r=(n?'-':'')+r.replace('-','').padStart(P,'0');}if(r[0]!=='-'){if(fl0.includes('+'))r='+'+r;else if(fl0.includes(' '))r=' '+r;}break;}
    case'u':r=BigInt.asUintN(ln&&ln[0]!=='h'?64:ln==='hh'?8:ln==='h'?16:32,BigInt(v)).toString();break;
    case'x':case'X':case'o':r=BigInt.asUintN(ln&&ln[0]!=='h'?64:ln==='hh'?8:ln==='h'?16:32,BigInt(v)).toString(c==='o'?8:16);if(c==='X')r=r.toUpperCase();if(P!==undefined)r=r.padStart(P,'0');if(fl0.includes('#')&&v)r=(c==='o'?'0':'0'+c)+r;break;
    case'c':r=String.fromCharCode(Number(v)&255);break;case's':r=cstr(v);if(P!==undefined)r=r.slice(0,P);break;case'p':r=v?hex(Number(v)):'(nil)';break;
    case'f':case'F':r=tfx(v,P??6);break;case'e':case'E':r=inf(v)||tex(v,P??6).replace(/e([+-])(\d)$/,'e$10$2');if(c==='E')r=r.toUpperCase();break;case'g':case'G':r=fmg(v,P??6,fl0.includes('#'));if(c==='G')r=r.toUpperCase();break;}
  if(fl0.includes('#')&&'fFeEgG'.includes(c)&&!inf(v)&&!r.includes('.'))r=r.replace(/(?=[eE]|$)/,'.');
  if(P===0&&'diuoxX'.includes(c)&&/^[+ ]?0$/.test(r)&&!(c==='o'&&fl0.includes('#')))r=r.slice(0,-1);
  if('fFeEgG'.includes(c)&&r[0]!=='-')r=(fl0.includes('+')?'+':fl0.includes(' ')?' ':'')+r;
  if(r.length<w){if(fl0.includes('-'))r=r.padEnd(w);else if(fl0.includes('0')&&!'cs'.includes(c)&&!('fFeEgG'.includes(c)&&inf(v))&&!(P!==undefined&&'diuxX'.includes(c))){const n=(/^[+ -]/.exec(r)||fl0.includes('#')&&/^0[xX]/.exec(r)||[''])[0];r=n+r.slice(n.length).padStart(w-n.length,'0');}else r=r.padStart(w);}return r;});}
const spr=(a,s)=>{scp(a,s);return s.length;};
const wsp=()=>{while(IP<IN.length&&/\s/.test(IN[IP]))IP++;};const cinok=()=>OKIN===1,cinst=()=>OKIN===1||OKIN===2,cineof=()=>IP>=IN.length&&EOFR,cclr=()=>{OKIN=1;EOFR=0;};let EOFR=0;   // OKIN：1=読めた 0=入力の終わり（変数はそのまま） 2=失敗したが値は入れる（0 か型の端の値。C++11 以降）

const tok=(re)=>{if(OKIN!==1)return null;wsp();if(IP>=IN.length){OKIN=0;EOFR=1;return null;}re.lastIndex=IP;const m=re.exec(IN);if(!m){OKIN=2;return null;}IP+=m[0].length;if(IP>=IN.length)EOFR=1;return m[0];};
const lim=(s,lo,hi)=>{let v=BigInt(s);if(lo===0n&&v<0n&&-v<=hi)v+=hi+1n;if(v<lo||v>hi){warn('入力の '+s+' は変数の型に入りません（読み取りは失敗します。long long などを使います）');OKIN=2;return v<lo?lo:hi;}return v;};
const rdi=(lo,hi)=>{const s=tok(/[+-]?\d+/y);if(s===null)return 0;const v=Number(s);return v>=lo&&v<=hi?v:Number(lim(s,BigInt(lo),BigInt(hi)));},rdI=(u)=>{const s=tok(/[+-]?\d+/y);return s===null?0n:u?lim(s,0n,18446744073709551615n):lim(s,-9223372036854775808n,9223372036854775807n);},rdf=()=>{const s=tok(/[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/y);return s===null?0:Number(s);},rds=()=>tok(/\S+/y)||'',rdc=()=>{const s=tok(/\S/y);return s===null?0:s.charCodeAt(0)<<24>>24;};
const gch=()=>IP<IN.length?IN.charCodeAt(IP++):(EOFR=1,-1),pch=()=>IP<IN.length?IN.charCodeAt(IP):(EOFR=1,-1),gcn=()=>{if(OKIN!==1)return 0;const c=gch();if(c<0){OKIN=0;return 0;}return c<<24>>24;},ign=(n,d)=>{while(n-->0&&IP<IN.length)if(IN.charCodeAt(IP++)===d)break;};
const gln=(a)=>{if(OKIN!==1)return 0;if(IP>=IN.length){OKIN=0;EOFR=1;return 0;}let e=IN.indexOf('\n',IP);if(e<0){e=IN.length;EOFR=1;}sset(a,IN.slice(IP,e).replace(/\r$/,''));IP=e+1;return 1;};
const fgs=(a,n)=>{if(IP>=IN.length)return 0;let s='';while(s.length<n-1&&IP<IN.length){const c=IN[IP++];s+=c;if(c==='\n')break;}return scp(a,s);};
// scanf。書式は1度だけ読んで覚える。返り値は，代入できた個数か EOF（-1）
const SCF=new Map();
function scp0(f){const F=[];let i=0;const lit=(s)=>{for(const m of s.matchAll(/\s+|\S/g))F.push(/\s/.test(m[0])?{c:' '}:{c:'=',x:m[0]});};
  for(const m of f.matchAll(H.scan)){lit(f.slice(i,m.index));i=m.index+m[0].length;const c=m[4][0],w=Number(m[2])||0,h=m[3]||'';let re=null;
    const q=w?'{1,'+w+'}':'+';if(c==='s')re=new RegExp('\\S'+q,'y');else if(c==='['){const z=m[4].slice(1,-1),n=z[0]==='^';re=new RegExp('['+(n?'^':'')+(n?z.slice(1):z).replace(/[\\\]\[^]/g,'\\$&')+']'+q,'y');}
    else if('di'.includes(c)||c==='u')re=c==='i'?/[+-]?(0[xX][\da-fA-F]+|\d+)/y:/[+-]?\d+/y;else if(c==='o')re=/[+-]?[0-7]+/y;else if('xX'.includes(c))re=/[+-]?(0[xX])?[\da-fA-F]+/y;else if('feEgG'.includes(c))re=/[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/y;
    F.push({c,w,no:!!m[1],re,s:{hh:1,h:2,'':4}[h]||8});}
  lit(f.slice(i));SCF.set(f,F);return F;}
function scn(f,as){let k=0,n=0,done=0;const eof=()=>(done?n:-1);for(const d of SCF.get(f)||scp0(f)){
  if(d.c===' '){wsp();continue;}if(d.c==='%')wsp();if(d.c==='='||d.c==='%'){if(IP>=IN.length)return eof();if(IN[IP]!==(d.x||'%'))return n;IP++;continue;}
  let v;if(d.c==='c'){const w=d.w||1;if(IP+w>IN.length){IP=IN.length;return eof();}v=IN.substr(IP,w);IP+=w;}
  else{if(d.c!=='[')wsp();if(IP>=IN.length)return eof();let m;if(d.w&&d.c!=='s'&&d.c!=='['){d.re.lastIndex=0;m=d.re.exec(IN.substr(IP,d.w));}else{d.re.lastIndex=IP;m=d.re.exec(IN);}if(!m)return n;v=m[0];IP+=v.length;}
  done=1;if(d.no)continue;const a=as[k++];if(a===0)bad(0,1);n++;
  if(d.c==='c'){for(let i=0;i<v.length;i++)su1(a+i,v.charCodeAt(i));}else if(d.c==='s'||d.c==='[')scp(a,v);else if('feEgG'.includes(d.c)){if(d.s===8)sf8(a,Number(v));else sf4(a,Number(v));}
  else{const g=v[0]==='-',z=v.replace(/^[+-]/,''),hx='xX'.includes(d.c)||(d.c==='i'&&/^0[xX]/.test(z)),oc=d.c==='o'||(d.c==='i'&&/^0[0-7]+$/.test(z));let x=BigInt(hx?'0x'+z.replace(/^0[xX]/,''):oc?'0o'+z:z);if(g)x=-x;const b=BigInt(8*d.s),u=!'di'.includes(d.c),hi=(1n<<(u?b:b-1n))-1n,lo=u?-hi:-hi-1n;if(x>hi||x<lo){warn('入力の '+v+' は変数の型に入りません（long long などを使います）');x=x>hi?hi:lo;}
    if(d.s===8)si8(a,x);else(d.s===4?si4:d.s===2?si2:si1)(a,Number(x));}}
  return n;}
const C=(f)=>(c)=>f(String.fromCharCode(c))?1:0;const isdigit=C(c=>/\d/.test(c)),isalpha=C(c=>/[A-Za-z]/.test(c)),isalnum=C(c=>/[A-Za-z0-9]/.test(c)),isspace=C(c=>/[ \t\n\r\f\v]/.test(c)),isupper=C(c=>/[A-Z]/.test(c)),islower=C(c=>/[a-z]/.test(c)),ispunct=C(c=>/[!-\/:-@\[-\x60{-~]/.test(c)),toupper=(c)=>c>=97&&c<=122?c-32:c,tolower=(c)=>c>=65&&c<=90?c+32:c;
const sti=(s,l,b8)=>{const m=/^\s*[+-]?\d+/.exec(s);if(!m){L=l;fail('stoi：「'+s+'」は数ではありません');}if(b8?BigInt.asIntN(64,BigInt(m[0]))!==BigInt(m[0]):Number(m[0])!==(Number(m[0])|0)){L=l;fail((b8?'stoll':'stoi')+'：'+m[0].trim()+' は型に入りません（out_of_range）');}return b8?BigInt(m[0]):Number(m[0]);};
class Exit extends Error{constructor(c){super('exit');this.code=c;}}const xit=(c)=>{throw new Exit(c);};
const asr=(c,l)=>{if(!c){L=l;fail('assert の条件が成り立ちません');}};const nort=(n,l)=>{L=l;fail('関数 '+n+' が値を返さずに終わりました（return がありません）');};
// ---- 不変条件とトレース
const IV=new Map();const INV=(l,s,f)=>{let r=IV.get(l+s);if(!r){r={l,src:s,n:0,ng:0,at:[]};IV.set(l+s,r);}const a=RD.length,b=WR.length,n0=N,dn=DRP.length;let ok;try{ok=!!f();}catch(e){ok=false;r.err=e.message;}RD.length=a;WR.length=b;DRP.length=dn;N=n0;r.n++;if(!ok){r.ng++;if(r.at.length<20)r.at.push(TRC?H.steps.length:r.n);}};
let CUR=[];
let HD=null;const TR={hd(){HD=[RD.length,WR.length];},cap(env){FS[FS.length-1].cap=env.cap;},call(id,l){S(l,'call');},ret(id){S(0,'ret');},rv(v){TR.v=v;return v;},v:undefined};
function S(l,ev){if(l)L=l;FS[FS.length-1].l=L;if(H.steps.length>=H.maxSteps){if(!H.trunc){H.trunc=1;}if(H.stopAtMax)throw new RE('__max','max');return;}const o=snap(L,ev);H.steps.push(o);RD.length=0;WR.length=0;DRP.length=0;if(OUT.length>1)OUT=[OUT.join('')];}
`;
const SNAP = String.raw`
const NM=H.funcs;
function val(t,a,d){const y=t;
  const u=SH[a]!==1;
  switch(y.k){
    case'int':if(u)return{u:1,a};{const v=H.peek(y,a,{I8,U8,I16,U16,I32,U32,B64,BU64});return y.c?{v,c:1,a}:y.b?{v,b:1,a}:{v:typeof v==='bigint'?(v<9007199254740992n&&v>-9007199254740992n?Number(v):v.toString()):v,a};}
    case'flt':return u?{u:1,a}:{v:y.s===4?F32[a>>2]:F64[a>>3],f:1,a};
    case'ptr':{if(u)return{u:1,a,p:-1};const p=F64[a>>3];if(y.to.k==='fn')return{v:'関数',a};const s=SH[p];return{p,a,x:p&&s!==1&&s!==3&&s!==4?1:undefined,to:H.tname(y.to)};}
    case'ref':return{p:F64[a>>3],a,rf:1,to:H.tname(y.to)};
    case'lam':return{v:'関数',fnv:1,a};case'it':return{p:u?-1:F64[a>>3],a,to:'iterator'};
    case'arr':{const s=H.size(y.of),n=Math.min(y.n,H.cap),el=[];if(y.of.c){let z='';for(let i=0;i<y.n&&SH[a+i]===1&&U8[a+i];i++)z+=String.fromCharCode(U8[a+i]);if(n<=64){for(let i=0;i<n;i++)el.push(val(y.of,a+i,d+1));}return{k:'arr',a,s,n:y.n,el,ty:H.tname(y),str:z};}for(let i=0;i<n;i++)el.push(val(y.of,a+i*s,d+1));return{k:'arr',a,s,n:y.n,el,ty:H.tname(y)};}
    case'struct':return{k:'st',a,ty:y.n,f:y.fields.map(f=>[f.n,val(f.t,a+f.off,d+1)])};
    case'obj':{if(u)return{u:1,a};if(H.isStr(y))return{k:'str',v:H.dec(sget0(a)),a:F64[a>>3],a0:a};
      if(H.isLinear(y)){const s=H.size(y.of),n=I32[a+8>>2],b=F64[a>>3]+I32[a+16>>2]*s,el=[];for(let i=0;i<Math.min(n,H.cap);i++)el.push(val(y.of,b+i*s,d+1));return{k:'arr',cls:y.cls,a:b,a0:a,s,n,cap:I32[a+12>>2],el,ty:H.tname(y)};}
      const m=CO[F64[a>>3]],el=[];if(m)for(const x of nodes(m)){if(el.length>=H.cap)break;el.push(val(y.of,x,d+1));}return{k:H.isMap(y)?'map':'set',a,el,n:m?m.n:0,ty:H.tname(y)};}
    default:return{v:'?',a};}}
const sget0=(a)=>{const d=F64[a>>3],n=Math.min(I32[a+8>>2],2000);let s='';for(let i=0;i<n;i++)s+=String.fromCharCode(U8[d+i]);return s;};
function snap(l,ev){
  const fr=[];for(const f of FS){if(f.id<0)continue;const m=NM[f.id],vs=[];for(const v of m.vars){const a=f.fp+v.off;if(SH[a]===0||SH[a]===4)continue;const x=val(v.t,a,0);vs.push([v.n,x,H.tname(v.t)]);}if(f.cap)for(const c of m.caps)if(!vs.some(x=>x[0]===c.n))vs.push([c.n,val(c.t,f.cap+c.off,0),H.tname(c.t),'cap']);fr.push({fn:m.n,id:f.id,fp:f.fp,l:f.l,v:vs,ps:m.params});}
  const g=H.gvars.map(v=>[v.n,val(v.t,v.off,0),H.tname(v.t)]);
  const hp=[];for(const[a,k]of BLK){if(k.kind==='cpp')continue;if(hp.length>=H.capH)break;if(k.dead){hp.push({a,n:k.n,dead:1,kind:k.kind,l:k.l});continue;}const t=k.ty>=0?TY[k.ty]:null,s=t?SZ[k.ty]:1;const c=t?Math.floor(k.n/s):0;hp.push({a,n:k.n,kind:k.kind,l:k.l,ty:t?H.tname(t)+(c>1||k.kind==='new[]'?'['+c+']':''):'?',v:t?(c===1&&k.kind!=='new[]'?val(t,a,0):val({k:'arr',of:t,n:c},a,0)):null});}
  const o={l,fr,g,hp,on:OUTN,N,rd:RD.slice(-64),wr:WR.slice(-64)};{const m=HD?HD[0]:RD.length;if(DRP.length||m>64)o.sr=kept(m);}if(HD){o.r1=RD.slice(0,HD[0]).slice(-64);o.w1=WR.slice(0,HD[1]).slice(-64);HD=null;}if(ev)o.ev=ev;if(ev==='ret'){if(TR.v!==undefined){const y=NM[FS[FS.length-1].id].ret;o.rv=y.k==='ptr'?(TR.v?hex(TR.v):'NULL'):y.c?"'"+String.fromCharCode(TR.v)+"'":y.b?(TR.v?'true':'false'):typeof TR.v==='bigint'?TR.v.toString():typeof TR.v==='number'&&!Number.isInteger(TR.v)?+TR.v.toPrecision(6):TR.v;}TR.v=undefined;}return o;
}
`;

const dec = (s) => { try { return new TextDecoder('utf-8', { fatal: false }).decode(Uint8Array.from(s, c => c.charCodeAt(0) & 255)); } catch { return s; } };
const enc = (s) => { let r = ''; const b = new TextEncoder().encode(s); for (let i = 0; i < b.length; i += 8192) r += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return r; };

// コンパイル済みのプログラムを1回実行する
export function execC(P, { stdin = '', trace = false, maxSteps = 3000, maxOps = 4e8, timeLimit = 10000, maxOut = 4e6, cap = 400, capH = 400, stopAtMax = true, now = () => Date.now() } = {}) {
  const pod = (t) => !(t.k === 'obj' || (t.k === 'arr' && !pod(t.of)) || (t.k === 'struct' && (t.dtor || (t.fields || []).some(f => !pod(f.t)))));
  const keyOf = new Map(P.types.map((t, i) => [t, i]));
  const tid = (t) => { if (keyOf.has(t)) return keyOf.get(t); const n = tname(t) + (t.k === 'struct' ? t.id : ''); let i = P.types.findIndex(x => tname(x) + (x.k === 'struct' ? x.id : '') === n); if (i < 0) { i = -1; } keyOf.set(t, i); return i; };
  const sz = (t) => { try { return size(t); } catch { return 0; } };
  const H = { pool: buffers(), types: P.types, scan: SCAN, gend: P.gsize, ro: P.strs.reduce((m, s) => m.fill(1, s.off, s.off + s.v.length + 1), new Uint8Array(P.gsize)), size: sz, ops: P.ops, eqs: P.eqs, dtors: P.dtors, pqc: Object.fromEntries(P.pqcmps), MEM, STK, HEAP0: Math.max(HEAP0, P.gsize), trace, warns: P.warns.map(x => ({ ...x })), stdin: enc(stdin), now, deadline: now() + timeLimit, maxOps, maxOut, maxSteps, stopAtMax, steps: [], cap, capH,
    agg, isLinear, isTree, isMap, isStr, tid, pod, tname, funcs: P.funcs, gvars: P.gvars, dec, trunc: 0,
    peek: (y, a, m) => (y.s === 1 ? (y.u ? m.U8[a] : m.I8[a]) : y.s === 2 ? (y.u ? m.U16 : m.I16)[a >> 1] : y.s === 4 ? (y.u ? m.U32 : m.I32)[a >> 2] : (y.u ? m.BU64 : m.B64)[a >> 3]),
    dflt: (t, F) => F['D' + t] || (() => {}) };
  const names = P.funcs.map(f => `f${f.id}`);
  const src = `"use strict";${RT}${trace ? SNAP : ''}\n${P.js}\n${names.map(n => `FNS.${n}=${n};`).join('')}${P.types.map((t, i) => (P.dflt?.[i] ? `FNS.D${i}=${P.dflt[i]};` : '')).join('')}
  H.state=()=>({N,L,live,peakH,minSP,HP,out:OUT.join(''),err:ERR,inv:[...IV.values()],depth:FS.map(f=>f.id),blk:[...BLK.values()].filter(k=>k.kind!=='cpp'&&!k.dead)});
  H.Exit=Exit;H.run=()=>{SH.fill(1,4096,H.gend);GI();return f${P.main}(${Array(P.mainArgs).fill(0).join(',')});};`;
  const r = { ok: true, code: 0, warns: H.warns };
  try {
    const go = new Function('H', src); go(H);
    for (const s of P.strs) { for (let i = 0; i < s.v.length; i++) H.pool.U8[s.off + i] = s.v.charCodeAt(i); }
    const t0 = now(); r.code = H.run() | 0; r.ms = now() - t0;
  } catch (e) {
    const L = H.state ? H.state().L : 0;
    if (H.Exit && e instanceof H.Exit) r.code = e.code;
    else if (e.kind === 'max') r.truncated = true;
    else if (e instanceof RangeError && /call stack|recursion/i.test(e.message)) Object.assign(r, { ok: false, error: { kind: 'runtime', msg: 'スタックオーバーフロー：関数の呼び出しが深すぎます（再帰が止まらないか，この実行系の深さの上限を超えました）', line: L } });
    else if (e.kind) Object.assign(r, { ok: false, error: { kind: e.kind, msg: e.message, line: e.line || L } });
    else Object.assign(r, { ok: false, error: { kind: 'internal', msg: `内蔵の実行系の内部エラー：${e.message}`, line: L, stack: e.stack } });
  }
  const s = H.state ? H.state() : { out: '', err: '', N: 0, peakH: 0, minSP: MEM, inv: [], blk: [], depth: [], HP: HEAP0 };
  pool.hi = Math.min(MEM, s.HP + 70000); pool.lo = Math.max(pool.hi, s.minSP - 64);
  Object.assign(r, { out: dec(s.out), err: dec(s.err), ops: s.N, heap: s.peakH, stack: MEM - s.minSP, inv: s.inv.map(x => ({ ...x })), steps: H.steps, leaks: r.ok && !r.truncated ? s.blk.map(b => ({ n: b.n, kind: b.kind, l: b.l })) : [], where: r.ok ? [] : s.depth.filter(i => i >= 0).map(i => P.funcs[i].n) });
  return r;
}
// ソースから実行まで
export function runC(src, opt = {}) {
  let P;
  try { P = compileC(src, { trace: opt.trace, cpp: opt.lang ? opt.lang === 'cpp' : null }); } catch (e) {
    if (e instanceof CErr) return { ok: false, out: '', err: '', warns: [], steps: [], inv: [], ops: 0, heap: 0, stack: 0, leaks: [], error: { kind: e.kind, msg: e.message, line: e.line } };
    return { ok: false, out: '', err: '', warns: [], steps: [], inv: [], ops: 0, heap: 0, stack: 0, leaks: [], error: { kind: e instanceof RangeError ? 'compile' : 'internal', msg: e instanceof RangeError ? '式や入れ子が深すぎます' : `変換できませんでした（内部エラー：${e.message}）`, stack: e.stack } };
  }
  const r = execC(P, opt);
  r.dirs = P.dirs; r.static = { loops: P.loops, recs: P.recs };
  return r;
}
