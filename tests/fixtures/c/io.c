#include <stdio.h>
int main(){int n;scanf("%d",&n);long long s=0;double d;char w[32],c;for(int i=0;i<n;i++){int x;scanf("%d",&x);s+=(long long)x*x;}scanf("%lf %s %c",&d,w,&c);printf("%lld %.2f %s %c\n",s,d,w,c);int y;while(scanf("%d",&y)==1)printf("<%d>",y);printf("\n");return 0;}
