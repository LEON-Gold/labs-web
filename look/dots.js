// One flock. Coordinates are CSS pixels until the last line of the vertex shader.
(() => {
  const tau = 2 * Math.PI, clamp = x => Math.max(0, Math.min(1, x));
  function walk(w, h, radius, step) {
    const r = Math.min(w / 2, h / 2, radius), a = w - 2*r, b = h - 2*r, arc = tau*r/4;
    const length = 2*(a+b)+4*arc, n = Math.ceil(length/step), out = [];
    const sides = [[r,0,1,0,a,w-r,r],[w,r,0,1,b,w-r,h-r],[w-r,h,-1,0,a,r,h-r],[0,h-r,0,-1,b,r,r]];
    for (let i=0; i<n; i++) {
      let d = i*length/n;
      for (let j=0; j<4; j++) {
        const [x,y,u,v,l,cx,cy] = sides[j];
        if (d<=l) { out.push([x+d*u,y+d*v]); break; }
        d -= l;
        if (d<arc) {
          const t = (j-1)*tau/4+d/r;
          out.push([cx+r*Math.cos(t),cy+r*Math.sin(t)]); break;
        }
        d -= arc;
      }
    }
    return out;
  }

  // Reserve one per shape before distributing the rest by length.
  function thin(groups, budget) {
    let count=0, total=0;
    for (const p of groups.values()) if (p.length) { count++; total+=p.length; }
    if (total<=budget) return groups;
    const out=new Map(), scale=Math.max(0,budget-count)/Math.max(1,total-count);
    let sum=0, used=0;
    for (const [k,p] of groups) if (p.length && used<budget) {
      sum+=1+(p.length-1)*scale;
      const n=Math.min(budget,Math.round(sum))-used;
      out.set(k,Array.from({length:n},(_,i)=>p[Math.floor(i*p.length/n)])); used+=n;
    }
    return out;
  }

  function assign(old, next) {
    const spare=[], pairs=[];
    for (const [k,list] of old) for (let i=next.get(k)?.length||0;i<list.length;i++) spare.push(list[i]);
    for (const [k,list] of next) {
      const was=old.get(k);
      for (let i=0;i<list.length;i++) pairs.push([k,was?.[i] || spare.pop(),list[i],!!was?.[i]]);
    }
    return {pairs,spare};
  }
  function fold(x,r) {
    return r-Math.abs(((x+r)%(4*r)+4*r)%(4*r)-2*r);
  }

  const standUntil=2.05;
  const limits=w=>w<900?[7000,160]:[12000,300];
  const stagger=(y,h)=>.15*clamp(y/h);
  function timeline(t,lag=0) {
    const real=clamp((t-.95-lag)/.25), split=clamp(t/.2);
    return {phase:t<.2?'break':t<.95?'flight':t<1.35?'fuse':'rest',
      old:1-split,real,balls:split*(1-real),travel:clamp((t-.2)/(.65+lag))};
  }
  function rim(w,h,r,line) {
    return walk(w-line,h-line,Math.max(0,r-line/2),3.05).map(([x,y])=>[x+line/2,y+line/2]);
  }
  // The full orbit plus the bead radius stays clear of type.
  const safe=(x,y,boxes)=>boxes.every(b=>x<b.left-8 || x>b.right+8 || y<b.top-11 || y>b.bottom+11);
  // Mirror the shader for a tap halfway through a flight.
  function position(a,b,t,seed,cx,cy,spin,halfH=cy) {
    if (t<=0) return a;
    if (t>=1) return b;
    const f=t*t*(3-2*t), lift=Math.sin(Math.PI*f)*Math.min(1,spin), angle=lift*(.7+seed*1.6);
    const x=a[0]+(b[0]-a[0])*f-cx, y=a[1]+(b[1]-a[1])*f-cy;
    const scale=spin===2?cx/halfH:1;
    let u=x*Math.cos(angle)-y*scale*Math.sin(angle)+lift*70*Math.sin(seed*90);
    let v=x/scale*Math.sin(angle)+y*Math.cos(angle)+lift*70*Math.cos(seed*90);
    if (spin===2) {
      const hold=clamp(Math.min(t,1-t)*7);
      u+=(fold(u,cx-7)-u)*hold;
      const inset=cx<450?Math.min(60,halfH*.25):0;
      v+=(fold(v+inset,halfH-7-inset)-inset-v)*hold;
    }
    const light=spin===2?clamp(Math.min(t,1-t)/.09):0;
    const size=Math.max(2.35*light*light*(3-2*light),(a[2]+(b[2]-a[2])*f)*(1+lift*(seed-.4)));
    return [cx+u,cy+v,Math.min(6,size),f<.5?a[3]:b[3]];
  }

  if (typeof document==='undefined') { module.exports={walk,thin,assign,position,limits,timeline,stagger,rim,safe,standUntil}; return; }
  const html=document.documentElement, calm=matchMedia('(prefers-reduced-motion: reduce)');
  if (calm.matches) return;
  const vertex=`#version 300 es
precision highp float;
layout(location=0) in vec4 src;
layout(location=1) in vec4 dst;
layout(location=2) in vec3 ticket;
uniform vec4 view;
uniform vec2 center;
uniform float time, dpr, age, halfH, split;
uniform vec3 palette[6];
out vec3 gold, cut;
out float opacity, polish;
void main(){
  float s=abs(ticket.x), lag=ticket.y;
  bool loose=ticket.x<0.;
  float t=clamp((age-.2)/(.65+lag),0.,1.);
  float spin=ticket.z;
  bool tab=spin>1.5;
  spin=min(1.,spin);

  float f=t*t*(3.-2.*t), lift=sin(3.14159265*f)*spin, angle=lift*(.7+s*1.6);
  vec2 p=mix(src.xy,dst.xy,f)-center;
  float aspect=tab?center.x/halfH:1.;
  p=mat2(cos(angle),sin(angle)/aspect,-sin(angle)*aspect,cos(angle))*p+lift*70.*vec2(sin(s*90.),cos(s*90.));
  if(tab && spin>0.){
    vec2 inset=vec2(0.,center.x<450.?min(60.,halfH*.25):0.);
    vec2 r=vec2(center.x,halfH)-7.-inset;
    vec2 folded=r-abs(mod(p+inset+r,4.*r)-2.*r)-inset;
    p=mix(p,folded,clamp(min(t,1.-t)*7.,0.,1.));
  }
  p+=center;

  float size=min(6.,mix(src.z,dst.z,f)*(1.+lift*(s-.4)));
  if(tab) size=max(size,2.35*smoothstep(0.,.09,min(t,1.-t)));
  float phase=s*120.+time*(.34+s*.42);
  if(loose) p+=vec2(2.,5.)*vec2(sin(phase),cos(phase*.73));
  float fuse=clamp((age-.95-lag)/.25,0.,1.);
  opacity=loose?.55:split*(1.-fuse);
  gold=palette[int(f<.5?src.w:dst.w)];
  polish=0.;
  if(!loose){
    float weld=smoothstep(.75+lag,.96+lag,age);
    polish=.84*weld;
    size=mix(size,min(6.,size*1.52),weld);
    gold=mix(gold,palette[1],lift*.56);
    float flash=1.-smoothstep(.0,.13,abs(p.x/view.z-(1.2-fuse*1.4)));
    gold+=vec3(.55)*flash*weld;
  }
  cut=vec3(step(.5,fract(s*37.)),s*40.+time*(.35+.5*s),s*1.6-.8);
  gl_PointSize=max(1.,size*dpr);
  gl_Position=vec4((p-view.xy)/view.zw*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
}`;
  const fragment=`#version 300 es
precision highp float;
in vec3 gold, cut;
in float opacity, polish;
out vec4 o;
// The bead from reference/ring.js, with two broad lamps for the small points.
vec3 env(vec3 d,float blur){
  float sky=.48+.42*d.y+.38*abs(d.y);
  float key=dot(d,normalize(vec3(-.6,.7,.4)));
  float rim=dot(d,normalize(vec3(.84,.24,-.46)));
  return vec3(sky+3.8*smoothstep(.64-blur,.97,key)+2.4*smoothstep(.77-blur,.99,rim));
}
vec3 neutral(vec3 c) {     // tone curve made for goods: colours stay true, only the brightest lights go to white
  float x = min(c.r, min(c.g, c.b)), o = x < .08 ? x - 6.25 * x * x : .04; c -= o; float p = max(c.r, max(c.g, c.b)); if (p < .76) return c; float n = 1. - .0576 / (p - .52); c *= n / p; return mix(c, vec3(n), 1. - 1. / (.09 * (p - n) + 1.)); }
vec3 srgb(vec3 c) { c = clamp(c, 0., 1.); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
void main(){
  vec2 q=gl_PointCoord*2.-1.; q.y=-q.y;
  float l=dot(q,q); if(l>1.) discard;
  vec3 uGoldB=gold*gold, vCut=cut;
  vec3 n = vec3(q, sqrt(max(0., 1. - l))), n0 = n; float edge = 0.;
  if (vCut.x > .5) {       // cut like a bead: flat faces in rows, every second row moved by half a face; each face throws back another lamp
    float a = vCut.y, b = vCut.z; mat3 M = mat3(cos(a), 0., -sin(a), 0., 1., 0., sin(a), 0., cos(a)) * mat3(1., 0., 0., 0., cos(b), sin(b), 0., -sin(b), cos(b)); vec3 k = M * n; float la = asin(clamp(k.y, -1., 1.)) / .5236, row = floor(la + .5), lc = row * .5236, m = max(3., floor(10. * cos(lc) + .5)), lo = atan(k.z, k.x) / 6.28318 * m + .5 * mod(row, 2.), cell = (floor(lo) + .5 - .5 * mod(row, 2.)) / m * 6.28318;
    vec3 fn = vec3(cos(lc) * cos(cell), sin(lc), cos(lc) * sin(cell)); edge = smoothstep(.36, .5, max(abs(la - row), abs(fract(lo) - .5))); n = normalize(mix(fn * M, n, .16)); }
  vec3 r = reflect(vec3(0., 0., -1.), n), g = uGoldB + (1. - uGoldB) * pow(max(0.,1. - n.z), 5.), c = g * env(r, vCut.x > .5 ? .06 : .035); c = mix(c, c * uGoldB, .35 * (1. - n0.z)); c = c * (1. + 1.1 * vCut.x * step(.9, dot(n, n0))) + g * edge * .10;      // the others are mirrors
  float alpha=opacity*(1.-smoothstep(.62,1.,l));
  o=vec4(mix(srgb(neutral(c)),gold,polish)*alpha,alpha);
}`;

  const $=s=>document.querySelector(s), now=()=>performance.now()/1000;
  let active=false, frame=0, page, menu;
  function stop(error) {
    if (error instanceof Error) console.warn(error);
    active=false; cancelAnimationFrame(frame);
    clearEffects(); html.classList.remove('dots','sp');
    page?.canvas.remove(); menu?.canvas.remove();
    $('#splash')?.remove();
    delete window.DOTS;
  }
  function surface() {
    const canvas=document.createElement('canvas');
    canvas.className='beads'; canvas.setAttribute('aria-hidden','true');
    const gl=canvas.getContext('webgl2',{alpha:true,antialias:false,depth:false});
    if (!gl) return;
    canvas.addEventListener('webglcontextlost',stop);
    const program=gl.createProgram();
    for (const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader=gl.createShader(type);
      gl.shaderSource(shader,src); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    [4,4,3].forEach((size,i)=>{
      gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i,size,gl.FLOAT,false,44,i*16);
    });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    const u={};
    for (const name of ['view','age','center','split','time','dpr','palette','halfH']) u[name]=gl.getUniformLocation(program,name);
    const style=getComputedStyle(html);
    gl.uniform3fv(u.palette,['gold','gold-hi','pale','good','bad','ink'].flatMap(name=>
      style.getPropertyValue('--'+name).trim().match(/[\da-f]{2}/gi).map(x=>parseInt(x,16)/255)));
    let count=0;
    function resize(top,height,width,left=0) {
      const ratio=Math.min(2,devicePixelRatio);
      Object.assign(canvas.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
      const w=Math.round(width*ratio), h=Math.round(height*ratio);
      if (canvas.width!==w) canvas.width=w;
      if (canvas.height!==h) canvas.height=h;
      gl.viewport(0,0,w,h); gl.uniform1f(u.dpr,ratio); gl.uniform4f(u.view,left,top,width,height);
    }

    function upload(data,...bounds) {
      resize(...bounds);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.DYNAMIC_DRAW);
      count=data.length/11;
    }
    function draw(time,offset) {
      if (!count) return;
      const age=time-start;
      gl.uniform1f(u.age,age); gl.uniform1f(u.halfH,halfH);
      gl.uniform1f(u.split,opening || resumed?1:clamp(age/.2));
      gl.uniform2f(u.center,cx,cy-offset);
      gl.uniform1f(u.time,time);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.POINTS,0,count);
    }
    return {canvas,upload,draw};
  }
  // motion.js runs before the menu has been parsed.
  try {
    html.classList.add('dots');
    page=surface(); menu=surface();
    active=!!(page && menu);
  } catch (e) { console.warn(e); }
  if (!active) { html.classList.remove('dots'); return; }

  const cache=new Map();
  function sample(key,build) {
    if (!cache.has(key)) {
      if (cache.size>=256) cache.delete(cache.keys().next().value);
      cache.set(key,build());
    }
    return cache.get(key);
  }
  const stamp=document.createElement('canvas'), ctx=stamp.getContext('2d',{willReadFrequently:true});
  function raster(e,w,h,image) {
    const s=getComputedStyle(e), font=s.fontWeight+' '+s.fontSize+' '+s.fontFamily;
    const str=image?'':Array.from(e.childNodes).filter(n=>n.nodeType===3).map(n=>n.data).join('').trim();
    const sharp=!image && !e.closest('#splash'), scale=sharp && devicePixelRatio>1?1.25:1;
    const W=Math.ceil(w*scale), H=Math.ceil(h*scale);
    return sample(JSON.stringify([image,sharp,scale,W,H,font,s.direction,s.textAlign,str]),()=>{
      stamp.width=W; stamp.height=H;
      if (image) ctx.drawImage(e,0,0,W,H);
      else {
        ctx.scale(scale,scale); ctx.font=font; ctx.direction=s.direction; ctx.textBaseline='alphabetic';
        const middle=s.textAlign==='center', right=s.direction==='rtl';
        ctx.textAlign=middle?'center':right?'right':'left';
        const m=ctx.measureText(str);
        const baseline=(h+(m.fontBoundingBoxAscent-m.fontBoundingBoxDescent || parseFloat(s.fontSize)*.65))/2;
        ctx.fillText(str,middle?w/2:right?w:0,baseline,w);
      }
      const pixels=ctx.getImageData(0,0,W,H).data, out=[];
      for (let y=0;y<H;y++) for (let x=0;x<W;x++) {
        const i=(y*W+x)*4, alpha=pixels[i+3];
        if (alpha<(image?98:62)) continue;
        const light=pixels[i]+pixels[i+1]+pixels[i+2];
        out.push([(x+.5)/scale,(y+.5)/scale,sharp?(1+.56*alpha/255)/scale:image?Math.min(3.8,1.7+h/225):1.3+.7*alpha/255,image?(light>655?5:light>490?1:0):5]);
      }
      const n=image?Math.min(2200,Math.ceil(h*h/60),Math.ceil(out.length/3)):sharp?out.length:Math.ceil(out.length*.68);
      return Array.from({length:n},(_,i)=>out[Math.floor((i+.5)*out.length/n)]);
    });
  }

  function icon(svg,add) {
    const dial=svg.closest('.dial');
    for (const shape of svg.querySelectorAll('path,line,rect,circle,ellipse,polyline,polygon')) {
      if (!dial && getComputedStyle(shape).stroke==='none') continue;
      const m=shape.getScreenCTM();
      if (!m) continue;
      const scale=Math.hypot(m.a,m.b), fg=shape.matches('.fg'), halo=svg.matches('.dots');
      const step=halo?6.4:dial?3.5:1.75;
      const tone=fg?(svg.closest('.hi')?4:shape.matches('.done')?3:1):
        halo?(svg.closest('.works')?0:2):shape.matches('.tr')?2:svg.closest('.on')?1:0;
      const points=sample(shape.outerHTML+'|'+scale+'|'+step,()=>{
        const length=shape.getTotalLength(), end=fg?Math.min(length,parseFloat(shape.getAttribute('stroke-dasharray'))):length;
        const p=[];
        for (let d=0;d<end;d+=step/scale) p.push(shape.getPointAtLength(d));
        return p;
      });
      for (const p of points) add(m.a*p.x+m.c*p.y+m.e,m.b*p.x+m.d*p.y+m.f,dial?(halo?2.4:fg?4:3):1.9,tone);
    }
  }

  const frames='.glass,.btn,.go a,.go button,.round,.info-pill,.o,.ic,.demo,.pill,.chip,.pick button,.phases button,input,textarea,.pull,.cancel,.nav a.on,.st i,.av';
  const letters='#ttl,.dial b,.dl .hrow b,.kpi b,.brand b,.sp-w b,.sp-w small';
  const shapes=frames+','+letters+',.bar,.ubars i,.live i,.leaf img,.brand img,.door>img,.sp-leaf img,svg';
  function path(e) {
    let k='';
    while (!e.id && e.parentElement) {
      let i=0;
      for (let p=e.previousElementSibling;p;p=p.previousElementSibling) i++;
      k='/'+(e.dataset.id||i)+k; e=e.parentElement;
    }
    return e.id+k;
  }
  let top=0,bottom=0;
  function collect(root) {
    const nav=root.matches('.nav'), splash=root.id==='splash', groups=new Map();
    const offset=nav?0:scrollY, low=nav?0:top, high=nav?innerHeight:bottom;
    const nodes=root.querySelectorAll(splash?'.sp-leaf img,.sp-w b,.sp-w small':shapes);
    for (const e of nav?[root,...nodes]:nodes) {
      if (e.closest('.sec:not(.on)')) continue;
      const r=e.getBoundingClientRect(), w=r.width,h=r.height,x=r.left,y=r.top;
      if (!w || !h || y+h+offset<low || y+offset>high || x+w<0 || x>innerWidth) continue;
      const p=[], clip=e.closest('.phases')?.getBoundingClientRect();
      function add(a,b,size,tone) {
        if (b+offset>=low && b+offset<=high && (!clip || (a>=clip.left && a<=clip.right))) p.push([a,b+offset,size,tone]);
      }
      if (e.matches('svg')) {
        if (e.closest('.dial') && !e.matches('.lit')) icon(e,add);
      } else if (e.matches('img,'+letters)) {
        const image=e.matches('img');
        if (image && (!e.naturalWidth || e.closest('.brand'))) continue;
        const tint=e.closest('.hi')?4:e.closest('.gold,.dl,.brand,.sp-w')?1:5;
        for (const a of raster(e,w,h,image)) add(x+a[0],y+a[1],a[2],image?a[3]:tint);
      } else if (e.matches('.bar')) {
        const fill=e.firstElementChild?.getBoundingClientRect().width || 0;
        for (let i=0;i<w;i+=3) add(x+w-i,y+h/2,3,i<fill?1:2);
      } else if (e.matches('.ubars i')) {
        for (let j=0;j<h;j+=4) for (let i=0;i<w;i+=4) add(x+i+2,y+j+2,3.8,1);
      } else if (e.matches('.live i')) add(x+w/2,y+h/2,6,e.closest('.off')?4:3);
      else {
        const style=getComputedStyle(e), line=parseFloat(style.borderTopWidth)||1;
        const rad=Math.min(w/2,h/2,style.borderTopLeftRadius.endsWith('%')?h/2:parseFloat(style.borderTopLeftRadius)||0);
        const tone=e.matches('.gold,.on,.sel')?1:0;
        for (const [a,b] of rim(w,h,rad,line)) add(x+a,y+b,3.2,tone);
      }
      if (p.length) {
        const card=e.closest(parts);
        p.lag=nav || splash?0:stagger(card?.getBoundingClientRect().top??y,innerHeight);
        groups.set(e.matches('.nav a.on')?'M:active':(nav?'M':'P')+path(e),p);
      }
    }
    return groups;
  }

  const parts='.wrap>:not(.sec),.sec.on>:not(.home,.plist,.grid,.kpis,.roster,.links),.home>:not(.side),.side>*,.sec.on>:is(.plist,.grid,.kpis,.roster,.links)>*,#gate.on .door,.nav>*:not(canvas)';
  const root=()=>$('#gate.on')||$('.wrap');
  let start=0,origin=0,cx=0,cy=0,halfH=1,last=0,opening=true,resumed=false,paused=false;
  let moving=false,flock=new Map(),ghost,timer,animations=[];
  const phase=()=>opening?'open':moving?timeline(now()-start).phase:'rest';
  function measure() {
    top=scrollY; bottom=top+innerHeight;
    const groups=collect(root());
    if (!$('#gate.on')) for (const [k,p] of collect($('.nav'))) groups.set(k,p);
    return groups;
  }
  function clearEffects() {
    ghost?.remove(); ghost=null;
    for (const a of animations) a.cancel();
    animations=[]; html.classList.remove('joining');
  }
  function animate(e,frames,duration,delay=0) {
    const a=e.animate(frames,{duration,delay,fill:'both'});
    a.startTime=start*1000;
    animations.push(a);
  }
  function reveal() {
    for (const e of document.querySelectorAll(parts)) {
      const r=e.getBoundingClientRect();
      if (!r.height || r.top>innerHeight || r.bottom<0 || e.parentElement.closest(parts)) continue;
      const lag=e.closest('.nav')?0:stagger(r.top,innerHeight);
      animate(e,[{opacity:0},{opacity:1}],250,950+lag*1000);
      for (const label of e.querySelectorAll('small,p,h2,h3,.hint,.meta,.t,.tx,.role,.sum,.cur,button span'))
        animate(label,[{opacity:0},{opacity:1}],140,1060+lag*1000);
    }
  }
  // An inert copy lasts only through the split. Routes and controls change immediately.
  function copyOld() {
    const layer=document.createElement('div');
    layer.className='split-view'; layer.inert=true; layer.setAttribute('aria-hidden','true');
    layer.positions=[];
    for (const e of $('#gate.on')?[root()]:[root(),$('.nav')]) {
      const c=e.cloneNode(true);
      const strips=e.querySelectorAll('.phases');
      layer.positions.push([c,e.scrollLeft,e.scrollTop]);
      c.querySelectorAll('.phases').forEach((el,i)=>layer.positions.push([el,strips[i].scrollLeft,0]));
      c.querySelectorAll('.sec:not(.on),canvas,script').forEach(n=>n.remove());
      if (e.matches('.wrap')) c.style.top=-scrollY+'px';
      for (const n of c.querySelectorAll('input,textarea')) n.removeAttribute('name');
      c.querySelectorAll('[id]').forEach(n=>{n.dataset.former=n.id;n.removeAttribute('id');});
      if (c.id) { c.dataset.former=c.id; c.removeAttribute('id'); }
      layer.append(c);
    }
    return layer;
  }
  function draw() {
    cancelAnimationFrame(frame);
    if (!active || paused || document.hidden) return;
    const time=now();
    if (ghost && time-start>=.2) { ghost.remove(); ghost=null; }
    if (!opening && moving && time-start>=1.35) return rest();

    if (time-last>=(moving ? .015 : .032)) {
      last=time; page.draw(time,0);
      if (moving) menu.draw(time,origin);
    }
    if (!opening || time-start<1.3) frame=requestAnimationFrame(draw);
  }
  function rest() {
    if (!active || opening) return;
    clearEffects(); moving=false; flock.clear(); menu.canvas.hidden=true;
    const w=html.clientWidth,h=innerHeight,boxes=[],data=[],host=root();
    top=Math.max(0,Math.floor(scrollY-h/2)); bottom=Math.min(top+2*h,Math.max(h,$('.wrap').offsetHeight));
    top=Math.min(top,bottom-h);
    const walker=document.createTreeWalker(host,NodeFilter.SHOW_TEXT),range=document.createRange();
    for (const e of host.querySelectorAll('.glass,.leaf,.brand,.btn,.door,input,textarea,.go,.phases,.pick')) {
      const r=e.getBoundingClientRect(); if (r.height) boxes.push(r);
    }
    for (let n;(n=walker.nextNode());) {
      if (!n.data.trim() || n.parentElement.closest('.glass,.sec:not(.on)')) continue;
      range.selectNodeContents(n); boxes.push(...range.getClientRects());
    }
    const cap=limits(w)[1];
    for (let i=1;i<=cap*5 && data.length<cap*11;i++) {
      const x=w*(i*.618034%1),y=top+(bottom-top)*(i*.754878%1);
      if (!safe(x,y-scrollY,boxes)) continue;
      const p=[x,y,1.5+i%4*.35,0];
      data.push(...p,...p,-(i*.371%1),0,0);
    }
    page.upload(data,top,bottom-top,w); last=-Infinity; draw();
  }
  function sync() {
    if (!active || moving || opening || paused || document.hidden) return;
    clearTimeout(timer); timer=setTimeout(()=>{if (!moving) rest();},20);
  }
  function fly(old,groups,previousScroll) {
    const w=html.clientWidth,h=innerHeight,limit=limits(w)[0],buffers=[[],[]];
    const {pairs,spare}=assign(old,thin(groups,limit)), count=pairs.length;
    const sources=pairs.filter(pair=>pair[1]);
    // Extra beads share the landing place of a neighbour.
    while (count && spare.length && pairs.length<limit) {
      const [k,,b]=pairs[Math.floor((spare.length*.618034%1)*count)];
      pairs.push([k,spare.pop(),b]);
    }
    origin=scrollY; cx=w/2; halfH=h/2; cy=origin+halfH;
    flock=new Map();
    for (const [k,was,b] of pairs) {
      const fixed=k.startsWith('M'),seed=was?.seed||Math.random(),lag=groups.get(k).lag||0;
      const src=was || sources[Math.floor(seed*sources.length)]?.[1];
      const a=src?[src.p[0],src.p[1]-(src.fixed?0:previousScroll)+(fixed?0:origin),src.p[2],src.p[3]]:
        [w*Math.random(),origin+h*Math.random(),2.4,0];
      const spin=opening?1:fixed && src?.fixed?0:2;
      if (!flock.has(k)) flock.set(k,[]);
      flock.get(k).push({a,b,seed,lag,spin,fixed});
      buffers[+fixed].push(...a,...b,seed,lag,spin);
    }
    page.upload(buffers[0],origin,h,w);
    menu.canvas.hidden=!buffers[1].length;
    menu.upload(buffers[1],0,h,w);
    moving=true; start=now()-(resumed ? .2 : 0); last=-Infinity;
    html.classList.add('joining'); draw();
  }
  function turn(paint) {
    if (opening || document.hidden || paused) return paint();
    const scroll=scrollY,age=now()-start,old=new Map();
    resumed=moving && age<1.35;
    if (resumed) {
      for (const [k,list] of flock) old.set(k,list.map(({a,b,seed,lag,spin,fixed})=>({
        p:position(a,b,timeline(age,lag).travel,seed,cx,cy-(fixed?origin:0),spin,halfH),seed,fixed
      })));
    } else {
      for (const [k,list] of thin(measure(),limits(html.clientWidth)[0]))
        old.set(k,list.map(p=>({p,seed:Math.random(),fixed:k.startsWith('M')})));
    }
    clearEffects();
    const copy=resumed?null:copyOld();
    paint();
    try {
      fly(old,measure(),scroll);
      reveal();
      if (copy) {
        ghost=copy; document.body.append(copy);
        for (const [el,x,y] of copy.positions) { el.scrollTop=y; el.scrollLeft=x; }
        animate(copy,[{opacity:1},{opacity:0}],200);
      }
    } catch (e) { stop(e); }
  }
  async function open(loaded) {
    html.classList.add('sp');
    let skip;
    const pressed=new Promise(resolve=>{skip=()=>resolve(true);});
    const events=['pointerdown','keydown'];
    events.forEach(k=>addEventListener(k,skip,true));
    await new Promise(resolve=>addEventListener('DOMContentLoaded',resolve,{once:true}));
    if (!active) return;
    const splash=$('#splash'),nav=$('.nav'),wrap=$('.wrap');
    document.body.append(page.canvas); nav.append(menu.canvas);
    void wrap.offsetWidth;
    const ready=Promise.all([document.fonts.ready,$('#splash img').decode().catch(()=>{})]);
    const changes=new MutationObserver(sync);
    for (const target of [wrap,$('#gate')]) changes.observe(target,{subtree:true,attributes:true,childList:true,characterData:true});
    const cover=()=>{
      paused=!!$('[role=dialog].on,dialog[open]');
      if (paused || document.hidden) cancelAnimationFrame(frame);
      else if (moving) draw(); else sync();
    };
    const dialogs=new MutationObserver(cover);
    document.querySelectorAll('[role=dialog],dialog').forEach(e=>dialogs.observe(e,{attributes:true}));
    document.addEventListener('visibilitychange',cover);
    document.fonts.addEventListener('loadingdone',()=>{cache.clear();sync();});
    document.addEventListener('toggle',sync,true);
    addEventListener('resize',sync);
    document.addEventListener('scroll',e=>{
      if (e.target!==document || (top>0 && scrollY<top+innerHeight*.18) ||
        (bottom<wrap.offsetHeight && scrollY+innerHeight*1.18>bottom)) sync();
    },{capture:true,passive:true});
    calm.addEventListener('change',()=>{if (calm.matches) stop();});
    const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    let fast=await Promise.race([pressed,ready.then(()=>false)]);
    if (!active) return;
    if (!fast) {
      top=scrollY; bottom=top+innerHeight;
      fly(new Map(),collect(splash),scrollY);
      animate(splash,[{opacity:0},{opacity:1}],250,950);
      fast=await Promise.race([pressed,Promise.all([wait(standUntil*1000),Promise.race([loaded,wait(7000)])]).then(()=>false)]);
    }
    events.forEach(k=>removeEventListener(k,skip,true));
    if (!active) return;
    const old=new Map();
    for (const [k,list] of flock) old.set(k,list.map(({b,seed})=>({p:b,seed,fixed:false})));
    clearEffects(); opening=false; html.classList.remove('sp');
    if (fast) { splash.remove(); rest(); return; }
    ghost=splash; splash.style.pointerEvents='none';
    fly(old,measure(),scrollY); reveal();
    animate(splash,[{opacity:1},{opacity:0}],200);
    const handoff=start;
    const finish=()=>{if (active && moving && start===handoff) rest();};
    events.forEach(k=>addEventListener(k,finish,true));
    await wait(1350);
    events.forEach(k=>removeEventListener(k,finish,true));
  }
  window.DOTS={sync,turn,open:loaded=>open(loaded).catch(stop),get phase(){return phase();}};
})();
