"""Original 8-bar sports bumper, with sleigh bells and a basketball pickup.
No samples or network access. Python 3 + NumPy. 48k stereo PCM16."""
import json, sys, wave
import numpy as np

def render(brief, output):
    if any(not isinstance(brief.get(k),str) for k in ('hook','challenge','product','city','cta','domain')):
        raise ValueError('Missing ad copy')
    rng=np.random.default_rng(108)
    sr=48000
    beat=.375
    tau=2*np.pi
    mix=np.zeros((sr*12,2))
    t=lambda seconds: np.arange(round(sr*seconds))/sr
    hz=lambda n: 440*2**((n-69)/12)
    sin=lambda p: np.sin(tau*p)
    def noise(x,f,b):
        bins=np.fft.rfftfreq(len(x),1/sr)
        n=np.fft.irfft(np.fft.rfft(rng.normal(size=len(x)))*np.exp(-.5*((bins-f)/b)**2),n=len(x))
        return n/n.std()
    def put(at,y,amp=1,pan=0,room=0):
        for delay,gain,loc in [(0,1,pan),(.032,.26*room,-.85),(.049,.22*room,.85),(.096,.14*room,.6),(.129,.13*room,-.6),(.28125,.135*room,-pan)]:
            if gain==0: continue
            start=round(sr*(at*beat+delay))
            end=min(start+len(y),len(mix))
            if start>=end: continue
            mix[start:end]+=y[:end-start,None]*np.sqrt([1-loc,1+loc])*amp*gain
    def dribble(at,amp,loc):
        x=t(.34)
        a=sin(89*x+1.85*(1-np.exp(-x*72)))*np.exp(-25*x)
        b=sum(sin(f*x+.47*(1-np.exp(-x*130))) for f in (164,221,356,448))
        smack=noise(x,820,430)*np.exp(-144*x)+noise(x,3100,1300)*np.exp(-240*x)*.48
        put(at,a+.26*b*np.exp(-30*x)+.38*smack,amp,loc,1.35)
    def kick(at,amp):
        x=t(.35)
        phase=57*x+1.73*(1-np.exp(-x*48))+.49*(1-np.exp(-x*400))
        put(at,np.tanh(sin(phase)*1.6)*np.exp(-13*x),amp)
    def snare(at,amp):
        x=t(.28)
        a=sin(184*x+.49*(1-np.exp(-x*85)))*np.exp(-32*x)
        b=noise(x,2450,1600)*np.exp(-23*x)
        put(at,a+.6*b,amp,0,.68)
        for k in range(3):
            y=t(.09)
            put(at+k*.021,noise(y,1350,600)*np.exp(-75*y),amp*.41,(-1)**k*.32,.5)
    def jingle(at,amp,loc):
        x=t(.18)
        shimmer=sum(sin(f*x+rng.random()) for f in rng.uniform(4300,11200,12))
        put(at,(noise(x,9300,3400)+.33*shimmer)*np.exp(-35*x),amp,loc)
    def bell(at,n,amp,loc):
        x=t(.84)
        body=sum(sin(hz(n)*r*x)*np.exp(-d*x)*v for r,d,v in [(1,5,1),(2.004,8,.35),(2.76,13,.27),(5.43,19,.14)])
        put(at,body*(1-np.exp(-900*x)),amp,loc,1.1)
    def pluck(at,notes,dur,amp):
        x=t(dur*beat)
        env=np.minimum(1,x*135)*np.minimum(1,(x[-1]-x)*30)*np.exp(-4*x)
        for idx,n in enumerate(notes):
            for detune in (.997,1.003):
                p=hz(n)*detune*x
                y=sum(sin(p*h)/h**1.25 for h in range(1,8))
                put(at,y*env,amp,(-1 if detune<1 else 1)*.52,.65)
    def bass(at,n,dur):
        x=t(dur*beat)
        p=hz(n)*x
        env=np.minimum(1,x*65)*np.minimum(1,(x[-1]-x)*40)*np.exp(-1.9*x)
        put(at,np.tanh(sin(p)*1.2+.49*sin(p*2)+.24*sin(p*3))*env,.36)
    def swish(at):
        x=t(.38)
        y=noise(x,3300,1450)*np.exp(-((x-.14)/.072)**2)
        put(at-.39,y,.122,-.24,.72)
        for i in range(10):
            x=t(.045)
            put(at+i*.029,noise(x,5100,1700)*np.exp(-120*x),.079,rng.uniform(-.6,.6),.5)
    for a,v,p in [(0,.75,-.24),(.89,.64,.19),(1.6,.56,-.1),(2.15,.42,.12),(6.5,.51,-.14),(7,.5,.1),(7.5,.48,-.04),(14,.62,-.13),(14.6,.53,.2),(15.1,.4,0),(22.5,.55,-.15),(23,.5,.14)]:
        dribble(a,v,p)
    for a in (3.85,7.96,15.92,23.96,29.52): swish(a)
    chords=[(38,[62,65,69,76]),(34,[62,65,69,74]),(41,[60,65,69,72]),(36,[60,64,67,74]),(38,[62,65,69,76]),(34,[62,65,69,74]),(36,[60,64,67,74]),(41,[60,65,69,72])]
    for i,(root,notes) in enumerate(chords):
        start=i*4
        for offset in ([2.5] if i==0 else [0,1.5] if i in (1,3,5) else [0,1.5,2.75] if i!=7 else [0,1.5]):
            kick(start+offset,.75 if offset==0 else .58)
            bass(start+offset,root if offset!=2.75 else root+12,1.15 if offset==0 else .72)
        for offset in ([3] if i==0 else [1] if i in (1,3,5,7) else [1,3]):snare(start+offset,.35)
        for j in range(8 if i!=7 else 4): jingle(start+j/2,.083 if j%2 else .044,(-1)**j*.47)
        for off in ([.5,2.5] if i==0 else [0,1.5] if i%2 else [0,1.5,3.5]):
            pluck(start+off,notes,.62 if off else 1.16,.058)
    motif=[(.5,81),(1.5,81),(2.5,84),(3,86),(4,89),(5.5,86),(6,84),(8,81),(8.5,84),(9.5,81),(10.5,77),(12,79),(13,76),(13.5,79),(16,86),(16.5,89),(17.5,86),(18.5,84),(19,81),(20,77),(21.5,81),(22,86),(24,84),(25,79),(25.5,76),(26.5,79),(27.5,81),(28,84),(29.5,89)]
    for k,(a,n) in enumerate(motif):bell(a,n,.123,(-1)**k*.21)
    for j,n in enumerate([65,72,77,81,84]):bell(29.5+.09*j,n,.077,(j-2)*.24)
    mix=np.tanh(1.33*mix)
    mix[:120]*=np.linspace(0,1,120)[:,None]
    mix[-4800:]*=np.linspace(1,0,4800)[:,None]
    with wave.open(output,'wb') as out:
        out.setparams((2,2,sr,0,'NONE','not compressed'))
        out.writeframes(np.round(mix*21900).astype('<i2').tobytes())

if __name__=='__main__':
    with open(sys.argv[1]) as f: render(json.load(f),sys.argv[2])
