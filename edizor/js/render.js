/* Edizor WebGL2 compositor. Each layer (a video frame, picture or text) is fitted into the output,
   run through its effect passes (one "uber" shader, kind K), then blended onto the frame.
   The same class draws the preview and every exported frame, so what you see is what you export. */
const VS = `#version 300 es
in vec2 p; out vec2 v; void main(){ v=p*.5+.5; gl_Position=vec4(p,0.,1.); }`;

const FIT = `#version 300 es
precision highp float; in vec2 v; out vec4 o;
uniform sampler2D T; uniform vec2 R, SZ; uniform vec4 XF, CL; uniform float OP; uniform int ROT, FT;
void main(){
  vec2 P=v*R; vec2 RR=R, base=R*.5;
  if(CL.z>0.){ vec2 org=vec2(CL.x*R.x,(1.-CL.y-CL.w)*R.y), sz=vec2(CL.z,CL.w)*R; float g=1.5;
    if(P.x<org.x+g||P.y<org.y+g||P.x>org.x+sz.x-g||P.y>org.y+sz.y-g){ o=vec4(0.); return; } RR=sz; base=org+sz*.5; }
  vec2 rs;
  if(FT==2) rs=RR*XF.z; else { float k = FT==0 ? min(RR.x/SZ.x,RR.y/SZ.y) : max(RR.x/SZ.x,RR.y/SZ.y); rs=SZ*k*XF.z; }
  vec2 c=base+vec2(XF.x,-XF.y)*RR; vec2 q=P-c; float a=XF.w; q=mat2(cos(a),-sin(a),sin(a),cos(a))*q;
  vec2 u=q/rs+.5;
  if(u.x<0.||u.y<0.||u.x>1.||u.y>1.){ o=vec4(0.); return; }
  u.y=1.-u.y; vec2 s=u;
  if(ROT==1) s=vec2(u.y,1.-u.x); else if(ROT==2) s=1.-u; else if(ROT==3) s=vec2(1.-u.y,u.x);
  o=texture(T,s)*OP;
}`;

const FX = `#version 300 es
precision highp float; in vec2 v; out vec4 o;
uniform sampler2D T; uniform vec2 R; uniform int K; uniform vec4 A, B; uniform vec3 C, C2; uniform float TM, SD;
float AR;
vec4 S(vec2 u){ return texture(T,u); }
vec4 SB(vec2 u){ if(u.x<0.||u.y<0.||u.x>1.||u.y>1.) return vec4(0.); return texture(T,u); }
vec2 MR(vec2 u){ return 1.-abs(1.-mod(u,2.)); }
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*noise(p); p*=2.03; a*=.5; } return s; }
float luma(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
vec3 hsv(vec3 c){ vec4 K=vec4(0.,-1./3.,2./3.,-1.); vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g)); vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r)); float d=q.x-min(q.w,q.y); return vec3(abs(q.z+(q.w-q.y)/(6.*d+1e-10)),d/(q.x+1e-10),q.x); }
vec3 rgb(vec3 c){ vec3 p=abs(fract(c.xxx+vec3(1.,2./3.,1./3.))*6.-3.); return c.z*mix(vec3(1.),clamp(p-1.,0.,1.),c.y); }
vec3 hueRot(vec3 c,float a){ vec3 h=hsv(c); h.x=fract(h.x+a/6.2831853); return rgb(h); }
vec3 un(vec4 c){ return c.a>0.001 ? c.rgb/c.a : vec3(0.); }
vec4 pre(vec3 c,float a){ return vec4(clamp(c,0.,1.)*a,a); }
float sob(vec2 u){ vec2 px=1./R; float tl=luma(un(S(u+px*vec2(-1,1)))),t=luma(un(S(u+px*vec2(0,1)))),tr=luma(un(S(u+px*vec2(1,1)))),l=luma(un(S(u+px*vec2(-1,0)))),r=luma(un(S(u+px*vec2(1,0)))),bl=luma(un(S(u+px*vec2(-1,-1)))),b=luma(un(S(u+px*vec2(0,-1)))),br=luma(un(S(u+px*vec2(1,-1))));
  float gx=-tl-2.*l-bl+tr+2.*r+br, gy=-tl-2.*t-tr+bl+2.*b+br; return sqrt(gx*gx+gy*gy); }
float sobk(vec2 u,float k){ vec2 px=k/R; float tl=luma(un(S(u+px*vec2(-1,1)))),t=luma(un(S(u+px*vec2(0,1)))),tr=luma(un(S(u+px*vec2(1,1)))),l=luma(un(S(u+px*vec2(-1,0)))),r=luma(un(S(u+px*vec2(1,0)))),bl=luma(un(S(u+px*vec2(-1,-1)))),b=luma(un(S(u+px*vec2(0,-1)))),br=luma(un(S(u+px*vec2(1,-1))));
  float gx=-tl-2.*l-bl+tr+2.*r+br, gy=-tl-2.*t-tr+bl+2.*b+br; return sqrt(gx*gx+gy*gy); }
float b2(vec2 a){ a=floor(a); return fract(dot(a,vec2(.5,a.y*.75))); }
float bayer4(vec2 a){ return b2(.5*a)*.25+b2(a); }
float heartF(vec2 q){ float a=q.x*q.x+q.y*q.y-1.; return a*a*a-q.x*q.x*q.y*q.y*q.y; }
void main(){
  AR=R.x/R.y; vec2 uv=v; vec4 c=S(v); vec3 col;
  if(K==1){ vec2 p=v-.5; p.x*=AR; float a=A.w; p=mat2(cos(a),-sin(a),sin(a),cos(a))*p; p/=max(A.x,.001); p.x/=AR; p+=.5; p-=vec2(A.y,-A.z); c = B.x>.5 ? S(MR(p)) : SB(p); }
  else if(K==2){ col=un(c); col+=A.x; col=(col-.5)*A.y+.5; float l=luma(col); col=mix(vec3(l),col,A.z); if(A.w!=0.) col=hueRot(clamp(col,0.,1.),A.w);
    col=mix(col,col*(C*1.4+.15),B.x); col=mix(col,1.-col,B.y);
    if(B.z>0.){ vec3 s=vec3(dot(col,vec3(.393,.769,.189)),dot(col,vec3(.349,.686,.168)),dot(col,vec3(.272,.534,.131))); col=mix(col,s,B.z); } c=pre(col,c.a); }
  else if(K==3){ col=un(c); col = B.x>.5 ? col+C*A.x : mix(col,C,clamp(A.x,0.,1.)); c=pre(col,c.a); }
  else if(K==4){ vec2 px=1./R; vec4 acc=vec4(0.);
    if(A.x<.5){} else if(length(A.yz)>0.){ vec2 d=normalize(A.yz); for(int i=0;i<17;i++){ float t=float(i)/16.-.5; acc+=S(v+d*t*A.x*2.*px); } c=acc/17.; }
    else { for(int i=0;i<32;i++){ float r=sqrt(float(i)+.5)/5.657*A.x; float a=float(i)*2.39996; acc+=S(v+vec2(cos(a),sin(a))*r*px); } c=acc/32.; } }
  else if(K==5){ vec2 d=A.x*vec2(cos(A.y),sin(A.y)); vec4 r=S(v+d),b=S(v-d); c=vec4(r.r,c.g,b.b,max(c.a,max(r.a,b.a))); }
  else if(K==6){ float amt=A.x; float row=floor(v.y*A.y); float h=hash(vec2(row,SD)); if(h<amt*.6) uv.x+=(hash(vec2(row,SD+1.))-.5)*.3*amt;
    vec2 o2=vec2(.03*amt*(hash(vec2(SD,2.))-.3),0.); c=vec4(S(uv+o2).r,S(uv).g,S(uv-o2).b,S(uv).a);
    float bl=hash(floor(v*vec2(10.,A.y*.6))+SD*.37); if(bl<amt*.12) c.rgb=c.a-c.rgb; }
  else if(K==7){ float amt=A.x; float ln=floor(v.y*R.y/2.); uv.x+=(hash(vec2(ln,floor(SD*30.)))-.5)*.004*amt;
    float band=smoothstep(.0,.04,abs(fract(v.y+SD*.13)-.5)-.03); uv.x+=(1.-band)*.02*amt;
    vec2 d=vec2(.004*amt,0.); col=vec3(un(S(uv+d)).r,un(S(uv)).g,un(S(uv-d)).b);
    col*=1.-.18*amt*(sin(v.y*R.y*1.6)*.5+.5); col+=(hash(v*R+SD)-.5)*.12*amt; col=mix(col,vec3(luma(col)),.25*amt); col=mix(col,col*vec3(1.05,.95,1.1),amt); c=pre(col,c.a); }
  else if(K==8){ col=un(c); float n=fbm(v*vec2(2.2,1.6)+vec2(A.y*1.3,A.y*.7)); float m=clamp(smoothstep(.5,.95,n+(v.x-.35)*.5)*A.x,0.,2.);
    vec3 burn=mix(vec3(1.,.3,.03),vec3(1.,.92,.65),clamp(m-.4,0.,1.)); col=col+burn*m; col=mix(col,vec3(1.,.97,.9),smoothstep(.9,1.4,m)); c=pre(col,max(c.a,clamp(m,0.,1.))); }
  else if(K==9){ if(v.y<A.x||v.y>1.-A.x) c=vec4(0.,0.,0.,1.); }
  else if(K==10){ float d=length((v-.5)*vec2(AR,1.)); col=un(c)*(1.-A.x*smoothstep(A.y,A.y+.55,d)); c=pre(col,c.a); }
  else if(K==11){ vec2 cs=vec2(A.x*AR,A.x); c=S((floor(v*cs)+.5)/cs); }
  else if(K==12){ int m=int(A.x); if(m==0) uv.x=1.-v.x; else if(m==1) uv.y=1.-v.y; else if(m==2) uv.x= v.x<.5?v.x:1.-v.x; else uv=1.-abs(1.-2.*v); c=S(uv); }
  else if(K==13){ vec2 p=v-.5; p.x*=AR; float r=length(p); float a=atan(p.y,p.x)+A.y; float sg=6.2831853/max(A.x,2.); a=mod(a,sg); a=abs(a-sg*.5); p=r*vec2(cos(a),sin(a)); p.x/=AR; c=S(MR(p+.5)); }
  else if(K==14){ if(A.w<.5) uv.x+=sin(v.y*A.y+TM*A.z)*A.x; else { vec2 p=v-.5; p.x*=AR; float d=length(p); uv+=normalize(p+1e-5)*sin(d*A.y*6.-TM*A.z)*A.x; } c=S(MR(uv)); }
  else if(K==15){ col=un(c)+(hash(v*R+SD)-.5)*A.x*2.; c=pre(col,c.a); }
  else if(K==16){ vec2 p=v-.5; p.x*=AR; float r=length(p)/A.y; if(r<1.){ p*=1.-A.x*.7*(1.-r)*(1.-r); } p.x/=AR; c=S(MR(p+.5)); }
  else if(K==17){ vec2 p=v-.5; p.x*=AR; float r=length(p); if(r<A.y){ float t=(A.y-r)/A.y; float a=t*t*A.x; p=mat2(cos(a),-sin(a),sin(a),cos(a))*p; } p.x/=AR; c=S(MR(p+.5)); }
  else if(K==18){ col=un(c); col=mix(col,mix(C,C2,smoothstep(.05,.95,luma(col))),A.x); c=pre(col,c.a); }
  else if(K==19){ float e=sob(v); col=un(c); int m=int(A.y);
    if(m==0) col=mix(col,vec3(1.-clamp(e*1.6,0.,1.)),A.x); else if(m==1) col=mix(col,clamp(e*2.5,0.,1.)*normalize(col+.15)*1.7,A.x); else col=col*(1.-smoothstep(.25,.6,e)*A.x); c=pre(col,c.a); }
  else if(K==20){ col=floor(un(c)*A.x+.5)/A.x; c=pre(col,c.a); }
  else if(K==21){ c*=clamp(A.x,0.,1.); }
  else if(K==22){ float s=A.z,d; int m=int(A.y); if(m==0) d=v.x; else if(m==1) d=1.-v.x; else if(m==2) d=1.-v.y; else if(m==3) d=v.y; else if(m==4) d=length((v-.5)*vec2(AR,1.))/(.5*sqrt(AR*AR+1.));
    else if(m==5) d=(abs(v.x-.5)*AR+abs(v.y-.5))/(.5*AR+.5); else if(m==6) d=fract(v.y*8.); else if(m==7) d=fract(atan(v.x-.5,v.y-.5)/6.2831853+1.);
    else if(m==8){ vec2 p=(v-.5)*vec2(AR,1.); float an=atan(p.y,p.x), sn=sin(an); float r=2.-2.*sn+sn*sqrt(abs(cos(an)))/(sn+1.4); d=min(length(p)/(max(r,.35)*.4),1.); }
    else if(m==9) d=abs(v.y-.5)*2.; else d=abs(v.x-.5)*2.;
    float pr=A.x*(1.+s); c*=1.-smoothstep(pr-s,pr,d); }
  else if(K==23){ vec2 p=v*2.-1.; p*=1.+A.y*dot(p.yx,p.yx)*.25; uv=p*.5+.5; if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.){ c=vec4(0.,0.,0.,1.); } else { col=un(S(uv));
      float sl=sin(uv.y*R.y*1.2)*.5+.5; col*=mix(1.,.72+.28*sl,A.x); float msk=mod(floor(v.x*R.x),3.); col*=mix(vec3(1.),vec3(msk==0.?1.15:.9,msk==1.?1.15:.9,msk==2.?1.15:.9),A.x*.6);
      col*=1.-A.x*.5*smoothstep(.6,1.4,length(p)); c=pre(col*1.08,S(uv).a); } }
  else if(K==24){ col=un(c); vec3 h=hsv(col), t=hsv(C); float dh=abs(h.x-t.x); dh=min(dh,1.-dh); float keep=(1.-smoothstep(A.x,A.x+.07,dh))*smoothstep(.15,.35,h.y);
    col=mix(vec3(luma(col)),col,max(keep,1.-A.y)); c=pre(col,c.a); }
  else if(K==25){ vec4 acc=vec4(0.); for(int i=0;i<20;i++){ float t=float(i)/19.; acc+=S(.5+(v-.5)*(1.-A.x*t)); } c=acc/20.; }
  else if(K==26){ c=S(fract(v*A.x)); }
  else if(K==27){ col=un(c); vec2 ps=vec2(.5+.65*sin(A.y*2.1),.5+.55*cos(A.y*1.7)); float g=exp(-length((v-ps)*vec2(AR,1.))*2.2)*A.x; vec3 lc=mix(C,C.bgr*.6+vec3(.4,.1,.3),.5+.5*sin(A.y*3.));
    col=1.-(1.-col)*(1.-clamp(lc*g,0.,1.)); c=pre(col,max(c.a,clamp(g,0.,1.))); }
  else if(K==28){ vec2 px=1./R; vec3 a=(un(S(v+vec2(px.x,0)))+un(S(v-vec2(px.x,0)))+un(S(v+vec2(0,px.y)))+un(S(v-vec2(0,px.y))))*.25; col=un(c); col=col+(col-a)*A.x*2.; c=pre(col,c.a); }
  else if(K==29){ vec2 px=1./R; vec3 acc=vec3(0.); for(int i=0;i<24;i++){ float r=sqrt(float(i)+.5)/4.9*A.y; float a=float(i)*2.39996; acc+=un(S(v+vec2(cos(a),sin(a))*r*px)); } acc/=24.;
    vec3 br=max(acc-.45,0.)*1.8; col=un(c); col=1.-(1.-col)*(1.-clamp(br*A.x,0.,1.)); col=mix(col,max(col,acc),.25*clamp(A.x,0.,1.)); c=pre(col,c.a); }
  else if(K==30){ col=un(c); float l=luma(col); vec3 m;
    if(A.y<.5){ m = l<.25 ? mix(vec3(0.,0.,.3),vec3(.5,0.,.7),l*4.) : l<.5 ? mix(vec3(.5,0.,.7),vec3(1.,.1,.1),(l-.25)*4.) : l<.75 ? mix(vec3(1.,.1,.1),vec3(1.,.85,0.),(l-.5)*4.) : mix(vec3(1.,.85,0.),vec3(1.),(l-.75)*4.); }
    else m=vec3(.1,1.,.25)*pow(l*1.5,.9);
    col=mix(col,m,A.x); c=pre(col,c.a); }
  else if(K==31){ float n=hash(floor(v*R/2.)+fract(SD*.731)*91.); float band=step(.97,fract(v.y*3.+SD*.7)); col=mix(un(c),vec3(n)+band*.3,clamp(A.x,0.,1.)); c=pre(col,max(c.a,A.x)); }
  else if(K==32){ col=un(c); float tot=0.;
    for(int i=0;i<2;i++){ float s=SD+float(i)*7.31; float y0=mix(.0,.45,hash(vec2(s,1.)));
      float x=A.y+(hash(vec2(s,2.))-.5)*.5+(noise(vec2(v.y*5.,s))-.5)*.3+(noise(vec2(v.y*17.,s+4.))-.5)*.09+(noise(vec2(v.y*45.,s+9.))-.5)*.03;
      float br=x+(noise(vec2(v.y*9.,s+2.))-.5)*.25*(1.-v.y)*step(.5-.2*hash(vec2(s,5.)),1.-v.y);
      float d=abs(v.x-x)*AR, d2=abs(v.x-br)*AR; float on=step(y0,v.y), on2=step(y0+.15,v.y)*step(v.y,.75);
      tot+=on*(.003/(d+.003)*.5+smoothstep(.0045,.0,d))*(i==0?1.:.7)+on2*(.0015/(d2+.002)*.35+smoothstep(.0025,.0,d2)*.6); }
    col+=C*tot*A.x+C*.16*A.x; c=pre(col,max(c.a,clamp(tot*A.x,0.,1.))); }
  else if(K==33){ col=un(c); int md=int(A.y); float tt=B.w; vec3 add=vec3(0.); vec4 ov=vec4(0.);
    if(md==7){ float fr=floor(tt*14.); for(int j=0;j<2;j++){ float hx=hash(vec2(fr,float(j)+2.)); if(hx<.55){ float xs=hash(vec2(fr,float(j)+9.)); float dd=abs(v.x-xs)*R.x; ov=vec4(vec3(.92,.88,.75),max(ov.a,smoothstep(1.6,0.,dd)*.7)); } } }
    for(int L=0;L<3;L++){ float fl=float(L); float n=A.z*(1.+fl*.7); vec2 p=vec2(v.x*AR,v.y)*n;
      float sp = md==4 ? 2.2 : md==3 ? .22 : md==6 ? .32 : md==5 ? -.04 : md==7 ? 0. : -.12;
      p.y+=tt*sp*n*(1.+fl*.3); if(md==4) p.x+=p.y*.12; if(md==3) p.x+=sin(tt*.8+p.y*.7+fl)*.3; if(md==2) p+=vec2(sin(tt*.5+fl),cos(tt*.4+fl*2.))*.6;
      vec2 id=floor(p), f=fract(p)-.5; float h=hash(id+fl*17.31+(md==7?floor(tt*14.)*3.7:0.));
      float dens = md==4 ? .6 : md==7 ? .1 : md==5 ? .35 : md==2 ? .3 : md==1 ? .35 : .42; if(h>dens) continue; h/=dens;
      vec2 jt=vec2(hash(id+3.1+fl),hash(id+7.7+fl))-.5; f-=jt*.45; float tw=.5+.5*sin(tt*(3.+h*5.)+h*40.);
      if(md==0){ float sz=.6+.8*h; vec2 g=f/sz; float st=exp(-abs(g.x)*70.)*exp(-abs(g.y)*7.)+exp(-abs(g.y)*70.)*exp(-abs(g.x)*7.)+exp(-length(g)*22.); add+=vec3(1.,.95,.8)*st*tw*1.3; }
      else if(md==1){ vec2 q=f/(.16+.08*h); q.x+=sin(tt*2.+h*9.)*.15; float hv=heartF(q); float a=smoothstep(.04,-.04,hv)*.92; vec3 pc=mix(vec3(1.,.2,.45),vec3(1.,.55,.75),h); ov.rgb=mix(ov.rgb,pc*(.85+.3*smoothstep(.3,-.5,q.y-q.x*.3)),a); ov.a=max(ov.a,a); }
      else if(md==2){ float fp=.25+.75*abs(sin(tt*9.+h*30.)); vec2 q=f/(.18+.06*h); q.x/=fp; float w1=smoothstep(.5,.42,length((vec2(abs(q.x),q.y)-vec2(.5,.3))*vec2(1.,1.2))); float w2=smoothstep(.36,.3,length(vec2(abs(q.x),q.y)-vec2(.38,-.32)));
        float bd=smoothstep(.09,.06,abs(q.x*fp))*smoothstep(.55,.5,abs(q.y)); float a=max(max(w1,w2),bd); vec3 pc=mix(rgb(vec3(fract(h*3.7),.75,1.)),vec3(.08),bd); pc*=.75+.35*smoothstep(.0,.6,length(q)); ov.rgb=mix(ov.rgb,pc,a); ov.a=max(ov.a,a*.95); }
      else if(md==3){ float a=smoothstep(.12*(.5+h),.02,length(f))*.95; ov.rgb=mix(ov.rgb,vec3(1.),a); ov.a=max(ov.a,a); }
      else if(md==4){ float a=smoothstep(.018,.0,abs(f.x))*smoothstep(.45,.0,abs(f.y))*.55; add+=vec3(.75,.85,1.)*a; }
      else if(md==5){ float d=length(f), r=.28+.15*h; float a=smoothstep(r,r-.03,d)*(.3+.7*smoothstep(r-.12,r,d)); add+=rgb(vec3(.05+h*.13,.55,1.))*a*(.45+.25*tw); }
      else if(md==6){ float an=tt*3.+h*20.; vec2 q=mat2(cos(an),-sin(an),sin(an),cos(an))*f; float a=smoothstep(.13,.11,abs(q.x))*smoothstep(.06,.04,abs(q.y*(.4+.6*abs(sin(tt*4.+h*7.))))); ov.rgb=mix(ov.rgb,rgb(vec3(fract(h*7.13),.8,1.)),a); ov.a=max(ov.a,a); }
      else { float a=smoothstep(.07,.0,length(f))*.8; ov.rgb=mix(ov.rgb,vec3(.05,.04,.03),a); ov.a=max(ov.a,a); }
    }
    col+=add*A.x; col=mix(col,ov.rgb,clamp(ov.a*A.x,0.,1.)); c=pre(col,max(c.a,clamp((ov.a+luma(add))*A.x,0.,1.))); }
  else if(K==34){ col=un(c); vec2 Lp=vec2(A.y,A.z); vec2 p=(v-Lp)*vec2(AR,1.); float d=length(p);
    float g=.05/(d+.05)*.55+exp(-d*8.)*.8; float stk=exp(-abs(p.y)*90.)*exp(-abs(p.x)*1.4)*.9; vec3 f=C*(g+stk); vec2 ax=vec2(.5)-Lp;
    for(int i=1;i<5;i++){ float k=float(i)*.48; vec2 gp=(v-(Lp+ax*k*1.15))*vec2(AR,1.); float gd=length(gp), r=.03+.028*float(i); f+=mix(vec3(.4,.75,1.),vec3(1.,.5,.85),float(i)/4.)*smoothstep(r,r*.55,gd)*.2; }
    f+=vec3(.6,.8,1.)*smoothstep(.02,.0,abs(d-.33))*.12; col=1.-(1.-col)*(1.-clamp(f*A.x,0.,1.)); c=pre(col,max(c.a,clamp(luma(f)*A.x,0.,1.))); }
  else if(K==35){ float cs=max(A.y,2.); vec2 px=v*R; mat2 rt=mat2(.7071,-.7071,.7071,.7071); vec2 q=rt*px; vec2 cell=(floor(q/cs)+.5)*cs; vec2 cc=transpose(rt)*cell; vec3 sc=un(S(cc/R)); float l=luma(sc); float d=length(q-cell)/cs; vec3 h;
    if(A.z<.5){ float r=sqrt(1.-l)*.75; h=vec3(1.-smoothstep(r,r-.1,d)); } else { float r=sqrt(l)*.72; h=mix(vec3(.98,.95,.85)*.15+sc*.1,clamp(sc*1.3,0.,1.),smoothstep(r,r-.1,d)); }
    col=mix(un(c),h,A.x); c=pre(col,c.a); }
  else if(K==36){ vec2 d=v-.5; vec4 r=S(.5+d*(1.+A.x)), b=S(.5+d*(1.-A.x)); c=vec4(r.r,c.g,b.b,max(c.a,max(r.a,b.a))); }
  else if(K==37){ float k=max(A.z,1.); int m=int(A.y); float e=smoothstep(.12,.55,sobk(v,k)); float gl=0.; vec2 px=k*2.5/R;
    for(int i=0;i<8;i++){ float a=float(i)*.785398; gl+=smoothstep(.12,.55,sobk(v+vec2(cos(a),sin(a))*px,k)); } gl/=8.; col=un(c);
    if(m==0) col+=C*(e*1.4+gl*1.3)*A.x;
    else if(m==1){ vec3 rc=rgb(vec3(fract(atan(v.y-.5,v.x-.5)/6.2831853+B.w*.35+v.y*.3),.85,1.)); col+=rc*(e*1.5+gl*1.3)*A.x; }
    else if(m==2){ vec2 o2=vec2(k*3.,k*1.5)/R; float er=smoothstep(.12,.55,sobk(v+o2,k)), eb=smoothstep(.12,.55,sobk(v-o2,k)); col+=(vec3(1.,.1,.25)*er+vec3(.1,.9,1.)*eb+vec3(1.)*e*.6)*A.x*1.3; }
    else col=col*(1.-.82*clamp(A.x,0.,1.))+C*(e*1.8+gl*1.5)*A.x;
    c=pre(col,c.a); }
  else if(K==38){ float tt=B.w, roll=fract(A.y); uv=v; uv.y=fract(v.y+roll); uv.x+=(noise(vec2(v.y*40.,tt*20.))-.5)*.012*A.x+sin(v.y*8.+tt*30.)*.003*A.x;
    col=un(S(uv)); col=mix(col,vec3(luma(col))*vec3(1.,1.02,.94),.6*A.x); col*=1.-.25*A.x*(sin(v.y*R.y*1.5)*.5+.5);
    float band=1.-smoothstep(.0,.03,abs(v.y-(1.-roll))); col*=1.-band*.9*A.x; col+=(hash(v*R+tt)-.5)*.16*A.x; col*=1.-A.x*.55*smoothstep(.35,.85,length(v-.5)); col*=1.-.1*A.x*hash(vec2(floor(tt*24.),3.));
    c=pre(col,S(uv).a); }
  else if(K==39){ float n=max(A.y,2.); float row=floor(v.y*n); float h=hash(vec2(row,SD)); uv.x+=(h-.5)*A.x*.3*(mod(row,2.)<1.?1.:-1.); vec2 d=vec2(A.x*.012,0.); c=vec4(S(MR(uv+d)).r,S(MR(uv)).g,S(MR(uv-d)).b,S(MR(uv)).a); }
  else if(K==40){ vec2 p=(v-.5)*vec2(AR,1.); float r=A.y, d=length(p); if(d<r){ uv=p/(1.+A.x)/vec2(AR,1.)+.5; vec4 s2=S(uv); col=un(s2)+smoothstep(r*.95,r,d)*.6; c=pre(col,max(s2.a,c.a)); } else { col=un(c)*(1.-.35*clamp(A.x,0.,1.)); c=pre(col,c.a); } }
  else if(K==41){ vec2 Lp=vec2(A.y,A.z); vec3 acc=vec3(0.); float w=1.; for(int i=0;i<28;i++){ float t=float(i)/28.; vec3 s2=un(S(mix(v,Lp,t*.65))); acc+=max(s2-.5,0.)*w; w*=.96; } acc/=28.; col=un(c)+acc*A.x*C*4.; c=pre(col,c.a); }
  else if(K==42){ float ps=max(A.z,1.); vec2 cp=floor(v*R/ps); vec3 s2=un(S((cp+.5)*ps/R)); float th=bayer4(cp)-.5; int m=int(A.y);
    if(m==0){ col=vec3(step(.5,luma(s2)+th*.55)); } else if(m==1){ float l=clamp(luma(s2)*1.1+th*.3,0.,.999); float q=floor(l*4.); col= q<1.?vec3(.06,.22,.06): q<2.?vec3(.19,.38,.19): q<3.?vec3(.55,.67,.06):vec3(.61,.74,.06); } else { col=floor(s2*3.+th*.9+.5)/3.; }
    col=mix(un(c),col,A.x); c=pre(col,c.a); }
  else if(K==43){ vec4 acc=c; float ws=1.; for(int i=1;i<5;i++){ float t=float(i); float w=pow(.62,t); vec2 q = A.y<.5 ? .5+(v-.5)/(1.+A.x*t*.12) : v-vec2(A.x*t*.035,0.); acc+=S(MR(q))*w; ws+=w; } c=acc/ws; c.rgb*=1.12; }
  else if(K==44){ float sz=max(A.x,4.); vec2 p=v*R/sz; vec2 rr=vec2(1.,1.732), hh=rr*.5; vec2 a=mod(p,rr)-hh, b=mod(p-hh,rr)-hh; vec2 g = dot(a,a)<dot(b,b)?a:b; c=S((p-g)*sz/R); }
  else if(K==45){ int m=int(A.y); col=un(c); float a=c.a; vec2 px=v*R; vec3 fc=col; float fa=a;
    if(m==0){ float bw=R.x*.07; if(px.x<bw||px.x>R.x-bw){ fc=vec3(.05); fa=1.; float lx=px.x<bw?px.x:px.x-(R.x-bw); vec2 hp=vec2(lx-bw*.5,mod(px.y,bw*.9)-bw*.45); if(abs(hp.x)<bw*.22&&abs(hp.y)<bw*.24) fc=vec3(.92); } else fc=col*vec3(1.05,1.,.9); }
    else if(m==1){ float b=R.y*.05; if(px.x<b||px.x>R.x-b||px.y>R.y-b||px.y<b*3.2){ fc=vec3(.97,.96,.93); fa=1.; } }
    else { float r=R.y*.08, b=R.y*.025; vec2 q=abs(px-R*.5)-(R*.5-r-b); float d=length(max(q,0.))-r; if(d>0.){ fc=C; fa=1.; } }
    col=mix(col,fc,A.x); c=pre(col,mix(a,fa,A.x)); }
  else if(K==46){ int m=int(A.y);
    if(m==0){ float fx=fract(v.x*3.); c=S(vec2(fx/3.+1./3.,v.y)); if(fx<.004||fx>.996) c=vec4(0.,0.,0.,1.); }
    else if(m==1){ float fy=fract(v.y*3.); c=S(vec2(v.x,fy/3.+1./3.)); if(fy<.006||fy>.994) c=vec4(0.,0.,0.,1.); }
    else { vec2 id=floor(v*2.); col=un(S(fract(v*2.))); float l=luma(col), k=id.x+(1.-id.y)*2.;
      vec3 a1= k<1.?vec3(1.,.25,.55):k<2.?vec3(.15,.85,1.):k<3.?vec3(1.,.85,.1):vec3(.55,1.,.3); vec3 a2= k<1.?vec3(.1,.1,.55):k<2.?vec3(.6,0.,.4):k<3.?vec3(.1,.3,.8):vec3(.8,.1,.2);
      col=mix(a2,a1,smoothstep(.3,.6,l)); c=vec4(col,1.); } }
  else if(K==47){ col=un(c); vec3 rb=rgb(vec3(fract(v.x*.6+v.y*.4-B.w*.5),.75,1.)); col=mix(col,col*.45+rb*luma(col)*1.15,A.x*.75); col=1.-(1.-col)*(1.-rb*.15*A.x); c=pre(col,c.a); }
  else if(K==48){ float f=1.6, ya=A.x, pa=A.y, cy=cos(ya), sy=sin(ya), cp=cos(pa), spp=sin(pa);
    mat3 M=mat3(cy,0.,-sy, 0.,1.,0., sy,0.,cy)*mat3(1.,0.,0., 0.,cp,spp, 0.,-spp,cp);
    vec3 n=M*vec3(0.,0.,1.), ux=M*vec3(1.,0.,0.), uy=M*vec3(0.,1.,0.), P0=vec3(0.,0.,f);
    vec3 d=vec3((v-.5)*vec2(AR,1.)/max(A.z,.01),f); float dn=dot(d,n);
    if(dn<=.001) c=vec4(0.); else { vec3 hp=d*(dot(P0,n)/dn)-P0; uv=vec2(dot(hp,ux),dot(hp,uy))/vec2(AR,1.)+.5; c = B.x>.5 ? S(MR(uv)) : SB(uv); } }
  else if(K==49){ float tt=B.w; vec2 q=v*A.y; uv=v+(vec2(fbm(q+vec2(0.,tt*A.z)),fbm(q+vec2(5.2,-tt*A.z)))-.5)*A.x; c=S(MR(uv)); }
  else if(K==50){ vec2 p=(v-.5)*vec2(AR,1.); vec4 acc=vec4(0.); for(int i=0;i<20;i++){ float a=(float(i)/19.-.5)*A.x; acc+=S(MR(mat2(cos(a),-sin(a),sin(a),cos(a))*p/vec2(AR,1.)+.5)); } c=acc/20.; }
  else if(K==51){ col=un(c); vec2 px=.7/R; vec3 acc=vec3(0.); for(int i=1;i<12;i++){ float t=float(i)*A.y/11., w=1.-float(i)/12.;
      acc+=(max(un(S(v+vec2(t,t)*px))-.68,0.)+max(un(S(v+vec2(-t,t)*px))-.68,0.)+max(un(S(v+vec2(t,-t)*px))-.68,0.)+max(un(S(v-vec2(t,t)*px))-.68,0.))*w; }
    col+=acc*A.x*.7; c=pre(col,c.a); }
  else if(K==52){ col=un(c); float x=(v.x+(1.-v.y)*.35)-A.y; float b=exp(-x*x*90.)*A.x; col+=vec3(1.,.97,.9)*b*.85; c=pre(col,c.a); }
  o=c;
}`;

const KINDS = ['FIT'];
export class Renderer {
  constructor(canvas) {
    this.c = canvas;
    const gl = canvas.getContext('webgl2', { alpha: false, premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl; this.tex = new Map(); this.w = 0; this.h = 0;
    this.fit = this.prog(FIT); this.fx = this.prog(FX);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    for (const p of [this.fit, this.fx]) { const loc = gl.getAttribLocation(p.p, 'p'); if (loc >= 0) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0) } }
    this.fb = [this.mkFB(), this.mkFB()];
  }
  prog(fs) {
    const gl = this.gl, sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name) }
    return { p, u };
  }
  mkTex() { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t }
  mkFB() { const gl = this.gl; const t = this.mkTex(), f = gl.createFramebuffer(); return { t, f, w: 0, h: 0 } }
  size(w, h) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h)); if (w === this.w && h === this.h) return;
    this.w = w; this.h = h; if (this.c.width !== w) this.c.width = w; if (this.c.height !== h) this.c.height = h;
    const gl = this.gl;
    for (const b of this.fb) { gl.bindTexture(gl.TEXTURE_2D, b.t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.bindFramebuffer(gl.FRAMEBUFFER, b.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, b.t, 0); b.w = w; b.h = h }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  // upload a picture source under a key; ver lets still pictures upload once
  upload(key, src, ver) {
    const gl = this.gl; let r = this.tex.get(key); if (!r) { r = { t: this.mkTex(), ver: null }; this.tex.set(key, r) }
    if (src && (ver == null || r.ver !== ver)) {
      gl.bindTexture(gl.TEXTURE_2D, r.t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); r.ver = ver; r.ok = true } catch (e) { if (!r.ok) return null }
    }
    return r.ok ? r : null;
  }
  has(key) { const r = this.tex.get(key); return !!(r && r.ok) }
  drop(key) { const r = this.tex.get(key); if (r) { this.gl.deleteTexture(r.t); this.tex.delete(key) } }
  dropExcept(keep) { for (const k of [...this.tex.keys()]) if (!keep.has(k)) this.drop(k) }
  // layers: [{key, src, ver, sw, sh, rot, fit, xf:{x,y,s,r,op}, passes}], t = time (s)
  render(layers, t = 0, bg = [0, 0, 0]) {
    const gl = this.gl, W = this.w, H = this.h; gl.bindVertexArray(this.vao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.disable(gl.BLEND); gl.clearColor(bg[0], bg[1], bg[2], 1); gl.clear(gl.COLOR_BUFFER_BIT);
    for (const L of layers) {
      const tr = this.upload(L.key, L.src, L.ver); if (!tr) continue;
      let a = this.fb[0], b = this.fb[1];
      // fit into the frame
      gl.bindFramebuffer(gl.FRAMEBUFFER, a.f); gl.viewport(0, 0, W, H); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      const F = this.fit; gl.useProgram(F.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tr.t); gl.uniform1i(F.u.T, 0);
      const rot = ((Math.round((L.rot || 0) / 90) % 4) + 4) % 4, sw = rot % 2 ? L.sh : L.sw, sh = rot % 2 ? L.sw : L.sh, x = L.xf || {};
      gl.uniform2f(F.u.R, W, H); gl.uniform2f(F.u.SZ, sw || W, sh || H); gl.uniform4f(F.u.XF, x.x || 0, x.y || 0, x.s == null ? 1 : x.s, (x.r || 0) * Math.PI / 180);
      const cl = x.cell || [0, 0, 0, 0]; gl.uniform4f(F.u.CL, cl[0], cl[1], cl[2], cl[3]); gl.uniform1f(F.u.OP, x.op == null ? 1 : x.op); gl.uniform1i(F.u.ROT, rot); gl.uniform1i(F.u.FT, L.fit === 'cover' ? 1 : L.fit === 'fill' ? 2 : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // effect passes
      const X = this.fx; gl.useProgram(X.p); gl.uniform1i(X.u.T, 0); gl.uniform2f(X.u.R, W, H); gl.uniform1f(X.u.TM, t);
      for (const ps of L.passes || []) {
        if (!ps || ps.k == null) continue;
        gl.bindFramebuffer(gl.FRAMEBUFFER, b.f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindTexture(gl.TEXTURE_2D, a.t);
        this.setFx(ps); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); [a, b] = [b, a];
      }
      // blend onto the frame
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindTexture(gl.TEXTURE_2D, a.t); this.setFx({ k: 0 }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.disable(gl.BLEND);
    }
  }
  setFx(ps) {
    const gl = this.gl, u = this.fx.u, a = ps.a || [0, 0, 0, 0], b = ps.b || [0, 0, 0, 0], c = ps.c || [1, 1, 1], c2 = ps.c2 || [1, 1, 1];
    gl.uniform1i(u.K, ps.k); gl.uniform4f(u.A, a[0] || 0, a[1] || 0, a[2] || 0, a[3] || 0); gl.uniform4f(u.B, b[0] || 0, b[1] || 0, b[2] || 0, b[3] || 0);
    gl.uniform3f(u.C, c[0], c[1], c[2]); gl.uniform3f(u.C2, c2[0], c2[1], c2[2]); gl.uniform1f(u.SD, ps.seed || 0);
  }
}
