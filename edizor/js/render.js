/* Edizor WebGL2 compositor. Each layer (a video frame, picture or text) is fitted into the output,
   run through its effect passes (one "uber" shader, kind K), then blended onto the frame.
   The same class draws the preview and every exported frame, so what you see is what you export. */
const VS = `#version 300 es
in vec2 p; out vec2 v; void main(){ v=p*.5+.5; gl_Position=vec4(p,0.,1.); }`;

const FIT = `#version 300 es
precision highp float; in vec2 v; out vec4 o;
uniform sampler2D T; uniform vec2 R, SZ; uniform vec4 XF; uniform float OP; uniform int ROT, FT;
void main(){
  vec2 P=v*R; vec2 rs;
  if(FT==2) rs=R*XF.z; else { float k = FT==0 ? min(R.x/SZ.x,R.y/SZ.y) : max(R.x/SZ.x,R.y/SZ.y); rs=SZ*k*XF.z; }
  vec2 c=R*.5+vec2(XF.x,-XF.y)*R; vec2 q=P-c; float a=XF.w; q=mat2(cos(a),-sin(a),sin(a),cos(a))*q;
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
  else if(K==22){ float s=A.z,d; int m=int(A.y); if(m==0) d=v.x; else if(m==1) d=1.-v.x; else if(m==2) d=1.-v.y; else if(m==3) d=v.y; else d=length((v-.5)*vec2(AR,1.))/(.5*sqrt(AR*AR+1.));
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
      gl.uniform1f(F.u.OP, x.op == null ? 1 : x.op); gl.uniform1i(F.u.ROT, rot); gl.uniform1i(F.u.FT, L.fit === 'cover' ? 1 : L.fit === 'fill' ? 2 : 0);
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
