/* Yathin AI site engine v3: the AI art-directs and writes a site plan (JSON); this file turns it into a designed, accessible one-page website.
   Older plans (v2: palette/style/sections labels) still render. No external images: art is emoji, CSS and inline shapes. */
(function(){
/* palettes: bg, surface, ink, muted, accent, accent2, native dark? */
const PAL={
 crumb:["#fbf6ef","#fffdf9","#2b1d14","#6b5546","#b5502a","#e2a93b"],
 citrus:["#fffbeb","#ffffff","#1f1a10","#665c45","#d9480f","#1f8a7d"],
 harbor:["#f4f7fb","#ffffff","#0f1d33","#4f5f77","#1f5fd1","#f2a541"],
 lab:["#f5f8f7","#ffffff","#102027","#52646b","#0f7b6c","#f4a259"],
 studio:["#f6f5f1","#ffffff","#151515","#5f5f5f","#e4572e","#2f2f2f"],
 forest:["#f1f5ef","#ffffff","#17261b","#4c6052","#2d6a4f","#d4a017"],
 berry:["#fdf4f7","#ffffff","#2a1320","#70566a","#c2185b","#6a4bc4"],
 candy:["#fff5fb","#ffffff","#2a1638","#6c5a7d","#c92a6d","#6741d9"],
 ocean:["#f0f7fa","#ffffff","#0d2633","#4b6876","#0369a1","#0d9488"],
 gold:["#faf7f0","#fffdf8","#1c1917","#69605a","#9a5b0b","#1c1917"],
 arcade:["#0d0b16","#181529","#f2effc","#a9a3c7","#7cf27a","#b18cff",1],
 midnight:["#0b1020","#141b2f","#e8edf8","#9aa5bf","#7c96ff","#2dd4bf",1],
 space:["#070a18","#11152a","#eef1ff","#a3aac8","#ffb703","#8ecae6",1]};
const OLDPAL={sunset:"citrus",mono:"studio"};
/* type pairings: [google css2 family query, heading font, body font, heading weight] */
const TYPE={
 editorial:["Fraunces:opsz,wght@9..144,600;9..144,800&family=Inter:wght@400;500;700","Fraunces","Inter",700],
 classic:["Playfair+Display:wght@600;800&family=Source+Sans+3:wght@400;600;700","Playfair Display","Source Sans 3",700],
 warm:["DM+Serif+Display&family=DM+Sans:wght@400;500;700","DM Serif Display","DM Sans",400],
 modern:["Space+Grotesk:wght@500;700&family=Inter:wght@400;500;700","Space Grotesk","Inter",700],
 bold:["Bricolage+Grotesque:opsz,wght@12..96,600;12..96,800&family=Inter:wght@400;500;700","Bricolage Grotesque","Inter",800],
 clean:["Manrope:wght@400;600;800","Manrope","Manrope",800],
 friendly:["Fredoka:wght@500;600;700&family=Nunito:wght@400;600;800","Fredoka","Nunito",600],
 arcade:["Chakra+Petch:wght@600;700&family=Inter:wght@400;500;700","Chakra Petch","Inter",700]};
const OLDTYPE={elegant:"classic",playful:"friendly",tech:"modern"};
/* art direction per kind of site: [palettes, type pairings, hero layout, hero art, corners] */
const KIND={food:[["crumb","gold","berry","citrus"],["warm","classic","editorial"],"split","emoji","soft"],
 shop:[["crumb","harbor","forest","berry","gold","studio"],["bold","warm","clean","classic"],"split","emoji","soft"],
 school:[["lab","harbor","ocean","citrus"],["modern","clean","friendly"],"center","emoji","soft"],
 club:[["citrus","candy","ocean","forest"],["friendly","bold"],"center","emoji","round"],
 game:[["arcade","space","midnight"],["arcade","bold","modern"],"split","emoji","sharp"],
 portfolio:[["studio","gold","harbor","forest"],["editorial","classic","clean"],"editorial","emoji","sharp"],
 app:[["midnight","harbor","ocean","space"],["bold","clean","modern"],"split","device","round"],
 event:[["berry","citrus","forest","ocean","candy"],["bold","editorial","warm"],"center","emoji","soft"]};
const KW=[["portfolio",/\b(portfolio|designer|photographer|illustrator|artist|freelancer?|resume|cv|case stud)/i],["game",/\b(game|gaming|minecraft|roblox|fortnite|pok[eé]mon|esports|fan ?page|fan site|redstone|nintendo|xbox)\b/i],
 ["school",/\b(science fair|experiment|hypothesis|school project|class project|research project|homework|\d+(st|nd|rd|th) grade)\b/i],["food",/\b(bakery|cafe|coffee|restaurant|pizza|food|bake|kitchen|cakes?|tacos?|bbq|diner)\b/i],
 ["app",/\b(apps?|software|startup|saas|platform|download|ios|android)\b/i],["event",/\b(wedding|party|event|festival|conference|fundraiser|charity|nonprofit)\b/i],
 ["club",/\b(club|team|scouts|league|class|school|camp|kids)\b/i],["shop",/\b(shop|store|boutique|salon|studio|gym|clinic|business|company|agency)\b/i]];
const hash=s=>[...String(s||"")].reduce((h,c)=>(h*31+c.charCodeAt(0))>>>0,7);
function kindOf(S){const k=pick(S.kind,Object.keys(KIND));if(k)return k;const t=[S.concept,S.name,S.tagline,S.hero&&S.hero.title,S.hero&&S.hero.subtitle].join(" ");const m=KW.find(x=>x[1].test(t));return m?m[0]:""}
const RAD={sharp:[6,4,999],soft:[16,12,999],round:[26,18,999]};
const NAMES={features:"Features",steps:"How it works",about:"About",chart:"Results",gallery:"Gallery",pricing:"Pricing",testimonials:"Reviews",faq:"FAQ",contact:"Contact"};
const ALIAS={menu:"pricing",prices:"pricing",plans:"pricing",reviews:"testimonials",quotes:"testimonials",howitworks:"steps",process:"steps",method:"steps",results:"chart",data:"chart",work:"gallery",projects:"gallery",portfolio:"gallery",story:"about",team:"about",questions:"faq",join:"contact"};
const e=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const A=x=>Array.isArray(x)?x:[];
const SEG=typeof Intl!=="undefined"&&Intl.Segmenter?new Intl.Segmenter():null;
const em=(s,d)=>{s=String(s==null?"":s).trim();if(!s)return d||"";const g=SEG?[...SEG.segment(s)][0].segment:Array.from(s).slice(0,2).join("");return /[A-Za-z0-9<>]/.test(g)?(d||""):g};
const T=(s,n)=>{s=String(s==null?"":s).replace(/\s+/g," ").trim();return s.length>n?s.slice(0,n-1).replace(/\s+\S*$/,"")+"…":s};
const BAD=/lorem ipsum|your text here|placeholder|short brand name|catchy one-line|big bold headline/i;
const ok=s=>s&&!BAD.test(String(s));
/* colour helpers: contrast checks so text stays readable whatever the plan asks for */
const rgb=h=>{h=String(h).replace("#","");if(h.length===3)h=h.split("").map(c=>c+c).join("");const n=parseInt(h,16);return[n>>16&255,n>>8&255,n&255]};
const hex=c=>"#"+c.map(v=>Math.round(Math.max(0,Math.min(255,v))).toString(16).padStart(2,"0")).join("");
const mix=(a,b,t)=>{const x=rgb(a),y=rgb(b);return hex(x.map((v,i)=>v+(y[i]-v)*t))};
const lum=h=>{const c=rgb(h).map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)});return .2126*c[0]+.7152*c[1]+.0722*c[2]};
const con=(a,b)=>{const x=lum(a),y=lum(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
const fit=(fg,bg,min,toward)=>{let c=fg;for(let i=1;i<=20&&con(c,bg)<min;i++)c=mix(fg,toward,i/20);return c};
const onAcc=a=>con("#ffffff",a)>=con("#111111",a)?"#ffffff":"#111111";
const pick=(v,ok,d)=>{const t=String(v||"").toLowerCase().split(/[|,\/\s]+/).find(x=>ok.includes(x));return t||d};
const isHex=h=>/^#[0-9a-f]{6}$/i.test(String(h||""));
function theme(S){
 const K=KIND[S._kind],ok2=K?K[0]:Object.keys(PAL);let key=pick(S.palette,Object.keys(PAL).concat(Object.keys(OLDPAL)));key=OLDPAL[key]||key;
 if(!PAL[key]||!ok2.includes(key))key=ok2[hash(S.name)%ok2.length];
 const p=PAL[key].slice();if(isHex(S.accent)&&con(S.accent,p[0])>=2.2)p[4]=S.accent;
 const dark=!!p[6],[bg,sf,ink,mut,a,a2]=p;
 const L={bg,sf,ink,mut:fit(mut,bg,4.6,ink),line:mix(bg,ink,.12),a,at:fit(a,bg,4.6,ink),on:onAcc(a),a2,tint:mix(bg,a,.09),tint2:mix(bg,a2,.14)};
 const dbg=dark?bg:mix("#0c0e13",a,.05),dsf=dark?sf:mix(dbg,"#ffffff",.06),dink=dark?ink:"#eceef3";
 const D={bg:dbg,sf:dsf,ink:dink,mut:fit(dark?mut:"#a4abb8",dbg,4.6,dink),line:mix(dbg,dink,.14),a,at:fit(a,dbg,4.6,"#ffffff"),on:onAcc(a),a2,tint:mix(dbg,a,dark?.07:.12),tint2:mix(dbg,a2,dark?.1:.14)};
 return{L,D,dark,key}}
const vars=o=>`--bg:${o.bg};--sf:${o.sf};--ink:${o.ink};--mut:${o.mut};--line:${o.line};--a:${o.a};--at:${o.at};--on:${o.on};--a2:${o.a2};--tint:${o.tint};--tint2:${o.tint2}`;
function secKeys(S){
 let ks=A(S.sections).map(x=>String(x).toLowerCase().replace(/[^a-z]/g,"")).map(k=>ALIAS[k]||k).filter(k=>NAMES[k]);
 if(!ks.length)ks=["features","about","gallery","pricing","testimonials","faq","contact"];
 ks=[...new Set(ks)];if(!ks.includes("contact"))ks.push("contact");
 const has={features:A(S.features).length>=2,steps:A(S.steps).length>=2,about:!!(S.about&&(S.about.text||S.about.title)),chart:!!(S.chart&&A(S.chart.bars).filter(b=>isFinite(parseFloat(b.value))).length>=2),
  gallery:A(S.gallery).length>=2,pricing:!!(S.pricing&&A(S.pricing.items).length>=2),testimonials:A(S.testimonials).length>=1,faq:A(S.faq).length>=2,contact:true};
 ks=ks.filter(k=>has[k]);
 for(const k of ["features","steps","about","gallery","faq"])if(ks.filter(x=>x!=="contact").length<3&&has[k]&&!ks.includes(k))ks.splice(ks.length-1,0,k);
 return ks.slice(0,7)}
const ROOT=["concept","name","tagline","emoji","palette","type","corners","hero","sections","featuresTitle","featuresIntro","features","stepsTitle","steps","about","stats","chart","galleryTitle","gallery","pricing","testimonialsTitle","testimonials","faqTitle","faq","contact"];
/* AI JSON sometimes forgets to close a list, so later sections end up nested inside an earlier one: lift them back to the top */
function norm(S){if(!S||typeof S!=="object"||Array.isArray(S))return S;const walk=(o,d)=>{if(!o||typeof o!=="object"||d>4)return;for(const k of Object.keys(o)){const v=o[k];if(d>0&&ROOT.includes(k)&&!(k in S)&&!["name","emoji","title","text"].includes(k)){S[k]=v;delete o[k];continue}if(v&&typeof v==="object")walk(v,d+1)}};walk(S,0);
 if(S.about&&!A(S.about.stats).length&&A(S.stats).length)S.about.stats=S.stats;return S}
function render(S){
 S=norm(S||{});S._kind=kindOf(S);const K=KIND[S._kind];const th=theme(S),tk=pick(S.type||S.style,Object.keys(TYPE).concat(Object.keys(OLDTYPE))),ty=TYPE[OLDTYPE[tk]||tk]||TYPE[th.dark?"modern":"bold"],hf=ty[1],bf=ty[2];
 const r=RAD[pick(S.corners,Object.keys(RAD))]||RAD[K?K[4]:tk==="friendly"?"round":"soft"];
 const H=S.hero||{},ab=S.about||{},pr=S.pricing||{},ct=S.contact||{},ch=S.chart||{},kid=!!S.kid;
 const name=T(S.name||"My website",40),emo=em(S.emoji,"✨");
 const ks=secKeys(S),title=k=>k==="features"?S.featuresTitle:k==="steps"?S.stepsTitle:k==="about"?ab.title:k==="chart"?ch.title:k==="gallery"?S.galleryTitle:k==="pricing"?pr.title:k==="faq"?S.faqTitle:k==="testimonials"?S.testimonialsTitle:ct.title;
 const navL=k=>{const t=String(title(k)||"").trim();return T((S.navLabels&&S.navLabels[k])||(t&&t.length<=16&&!/[?!]$/.test(t)?t:NAMES[k]),18)};
 const feats=A(S.features).filter(x=>x&&ok(x.title)).slice(0,6),steps=A(S.steps).slice(0,5),stats=A(ab.stats).filter(s=>s&&s.number).slice(0,4),items=A(pr.items).slice(0,6),revs=A(S.testimonials).filter(x=>x&&x.quote).slice(0,3),faq=A(S.faq).filter(q=>q&&q.q).slice(0,6),gal=A(S.gallery).slice(0,6);
 const bars=A(ch.bars).map(b=>({l:T(b.label,40),v:parseFloat(b.value)})).filter(b=>isFinite(b.v)).slice(0,8),bmax=Math.max(1,...bars.map(b=>b.v));
 const target=String(H.ctaTo||"").toLowerCase().replace(/[^a-z]/g,""),to="#"+(ks.includes(ALIAS[target]||target)?(ALIAS[target]||target):"contact");
 const artK=K?(S._kind==="app"?pick(H.art,["emoji","device"],"device"):"emoji"):pick(H.art,["emoji","device"],"emoji"),layout=K&&S._kind!=="shop"&&S._kind!=="other"?(S._kind==="portfolio"?"editorial":pick(H.layout,["split","center","editorial"],K[2])):pick(H.layout,["split","center","editorial"],artK==="device"?"split":"center");
 const menu=items.length&&(pr.style==="menu"||!items.some(x=>A(x.perks).length));
 const head=(k,eb,intro,c)=>`<div class="hd rv${c?" c":""}">${eb||!["features","gallery","testimonials","pricing"].includes(k)?`<p class="eb">${e(T(eb||NAMES[k],30))}</p>`:""}<h2>${e(T(title(k)||NAMES[k],90))}</h2>${intro?`<p class="lead">${e(T(intro,240))}</p>`:""}</div>`;
 const art=artK==="device"
  ?`<div class="dev rv" aria-hidden="true"><div class="scr"><div class="dtop"><b>${e(emo)} ${e(name)}</b></div>${feats.slice(0,4).map((x,i)=>`<div class="drow"><span class="di">${e(em(x.emoji,emo))}</span><span><b>${e(T(x.title,26))}</b><i style="width:${78-i*13}%"></i></span></div>`).join("")}<div class="dbtn">${e(T(H.cta||H.cta1||"Start",20))}</div></div></div>`
  :`<div class="art rv" aria-hidden="true"><span class="big">${e(emo)}</span>${feats.slice(0,3).map((x,i)=>`<span class="chip c${i}">${e(em(x.emoji,emo))} ${e(T(x.title,22))}</span>`).join("")}</div>`;
 const S_={
 features:()=>`<section id="features" class="sec"><div class="wrap">${head("features",S.featuresEyebrow,S.featuresIntro)}<div class="grid g${Math.min(3,feats.length%3===0?3:feats.length===4?2:3)}">${feats.map(x=>`<article class="card rv"><span class="ic" aria-hidden="true">${e(em(x.emoji,emo))}</span><h3>${e(T(x.title,60))}</h3><p>${e(T(x.text,220))}</p></article>`).join("")}</div></div></section>`,
 steps:()=>`<section id="steps" class="sec alt"><div class="wrap">${head("steps",S.stepsEyebrow,S.stepsIntro)}<ol class="steps">${steps.map((x,i)=>`<li class="rv"><span class="n">${String(i+1).padStart(2,"0")}</span><h3>${e(T(x.title,60))}</h3><p>${e(T(x.text,240))}</p></li>`).join("")}</ol></div></section>`,
 about:()=>`<section id="about" class="sec"><div class="wrap split"><div class="rv"><p class="eb">About</p><h2>${e(T(ab.title||"Our story",90))}</h2><p class="lead">${e(T(ab.text,700))}</p>${stats.length?`<dl class="stats">${stats.map(s=>`<div><dt>${e(T(s.label,40))}</dt><dd>${e(T(s.number,12))}</dd></div>`).join("")}</dl>`:""}</div><div class="tile rv" aria-hidden="true"><span>${e(em(ab.emoji,emo))}</span></div></div></section>`,
 chart:()=>`<section id="chart" class="sec alt"><div class="wrap">${head("chart",S.chartEyebrow,ch.text)}<div class="chart rv" role="img" aria-label="${e(T(ch.title||"Results",80))}: ${e(bars.map(b=>b.l+" "+b.v+(ch.unit?" "+ch.unit:"")).join(", "))}">${bars.map((b,i)=>`<div class="bar"><span class="bl">${e(b.l)}</span><span class="bt"><span class="bf${i===bars.findIndex(x=>x.v===bmax)?" top":""}" style="width:${Math.max(3,b.v/bmax*100).toFixed(1)}%"></span></span><span class="bv">${e(b.v)}${ch.unit?" "+e(T(ch.unit,12)):""}</span></div>`).join("")}</div>${ch.note?`<p class="note rv">${e(T(ch.note,260))}</p>`:""}</div></section>`,
 gallery:()=>`<section id="gallery" class="sec"><div class="wrap">${head("gallery",S.galleryEyebrow,S.galleryIntro)}<div class="gal${gal.length===5?" odd":gal.length%3?" two":""}">${gal.map((g,i)=>`<figure class="rv t${i%4}"><span class="ge" aria-hidden="true">${e(em(g.emoji,emo))}</span><figcaption><b>${e(T(g.label,50))}</b>${g.text?`<span>${e(T(g.text,140))}</span>`:""}</figcaption></figure>`).join("")}</div></div></section>`,
 pricing:()=>`<section id="pricing" class="sec alt"><div class="wrap">${head("pricing",pr.eyebrow,pr.intro)}${menu
  ?`<ul class="menu rv">${items.map(x=>`<li><div><b>${e(T(x.name,50))}</b>${x.text?`<span>${e(T(x.text,140))}</span>`:""}</div><i aria-hidden="true"></i><strong>${e(T(x.price,14))}</strong></li>`).join("")}</ul>`
  :`<div class="grid g${Math.min(3,items.length)}">${items.slice(0,3).map((x,i)=>`<article class="card plan rv${items.length===3&&i===1?" hot":""}"><h3>${e(T(x.name,40))}</h3><p class="amt">${e(T(x.price,14))}</p><p>${e(T(x.text,160))}</p><ul>${A(x.perks).slice(0,4).map(k=>`<li>${e(T(k,60))}</li>`).join("")}</ul><a class="btn${items.length===3&&i===1?"":" ghost"}" href="#contact">${e(T(x.cta||pr.cta||"Choose",20))}</a></article>`).join("")}</div>`}</div></section>`,
 testimonials:()=>`<section id="testimonials" class="sec"><div class="wrap">${head("testimonials",S.testimonialsEyebrow)}<div class="grid g${Math.min(3,revs.length)}">${revs.map(x=>`<figure class="card quote rv"><blockquote>“${e(T(x.quote,260))}”</blockquote><figcaption><span class="av" aria-hidden="true">${e((T(x.name,30)||"?")[0])}</span><span><b>${e(T(x.name,40))}</b>${x.role?`<small>${e(T(x.role,50))}</small>`:""}</span></figcaption></figure>`).join("")}</div></div></section>`,
 faq:()=>`<section id="faq" class="sec"><div class="wrap narrow">${head("faq",S.faqEyebrow,"",1)}${faq.map(q=>`<details class="rv"><summary>${e(T(q.q,140))}</summary><p>${e(T(q.a,500))}</p></details>`).join("")}</div></section>`,
 contact:()=>{const fake=/example\.(com|org|net)|123 main|city, state|your (name|email|city|address)|xxx|000-0000/i,info=kid?[]:[["Email",ct.email,"mailto:"],["Phone",ct.phone,"tel:"],["Where",ct.address],["Hours",ct.hours]].filter(x=>x[1]&&!fake.test(String(x[1])));
  return `<section id="contact" class="sec"><div class="wrap"><div class="cta rv"><div><p class="eb">${e(NAMES.contact)}</p><h2>${e(T(ct.title||"Say hello",90))}</h2><p class="lead">${e(T(ct.text,260))}</p>${info.length?`<dl class="info">${info.map(x=>`<div><dt>${x[0]}</dt><dd>${x[2]?`<a href="${x[2]}${e(String(x[1]).replace(/[^\w@.+\-]/g,""))}">${e(T(x[1],60))}</a>`:e(T(x[1],90))}</dd></div>`).join("")}</dl>`:""}</div>${kid||ct.form===false?`<div class="kidend"><span aria-hidden="true">${e(emo)}</span><a class="btn" href="#home">Back to top ↑</a></div>`
  :`<form id="form" novalidate><label>Your name<input name="n" required autocomplete="name"></label><label>Your email<input name="m" type="email" required autocomplete="email"></label><label>Message<textarea name="t" rows="4"></textarea></label><button class="btn" type="submit">${e(T(ct.button||"Send message",24))}</button><p class="fmsg" role="status" aria-live="polite"></p></form>`}</div></div></section>`}};
 const body=ks.map(k=>S_[k]()).join("\n");
 const navKs=ks.filter(k=>k!=="contact").slice(0,4);
 const heroArt=layout==="split"?art:"";
 return `<!doctype html><html lang="en" data-theme="${th.dark?"dark":"light"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(name)}${S.tagline?" · "+e(T(S.tagline,60)):""}</title>
<meta name="description" content="${e(T(H.subtitle||S.tagline||S.concept||"",160))}"><meta name="color-scheme" content="light dark"><meta name="theme-color" content="${th.dark?th.D.bg:th.L.bg}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=${ty[0]}&display=swap" rel="stylesheet">
<script>document.documentElement.classList.add("js")<\/script>
<style>
:root{${vars(th.L)};--r:${r[0]}px;--r2:${r[1]}px;--s1:8px;--s2:16px;--s3:24px;--s4:40px;--s5:64px;--s6:clamp(64px,10vw,112px);--hf:'${hf}',Georgia,serif;--bf:'${bf}',system-ui,-apple-system,'Segoe UI',sans-serif;--sh:0 1px 2px rgb(0 0 0/.05),0 8px 24px rgb(0 0 0/.06)}
[data-theme=dark]{${vars(th.D)};--sh:0 1px 2px rgb(0 0 0/.3),0 10px 30px rgb(0 0 0/.35)}
*,*::before,*::after{box-sizing:border-box}html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{margin:0;font:400 17px/1.65 var(--bf);background:var(--bg);color:var(--ink);overflow-x:hidden;-webkit-font-smoothing:antialiased}
h1,h2,h3{font-family:var(--hf);font-weight:${ty[3]};line-height:1.08;letter-spacing:-.02em;margin:0 0 .45em;overflow-wrap:break-word;hyphens:auto;text-wrap:balance}
h2{font-size:clamp(30px,4.4vw,50px)}h3{font-size:20px;line-height:1.25;letter-spacing:-.01em}p{margin:0 0 1em}
a{color:var(--at);text-underline-offset:3px}img,svg{max-width:100%}
:focus-visible{outline:3px solid var(--at);outline-offset:3px;border-radius:6px}
.skip{position:absolute;left:12px;top:-60px;z-index:99;background:var(--ink);color:var(--bg);padding:10px 16px;border-radius:8px;text-decoration:none}.skip:focus{top:12px}
.wrap{width:min(1120px,100% - 40px);margin-inline:auto}.narrow{width:min(760px,100% - 40px)}
.sec{padding-block:var(--s6)}.hero+.sec:not(.alt){padding-top:clamp(24px,4vw,56px)}.sec.alt{background:var(--tint)}
.eb{font:700 13px/1.2 var(--bf);letter-spacing:.14em;text-transform:uppercase;color:var(--at);margin:0 0 14px}
.lead{font-size:clamp(17px,1.6vw,19px);color:var(--mut);max-width:62ch}
.hd{margin-bottom:var(--s5)}.hd.c{text-align:center}.hd.c .lead{margin-inline:auto}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:12px 24px;border-radius:${r[2]}px;border:2px solid var(--a);background:var(--a);color:var(--on);font:700 16px/1 var(--bf);text-decoration:none;cursor:pointer;transition:transform .2s ease,box-shadow .2s ease,background .2s}
.btn:hover{transform:translateY(-2px);box-shadow:0 8px 20px color-mix(in srgb,var(--a) 35%,transparent)}
.btn.ghost{background:transparent;color:var(--ink);border-color:var(--line)}.btn.ghost:hover{border-color:var(--ink);box-shadow:none}
header.top{position:sticky;top:0;z-index:50;background:color-mix(in srgb,var(--bg) 86%,transparent);backdrop-filter:saturate(1.4) blur(14px);-webkit-backdrop-filter:blur(14px);border-bottom:1px solid transparent;transition:border-color .3s}
header.top.sc{border-color:var(--line)}
.nav{display:flex;align-items:center;gap:var(--s3);min-height:68px}
.logo{display:flex;align-items:center;gap:10px;white-space:nowrap;min-width:0;font:${ty[3]} 20px/1 var(--hf);color:var(--ink);text-decoration:none;letter-spacing:-.01em}.logo span{font-size:22px}
.nav>nav{margin-left:auto}.links{display:flex;gap:4px;list-style:none;padding:0;margin-block:0}.links a{display:block;padding:10px 12px;border-radius:8px;color:var(--ink);text-decoration:none;font-weight:500;font-size:15px;opacity:.8}.links a:hover{opacity:1;background:var(--tint)}
.ib{width:44px;height:44px;border-radius:50%;border:1px solid var(--line);background:var(--sf);color:var(--ink);cursor:pointer;font-size:18px;display:grid;place-items:center}
.nav .btn{min-height:44px;padding:10px 18px;font-size:15px}.mb{display:none}
.hero{position:relative;overflow:hidden;padding-block:clamp(56px,9vw,120px) clamp(64px,9vw,120px);isolation:isolate}
.hero::before{content:"";position:absolute;inset:-25% -12% auto auto;width:min(680px,90vw);aspect-ratio:1;background:radial-gradient(closest-side,color-mix(in srgb,var(--a) 22%,transparent),transparent);z-index:-1}
.hero::after{content:"";position:absolute;inset:-30% auto auto -18%;width:min(520px,80vw);aspect-ratio:1;background:radial-gradient(closest-side,color-mix(in srgb,var(--a2) 20%,transparent),transparent);z-index:-1}
.hero h1{font-size:clamp(40px,7vw,84px);margin-bottom:.3em}.hero .lead{font-size:clamp(18px,2vw,22px)}
.acts{display:flex;flex-wrap:wrap;gap:12px;margin-top:var(--s4)}
.hero.h-center{text-align:center}@media (min-width:900px){.hero.h-center{min-height:min(72vh,700px);display:grid;align-items:center}}.hero.h-center .lead{margin-inline:auto}.hero.h-center .acts{justify-content:center}
.hero.h-center .hemo{font-size:56px;width:96px;height:96px;display:grid;place-items:center;margin:0 auto 24px;border-radius:28px;background:var(--sf);box-shadow:var(--sh)}
.hero.h-editorial h1{font-size:clamp(44px,9vw,118px);letter-spacing:-.035em;max-width:14ch}.hero.h-editorial .meta{display:flex;flex-wrap:wrap;gap:var(--s4);align-items:end;justify-content:space-between;border-top:1px solid var(--line);padding-top:var(--s3);margin-top:var(--s4)}.hero.h-editorial .lead{margin:0}
.hero.h-split h1{font-size:clamp(36px,4.8vw,62px)}.hero.h-split .wrap{display:grid;grid-template-columns:1.05fr .95fr;gap:var(--s5);align-items:center}
.art{position:relative;aspect-ratio:1;max-width:460px;width:100%;justify-self:center;border-radius:calc(var(--r)*2);background:linear-gradient(150deg,var(--a),color-mix(in srgb,var(--a) 55%,var(--a2)));display:grid;place-items:center;box-shadow:0 30px 60px -20px color-mix(in srgb,var(--a) 55%,transparent)}
.art .big{font-size:clamp(110px,16vw,180px);filter:drop-shadow(0 14px 24px rgb(0 0 0/.18))}
.chip{position:absolute;background:var(--sf);color:var(--ink);font-weight:600;font-size:14px;padding:10px 14px;border-radius:999px;box-shadow:var(--sh);white-space:nowrap;max-width:80%;overflow:hidden;text-overflow:ellipsis}
.chip.c0{top:9%;left:-6%}.chip.c1{top:46%;right:-8%}.chip.c2{bottom:8%;left:6%}
.dev{justify-self:center;width:min(300px,78vw);border-radius:44px;background:#111;padding:12px;box-shadow:0 40px 70px -25px color-mix(in srgb,var(--a) 60%,#000)}
.scr{min-height:500px;border-radius:34px;background:var(--bg);padding:26px 16px 16px;display:flex;flex-direction:column;gap:10px;overflow:hidden}
.dtop{font:${ty[3]} 17px var(--hf);padding:4px 4px 10px}.drow{display:flex;gap:12px;align-items:center;background:var(--sf);border:1px solid var(--line);border-radius:16px;padding:12px}.drow b{display:block;font-size:13px}.drow i{display:block;height:6px;border-radius:9px;background:var(--tint2);margin-top:6px}
.di{width:36px;height:36px;border-radius:11px;display:grid;place-items:center;background:var(--tint);font-size:18px;flex:none}.dbtn{margin-top:auto;background:var(--a);color:var(--on);text-align:center;border-radius:14px;padding:12px;font-weight:700;font-size:14px}
.grid{display:grid;gap:var(--s3);grid-template-columns:repeat(3,1fr)}.grid.g2{grid-template-columns:repeat(2,1fr)}.grid.g1{grid-template-columns:minmax(0,640px);justify-content:center}
.card{background:var(--sf);border:1px solid var(--line);border-radius:var(--r);padding:var(--s4) var(--s3) var(--s3);transition:transform .25s ease,box-shadow .25s ease}
.card:hover{transform:translateY(-4px);box-shadow:var(--sh)}.card p{color:var(--mut);margin:0}
.ic{width:52px;height:52px;border-radius:var(--r2);display:grid;place-items:center;font-size:26px;background:var(--tint);margin-bottom:20px}
.steps{list-style:none;padding:0;margin:0;display:grid;gap:var(--s3);grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}
.steps li{position:relative;padding-top:var(--s3);border-top:2px solid var(--ink)}.steps .n{display:block;font:${ty[3]} 44px/1 var(--hf);color:var(--at);margin-bottom:14px}.steps p{color:var(--mut);margin:0}
.split{display:grid;grid-template-columns:1.2fr .8fr;gap:var(--s5);align-items:center}
.tile{aspect-ratio:4/5;border-radius:calc(var(--r)*1.5);background:linear-gradient(160deg,var(--tint2),var(--tint));display:grid;place-items:center;font-size:clamp(96px,14vw,160px);border:1px solid var(--line)}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:var(--s3);margin:var(--s4) 0 0}.stats div{display:flex;flex-direction:column-reverse;border-left:3px solid var(--a);padding-left:14px}
.stats dd{margin:0;font:${ty[3]} clamp(30px,3.4vw,42px)/1.1 var(--hf);color:var(--ink)}.stats dt{color:var(--mut);font-size:14px}
.chart{background:var(--sf);border:1px solid var(--line);border-radius:var(--r);padding:var(--s4) var(--s3);display:grid;gap:18px}
.bar{display:grid;grid-template-columns:minmax(90px,200px) 1fr auto;gap:16px;align-items:center}.bl{font-weight:600}.bt{height:18px;background:var(--tint);border-radius:99px;overflow:hidden}
.bf{display:block;height:100%;border-radius:99px;background:color-mix(in srgb,var(--a) 45%,var(--sf));transform-origin:left;transition:transform 1s cubic-bezier(.2,.7,.2,1)}.bf.top{background:var(--a)}.bv{font-weight:700;font-variant-numeric:tabular-nums;min-width:56px;text-align:right}
.js .chart:not(.in) .bf{transform:scaleX(.02)}.note{color:var(--mut);margin-top:var(--s3);font-size:15px}
.gal{display:grid;gap:var(--s2);grid-template-columns:repeat(3,1fr)}.gal figure{margin:0;border-radius:var(--r);overflow:hidden;background:var(--sf);border:1px solid var(--line);display:flex;flex-direction:column;transition:transform .25s}
.gal figure:hover{transform:translateY(-4px)}.gal.odd figure:first-child{grid-row:span 2}.gal.two{grid-template-columns:repeat(2,1fr)}
.ge{flex:1;min-height:160px;display:grid;place-items:center;font-size:64px}.t0 .ge{background:linear-gradient(140deg,var(--tint2),var(--tint))}.t1 .ge{background:var(--tint)}.t2 .ge{background:linear-gradient(140deg,var(--tint),var(--tint2))}.t3 .ge{background:var(--tint2)}
.gal.odd figure:first-child .ge{font-size:96px;min-height:260px}.gal figcaption{padding:14px 16px}.gal figcaption b{display:block}.gal figcaption span{display:block;color:var(--mut);font-size:15px;margin-top:2px}
.menu{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:1fr 1fr;column-gap:56px}.menu li{display:flex;align-items:baseline;gap:12px;padding:18px 0;border-bottom:1px solid var(--line)}
.menu li div{max-width:70%}.menu li b{font-size:18px}.menu li span{display:block;color:var(--mut);font-size:15px}.menu i{flex:1;border-bottom:2px dotted var(--line);transform:translateY(-4px);min-width:20px}.menu strong{font:${ty[3]} 20px var(--hf);color:var(--at)}
.plan{display:flex;flex-direction:column}.plan .amt{font:${ty[3]} 40px/1 var(--hf);color:var(--ink);margin:6px 0 14px}.plan ul{list-style:none;padding:0;margin:18px 0 24px;flex:1}.plan li{padding:6px 0 6px 26px;position:relative}.plan li::before{content:"✓";position:absolute;left:0;color:var(--at);font-weight:800}
.plan.hot{border:2px solid var(--a);box-shadow:var(--sh)}
.quote{margin:0;display:flex;flex-direction:column;gap:var(--s3)}.quote blockquote{margin:0;font-size:18px;line-height:1.55}.quote figcaption{display:flex;gap:12px;align-items:center;margin-top:auto}.quote small{display:block;color:var(--mut)}
.av{width:42px;height:42px;border-radius:50%;display:grid;place-items:center;background:var(--a);color:var(--on);font-weight:700;flex:none}
details{border-bottom:1px solid var(--line)}summary{cursor:pointer;list-style:none;display:flex;justify-content:space-between;gap:16px;padding:22px 0;font-weight:600;font-size:18px}summary::-webkit-details-marker{display:none}
summary::after{content:"+";font-size:24px;line-height:1;color:var(--at);transition:transform .2s}details[open] summary::after{transform:rotate(45deg)}details p{color:var(--mut);margin:0 0 22px}
.cta{display:grid;grid-template-columns:1fr 1fr;gap:var(--s5);background:var(--sf);border:1px solid var(--line);border-radius:calc(var(--r)*1.5);padding:clamp(28px,5vw,64px);box-shadow:var(--sh)}
.info{display:grid;gap:14px;margin:var(--s3) 0 0}.info dt{font-size:13px;text-transform:uppercase;letter-spacing:.1em;color:var(--mut)}.info dd{margin:0;font-weight:600}
form{display:grid;gap:14px;align-content:start}label{display:grid;gap:6px;font-weight:600;font-size:15px}
input,textarea{font:inherit;font-weight:400;padding:13px 16px;border-radius:var(--r2);border:1px solid color-mix(in srgb,var(--ink) 22%,transparent);background:var(--bg);color:var(--ink);width:100%}
input:focus,textarea:focus{outline:3px solid color-mix(in srgb,var(--a) 45%,transparent);outline-offset:1px;border-color:var(--a)}.fmsg{min-height:1.5em;margin:0;font-weight:600;color:var(--at)}
.kidend{display:grid;place-items:center;gap:20px;text-align:center}.kidend span{font-size:96px}
footer{border-top:1px solid var(--line);padding-block:var(--s4);color:var(--mut);font-size:15px}footer .wrap{display:flex;flex-wrap:wrap;gap:12px 24px;justify-content:space-between;align-items:center}footer a{color:var(--mut)}
.js .rv{opacity:0;transform:translateY(16px);transition:opacity .6s ease,transform .6s ease}.js .rv.in{opacity:1;transform:none}
@media (max-width:900px){.hero.h-split .wrap,.split,.cta{grid-template-columns:1fr}.grid,.grid.g2{grid-template-columns:1fr 1fr}.art{max-width:380px}.chip.c0{left:0}.chip.c1{right:0}}
@media (max-width:760px){.links{display:none;position:absolute;top:68px;left:0;right:0;flex-direction:column;background:var(--bg);padding:12px 20px 20px;border-bottom:1px solid var(--line);box-shadow:var(--sh)}.top.open .links{display:flex}.mb{display:grid}.nav .btn{display:none}
 .grid,.grid.g2,.gal,.gal.two{grid-template-columns:1fr}.gal.odd figure:first-child{grid-row:auto}.bar{grid-template-columns:1fr auto}.bt{grid-column:1/-1;grid-row:2}.menu{grid-template-columns:1fr}.tile{aspect-ratio:16/9;font-size:88px}.card{padding:22px 20px}.ic{width:44px;height:44px;font-size:22px;margin-bottom:12px}.grid{gap:14px}.menu li div{max-width:62%}.scr{min-height:0}.dev{width:min(270px,76vw)}.hero.h-editorial .meta{display:block}.hero.h-editorial .acts{margin-top:var(--s3)}}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}*,*::before,*::after{transition:none!important;animation:none!important}.js .rv{opacity:1;transform:none}.js .chart:not(.in) .bf{transform:none}}
</style></head><body>
<a class="skip" href="#main">Skip to content</a>
<header class="top" id="top"><div class="wrap nav"><a class="logo" href="#home"><span aria-hidden="true">${e(emo)}</span>${e(name)}</a><nav aria-label="Main"><ul class="links" id="links">${navKs.map(k=>`<li><a href="#${k}">${e(navL(k))}</a></li>`).join("")}<li><a href="#contact">${e(navL("contact"))}</a></li></ul></nav><button class="ib" id="mode" type="button" aria-label="Switch dark or light mode">◐</button><a class="btn" href="${to}">${e(T(H.cta||H.cta1||"Get started",22))}</a><button class="ib mb" id="menu" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="links">☰</button></div></header>
<main id="main">
<section class="hero h-${layout}" id="home"><div class="wrap"><div class="rv">${layout==="center"?`<div class="hemo" aria-hidden="true">${e(emo)}</div>`:""}<p class="eb">${e(T(H.eyebrow||H.badge||S.tagline||"",60))}</p><h1>${e(T(H.title||name,110))}</h1>${layout==="editorial"?`<div class="meta"><p class="lead">${e(T(H.subtitle||S.tagline,260))}</p><div class="acts">`:`<p class="lead">${e(T(H.subtitle||S.tagline,260))}</p><div class="acts">`}<a class="btn" href="${to}">${e(T(H.cta||H.cta1||"Get started",26))}</a>${H.cta2?`<a class="btn ghost" href="#${ks.find(k=>k!=="contact"&&"#"+k!==to)||ks[0]}">${e(T(H.cta2,26))}</a>`:""}</div>${layout==="editorial"?"</div>":""}</div>${heroArt}</div></section>
${body}
</main>
<footer><div class="wrap"><span><b style="color:var(--ink)">${e(emo)} ${e(name)}</b> · ${e(T(S.tagline,80))}</span><span>© ${new Date().getFullYear()} ${e(name)} · Made with Yathin AI</span></div></footer>
<script>
(function(){var d=document,h=d.documentElement,q=function(s){return d.querySelector(s)};
var io="IntersectionObserver" in window?new IntersectionObserver(function(es){es.forEach(function(x){if(x.isIntersecting){x.target.classList.add("in");io.unobserve(x.target)}})},{threshold:.12}):null;
d.querySelectorAll(".rv").forEach(function(el,i){if(io)io.observe(el);else el.classList.add("in")});
var hd=q("#top");addEventListener("scroll",function(){hd.classList.toggle("sc",scrollY>8)},{passive:true});
q("#mode").onclick=function(){h.dataset.theme=h.dataset.theme==="dark"?"light":"dark"};
var mb=q("#menu");mb.onclick=function(){var o=hd.classList.toggle("open");mb.setAttribute("aria-expanded",o);mb.setAttribute("aria-label",o?"Close menu":"Open menu")};
d.querySelectorAll(".links a").forEach(function(a){a.addEventListener("click",function(){hd.classList.remove("open");mb.setAttribute("aria-expanded","false")})});
var f=q("#form");if(f)f.addEventListener("submit",function(ev){ev.preventDefault();var m=f.querySelector(".fmsg"),bad=[].slice.call(f.querySelectorAll("[required]")).filter(function(i){return !i.checkValidity()});if(bad.length){m.textContent="Please add your name and a valid email.";bad[0].focus();return}f.reset();m.textContent="Thanks! Your message is ready. We'll be in touch soon."});
})();
<\/script></body></html>`}
const SYS="You are the art director and copywriter for a one-page website. Decide the concept first, then write every word. Reply ONLY with one JSON object (no prose, no code fences) with these keys; the values below only show the format, so replace all of them with content for the request:\n"+JSON.stringify({
 ask:"one line saying back exactly what the user asked for, including every detail and extra ask",kind:"pick from KINDS",concept:"mood + who it is for, one line",name:"Brand",tagline:"what it is, in a few words",emoji:"one emoji that fits",palette:"pick from CHOICES",type:"pick from CHOICES",corners:"pick from CHOICES",
 hero:{layout:"pick from CHOICES",art:"emoji",eyebrow:"2-5 words",title:"headline that says plainly what this is",subtitle:"one or two sentences: who it helps and why",cta:"short verb phrase",ctaTo:"contact",cta2:""},
 sections:["features","pricing","faq","contact"],
 featuresTitle:"",featuresIntro:"",features:[{emoji:"",title:"",text:""}],stepsTitle:"",steps:[{title:"",text:""}],
 about:{title:"",text:"3-4 sentences",emoji:""},stats:[{number:"12",label:""}],
 chart:{title:"",text:"",unit:"",bars:[{label:"",value:0}],note:""},
 galleryTitle:"",gallery:[{emoji:"",label:"",text:""}],
 pricing:{eyebrow:"",title:"",style:"menu or plans",items:[{name:"",price:"",text:"",perks:[]}]},
 testimonialsTitle:"",testimonials:[{quote:"",name:"",role:""}],faq:[{q:"",a:""}],
 contact:{title:"",text:"",email:"",phone:"",address:"",hours:"",form:true,button:"Send message"}})+
"\nKINDS: food (bakery, cafe, restaurant), shop (store, business, service, place), school (school or science project, report), club (club, team, class, kids group), game (game or fan page), portfolio (personal site, portfolio, resume), app (app, software, startup), event (event, party, cause), other.\nCHOICES (pick exactly one word each): palette = crumb, citrus, harbor, lab, studio, forest, berry, candy, ocean, gold, arcade, midnight or space. type = editorial, classic, warm, modern, bold, clean, friendly or arcade. corners = sharp, soft or round. hero.layout = split, center or editorial. hero.art = emoji, or device only for an app or software. pricing.style = menu (a list of items with prices) or plans (2-3 plans with perks). sections = 3 to 6 of: features, steps, about, chart, gallery, pricing, testimonials, faq, contact, in the order they should appear."+
"\nART DIRECTION by kind: food = crumb or gold with warm or classic; shop = crumb, harbor, forest, berry or studio with bold, warm or clean, layout split; school = lab, harbor or ocean with modern or clean; club = citrus, candy or ocean with friendly, round corners; game = arcade or space with arcade, sharp corners; portfolio = studio or gold with editorial or classic, layout editorial; app = midnight or harbor with bold or clean, art device; event = berry, citrus or candy with bold or editorial, layout center."+
"\nSTRUCTURE: the hero says what it is and offers one next step. Only list sections the subject really needs: a school or science project has steps and chart (its method and results), never pricing or testimonials; a shop or bakery has a menu, never a chart; a portfolio has gallery (its projects) and about. Leave out the keys of sections you do not list. Amounts: 3, 4 or 6 features; 3-4 steps; 3-4 stats; a chart only when the request has measurements or results, 3-6 bars with real numbers; 4-6 gallery items; 3-8 menu items or 2-3 plans; 2-3 testimonials only for a real business; 3-5 FAQs."+
"\nCOPY: use the names, places, times and facts from the request; every line specific, short and plain; no lorem ipsum or filler like 'Feature one'. Do not invent phone numbers, emails, street addresses or prices the request did not give (leave them empty), unless it is clearly a made-up demo. Never ask for passwords or payment details."+
"\nFOLLOW THE REQUEST: the site is about exactly the subject the user asked for; never swap in a different subject or a sample idea (no lemonade stand unless they asked for one). Use every detail they gave: names, colours (pick the closest palette), sections or pages they named (include them as sections), facts from earlier in the chat. Requests about where the code goes (GitHub, download, publish, copy) are handled by the app, so just build the site."+
"\nCHECK before replying: the JSON is valid (every list and object closed), the headline is clear, and nothing is a placeholder.";
window.YSite={render,SYS,norm,v:3};
})();
