#include <iostream>
#include <vector>
#include <string>
#include <map>
#include <set>
#include <queue>
#include <stack>
#include <algorithm>
#include <unordered_map>
#include <functional>
#include <iomanip>
#include <numeric>
#include <deque>
using namespace std;
struct Edge { int to, w; bool operator<(const Edge &o) const { return w < o.w; } };
struct Pt { int x, y; Pt(int x = 0, int y = 0) : x(x), y(y) {} Pt operator+(const Pt &o) const { return Pt(x + o.x, y + o.y); } int norm() const { return x * x + y * y; } };
struct UF { vector<int> p, sz; UF(int n) : p(n), sz(n, 1) { for (int i = 0; i < n; i++) p[i] = i; } int find(int x) { return p[x] == x ? x : p[x] = find(p[x]); } bool unite(int a, int b) { a = find(a); b = find(b); if (a == b) return false; if (sz[a] < sz[b]) swap(a, b); p[b] = a; sz[a] += sz[b]; return true; } };
template <typename T> T mx(T a, T b) { return a < b ? b : a; }
vector<int> make(int n) { vector<int> r; for (int i = 0; i < n; ++i) r.push_back((i * 37) % 11); return r; }
void inc(vector<int> &v) { for (auto &x : v) x++; }
string join(const vector<string> &v, const string &sep) { string r; for (size_t i = 0; i < v.size(); i++) { if (i) r += sep; r += v[i]; } return r; }
const int MOD = 1e9 + 7;
long long pw(long long b, long long e) { long long r = 1; b %= MOD; while (e) { if (e & 1) r = r * b % MOD; b = b * b % MOD; e >>= 1; } return r; }
int main() {
  ios::sync_with_stdio(false); cin.tie(nullptr);
  vector<int> v = make(10); inc(v); sort(v.begin(), v.end()); for (int x : v) cout << x << ' '; cout << "\n";
  v.erase(unique(v.begin(), v.end()), v.end()); cout << v.size() << endl;
  sort(v.begin(), v.end(), [](int a, int b) { return a > b; }); cout << v[0] << " " << v.back() << "\n";
  sort(v.rbegin(), v.rend()); cout << v.front() << "\n"; sort(v.begin(), v.end(), greater<int>()); cout << v.front() << "\n";
  map<string, int> m; for (string s : {string("b"), string("a"), string("b")}) m[s]++; for (auto &[k, c] : m) cout << k << "=" << c << ";"; cout << "\n"; for (auto it = m.begin(); it != m.end(); ++it) cout << it->first << it->second; cout << m.count("z") << "\n";
  set<pair<int, int>> st; st.insert({3, 1}); st.insert({1, 2}); st.insert({1, 1}); cout << st.begin()->second << st.size() << "\n"; auto it = st.lower_bound({1, 2}); cout << it->first << "," << it->second << "\n"; st.erase(st.begin()); cout << st.size() << "\n";
  priority_queue<pair<int, int>, vector<pair<int, int>>, greater<pair<int, int>>> pq; pq.push({5, 0}); pq.push({2, 1}); pq.emplace(3, 2); while (!pq.empty()) { auto [d, u] = pq.top(); pq.pop(); cout << d << u << " "; } cout << "\n";
  vector<vector<Edge>> g(3); g[0].push_back({1, 5}); g[0].push_back({2, 3}); sort(g[0].begin(), g[0].end()); for (const auto &e : g[0]) cout << e.to << ":" << e.w << " "; cout << "\n";
  Pt a(1, 2), b(3, 4); Pt c = a + b; cout << c.norm() << "\n"; UF uf(5); uf.unite(0, 1); uf.unite(3, 4); uf.unite(1, 4); cout << (uf.find(0) == uf.find(3)) << uf.sz[uf.find(0)] << "\n";
  cout << mx(3, 8) << mx(2.5, 1.5) << " " << pw(3, 1000000) << "\n"; string s = "hello"; reverse(s.begin(), s.end()); cout << s << s.substr(1, 3) << s.find("l") << (s.find('z') == string::npos) << "\n"; cout << join({"x", "yy", "z"}, "-") << to_string(42) + "!" << "\n";
  function<int(int)> f = [&](int n) { return n <= 1 ? 1 : n * f(n - 1); }; cout << f(10) << "\n"; queue<int> q; q.push(1); q.push(2); q.pop(); cout << q.front() << q.size() << "\n"; stack<char> sk; sk.push('a'); sk.push('b'); cout << sk.top() << "\n"; deque<int> dq; dq.push_front(1); dq.push_back(2); dq.push_front(0); cout << dq[0] << dq[1] << dq[2] << "\n";
  cout << fixed << setprecision(3) << 3.14159 << " " << accumulate(v.begin(), v.end(), 0) << " " << *max_element(v.begin(), v.end()) << "\n"; int *p = new int[3]{}; p[1] = 4; cout << p[0] + p[1] << "\n"; delete[] p;
  vector<vector<long long>> dp(3, vector<long long>(4, -1)); dp[2][3] = 1LL << 40; auto dp2 = dp; dp2[0][0] = 7; cout << dp[0][0] << dp2[0][0] << dp2[2][3] << "\n"; unordered_map<int, vector<int>> um; um[3].push_back(1); um[3].push_back(2); cout << um[3].size() << um.size() << "\n"; vector<int> pe = {1, 2, 3}; int cnt = 0; do cnt++; while (next_permutation(pe.begin(), pe.end())); cout << cnt << "\n";
  int lo = lower_bound(pe.begin(), pe.end(), 2) - pe.begin(); cout << lo << max({1, 9, 4}) << min(2, 1) << __gcd(12, 18) << "\n"; int n; string w; while (cin >> n >> w) cout << n * 2 << w << " "; cout << "\n"; pair<int, string> pp = make_pair(1, string("q")); cout << pp.first << pp.second << "\n"; cout << 7 / 2.0 << " " << 1e10 << " " << 0.1 + 0.2 << " " << (char)65 << 'b' << true << "\n";
  return 0;
}
