#include <bits/stdc++.h>
using namespace std;
struct Node { int key; Node *left = nullptr, *right = nullptr; Node(int k) : key(k) {} };
Node *ins(Node *r, int k) { if (!r) return new Node(k); if (k < r->key) r->left = ins(r->left, k); else r->right = ins(r->right, k); return r; }
void in(Node *r, vector<int> &o) { if (!r) return; in(r->left, o); o.push_back(r->key); in(r->right, o); }
int h(Node *r) { return r ? 1 + max(h(r->left), h(r->right)) : 0; }
void fr(Node *r) { if (r) { fr(r->left); fr(r->right); delete r; } }
struct Seg { int n; vector<long long> t; Seg(int n) : n(n), t(2 * n) {} void add(int i, long long v) { for (t[i += n] += v; i > 1; i >>= 1) t[i >> 1] = t[i] + t[i ^ 1]; } long long sum(int l, int r) { long long s = 0; for (l += n, r += n; l < r; l >>= 1, r >>= 1) { if (l & 1) s += t[l++]; if (r & 1) s += t[--r]; } return s; } };
typedef long long ll; using vi = vector<int>; const double PI = acos(-1.0); int memo[50];
int fib(int n) { if (n < 2) return n; int &r = memo[n]; if (r) return r; return r = fib(n - 1) + fib(n - 2); }
struct Cmp { bool operator()(const pair<int,int>& a, const pair<int,int>& b) const { return a.second > b.second; } };
int main() { Node *r = nullptr; for (int k : {5, 2, 8, 1, 9, 3}) r = ins(r, k); vi o; in(r, o); for (int x : o) printf("%d ", x); printf("h=%d\n", h(r)); fr(r);
  Seg s(8); for (int i = 0; i < 8; i++) s.add(i, i * i); cout << s.sum(2, 6) << "\n"; cout << fib(45) << "\n"; printf("%.4f\n", PI); priority_queue<pair<int,int>, vector<pair<int,int>>, Cmp> pq; pq.push({1, 9}); pq.push({2, 4}); cout << pq.top().first << "\n";
  map<int, set<int>> g; g[1].insert(3); g[1].insert(2); for (auto p : g) for (int x : p.second) cout << p.first << x << " "; cout << "\n"; string line; getline(cin, line); cout << "[" << line << "]" << line.size() << "\n"; ll x = 5; x <<= 33; cout << x << "\n"; vector<string> vs = {"b", "a"}; sort(vs.begin(), vs.end()); cout << vs[0] << (vs[0] < vs[1]) << "\n"; static int sc = 3; sc++; cout << sc << "\n"; int a = 3, b = 4; auto f = [&]() { a += b; return a; }; f(); cout << f() << "\n"; char c = 'a'; c++; cout << c << (int)c << " " << (c >= 'a' && c <= 'z') << "\n"; cout << INT_MAX << " " << LLONG_MIN << "\n"; }
