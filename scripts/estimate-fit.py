# Fits the constants in js/estimate.js and checks them on games they were not fitted on (docs/estimate.md).
#   python scripts/estimate-fit.py human.jsonl
import json,sys,numpy as np,math
d=[json.loads(l) for l in open(sys.argv[1])]
for i in range(0,len(d),2): d[i]['o'],d[i+1]['o']=d[i+1],d[i]
rap=[x for x in d if x['est']>=480]
PR=dict(o=5.,m=6.,e=6.)
def feat(x,k=4):
  s=dict(o=[],m=[],e=[])
  for l,b,p in zip(x['loss'],x['best'],x['ph']):
    if 4<=b<=96: s[p].append(l)
  n=sum(map(len,s.values()))
  return n,[1]+[(sum(s[p])+PR[p]*k)/(len(s[p])+k) for p in 'ome']+[min(n,40)]
Q=[(x,)+feat(x) for x in rap];Q=[q for q in Q if q[1]>=8]
y=np.array([q[0]['elo'] for q in Q],float);X=np.array([q[2] for q in Q]);rng=np.random.default_rng(0);k=rng.permutation(len(y))%5
z=np.zeros(len(y))
for q in range(5):
  t=k!=q;c=np.linalg.lstsq(X[t],y[t],rcond=None)[0];z[~t]=X[~t]@c
c=np.linalg.lstsq(X,y,rcond=None)[0];print('coef',c.round(2),'n',len(y),'r %.3f'%np.corrcoef(z,y)[0,1])
A=np.vstack([np.ones(len(y)),y]).T;(a,b)=np.linalg.lstsq(A,z,rcond=None)[0];s=np.std(z-A@[a,b]);print('z|r: a %.1f b %.4f s %.1f  -> obs sd %.0f'%(a,b,s,s/b))
u=(z-a)/b; S=s/b; M,T=1300,450
def post(us): 
  v=1/(1/T**2+len(us)/S**2);return v*(M/T**2+sum(us)/S**2),math.sqrt(v)
for G in(1,5,10,20):
  E=[];cv=[]
  for lo in range(700,2200,50):
    I=np.where((y>=lo)&(y<lo+50))[0]
    if len(I)<G: continue
    for _ in range(40):
      J=rng.choice(I,G,replace=False);m,sd=post(u[J]);t=y[J].mean();E.append((lo,m-t));cv.append(abs(m-t)<sd)
  E=np.array(E);print('games',G,'sd %.0f'%sd,'RMSE(uniform 700-2200) %.0f'%np.sqrt((E[:,1]**2).mean()),'cover %.2f'%np.mean(cv),'bias',[(int(q),int(E[(E[:,0]>=q)&(E[:,0]<q+300)][:,1].mean())) for q in(700,1000,1300,1600,1900)])
# skills
SK={}
def add(n,x,sel):
  L=[x['loss'][i] for i in sel if 4<=x['best'][i]<=96]
  if L: SK.setdefault(n,[]).append((x['elo'],sum(L),len(L)))
for x in rap:
  N=range(len(x['loss']))
  for p,nm in(('o','opening'),('m','middle'),('e','ending')): add(nm,x,[i for i in N if x['ph'][i]==p])
  add('winning',x,[i for i in N if x['best'][i]>=80]); add('losing',x,[i for i in N if x['best'][i]<=25])
  slip=set()
  for i in N:
    if x['loss'][i]>=10: slip|={i+1,i+2}
  add('slip',x,[i for i in slip if i<len(x['loss'])])
  # opponent just gave something: my winning chance before this move is 10+ better than after my previous one
  add('punish',x,[i for i in N if i and x['best'][i]-(x['best'][i-1]-x['loss'][i-1])>=10])
for n,v in SK.items():
  v=np.array(v,float);R=np.arange(800,2200,200);m=[v[(abs(v[:,0]-r)<=150)][:,1].sum()/v[(abs(v[:,0]-r)<=150)][:,2].sum() for r in R]
  bb,aa=np.polyfit(R,np.log(m),1);ref=np.exp(aa+bb*v[:,0]);s2=np.mean(v[:,2]*(v[:,1]/v[:,2]-ref)**2/ref**2)
  print('%-8s games %5d a %.4f b %.6f relsd %.2f moves/game %.1f'%(n,len(v),aa,bb,math.sqrt(s2),v[:,2].mean()),np.round(m,1))
