/* Yathin AI code kit (2026-12-25): Copy code, Download code (.zip), Save to GitHub, request understanding
   (what-should-it-be-about chips, extra asks like GitHub/download/publish), and the Big project flow
   (plan -> approve/edit -> one file per step -> run in a sandbox -> auto-fix console errors, max 2 rounds -> project memory).
   Talks to the page through window.YCTX (set by index.html). Every AI step is a normal "code" request, so it counts Looops. */
(function(){
"use strict";
const X=()=>window.YCTX;
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));

/* ---------- understanding the request ---------- */
const GHRE=/\bgit\s?hub\b|\bgit\s?repo|\brepo(sitory)?\b|\bpush (it|the code|my code)\b/i;
function asks(q){q=String(q||"");return{gh:GHRE.test(q),dl:/\b(download|zip|export|save (the )?(code|files?))\b/i.test(q),pub:/\b(publish|host it|put it (online|live|on the (web|internet))|go live|shareable link|share link)\b/i.test(q),copy:/\bcopy (the )?code\b/i.test(q)}}
const STOP=new Set(("a an the me my i you your it its this that some one any please pls plz can could would will u just and also then too to for of on in into onto with "+
 "make made create build design code write do give generate need want new nice cool simple basic good great quick little small awesome "+
 "website websites web site sites page pages webpage homepage landing put push upload save send publish host share download zip github git hub repo repository "+
 "files file html css js javascript online live internet link hey hi yo ok okay so now there here get got have has be is are go let lets let's i'd i'm like").split(" "));
/* true when the message asks for a site/page but never says what it is about */
function noTopic(q){const t=String(q||"").toLowerCase().replace(/[^a-z0-9' ]+/g," ");const w=t.split(/\s+/).filter(x=>x&&!STOP.has(x));return w.length===0}
function siteWord(q){return /\b(web ?sites?|sites?|web ?pages?|pages?|homepage|landing)\b/i.test(q)}
function onlyExtras(q){const a=asks(q);return (a.gh||a.dl||a.pub||a.copy)&&noTopic(q)}
const TOPICS=[["👋 About me","about me: a personal page with my hobbies and favourite things"],["🎮 My game","for my game: what it is, how to play and screenshots made with emoji"],["🛍️ A shop","for a small shop with a menu of things to buy"],["🎲 Surprise me","about a fun topic you pick (surprise me)"]];
/* the honest line for each extra ask the site itself can't hold */
function extrasText(q,out,kid){const a=asks(q),L=[],o=String(out||"").replace(/```[\s\S]*?```/g,"");
 if(a.gh&&!(/github/i.test(o)&&/button|download|zip|github\.com\/new/i.test(o)))L.push(kid?"**GitHub:** GitHub accounts are for ages 13 and up, so ask a grown-up to put it there. Tap **⬇ Download code (.zip)** to get the files for them.":(ghOn()?"**GitHub:** tap **🐙 Save to GitHub** below. You sign in to GitHub once and I create the repository with all the files.":"**GitHub:** I can't sign in to your GitHub account for you, so tap **🐙 Save to GitHub** below: I'll download the code (.zip with a README) and open GitHub's new-repository page with the name filled in, then you drag the files in."));
 if(a.dl&&!a.gh)L.push("**Download:** tap **⬇ Download code (.zip)** below to get all the files.");
 if(a.pub)L.push(kid?"**Publish:** publishing is off in Kids mode; tap **⬇ Download code (.zip)** to keep it.":"**Publish:** open the website and tap **🌐 Publish** to put it online with a link.");
 if(a.copy)L.push("**Copy:** tap **📋 Copy code** below.");
 return L.join("\n")}
function chips(box,list,onPick){const w=document.createElement("div");w.className="yck-chips";list.forEach(([label,val])=>{const b=document.createElement("button");b.type="button";b.className="btn yck-chip";b.textContent=label;b.onclick=()=>{w.querySelectorAll("button").forEach(x=>x.disabled=true);b.classList.add("on");onPick(val,label)};w.append(b)});box.append(w);return w}

/* ---------- files, zip, copy ---------- */
const CRCT=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function crc32(u){let c=0xFFFFFFFF;for(let i=0;i<u.length;i++)c=CRCT[(c^u[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0}
function zip(files){const en=new TextEncoder(),parts=[],cd=[];let off=0;const d=new Date(),dt=((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate(),tm=(d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1);
 for(const f of files){const nm=en.encode(f.path),data=typeof f.text==="string"?en.encode(f.text):f.text,crc=crc32(data);
  const h=new DataView(new ArrayBuffer(30));h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint16(10,tm,true);h.setUint16(12,dt,true);h.setUint32(14,crc,true);h.setUint32(18,data.length,true);h.setUint32(22,data.length,true);h.setUint16(26,nm.length,true);parts.push(h.buffer,nm,data);
  const c=new DataView(new ArrayBuffer(46));c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint16(12,tm,true);c.setUint16(14,dt,true);c.setUint32(16,crc,true);c.setUint32(20,data.length,true);c.setUint32(24,data.length,true);c.setUint16(28,nm.length,true);c.setUint32(42,off,true);cd.push(c.buffer,nm);
  off+=30+nm.length+data.length}
 const cs=cd.reduce((s,b)=>s+b.byteLength,0),e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,cs,true);e.setUint32(16,off,true);
 return new Blob([...parts,...cd,e.buffer],{type:"application/zip"})}
const slug=s=>(String(s||"").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,60)||"my-website");
function titleOf(h){const m=String(h||"").match(/<title[^>]*>([^<]{1,80})<\/title>/i);return m?m[1].trim():""}
function readme(p){const pages=p.files.filter(f=>/\.html?$/i.test(f.path));return `# ${p.name}\n\n${p.desc||"A website made with Yathin AI."}\n\nMade with [Yathin AI](https://yathinlooops.pages.dev/yathinai/).\n\n## Files\n${p.files.map(f=>"- `"+f.path+"`"+(f.about?" - "+f.about:"")).join("\n")}\n\n## Open it\nOpen \`${pages[0]?pages[0].path:"index.html"}\` in any web browser. No install needed.\n\n## Put it on GitHub\n1. Create a new repository at https://github.com/new\n2. On the new repository page click **uploading an existing file**, drag in all the files from this folder, then press **Commit changes**.\n3. Optional, free hosting: **Settings -> Pages -> Deploy from a branch -> main / (root)**. Your site goes live at \`https://<your-name>.github.io/<repository>/\`.\n`}
function withReadme(p){return p.files.some(f=>/^readme\.md$/i.test(f.path))?p.files:[...p.files,{path:"README.md",text:readme(p)}]}
function fromHtml(html,name,desc){name=name||(titleOf(html).split(/\s+[·|–—-]\s+/)[0]||"").trim()||"My website";return{name,desc:desc||"",files:[{path:"index.html",text:html,about:"the whole website (HTML, CSS and JavaScript in one file)"}]}}
function download(blob,name){const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)}
function dlZip(p){const n=slug(p.name);download(zip(withReadme(p).map(f=>({path:n+"/"+f.path,text:f.text}))),n+".zip");return n}
async function copyText(t){try{await navigator.clipboard.writeText(t);return true}catch(e){const a=document.createElement("textarea");a.value=t;a.style.cssText="position:fixed;left:-9999px";document.body.append(a);a.select();let ok=false;try{ok=document.execCommand("copy")}catch(x){}a.remove();return ok}}
function toast(t){const d=document.createElement("div");d.className="yck-toast";d.setAttribute("role","status");d.textContent=t;document.body.append(d);setTimeout(()=>d.remove(),3200)}

/* ---------- tool buttons under a website / app / project ---------- */
function tools(box,getP){ghCfg();const w=document.createElement("div");w.className="yck-tools";const kid=X()&&X().isKid();
 const mk=(t,f,cls)=>{const b=document.createElement("button");b.type="button";b.className="btn"+(cls?" "+cls:"");b.textContent=t;b.onclick=f;w.append(b);return b};
 mk("📋 Copy code",e=>copyUI(w,getP(),e.currentTarget),"yck-copy");
 mk("⬇ Download code (.zip)",()=>{const n=dlZip(getP());toast("Downloaded "+n+".zip")},"yck-zip");
 if(!kid)mk("🐙 Save to GitHub",()=>saveGH(getP()),"yck-gh");
 box.append(w);return w}
function copyUI(w,p,btn){const code=p.files.filter(f=>!/^readme\.md$/i.test(f.path));
 if(code.length===1){copyText(code[0].text).then(ok=>toast(ok?"Copied "+code[0].path+" ("+code[0].text.length.toLocaleString()+" characters)":"Couldn't copy. Use Download code instead."));return}
 let pk=w.querySelector(".yck-pick");if(pk){pk.remove();return}
 pk=document.createElement("div");pk.className="yck-pick";pk.innerHTML=`<label>File <select aria-label="File to copy">${code.map((f,i)=>`<option value="${i}">${esc(f.path)}</option>`).join("")}</select></label> <button type="button" class="btn">Copy this file</button>`;
 pk.querySelector("button").onclick=()=>{const f=code[+pk.querySelector("select").value];copyText(f.text).then(ok=>toast(ok?"Copied "+f.path:"Couldn't copy. Use Download code instead."))};w.after(pk)}

/* ---------- GitHub ---------- */
let GH=null;
function ghOn(){return GH===true}
function ghCfg(force){if(force===true)GH=null;if(GH!==null||!X())return;GH=false;fetch(X().BRAIN,{method:"POST",headers:{"Content-Type":"text/plain"},body:JSON.stringify({mode:"gh",op:"config"})}).then(r=>r.ok?r.json():{}).then(j=>{GH=!!(j&&j.on)}).catch(()=>{})}
function modal(html){const d=document.createElement("div");d.className="yck-modal";d.setAttribute("role","dialog");d.setAttribute("aria-modal","true");d.innerHTML=`<div class="yck-card">${html}<div class="yck-row"><button type="button" class="btn yck-x">Close</button></div></div>`;d.querySelector(".yck-x").onclick=()=>d.remove();d.addEventListener("click",e=>{if(e.target===d)d.remove()});document.body.append(d);d.querySelector(".yck-x").focus();return d}
function saveGH(p){const n=slug(p.name);
 if(ghOn())return ghDevice(p,n);
 const url="https://github.com/new?name="+encodeURIComponent(n)+"&description="+encodeURIComponent((p.desc||p.name).slice(0,300))+"&visibility=public";
 window.open(url,"_blank","noopener");dlZip(p);
 const m=modal(`<h3>🐙 Save to GitHub</h3><p>GitHub opened in a new tab with the name <b>${esc(n)}</b>. Press <b>Create repository</b>, then unzip <b>${esc(n)}.zip</b>, click <b>uploading an existing file</b> and drag the files in.</p><div class="yck-row"><a class="btn" href="${esc(url)}" target="_blank" rel="noopener">Open GitHub again</a><button type="button" class="btn yck-again">Download zip again</button></div>`);
 m.querySelector(".yck-again").onclick=()=>dlZip(p)}
const b64=t=>{const u=new TextEncoder().encode(t);let s="";for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)};
async function ghDevice(p,n){const m=modal(`<h3>🐙 Save to GitHub</h3><div class="yck-gh-body"><p>Connecting to GitHub…</p></div>`),body=m.querySelector(".yck-gh-body"),say=h=>{body.innerHTML=h};
 const W=o=>fetch(X().BRAIN,{method:"POST",headers:{"Content-Type":"text/plain"},body:JSON.stringify(Object.assign({mode:"gh"},o))}).then(r=>r.json());
 try{let tok=sessionStorage.getItem("yai-gh");
  if(!tok){const s=await W({op:"start"});if(!s.device_code)throw new Error(s.message||s.error||"GitHub sign-in is not available right now");
   say(`<p>1. Copy this code: <b class="yck-code">${esc(s.user_code)}</b> <button type="button" class="btn yck-cc">Copy</button></p><p>2. <a class="btn" href="${esc(s.verification_uri)}" target="_blank" rel="noopener">Open GitHub</a> and paste it, then press <b>Authorize</b>.</p><p class="yck-wait">Waiting for GitHub…</p>`);
   body.querySelector(".yck-cc").onclick=()=>copyText(s.user_code).then(()=>toast("Code copied"));
   let iv=(s.interval||5)*1000;const end=Date.now()+(s.expires_in||900)*1000;
   while(!tok&&Date.now()<end&&document.body.contains(m)){await new Promise(r=>setTimeout(r,iv));const j=await W({op:"poll",device_code:s.device_code}).catch(()=>({}));if(j.access_token)tok=j.access_token;else if(j.error==="slow_down")iv+=5000;else if(j.error&&!/pending|slow_down|rate/.test(j.error))throw new Error(j.error==="access_denied"?"GitHub sign-in was cancelled.":j.error==="expired_token"?"The code expired. Try again.":j.error)}
   if(!tok){if(document.body.contains(m))say("<p>The GitHub code timed out. Close this and tap Save to GitHub again.</p>");return}
   sessionStorage.setItem("yai-gh",tok)}
  const H={Authorization:"Bearer "+tok,Accept:"application/vnd.github+json","Content-Type":"application/json"};
  say("<p>Creating the repository…</p>");let repo=null;
  for(let i=0;i<4&&!repo;i++){const r=await fetch("https://api.github.com/user/repos",{method:"POST",headers:H,body:JSON.stringify({name:i?n+"-"+(i+1):n,description:(p.desc||p.name).slice(0,300),auto_init:false})});
   if(r.status===401){sessionStorage.removeItem("yai-gh");throw new Error("GitHub sign-in expired. Tap Save to GitHub again.")}
   if(r.ok)repo=await r.json();else if(r.status!==422)throw new Error("GitHub said no ("+r.status+").")}
  if(!repo)throw new Error("Couldn't pick a free repository name.");
  const files=withReadme(p);for(let i=0;i<files.length;i++){say(`<p>Uploading ${i+1} of ${files.length}: ${esc(files[i].path)}…</p>`);
   const r=await fetch(`https://api.github.com/repos/${repo.full_name}/contents/${files[i].path.split("/").map(encodeURIComponent).join("/")}`,{method:"PUT",headers:H,body:JSON.stringify({message:"Add "+files[i].path+" (made with Yathin AI)",content:b64(files[i].text)})});if(!r.ok)throw new Error("Upload of "+files[i].path+" failed ("+r.status+").")}
  let site="";try{const r=await fetch(`https://api.github.com/repos/${repo.full_name}/pages`,{method:"POST",headers:H,body:JSON.stringify({source:{branch:repo.default_branch||"main",path:"/"}})});if(r.ok){const j=await r.json();site=j.html_url||""}}catch(e){}
  say(`<p>✅ Saved to <a href="${esc(repo.html_url)}" target="_blank" rel="noopener">${esc(repo.full_name)}</a>.</p>${site?`<p>Your free GitHub Pages site will be live in a minute at <a href="${esc(site)}" target="_blank" rel="noopener">${esc(site)}</a>.</p>`:""}`)}
 catch(e){say(`<p>${esc(e.message||e)}</p><p>You can still save it by hand: <button type="button" class="btn yck-man">Download zip + open GitHub</button></p>`);const b=body.querySelector(".yck-man");if(b)b.onclick=()=>{GH=false;m.remove();saveGH(p)}}}

/* ---------- running a project in the sandbox ---------- */
const HOOK=`<script>(function(){var P=function(o){o.yck=1;try{parent.postMessage(o,"*")}catch(e){}};addEventListener("error",function(e){if(e&&e.target&&e.target!==window&&(e.target.src||e.target.href)){P({err:"Could not load "+(e.target.getAttribute("src")||e.target.getAttribute("href"))});return}P({err:(e.message||"Script error")+(e.lineno?" (line "+e.lineno+")":"")})},true);addEventListener("unhandledrejection",function(e){P({err:"Unhandled promise rejection: "+(e.reason&&e.reason.message||e.reason)})});var ce=console.error;console.error=function(){try{P({err:"console.error: "+Array.prototype.map.call(arguments,String).join(" ")})}catch(x){}return ce.apply(console,arguments)};document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("a[href]");if(!a)return;var u=a.getAttribute("href")||"";if(/^(\\.\\/)?[\\w\\-\\/]+\\.html?(#.*)?$/i.test(u)){e.preventDefault();P({nav:u.replace(/^\\.\\//,"").split("#")[0]})}},true);addEventListener("load",function(){setTimeout(function(){P({ok:1})},700)})})()<\/script>`;
const norm=x=>String(x||"").replace(/^\.?\//,"").split(/[?#]/)[0];
function fileOf(p,path){path=norm(path);return p.files.find(f=>f.path===path)}
function bundle(p,page,hook){const f=fileOf(p,page||"index.html")||p.files.find(f=>/\.html?$/i.test(f.path));if(!f)return "<p>No page yet.</p>";let h=f.text;
 h=h.replace(/<link\b[^>]*?href=["']([^"']+\.css)["'][^>]*>/gi,(m,href)=>{const c=fileOf(p,href);return c?"<style>\n"+c.text.replace(/<\/style/gi,"<\\/style")+"\n</style>":m});
 h=h.replace(/<script\b([^>]*?)\ssrc=["']([^"']+\.m?js)["']([^>]*)>\s*<\/script>/gi,(m,a,src,b)=>{const c=fileOf(p,src);return c?"<script"+a+b+">\n"+c.text.replace(/<\/script/gi,"<\\/script")+"\n<\/script>":m});
 return hook?prep(h):h}
/* links to local files that aren't in the project */
function missing(p){const out=[],have=new Set(p.files.map(f=>f.path));p.files.filter(f=>/\.html?$/i.test(f.path)).forEach(f=>{const re=/(?:href|src)=["']([^"':#?]+\.(?:html?|css|m?js))["']/gi;let m;while((m=re.exec(f.text))){const t=norm(m[1]);if(!/^(https?:)?\/\//.test(m[1])&&!have.has(t))out.push(f.path+" links to "+t+", which is not in the project")}});return [...new Set(out)]}
function runPage(html,ms){return new Promise(res=>{const fr=document.createElement("iframe");fr.setAttribute("sandbox","allow-scripts");fr.style.cssText="position:fixed;left:-4000px;top:0;width:390px;height:700px;opacity:0;pointer-events:none";fr.setAttribute("aria-hidden","true");const errs=[];let done=false;
 const on=e=>{if(e.source!==fr.contentWindow||!e.data||!e.data.yck)return;if(e.data.err&&errs.length<12)errs.push(String(e.data.err).slice(0,300));if("blank" in e.data){if(e.data.blank)errs.push("the page shows nothing (blank): content is hidden or never rendered");setTimeout(fin,200)}};
 const fin=()=>{if(done)return;done=true;removeEventListener("message",on);fr.remove();res([...new Set(errs)])};
 addEventListener("message",on);fr.srcdoc=html;document.body.append(fr);setTimeout(fin,ms||4000)})}
async function check(p){const errs=missing(p);for(const f of p.files.filter(f=>/\.html?$/i.test(f.path)).slice(0,6)){(await runPage(bundle(p,f.path,true))).forEach(e=>errs.push(f.path+": "+e))}return errs}
let shown=null;
function openProject(p,page){shown=p;watch=null;const h=bundle(p,page||"index.html",true);X().openRaw(h,bundle(p,"index.html",false),{name:slug(p.name)+".zip",blob:zip(withReadme(p).map(f=>({path:slug(p.name)+"/"+f.path,text:f.text})))})}
addEventListener("message",e=>{const s=$("#site");if(!shown||!s||e.source!==s.contentWindow||!e.data||!e.data.yck||!e.data.nav)return;if(fileOf(shown,e.data.nav))s.srcdoc=bundle(shown,e.data.nav,true)});

/* ---------- blank-page guard (2026-12-25) ----------
   Causes seen: reply cut off by the token limit (no </html>, open <script>), markdown fences left in, a script error
   before anything renders (often localStorage, which throws in the sandboxed preview), content kept at opacity:0 until a
   scroll/IntersectionObserver animation runs, a dark page whose body is hidden until JS adds a class. */
const SAFE_CSS='html,body{opacity:1!important;visibility:visible!important}.reveal,.fade-in,.fade-up,.fade,.rv,[data-aos],.animate,.animate-on-scroll,.hidden-until-loaded,.js-hidden{opacity:1!important;transform:none!important;visibility:visible!important}';
const SHIM=`<script>(function(){function M(){var d={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},setItem:function(k,v){d[k]=String(v)},removeItem:function(k){delete d[k]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}}["localStorage","sessionStorage"].forEach(function(n){try{window[n].getItem("x")}catch(e){try{Object.defineProperty(window,n,{value:M(),configurable:true})}catch(x){}}});try{document.cookie}catch(e){try{var c="";Object.defineProperty(document,"cookie",{get:function(){return c},set:function(v){c=String(v)},configurable:true})}catch(x){}}})()<\/script>`;
const BLANK=`<script>(function(){function vis(){var b=document.body;if(!b)return 0;var n=0,a=b.getElementsByTagName("*");for(var i=0;i<a.length&&n<2;i++){var e=a[i];if(/^(SCRIPT|STYLE|LINK|META|NOSCRIPT|TEMPLATE|HEAD|TITLE)$/.test(e.tagName)||e.id==="yai-wm")continue;var r=e.getBoundingClientRect();if(r.width<4||r.height<4||r.bottom<0||r.right<0)continue;var s=getComputedStyle(e);if(s.visibility==="hidden"||s.display==="none")continue;var o=1,p=e;while(p&&p.nodeType===1){var ps=getComputedStyle(p);o*=+ps.opacity;if(o<0.05)break;p=p.parentElement}if(o<0.05)continue;var t=(e.innerText||"").trim();if((t&&e.children.length<8)||/^(IMG|SVG|CANVAS|VIDEO|INPUT|BUTTON|IFRAME|svg)$/i.test(e.tagName))n++}return n}
function force(){var st=document.createElement("style");st.id="yai-force";st.textContent="${SAFE_CSS}";(document.head||document.documentElement).appendChild(st);var a=document.querySelectorAll("body, body *");for(var i=0;i<a.length;i++){var e=a[i];if(/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(e.tagName))continue;var s=getComputedStyle(e);if(+s.opacity<0.05){e.style.setProperty("opacity","1","important");e.style.setProperty("transform","none","important")}if(s.visibility==="hidden")e.style.setProperty("visibility","visible","important");if(e===document.body&&s.display==="none")e.style.setProperty("display","block","important")}}
function run(){var ok=vis(),forced=false;if(!ok){force();forced=true;ok=vis()}if(window.__yaiGuard)return;try{parent.postMessage({yck:1,blank:!ok,forced:forced,text:(document.body&&document.body.innerText||"").trim().length},"*")}catch(e){}}
if(document.readyState==="complete")setTimeout(run,1200);else addEventListener("load",function(){setTimeout(run,1200)});setTimeout(function(){if(!window.__yckRan){window.__yckRan=1}},0)})()<\/script>`;
/* tidy an AI reply's HTML: drop fences/prose around it, close what a cut-off reply left open */
function clean(h){h=String(h||"").replace(/^\uFEFF/,"");h=h.replace(/^[ \t]*```[\w-]*[ \t]*$/gm,"");const i=h.search(/<!doctype|<html[\s>]|<head[\s>]|<body[\s>]/i);if(i>0)h=h.slice(i);
 const open=(t)=>(h.match(new RegExp("<"+t+"\\b","gi"))||[]).length-(h.match(new RegExp("</"+t+">","gi"))||[]).length;
 if(open("script")>0){h=h.replace(/<script\b[^>]*>(?![\s\S]*<\/script>)[\s\S]*$/i,m=>m+"\n<\/script>")}
 if(open("style")>0)h+="\n</style>";
 const tail=h.slice(-400).toLowerCase();if(!/<\/body>/.test(tail)&&!/<\/body>/i.test(h))h+="\n</body>";if(!/<\/html>/i.test(h))h+="\n</html>";
 if(!/<meta[^>]+charset/i.test(h))h=/<head[^>]*>/i.test(h)?h.replace(/<head[^>]*>/i,m=>m+'<meta charset="utf-8">'):'<meta charset="utf-8">'+h;return h}
function truncated(h){h=String(h||"").trim();if(!h)return false;if(!/<\/html>\s*$/i.test(h)&&!/<\/body>\s*$/i.test(h))return true;const c=t=>(h.match(new RegExp("<"+t+"\\b","gi"))||[]).length>(h.match(new RegExp("</"+t+">","gi"))||[]).length;return c("script")||c("style")}
/* no-JS fallback kept in the saved file: a style that shows animated content + a tiny guard that un-hides everything if the page is still empty after load */
function addSafe(h){if(/id="yai-safe"/.test(h))return h;const st='<style id="yai-safe">'+SAFE_CSS+'</style>',g=BLANK.replace("<script>","<script id=\"yai-guard\">").replace("if(window.__yaiGuard)return;","return;");h=/<\/head>/i.test(h)?h.replace(/<\/head>/i,st+"</head>"):st+h;return /<\/body>(?![\s\S]*<\/body>)/i.test(h)?h.replace(/<\/body>(?![\s\S]*<\/body>)/i,g+"</body>"):h+g}
function persistSafe(orig){const c=X(),cur=c&&c.cur();if(!cur)return;const m=[...cur.msgs].reverse().find(m=>m.role==="assistant"&&c.getHtml(m.content)===orig);if(!m||/id="yai-safe"/.test(orig))return;m.content=m.content.replace(orig,addSafe(orig));c.saveP();if(watch)watch.orig=c.getHtml(m.content)}
/* what the preview runs: storage shim + error/nav hook first, blank check last */
function prep(h){h=String(h);const top=SHIM+HOOK;h=/<head[^>]*>/i.test(h)?h.replace(/<head[^>]*>/i,m=>m+top):top+h;return /<\/body>(?![\s\S]*<\/body>)/i.test(h)?h.replace(/<\/body>(?![\s\S]*<\/body>)/i,BLANK+"</body>"):h+BLANK}
let watch=null;const autoDone=new Set();
function watchSite(orig){watch={orig,errs:[],at:Date.now()};fixBtn(false)}
function fixBtn(on){const bar=$("#view .bar2");if(!bar)return;let b=$("#yckFix");if(!b){b=document.createElement("button");b.id="yckFix";b.type="button";b.textContent="🩹 Fix blank page";b.style.cssText="background:#dc2626;color:#fff;border:0";b.onclick=()=>{if(watch)repair(watch.orig,watch.errs,false)};bar.prepend(b)}b.style.display=on?"":"none"}
const REPAIRSYS="You fix websites that show a blank page. Return the FULL corrected HTML file in one ```html code block, then one short sentence saying what was wrong. Keep the design, text and features. Make sure: all content is visible without waiting for JavaScript, scrolling or animations (never opacity:0, visibility:hidden or display:none on content until a script runs); a JavaScript error cannot stop the page from showing (wrap risky code in try/catch, check elements exist); every tag is closed; localStorage use is in try/catch; text has good contrast with its background.";
const rkey=h=>h.length+":"+h.slice(0,200)+h.slice(-200);
async function repair(orig,errs,auto){const c=X();if(!c)return;const k=rkey(orig);if(auto){if(autoDone.has(k))return fixBtn(true);autoDone.add(k)}
 const go=async()=>{let nh=addSafe(orig),why="I added a safety style so the content always shows.";
  if(orig.length<=10500){try{c.think(true);const out=await ask(REPAIRSYS,"This page shows up blank (empty) in the preview."+(errs.length?" Errors:\n- "+errs.slice(0,6).join("\n- "):" There were no script errors, so content is probably hidden or never rendered.")+"\n\n```html\n"+orig+"\n```");c.think(false);const h=c.getHtml(out)||(/<(html|body)/i.test(out)?code1(out):"");if(h&&h.length>60&&/<(body|html|div|main|h1|canvas)/i.test(h)){nh=addSafe(clean(h));why=(out.split(/```/).pop()||"").trim().slice(0,200)||"Fixed the blank page."}}catch(e){c.think(false);console.warn("yck repair",e&&e.message||e);if(e&&e.lp){c.bubble("a",String(e.message));return}}}
  autoDone.add(rkey(nh));fixBtn(false);
  const cur=c.cur();if(cur){const m=[...cur.msgs].reverse().find(m=>m.role==="assistant"&&c.getHtml(m.content)===orig);if(m){m.content=m.content.replace(orig,nh);if(!/Fixed the blank page|safety style/.test(m.content))m.content=m.content.replace(/```html/i,"🩹 "+why.replace(/[`]/g,"")+"\n```html");c.saveP();c.render()}}
  c.showSite(nh)};
 if(auto){for(let i=0;i<40&&c.isBusy();i++)await new Promise(r=>setTimeout(r,500))}c.task(go)}
addEventListener("message",e=>{const s=$("#site");if(!watch||!s||e.source!==s.contentWindow||!e.data||!e.data.yck)return;const d=e.data;
 if(d.err&&watch.errs.length<12)watch.errs.push(String(d.err).slice(0,300));
 if("blank" in d){if(!d.blank){fixBtn(false);if(d.forced)persistSafe(watch.orig);return}repair(watch.orig,watch.errs,true)}});

/* ---------- Big project ---------- */
const BIGRE=/\b(big project|multi[- ]?(page|file)|several (pages|apps|files)|many apps|lots of apps|(2|3|4|5|6|two|three|four|five|six) (apps|pages|games)|full (app|project|web ?app)|whole project|with (a |an )?(settings|login|about|contact|profile|dashboard|admin) page|separate (pages|files))\b/i;
const CHANGE=/\b(add|change|make|remove|delete|rename|fix|update|edit|put|replace|move|use|turn|improve|redesign|style|create|build|give|let)\b/i;
function bigOn(){return localStorage.getItem("yai-big")==="1"}
function wants(q,cur){if(!X())return false;if(cur&&cur.proj){if(/^(hi+|hey+|hello+|yo|thanks?( you)?|thank you|ok(ay)?|cool|nice|great|wow|bye|good (morning|night|afternoon|evening))[\s!.?]*$/i.test(q.trim()))return false;if(onlyExtras(q))return "extras";return CHANGE.test(q)||!/\?\s*$/.test(q.trim())?"edit":false}
 if(cur&&cur.bigAsk)return "answer";return bigOn()||BIGRE.test(q)?"new":false}
const PLANSYS=`You plan multi-file web projects that run in a browser with plain HTML, CSS and JavaScript (no npm, no build step, no server; a CDN library only if truly needed). Reply ONLY with JSON, no prose:
{"restate":"one line saying back exactly what the user wants, including every extra ask (GitHub, download, colours, pages)","question":null,"name":"Project name","desc":"one sentence","files":[{"path":"index.html","about":"what this file holds"}],"steps":["short build steps"]}
"question" is null unless key information is missing so you would have to guess the main subject; then {"q":"one short question","chips":["3 or 4 short answers"]} and files may be empty.
FILES: 2 to 8. index.html first, then one shared style.css and app.js, then extra pages (e.g. settings.html) or one .js file per big feature. Keep each file under about 250 lines. Pages link to each other with relative links and share style.css. If they want several separate apps, make index.html a hub that links to one page per app (e.g. calculator.html, todo.html) plus a shared style.css. Use the conversation's earlier details (names, colours, choices).`;
const EDITSYS=`You plan a change to an existing multi-file web project (plain HTML, CSS, JavaScript). Reply ONLY with JSON, no prose:
{"restate":"one line saying back the change, including every extra ask","question":null,"files":[{"path":"settings.html","action":"add","about":"what to write"},{"path":"index.html","action":"edit","about":"what to change"}]}
Edit only the files the change needs (1 to 5). A new page needs action add and usually an edit to the pages that link to it (nav) and maybe style.css. "question" is null unless the change is impossible to understand; then {"q":"one short question","chips":["3 or 4 short answers"]}. Never start the project over.`;
const FILESYS=`You are Yathin AI's coding agent writing ONE file of a multi-file web project. Reply with ONLY the complete file in one code block (\`\`\`html, \`\`\`css or \`\`\`js), nothing else. Complete runnable code: no placeholders, "...", or TODOs. Use exactly the file names from the plan in links and script/style tags (<link rel="stylesheet" href="style.css">, <script src="app.js" defer></script>), and the same ids, classes and function names the other files use. Every page has the same nav linking to the other pages. Mobile-first, accessible (labels, alt text, buttons, contrast 4.5:1), no external paid APIs or keys, no password or payment forms, no invented image URLs (use CSS, emoji or inline SVG). JavaScript must not throw if an element is missing on a page (check before using it).`;
const FIXSYS=`You fix bugs in a multi-file web project. The project was run in a browser and these problems were found. Find the root cause and fix it. Reply ONLY with the corrected files, each as a line "FILE: path" followed by one code block with the complete file. Change as few files as possible. No placeholders.`;
function outline(f){const t=f.text,o=[];const add=(re,lab)=>{const s=new Set();let m;while((m=re.exec(t))&&s.size<40)s.add(m[1]);if(s.size)o.push(lab+": "+[...s].join(", "))};
 if(/\.html?$/i.test(f.path)){add(/\bid=["']([\w-]+)/g,"ids");add(/\bclass=["']([\w -]+)/g,"classes");add(/href=["']([\w\-.\/]+\.html)/g,"links")}
 else if(/\.css$/i.test(f.path))add(/(?:^|\})\s*([^{}@]{1,60}?)\s*\{/gm,"selectors");
 else add(/(?:function\s+([\w$]+)|(?:const|let|var)\s+([\w$]+)\s*=\s*(?:\(|async|function))/g,"functions");
 return o.join("\n")||t.slice(0,400)}
function ctxFiles(p,target,budget){let out="",left=budget;const fs=p.files.filter(f=>f.path!==target);
 for(const f of fs){const full="--- "+f.path+" ---\n"+f.text+"\n";if(full.length<=Math.min(left,3500)){out+=full;left-=full.length}else{const o="--- "+f.path+" (outline) ---\n"+outline(f)+"\n";if(o.length<=left){out+=o;left-=o.length}}}
 return out}
function code1(out){const m=String(out).match(/```[\w.+-]*\s*\n([\s\S]*?)```/);if(m)return m[1].replace(/\s+$/,"")+"\n";const u=String(out).match(/```[\w.+-]*\s*\n([\s\S]*)$/);return (u?u[1]:String(out)).trim()+"\n"}
function fileBlocks(out){const r=[],re=/FILE:\s*`?([\w\-.\/]+)`?\s*\n+```[\w.+-]*\s*\n([\s\S]*?)```/g;let m;while((m=re.exec(out)))r.push({path:norm(m[1]),text:m[2].replace(/\s+$/,"")+"\n"});return r}
function notes(cur,q){const u=(cur&&cur.msgs||[]).filter(m=>m.role==="user"&&m.content!==q).slice(-6).map(m=>"- "+String(m.content).slice(0,300));return u.length?"EARLIER IN THIS CHAT the user said:\n"+u.join("\n")+"\n":""}
async function ask(sys,user,json){const msgs=[{role:"system",content:sys},{role:"user",content:user.slice(0,11000)}];if(json)msgs.json=true;let out="";for await(const t of X().stream(msgs))out+=t;return out}
function safePath(s){s=norm(s).toLowerCase().replace(/[^a-z0-9_\-.\/]/g,"-");return /^[a-z0-9][\w\-\/]{0,50}\.(html|css|js)$/.test(s)&&!s.includes("..")?s:""}
function cleanPlan(j,edit){if(!j||typeof j!=="object")return null;const files=(Array.isArray(j.files)?j.files:[]).map(f=>({path:safePath(f&&f.path),about:String(f&&f.about||"").slice(0,200),action:edit?(f&&f.action==="add"?"add":f&&f.action==="delete"?"delete":"edit"):"add"})).filter(f=>f.path);
 const seen=new Set(),fl=files.filter(f=>!seen.has(f.path)&&seen.add(f.path)).slice(0,edit?5:8);
 if(!edit&&fl.length&&!fl.some(f=>f.path==="index.html"))fl.unshift({path:"index.html",about:"home page",action:"add"});
 if(!edit&&fl[0]&&fl[0].path!=="index.html"){const i=fl.findIndex(f=>f.path==="index.html");fl.unshift(fl.splice(i,1)[0])}
 const qn=j.question&&j.question.q?{q:String(j.question.q).slice(0,200),chips:(Array.isArray(j.question.chips)?j.question.chips:[]).slice(0,4).map(c=>String(c).slice(0,60))}:null;
 return{restate:String(j.restate||"").slice(0,300),question:qn,name:String(j.name||"").slice(0,60),desc:String(j.desc||"").slice(0,200),files:fl,steps:(Array.isArray(j.steps)?j.steps:[]).slice(0,8).map(s=>String(s).slice(0,160))}}
function treeHTML(files,state){return `<ul class="yck-tree">${files.map(f=>{const s=state&&state[f.path]||"";return `<li class="${s}"><span class="yck-st" aria-hidden="true">${s==="done"?"✓":s==="doing"?"⏳":s==="fixed"?"🔧":"·"}</span><code>${esc(f.path)}</code>${f.action==="edit"?" <i>(edit)</i>":f.action==="delete"?" <i>(delete)</i>":""}${f.about?` <small>${esc(f.about)}</small>`:""}</li>`}).join("")}</ul>`}

/* step 1: plan (or a question) */
async function planStep(q,kind){const c=X(),cur=c.cur(),edit=kind==="edit";
 let req=q;if(kind==="answer"&&cur.bigAsk){req=cur.bigAsk.q+"\nAnswer to your question ("+cur.bigAsk.question+"): "+q;delete cur.bigAsk}
 const user=edit?`PROJECT: ${cur.proj.name}\nFILES NOW:\n${cur.proj.files.map(f=>"- "+f.path+(f.about?": "+f.about:"")).join("\n")}\n${notes(cur,q)}\nCHANGE REQUEST: ${req}`:`${notes(cur,q)}REQUEST: ${req}`;
 let j=null;for(let i=0;i<2&&!j;i++){j=cleanPlan(c.getJson(await ask(edit?EDITSYS:PLANSYS,user,true)),edit);if(j&&!j.question&&!j.files.length)j=null}
 c.think(false);
 if(!j){const t="The plan didn't come out right. Try saying it a little differently, like \"a 3-page site for my bike club with a calendar page\".";c.bubble("a",t);cur.msgs.push({role:"assistant",content:t});c.saveP();return}
 if(j.question){const t=(j.restate?"**Got it:** "+j.restate+"\n\n":"")+j.question.q;const b=c.bubble("a",t);cur.msgs.push({role:"assistant",content:t});cur.bigAsk={q:req,question:j.question.q,kind:edit?"edit":"new"};c.saveP();
  chips(b,j.question.chips.map(x=>[x,x]),v=>c.sendText(v));return}
 cur.bigPlan={req,edit,restate:j.restate,name:j.name||(cur.proj&&cur.proj.name)||"My project",desc:j.desc||(cur.proj&&cur.proj.desc)||"",files:j.files,steps:j.steps};
 const t=`**Got it:** ${j.restate||req}`;const m={role:"assistant",content:t+"\n(Plan: "+j.files.map(f=>f.path).join(", ")+")",bigPlan:1};cur.msgs.push(m);c.saveP();planCard(c.bubble("a",t),cur)}
function planCard(box,cur){const p=cur.bigPlan;if(!p){return}const w=document.createElement("div");w.className="yck-plan";
 const draw=()=>{w.innerHTML=`<b>${p.edit?"Change plan":"Plan"}: ${esc(p.name)}</b>${treeHTML(p.files)}${p.steps&&p.steps.length?`<ol class="yck-steps">${p.steps.map(s=>`<li>${esc(s)}</li>`).join("")}</ol>`:""}<p class="yck-cost">${p.files.length} step${p.files.length>1?"s":""} (one per file) + a test run. Each step uses Looops like one message.</p><div class="yck-row"><button type="button" class="btn yck-go">✅ Build it</button><button type="button" class="btn yck-ed">✏️ Edit plan</button><button type="button" class="btn yck-no">Cancel</button></div>`;
  w.querySelector(".yck-go").onclick=()=>{w.querySelectorAll("button").forEach(b=>b.disabled=true);X().task(()=>build(cur))};
  w.querySelector(".yck-no").onclick=()=>{delete cur.bigPlan;X().saveP();w.innerHTML="<i>Plan cancelled.</i>"};
  w.querySelector(".yck-ed").onclick=()=>{w.innerHTML=`<label class="yck-lab">One file per line: <code>path - what it holds</code><textarea class="yck-ta" rows="${Math.min(10,p.files.length+2)}">${esc(p.files.map(f=>f.path+" - "+(f.action==="edit"?"edit: ":"")+f.about).join("\n"))}</textarea></label><div class="yck-row"><button type="button" class="btn yck-sv">Save plan</button></div>`;
   w.querySelector(".yck-sv").onclick=()=>{const fl=w.querySelector("textarea").value.split("\n").map(l=>{const m=l.match(/^\s*([^\s-][^\s]*)\s*(?:[-:–]\s*(.*))?$/);if(!m)return null;const path=safePath(m[1]);if(!path)return null;let about=(m[2]||"").trim(),action=p.edit?(cur.proj&&cur.proj.files.some(f=>f.path===path)?"edit":"add"):"add";about=about.replace(/^edit:\s*/i,"");return{path,about,action}}).filter(Boolean).slice(0,8);if(fl.length){p.files=fl;X().saveP()}draw()}}};
 draw();box.append(w)}

/* step 2..n: one file per request, then run + auto-fix */
async function build(cur){const c=X(),p=cur.bigPlan;if(!p)return;c.think(false);const kid=c.isKid();
 const proj=p.edit&&cur.proj?{name:cur.proj.name,desc:cur.proj.desc,files:cur.proj.files.map(f=>({...f}))}:{name:p.name,desc:p.desc,files:[]};
 const todo=p.files.filter(f=>f.action!=="delete"),st={},box=c.bubble("a","");box.classList.add("yck-build");
 const all=()=>{const L=[...proj.files.map(f=>({path:f.path,about:f.about}))];todo.forEach(f=>{if(!L.some(x=>x.path===f.path))L.push(f)});return L};
 const draw=msg=>{box.innerHTML=`<b>Building ${esc(proj.name)}</b>${treeHTML(all(),st)}<p class="yck-status" role="status">${esc(msg||"")}</p>`;c.scroll()};
 p.files.filter(f=>f.action==="delete").forEach(f=>{proj.files=proj.files.filter(x=>x.path!==f.path)});
 const done=new Set(p.done||[]);todo.forEach(f=>{if(done.has(f.path))st[f.path]="done"});
 try{
  for(const f of todo){if(done.has(f.path))continue;st[f.path]="doing";draw("Writing "+f.path+"…");
   const old=proj.files.find(x=>x.path===f.path);
   const plan=all().map(x=>"- "+x.path+": "+(x.about||"")).join("\n");
   const user=`PROJECT: ${proj.name}${proj.desc?" - "+proj.desc:""}\nREQUEST: ${p.req}\n${notes(cur,p.req)}PLAN (all files):\n${plan}\n\n${old?"CURRENT "+f.path+":\n"+old.text.slice(0,6000)+"\n\n":""}OTHER FILES:\n${ctxFiles(proj,f.path,old?3500:7000)}\nNow write the complete file ${f.path}${f.about?" ("+f.about+")":""}.${old?" Apply this change and return the FULL updated file: "+f.about:""}`;
   const txt=code1(await ask(FILESYS+(kid?" The user is a child: keep it kid-friendly, no contact forms or personal info.":""),user));
   if(old){old.text=txt;old.about=old.about||f.about}else proj.files.push({path:f.path,text:txt,about:f.about});
   st[f.path]="done";done.add(f.path);p.done=[...done];cur.proj=Object.assign(cur.proj||{},proj,{files:proj.files});c.saveP()}
  /* run it and fix */
  let errs=[];for(let round=0;round<=2;round++){draw(round?"Testing the fix…":"Running it to check for errors…");errs=await check(proj);if(!errs.length||round===2)break;
   draw("Found "+errs.length+" problem"+(errs.length>1?"s":"")+", fixing (round "+(round+1)+" of 2)…");
   const user=`PROJECT: ${proj.name}\nPROBLEMS:\n${errs.slice(0,10).map(e=>"- "+e).join("\n")}\n\nFILES:\n${ctxFiles(proj,"",9000)}`;
   const fx=fileBlocks(await ask(FIXSYS,user));fx.forEach(b=>{const path=safePath(b.path);if(!path)return;const o=proj.files.find(x=>x.path===path);if(o)o.text=b.text;else proj.files.push({path,text:b.text,about:"added by a fix"});st[path]="fixed"});
   if(!fx.length)break}
  cur.proj={name:proj.name,desc:proj.desc,files:proj.files,req:p.req};delete cur.bigPlan;
  const n=proj.files.length,ex=extrasText(p.req+" "+(p.restate||""),"",kid);
  const summary=`${p.edit?"Updated":"Built"} **${proj.name}**: ${n} file${n>1?"s":""} (${proj.files.map(f=>f.path).join(", ")}).`+(errs.length?`\n⚠️ ${errs.length} problem${errs.length>1?"s are":" is"} still there after 2 fix rounds: ${errs.slice(0,3).join("; ")}. Tell me what's wrong and I'll fix it.`:"\nI ran it and found no errors.")+(ex?"\n"+ex:"");
  const m={role:"assistant",content:summary,proj:1};cur.msgs.push(m);c.saveP();box.classList.remove("yck-build");restore(box,m);openProject(cur.proj)}
 catch(e){const msg=String(e&&e.message||e);cur.proj=cur.proj&&cur.proj.files.length?cur.proj:(proj.files.length?Object.assign({},proj):cur.proj);c.saveP();
  draw("");const s=box.querySelector(".yck-status");s.innerHTML=esc((e&&e.lp?msg:"Stopped: "+msg)+" Finished files are saved. ");const b=document.createElement("button");b.type="button";b.className="btn";b.textContent="▶ Continue building";b.onclick=()=>{b.disabled=true;X().task(()=>build(cur))};s.append(b)}}
/* a finished project message (also used when the chat is re-opened) */
function restore(box,m){const c=X(),cur=c.cur();box.innerHTML=c.fmt(m.content);if(!cur||!cur.proj)return;box.insertAdjacentHTML("beforeend",treeHTML(cur.proj.files.map(f=>({path:f.path}))));const o=document.createElement("button");o.type="button";o.className="btn";o.textContent="▶ Open project";o.onclick=()=>openProject(cur.proj);box.append(o);tools(box,()=>cur.proj);if(cur.bigPlan&&m.bigPlan)planCard(box,cur)}
function restorePlan(box,m){const c=X(),cur=c.cur();if(cur&&cur.bigPlan&&m===cur.msgs.filter(x=>x.bigPlan).pop())planCard(box,cur)}
/* entry from send(): kind = new | edit | answer | extras */
async function run(q,kind){const c=X(),cur=c.cur();
 if(kind==="extras"){c.think(false);const t=extrasText(q,"",c.isKid())||"Here's your project.";const m={role:"assistant",content:t,proj:1};cur.msgs.push(m);c.saveP();restore(c.bubble("a",""),m);return}
 if(kind==="answer"&&cur.bigAsk&&cur.bigAsk.kind==="edit")kind="edit";
 await planStep(q,kind)}

/* Big project switch in Code mode */
function bigBtn(){const row=$("#lvlRow");if(!row||$("#bigBtn"))return;const b=document.createElement("button");b.type="button";b.id="bigBtn";b.title="Plan first, then build a multi-file project one file at a time";
 const sync=()=>{const on=bigOn();b.textContent=on?"🧱 Big project: on":"🧱 Big project";b.setAttribute("aria-pressed",on?"true":"false");b.classList.toggle("on",on);b.style.display=X()&&X().mode()==="code"&&!document.body.classList.contains("kz-on")?"":"none"};
 b.onclick=()=>{localStorage.setItem("yai-big",bigOn()?"0":"1");sync()};row.append(b);sync();setInterval(sync,700)}
const css=document.createElement("style");css.textContent=`.yck-tools,.yck-chips{display:flex;flex-wrap:wrap;gap:0 2px}.yck-chip.on{background:#ede9fe;border-color:#7c3aed}.yck-pick{margin-top:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;font:13px Geist,sans-serif}.yck-pick select{padding:6px 10px;border-radius:10px;border:1px solid #ccc;font:inherit}
.yck-toast{position:fixed;left:50%;bottom:110px;transform:translateX(-50%);background:#1f2937;color:#fff;padding:10px 16px;border-radius:14px;z-index:99999;font:14px Geist,sans-serif;max-width:90vw}
.yck-modal{position:fixed;inset:0;background:rgba(15,10,40,.45);display:flex;align-items:center;justify-content:center;z-index:99998;padding:16px}.yck-card{background:#fff;color:#1e1b2e;border-radius:20px;padding:20px 22px;max-width:440px;width:100%;font:15px/1.5 Geist,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.25)}.yck-card h3{margin:0 0 8px}.yck-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.yck-card .btn{display:inline-block;padding:8px 14px;border-radius:999px;border:1px solid #ddd;background:#fff;color:#1e1b2e;font:600 13px Geist,sans-serif;cursor:pointer;text-decoration:none}.yck-code{font:700 22px ui-monospace,monospace;letter-spacing:2px}
.yck-tree{list-style:none;margin:8px 0;padding:10px 12px;border-radius:14px;background:rgba(124,58,237,.06);font:13px Geist,sans-serif}.yck-tree li{padding:2px 0}.yck-tree small{color:#6b7280}.yck-tree li.done .yck-st{color:#059669}.yck-tree li.doing{font-weight:600}.yck-st{display:inline-block;width:1.4em}.yck-steps{margin:4px 0 0 0;padding-left:20px;font-size:13px}.yck-cost{font-size:12.5px;color:#6b7280;margin:6px 0 0}.yck-ta{display:block;width:100%;box-sizing:border-box;margin-top:6px;font:13px ui-monospace,monospace;border-radius:12px;border:1px solid #ccc;padding:8px}.yck-lab{font:13px Geist,sans-serif}
#bigBtn{border:1px solid rgba(124,58,237,.35);background:rgba(255,255,255,.7);border-radius:999px;padding:5px 12px;font:600 12.5px Geist,sans-serif;cursor:pointer;color:#5b21b6}#bigBtn.on{background:#7c3aed;color:#fff}
body[data-theme=night] .yck-tree{background:rgba(255,255,255,.08)}body[data-theme=night] .yck-tree small,body[data-theme=night] .yck-cost{color:#cbd5e1}body[data-theme=night] #bigBtn:not(.on){background:rgba(255,255,255,.1);color:#ddd6fe}`;
document.head.append(css);
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",()=>setTimeout(bigBtn,0));else setTimeout(bigBtn,0);
window.YCK={clean,truncated,prep,addSafe,watchSite,repair,SAFE_CSS,asks,noTopic,siteWord,onlyExtras,TOPICS,extrasText,chips,tools,fromHtml,zip,dlZip,withReadme,copyText,saveGH,ghCfg,ghOn,bundle,check,missing,runPage,openProject,wants,run,build,restore,restorePlan,cleanPlan,code1,fileBlocks,slug,bigBtn,v:1};
})();
