import numpy as np, wave
SR=44100; DUR=34.0; BEAT=0.5
n=int(SR*DUR); out=np.zeros(n)
def add(t0,sig,gain=1.0):
    i=int(t0*SR); j=min(n,i+len(sig))
    if i<n: out[i:j]+=sig[:j-i]*gain
def tone(f,d,kind="tri",attack=.005,rel=.08):
    t=np.arange(int(d*SR))/SR
    if kind=="tri": w=2/np.pi*np.arcsin(np.sin(2*np.pi*f*t))
    elif kind=="sq": w=np.sign(np.sin(2*np.pi*f*t))*.6
    else: w=np.sin(2*np.pi*f*t)
    env=np.minimum(1,t/attack)*np.exp(-t/ (d*.6+rel))
    return w*env
def kick():
    t=np.arange(int(.25*SR))/SR; f=120*np.exp(-t*28)+45
    return np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t*14)
def hat(rng=np.random.default_rng(3)):
    t=np.arange(int(.06*SR))/SR; return rng.standard_normal(len(t))*np.exp(-t*70)*.5
def clap(rng=np.random.default_rng(5)):
    t=np.arange(int(.15*SR))/SR; return rng.standard_normal(len(t))*np.exp(-t*30)*.6
mid=lambda m:440*2**((m-69)/12)
prog=[(57,[57,60,64]),(53,[53,57,60]),(48,[48,52,55]),(55,[55,59,62])] # Am F C G
bars=int(DUR/(4*BEAT))
for b in range(bars):
    root,ch=prog[b%4]; t0=b*4*BEAT
    for k in range(4):
        add(t0+k*BEAT,kick(),.9)
        add(t0+k*BEAT+BEAT/2,hat(),.35)
        if k in(1,3): add(t0+k*BEAT,clap(),.45)
    for k in (0,2): add(t0+k*BEAT,tone(mid(root-12),BEAT*1.6,"sin"),.55)
    for k in range(8):
        add(t0+k*BEAT/2,tone(mid(ch[k%3]+12),BEAT/2,"sq" if b>=2 else "tri"),.16)
    if b>=4: add(t0,tone(mid(ch[2]+24),BEAT*3.5,"tri"),.07)
# sparkles on scene cuts
for c in (4,10.5,17,23,29):
    for k,m in enumerate((81,86,93)): add(c+k*.06,tone(mid(m),.4,"sin"),.18)
out*=np.minimum(1,np.arange(n)/(SR*.5))*np.minimum(1,(n-np.arange(n))/(SR*1.5))
out=out/np.max(np.abs(out))*.7
w=wave.open("music.wav","wb"); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((out*32767).astype(np.int16).tobytes()); w.close()
print("music.wav", DUR, "s")
