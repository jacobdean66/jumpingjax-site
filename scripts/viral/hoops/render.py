"""Christmas hoops kit. Takes a reviewed JSON file with trusted local catalog paths."""
import json, math, sys, random, subprocess, re
from pathlib import Path
from functools import lru_cache
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W,H=720,1280
white='#fff9e6'; ink='#091836'; lemon='#ffcf39'; mint='#48efd3'; orange='#ff572c'; red='#ec2244'
fontfile=str(Path(__file__).with_name('Anton.ttf'))
def centered(im,p,x,y):
    im.paste(p,(round(x-p.width/2),round(y-p.height/2)),p)
def resize(p,w):
    return p.resize((int(w),round(w*p.height/p.width)),Image.Resampling.LANCZOS)
def turn(p,a):
    return p.rotate(a,Image.Resampling.BICUBIC,expand=True)
def ease(t):
    return 1-min(1,max(0,1-t))**4
def cutout(p):
    p=p.convert('RGB')
    # Remove only the exterior white, preserving the product signs and clothing.
    ImageDraw.floodfill(p,(0,0),(0,255,1),thresh=44)
    mask=Image.fromarray(np.uint8(np.any(np.array(p)!=[0,255,1],2))*255)
    p.putalpha(mask)
    return p.crop(mask.getbbox())
def outline(p,r):
    a=Image.new('RGBA',(p.width+2*r,p.height+2*r))
    a.paste(p,(r,r))
    b=Image.new('RGBA',a.size,white)
    b.putalpha(a.getchannel('A').filter(ImageFilter.MaxFilter(2*r+1)))
    b.alpha_composite(a)
    return b
@lru_cache(maxsize=32)
def typeart(txt,w,h,fill,tilt=4):
    font=ImageFont.truetype(fontfile,168)
    l,t,r,b=font.getbbox(txt)
    p=Image.new('RGBA',(r-l+6,b-t+6))
    ImageDraw.Draw(p).text((3-l,3-t),txt,font=font,fill=fill)
    p=p.crop(p.getbbox())
    p=resize(p,min(w,h*p.width/p.height*1.1))
    if p.height>h:p=p.resize((p.width,h),Image.Resampling.LANCZOS)
    return turn(p,tilt)
def lines(txt):
    words=txt.split()
    if len(words)==1:return [txt]
    j=min(range(1,len(words)),key=lambda i:abs(len(' '.join(words[:i]))-len(' '.join(words[i:]))))
    return [' '.join(words[:j]),' '.join(words[j:])]
def ball():
    y,x=np.mgrid[-1:1:360j,-1:1:360j]
    f=np.sqrt(np.clip(1-x*x-y*y,0,1))
    l=np.clip(.51+.45*f-.32*x-.27*y,0,1.3)
    rgb=np.stack([251*l,96*l**1.8,28*l**2],2)
    seam=np.minimum.reduce([abs(x),abs(y),abs(abs(x)-.54-.68*y*y)])
    rgb[seam<.031]=[49,20,28]
    rgb+=np.random.default_rng(42).normal(0,7,(360,360,1))
    p=Image.fromarray(np.uint8(np.clip(rgb,0,255)))
    p.putalpha(Image.fromarray(np.uint8(f>0)*255))
    return outline(p,6)
def surface(index):
    y,x=np.mgrid[:H,:W]
    l=np.clip(1-((x-355)/600)**2-((y-680)/800)**2,0,1)
    c=np.array([[12,64,100],[162,16,51],[1,107,114],[16,65,112]])[index]
    im=Image.fromarray(np.uint8([6,14,39]+l[:,:,None]*c))
    d=ImageDraw.Draw(im,'RGBA')
    for j in range(0,H,9):
        for i in range(0,W,9):
            if abs(i-360)>215:d.ellipse((i,j,i+2,j+2),fill=(255,255,255,19))
    for j in range(4):
        r=260+j*54
        d.ellipse((360-r,800-r,360+r,800+r),outline=(255,255,255,38),width=2)
    for k in range(3):
        base=(1040,995,915,850)[index]+k*40
        d.polygon([(0,base),(720,base-360),(720,base-337),(0,base+23)],fill=[mint,lemon,orange][k])
    return im
def star(d,x,y,r,color):
    d.polygon([(x+math.sin(j*math.pi/4)*r*(.24 if j%2 else 1),y+math.cos(j*math.pi/4)*r*(.24 if j%2 else 1)) for j in range(8)],color)
class Kit:
    def __init__(self,a):
        self.a=a
        self.ball=ball()
        self.subject=outline(cutout(Image.open(a['photo'])),7)
        logo=Image.open(a['logo']).convert('RGBA')
        self.brand=outline(resize(logo.crop(logo.getbbox()),436),5)
        self.badge=resize(self.brand,218)
        self.surfaces=[surface(i) for i in range(4)]
        rng=random.Random(18)
        self.flakes=[(rng.random()*720,rng.random()*1280,rng.uniform(1,4)) for i in range(105)]
    def frame(self,t):
        i=int(t/3); u=t%3
        im=self.surfaces[i].copy()
        d=ImageDraw.Draw(im)
        for x,y,r in self.flakes:
            xx=(x+17*math.sin(t+r*2))%720
            yy=(y+t*(24+r*19))%1280
            d.ellipse((xx-r,yy-r,xx+r,yy+r),fill=white if r>3 else '#aac9dc')
        pts=[(x,76-(x-360)**2*.00052) for x in range(-20,760,10)]
        d.line(pts,white,4)
        for k,(x,y) in enumerate(pts[2::6]):
            d.line((x,y,x,y+14),white,4)
            d.ellipse((x-8,y+12,x+8,y+36),fill=[red,mint,lemon,white][(k+int(2*t))%4])
        a=self.a
        def text(txt,y,h,color,offset=0,w=590,tilt=4):
            art=typeart(txt.upper(),w,h,color,tilt)
            x=350+(-1 if offset==0 else 1)*750*(1-ease((u-offset+.178)*3.2))
            centered(im,art,x,y)
        def photo(y,w):
            k=.86+.14*ease(3*u)+.025*math.sin(3*u)
            p=resize(self.subject,w*k)
            shadow=Image.new('RGBA',p.size,ink)
            shadow.putalpha(p.getchannel('A'))
            centered(im,shadow,357,y+12)
            centered(im,p,350,y)
        def bball(x,y,w):
            centered(im,turn(resize(self.ball,w),-180*t),x,y)
        if i!=3: centered(im,self.badge,359,176)
        if i==0:
            s=a['hook'].upper().split()
            rows=[' '.join(s[:-2]),s[-2],s[-1]] if len(s)>2 else s
            for j,row in enumerate(rows):
                text(row,327+j*125,112,[white,lemon,white][j],.042*j)
            photo(874,571)
            bball(562+59*math.sin(u*2.7),1066-180*(1-(2*(u%1)-1)**2),150)
        if i==1:
            parts=re.split(r'(?<=[.!?])\s+',a['challenge'],maxsplit=1)
            if len(parts)<2:parts=lines(a['challenge'])
            for j,row in enumerate(parts):
                text(row,363+j*139,120,[lemon,white][j],.08*j)
            # Backboard and net
            d.rounded_rectangle((331,633,655,830),radius=15,fill='#143150',outline=white,width=8)
            d.rectangle((406,691,580,803),outline=white,width=7)
            for k in range(8):
                x=395+28*k
                d.line([(x,816),(410+20*k,875),(440+15*k,943)],white,5)
                d.line([(x,816),(440+20*k,875),(440+15*k,943)],white,5)
            d.ellipse((383,791,603,840),fill=ink,outline=orange,width=10)
            for n in range(3):
                q=u-.5-n*.75
                px=493-2050*min(q,0)**2
                py=805+q*960+q*q*1200
                if -.52<q<.45:bball(px,py,124)
                if 0<=q<.3:
                    for side in (-1,1):
                        star(d,493+side*(135+140*q),795-150*q,32*(1-q/.3),lemon)
            d.arc((383,791,603,840),0,180,orange,12)
            for n in range(3):
                x=180+170*n
                c=lemon if u>=.5+n*.75 else white
                d.ellipse((x-57,987,x+57,1101),fill=c,outline=ink,width=6)
                centered(im,typeart(str(n+1),70,65,ink,0),x,1044)
        if i==2:
            for j,row in enumerate(lines(a['product'])):
                text(row,354+j*147,133,[white,lemon][j],.075*j)
            photo(824,638)
            centered(im,typeart(a['city'].upper(),480,56,white,0),355,1102)
        if i==3:
            centered(im,resize(self.brand,431+20*ease(u*4)),356,272)
            photo(636,516)
            d.rounded_rectangle((57,865,652,992),radius=63,fill=lemon)
            text(a['cta'],928,74,ink,0,510,0)
            centered(im,typeart(a['domain'],562,72,white,0),355,1061)
        for x,y in [(79,227),(641,204),(50,623),(644,1111)]:
            star(d,x,y,15+8*math.sin(t*7+x),lemon)
        # Diagonal whip cut
        if u>2.80 and i<3:
            x=(u-2.8)*7800-650
            for a0,b0,color in [(0,370,mint),(370,425,ink),(425,480,lemon)]:
                d.polygon([(x+a0,0),(x+b0,0),(x+b0-350,H),(x+a0-350,H)],color)
        return im

if __name__=='__main__':
    kit=Kit(json.loads(Path(sys.argv[1]).read_text()))
    fps=24
    with subprocess.Popen(['ffmpeg','-nostdin','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','720x1280','-r',str(fps),'-i','-','-an','-vcodec','libx264','-threads','3','-preset','veryfast','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',sys.argv[2]],stdin=subprocess.PIPE) as enc:
        for i in range(10*fps):enc.stdin.write(kit.frame(i*1.2/fps).tobytes())
        enc.stdin.close()
        if enc.wait():raise RuntimeError('Encoding failed')
