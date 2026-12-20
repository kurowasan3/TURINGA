#include <stdio.h>
#include <stdlib.h>
#include <string.h>
typedef struct Node { int val; struct Node *next; } Node;
Node *push(Node *h, int v) { Node *n = malloc(sizeof(Node)); n->val = v; n->next = h; return n; }
Node *rev(Node *h) { Node *p = NULL; while (h) { Node *t = h->next; h->next = p; p = h; h = t; } return p; }
#define MAX(a,b) ((a)>(b)?(a):(b))
enum { A, B = 5, C };
static int cnt;
int gcdx(int a, int b) { cnt++; return b ? gcdx(b, a % b) : a; }
struct P { char c; double d; short s; int a[3]; };
int cmp(const void *a, const void *b) { return *(const int *)a - *(const int *)b; }
int apply(int (*f)(int, int), int x, int y) { return f(x, y); }
int add(int a, int b) { return a + b; }
int main(void) {
  Node *h = NULL; for (int i = 0; i < 5; i++) h = push(h, i * i);
  h = rev(h); for (Node *p = h; p; p = p->next) printf("%d%s", p->val, p->next ? " -> " : "\n");
  while (h) { Node *t = h; h = h->next; free(t); }
  printf("%d %d %d %d\n", MAX(3, 7), A, B, C);
  printf("%d ", gcdx(1071, 462)); printf("%d\n", cnt);
  printf("%zu %zu %zu %zu\n", sizeof(struct P), sizeof(Node), sizeof(int *), sizeof(long long));
  int a[] = {9, 3, 7, 1, 8}; qsort(a, 5, sizeof(int), cmp); for (int i = 0; i < 5; i++) printf("%d ", a[i]); puts("");
  char s[20] = "hello"; strcat(s, " world"); printf("[%s] %lu %d\n", s, (unsigned long)strlen(s), strcmp("abc", "abd") < 0);
  printf("%d\n", apply(add, 3, 4));
  unsigned int u = 1; u = u << 31; printf("%u %d %x\n", u, (int)u, u);
  long long x = 1; for (int i = 0; i < 40; i++) x *= 2; printf("%lld\n", x);
  unsigned char ch = 250; ch += 10; printf("%d\n", ch);
  int m[3][4] = {{1, 2}, {3}}; m[2][3] = 9; int sum = 0; for (int i = 0; i < 3; i++) for (int j = 0; j < 4; j++) sum += m[i][j]; printf("%d\n", sum);
  int *q = &m[1][0]; printf("%d %ld\n", *(q + 7), (long)(&m[2][0] - q));
  switch (sum % 4) { case 0: puts("zero"); break; case 3: puts("three"); default: puts("fall"); }
  double d = 1.0 / 3; printf("%.10f %g %e %8.2f|\n", d, d, d, d * 100);
  int k = 0; do { if (k == 2) continue; if (k == 4) break; printf("%d", k); } while (++k < 10); puts("");
  printf("%d %d %d\n", -7 / 2, -7 % 2, 7 >> 1); int z = 5; z ^= 3; z |= 8; printf("%d %d\n", z, ~z);
  int i = 3; int r = i++ + ++i; (void)r; printf("%d\n", i); char *str = "a\tb\\"; printf("%s|%c|%5s|%-5s|\n", str, str[2], "ab", "cd");
  int **g = malloc(3 * sizeof(int *)); for (int a1 = 0; a1 < 3; a1++) { g[a1] = calloc(4, sizeof(int)); g[a1][a1] = a1 + 1; } printf("%d %d\n", g[2][2], g[1][0]); for (int a1 = 0; a1 < 3; a1++) free(g[a1]); free(g);
  return 0;
}
