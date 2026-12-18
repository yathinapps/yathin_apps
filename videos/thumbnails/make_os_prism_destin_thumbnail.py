# Yathin OS + Prism + Destin Time Shorts thumbnail 1080x1920 (run from videos/)
import numpy as np, os
src=open('thumbnails/make_yathin_thumbnail.py').read().split('# ---- wide')[0]
exec(src)
OV='src/assets/osvid/'
def bggrad(W,H):
    y,x=np.mgrid[0:H,0:W]; t=np.clip((y/H)*.85+(x/W)*.15,0,1)
    stops=[(0,(124,77,255)),(.35,(192,38,211)),(.62,(255,95,162)),(1,(255,181,71))]
    out=np.zeros((H,W,3))
    for c in range(3): out[...,c]=np.interp(t,[s[0] for s in stops],[s[1][c] for s in stops])
    dx=(x-W/2)/W; dy=(y-H*.56)/W; r=np.sqrt(dx*dx+dy*dy); ang=np.arctan2(dy,dx)
    out=out+((np.sin(ang*16)>0.55)*np.clip(1-r*1.2,0,1)*30)[...,None]
    c=np.clip(1-r*2.4,0,1)[...,None]*.35; out=out*(1-c)+np.array([255,240,200])*c
    return Image.fromarray(np.clip(out,0,255).astype('uint8')).convert('RGBA')
def flat(p,fill):  # icon with transparent corners onto its own tile colour
    im=Image.open(p).convert('RGBA'); bg=Image.new('RGBA',im.size,fill); bg.alpha_composite(im); out='/tmp/'+p.split('/')[-1]; bg.convert('RGB').save(out); return out
def shot(bg,p,w,center,rot):
    im=Image.open(p).convert('RGB'); h=int(im.height*w/im.width); im=rr(im.resize((w,h),Image.LANCZOS),40)
    pad=40; L=Image.new('RGBA',(w+2*pad,h+2*pad),(0,0,0,0)); d=ImageDraw.Draw(L)
    sh=Image.new('L',L.size,0); ImageDraw.Draw(sh).rounded_rectangle([pad,pad+24,pad+w,pad+h+24],48,fill=150)
    s=Image.new('RGBA',L.size,(0,0,0,0)); s.putalpha(sh.filter(ImageFilter.GaussianBlur(18))); L.alpha_composite(s)
    d.rounded_rectangle([pad-12,pad-12,pad+w+12,pad+h+12],52,fill=(255,255,255)); L.alpha_composite(im,(pad,pad)); paste_rot(bg,L,center,rot)
bg=bggrad(1080,1920); d=ImageDraw.Draw(bg)
brand(bg,(540,95),58)
fa=ImageFont.truetype(F,150); fb=ImageFont.truetype(F,178)
for y,t,f,c,sw in [(190,'I BUILT MY',fa,'white',13),(370,'OWN OS?!',fb,(255,230,40),16)]:
    tw=d.textlength(t,font=f); text(d,((1080-tw)/2,y),t,f,c,sw)
shot(bg,OV+'os_qemu_desktop_t420s.png',900,(540,960),-4)
yos=flat('/workspace/work/fonts/yathinos_icon_512.png',(103,80,164)) if os.path.exists('/workspace/work/fonts/yathinos_icon_512.png') else None
for p,pos,rot,glow in [(yos,(215,1460),-8,(200,170,255)),(flat(OV+'prism-icon.png',Image.open(OV+'prism-icon.png').convert('RGB').getpixel((256,40))),(540,1430),0,(120,200,255)),(flat(OV+'destin-icon.png',Image.open(OV+'destin-icon.png').convert('RGB').getpixel((256,40))),(865,1460),8,(80,240,220))]:
    icon(bg,p,250,pos,rot,glow)
emoji(bg,'1f680',190,(950,1230),18)
for x,t in [(215,'OS'),(540,'Browser'),(865,'Maps')]:
    f=ImageFont.truetype(F,58); tw=d.textlength(t,font=f); text(d,(x-tw/2,1615),t,f,'white',8)
sticker(bg,'100% FREE',(540,1818),72,-4)
bg.convert('RGB').save('thumbnails/os-prism-destin-vertical-thumbnail.jpg',quality=93)
