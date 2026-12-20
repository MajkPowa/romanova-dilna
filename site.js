(() => {
  'use strict';
  const $ = sel => document.querySelector(sel);
  const all = sel => [...document.querySelectorAll(sel)];
  const header = $('.top'), toggle = $('.toggle'), menu = $('#menu'), shade = $('.menu-shade');
  const film = $('.film'), wrap = $('#uvod'), intro = $('.intro');
  const compact = matchMedia('(prefers-reduced-motion: reduce), (max-height:549px), (max-width:740px) and (max-height:609px)');
  const portrait = matchMedia('(max-width:740px) and (orientation:portrait)');
  const narrow = matchMedia('(max-width:950px)');
  const connection = navigator.connection;
  const save = () => connection?.saveData || /^(slow-)?2g$/.test(connection?.effectiveType);
  const menuOpen = () => toggle.getAttribute('aria-expanded') === 'true';
  function showMenu(on, returnFocus=false) {
    toggle.setAttribute('aria-expanded', String(on));
    toggle.setAttribute('aria-label',on?'Zavřít navigaci':'Otevřít navigaci');
    header.classList.toggle('expanded',on);
    shade.hidden=!on;
    if(on) {
      menu.scrollTop=0;
      menu.querySelector('a').focus({preventScroll:true});
    } else if(returnFocus) toggle.focus({preventScroll:true});
  }
  toggle.addEventListener('click',()=>showMenu(!menuOpen()));
  shade.addEventListener('click',()=>showMenu(false,true));
  header.addEventListener('click',e=>{
    if(menuOpen() && e.target.closest('a'))showMenu(false);
  });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && menuOpen())showMenu(false,true);
  });
  document.addEventListener('focusin',e=>{if(menuOpen()&&!header.contains(e.target))showMenu(false)});
  function capacity(){ $('.notice').hidden = !window.romanPaused?.() }
  document.addEventListener('roman:capacity',capacity);
  capacity();

  const scenes=all('.scene'), chapters=['Kuchyňský nůž','Chlazení vodou','Ostří na kameni'];
  const canvas=$('.screen canvas'), track=$('.track span'), poster=$('#poster');
  const ctx=canvas.getContext('2d',{alpha:false});
  const sheets=new Map(), loading=new Set(), failed=new Set();
  const order=window.romanSheets?[6,3,1,5,2,4]:[0,6,3,1,5,2,4];
  let selected=0, extent=0, manual=false, phone=false, generation=0, active=true;
  let target=0, current=0, tick=0, lastTime=0, dirty=false, full=false, timer, still;
  const pinDisabled=()=>compact.matches || save() || wrap.classList.contains('loose');
  const assetDir=()=>'assets/'+(phone?'phone/':'');
  function discard(){
    generation++;
    sheets.clear();loading.clear();failed.clear();full=false;
    clearTimeout(timer);
    lastTime=0;
  }
  function schedule(){
    if(!tick && active && !document.hidden)tick=requestAnimationFrame(animate);
  }
  // Each sheet covers the whole timeline. Start with frames 6, 12 … 72
  // so even one response lets a gesture run all the way to the end.
  function prepare(allFrames=false){
    if(manual||!active||document.hidden||!ctx)return;
    full ||= allFrames;
    const version=generation;
    for(const id of order){
      if(loading.size>=2||(!full&&id!==order[0]))break;
      if(id===0&&sheets.has(6))continue;
      if(sheets.has(id)||loading.has(id)||failed.has(id))continue;
      loading.add(id);
      const img=new Image();
      img.decoding='async';
      img.fetchPriority=id===0?'auto':'low';
      img.src=window.romanSheets?.[id] || assetDir()+'motion/'+id+'.webp';
      img.decode().then(()=>{
        if(version!==generation)return;
        if(id===0&&sheets.has(6))return;
        if(id===6)sheets.delete(0);
        sheets.set(id,img);
        dirty=true;schedule();
      }).catch(()=>{if(version===generation)failed.add(id)}).finally(()=>{
        if(version!==generation)return;
        loading.delete(id);
        if(full)prepare();
      });
    }
  }
  // Projection from atelier.py, shot(t). Three nearby points on the blade
  // determine the local change of scale, translation and rotation between
  // real renders. Use fractional positions even for very slow scrolling.
  function camera(n,x,y){
    const t=n/72,fx=6*t*t,fy=29-12*t,fz=27*t-33.4;
    const h=Math.hypot(fx,fy),len=Math.hypot(h,fz),lens=(60+17*t)/36;
    const cx=-18+7.2*t-fx,cy=-2.4-3.85*t-fy,cz=34-27*t;
    const project=(wx,wy)=>{
      const dx=wx-cx,dy=wy-cy,dz=.74-.122*(wx+2)+.239*(wy-1.8)-cz;
      const along=(dx*fx+dy*fy)/h;
      const k=lens*len/(along*h+dz*fz);
      const u=.5+k*(dx*fy-dy*fx)/h;
      return [(phone?(u*1600-392)/1040:u)*canvas.width,
        (.5-k*(dz*h-along*fz)/len*16/9)*canvas.height];
    };
    const [u,v]=project(x,y),[a,b]=project(x+1,y),[c,d]=project(x,y+1);
    return [a-u,b-v,c-u,d-v,u,v];
  }
  function align(n,p){
    const x=-18+7.2*p/72,y=-2.4-3.85*p/72;
    const [a,b,c,d,e,f]=camera(n,x,y),[u,v,w,z,l,m]=camera(p,x,y);
    const det=a*d-b*c;
    const A=(u*d-w*b)/det,B=(v*d-z*b)/det,C=(w*a-u*c)/det,D=(z*a-v*c)/det;
    ctx.setTransform(A,B,C,D,l-A*e-C*f,m-B*e-D*f);
  }
  function sheet(n){
    const id=(n-1)%6+1;
    return sheets.get(id)||(id===6&&sheets.get(0));
  }
  function draw(n,alpha=1){
    const im=n?sheet(n):poster;
    const cell=n?Math.floor((n-1)/6):0;
    const w=im.naturalWidth/(n?4:1),h=im.naturalHeight/(n?3:1);
    ctx.globalAlpha=alpha;
    ctx.drawImage(im,(cell%4)*w,Math.floor(cell/4)*h,w,h,0,0,canvas.width,canvas.height);
  }
  function paint(p){
    if(!p){canvas.hidden=true;return}
    if(!ctx||!poster.naturalWidth||(!sheets.size&&p>4))return;
    const w=phone?520:928,h=phone?450:522;
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    let lo=Math.floor(p),hi=Math.ceil(p);
    while(lo>0&&!sheet(lo))lo--;
    while(hi<=72&&!sheet(hi))hi++;
    if(hi>72)hi=lo;
    const mix=hi===lo?0:(p-lo)/(hi-lo);
    // Fill the narrow edges exposed by a rotated sample before compositing.
    ctx.resetTransform();draw(mix>.5?hi:lo);
    const at=Math.min(p,lo+4);
    if(at!==lo){align(lo,at);draw(lo)}
    if(mix){align(hi,p);draw(hi,mix)}
    ctx.resetTransform();ctx.globalAlpha=1;
    canvas.hidden=false;
  }
  // Only paused frames need the original high resolution. Neither fetching
  // nor decoding stills is in the scroll path. Manual mode loads no sheets.
  function sharpen(n){
    if(!n||!ctx||!active)return;
    const version=generation,im=new Image();
    const src=window.romanFrames?window.romanFrames[n]:assetDir()+'film/'+String(n).padStart(3,'0')+'.webp';
    if(!src)return;
    im.src=src;
    im.decode().then(()=>{
      if(version!==generation||!active||Math.abs(n-target)>.09||Math.abs(n-current)>.09)return;
      if(manual){
        canvas.width=im.naturalWidth;canvas.height=im.naturalHeight;
        ctx.drawImage(im,0,0);canvas.hidden=false;
      }else{
        still?.remove();still=im;im.alt='';im.className='detail-frame';
        canvas.after(im);
        requestAnimationFrame(()=>im.classList.add('clear'));
      }
    }).catch(()=>{});
  }
  function caption(n){
    const index=n<19.5?0:n<54.5?1:2;
    if(index!==selected){
      selected=index;
      scenes.forEach((s,i)=>{
        s.classList.toggle('active',i===selected);
        s.setAttribute('aria-hidden',String(i!==selected));
      });
      $('.chapter').textContent=chapters[selected];
      $('.n').textContent='0'+(selected+1);
    }
    film.style.setProperty('--darken',String(Math.min(1,Math.max(0,(n-8)/24))));
    track.style.transform='scaleX('+(1/3+n/108)+')';
  }
  function gotoFrame(n){
    clearTimeout(timer);still?.remove();still=null;
    target=n;
    if(manual){
      current=n;caption(n);
      if(!n)canvas.hidden=true;
      else sharpen(n);
    }else{
      if(n>0)prepare(true);
      schedule();
    }
  }
  function animate(now){
    tick=0;
    if(manual||!active)return;
    const dt=lastTime?Math.min(50,now-lastTime):16.67;
    lastTime=now;
    // Time based, independent of display refresh rate or scroll event rate.
    // Until the first pass arrives, keep motion close to the poster. Resume
    // from that exact position instead of jumping to a late network response.
    const waiting=!sheets.size && failed.size<order.length;
    const goal=waiting?Math.min(target,Math.max(current,3)):target;
    const gap=goal-current;
    const next=Math.abs(gap)<.012?goal:current+gap*(1-Math.exp(-dt/52));
    if(current!==next||dirty){
      current=next;dirty=false;
      paint(current);caption(current);
    }
    if(current!==goal)schedule();
    else{
      lastTime=0;
      const at=Math.round(target);
      if(at&&!still&&Math.abs(target-at)<.09&&Math.abs(current-target)<.09){
        clearTimeout(timer);timer=setTimeout(()=>sharpen(at),150);
      }
    }
  }
  function update(){
    header.classList.toggle('solid',scrollY>extent+4);
    if(manual)return;
    const n=Math.max(0,Math.min(72,scrollY/extent*72));
    if(target!==n)gotoFrame(n);
  }
  function resize(){
    if(!narrow.matches && menuOpen())showMenu(false);
    const nextPhone=portrait.matches&&!window.romanSheets;
    const short=matchMedia('(min-width:500px) and (max-height:549px) and (orientation:landscape)').matches;
    const content=$('.film-content');
    const introEnd=parseFloat(getComputedStyle(content).paddingTop)+intro.offsetHeight;
    const extra=parseFloat(getComputedStyle($('.film-foot')).bottom)||0;
    wrap.classList.toggle('loose',!short && narrow.matches && introEnd+extra+132>innerHeight);
    wrap.classList.toggle('save',!!save());
    extent=Math.max(0,wrap.offsetHeight-film.offsetHeight);
    const nextManual=pinDisabled()||extent===0;
    if(nextPhone!==phone||nextManual!==manual){
      phone=nextPhone;manual=nextManual;discard();
      dirty=true;canvas.hidden=true;still?.remove();still=null;
    }
    if(manual)gotoFrame(selected*36);
    else{update();if(dirty)schedule();prepare(target>0)}
  }
  // Free the decoded sequence when the visitor is reading later sections.
  const sceneObserver=new IntersectionObserver(([entry])=>{
    active=entry.isIntersecting;
    if(!active){discard();return}
    if(manual)gotoFrame(selected*36);
    else{prepare(target>0);dirty=true;schedule()}
  },{rootMargin:'500px 0px'});
  sceneObserver.observe(wrap);
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden){lastTime=0;update();prepare(target>0);schedule()}
  });
  poster.addEventListener('load',()=>{dirty=true;schedule()});
  film.addEventListener('touchstart',()=>prepare(true),{passive:true});
  function step(delta){
    const to=(selected+delta+3)%3;
    if(manual)gotoFrame(36*to);
    else window.scrollTo({top:Math.round(extent*to/2),behavior:'smooth'});
  }
  $('.prev').addEventListener('click',()=>step(-1));
  $('.next').addEventListener('click',()=>step(1));
  let origin;
  film.addEventListener('touchstart',e=>{
    const touch=e.touches[0];
    origin=e.touches.length===1 && !e.target.closest('a,button') &&
      touch.clientX>24 && touch.clientX<innerWidth-24 ? touch:null;
  },{passive:true});
  film.addEventListener('touchcancel',()=>origin=null,{passive:true});
  film.addEventListener('touchend',e=>{
    if(!origin)return;
    const dx=e.changedTouches[0].clientX-origin.clientX;
    const dy=e.changedTouches[0].clientY-origin.clientY;
    origin=null;
    if(Math.abs(dx)>=48 && Math.abs(dx)>Math.abs(dy)*1.8)step(dx<0?1:-1);
  },{passive:true});
  addEventListener('scroll',update,{passive:true});
  addEventListener('resize',resize);
  addEventListener('pageshow',resize);
  compact.addEventListener('change',resize);
  connection?.addEventListener?.('change',resize);
  new ResizeObserver(resize).observe(intro);
  resize();
})();

(() => {
  const section=document.querySelector('.end');
  const video=section.querySelector('video');
  const toggle=section.querySelector('.slice-control');
  if(!video.canPlayType('video/mp4'))return;
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const connection=navigator.connection;
  const quiet=()=>reduce.matches||connection?.saveData||/^(slow-)?2g$/.test(connection?.effectiveType);
  let onScreen=false,paused=false,requested=false;
  video.muted=true;
  toggle.hidden=false;
  function load(){
    if(!video.getAttribute('src')){
      video.src=innerWidth<=740&&video.dataset.small?video.dataset.small:video.dataset.wide;
      video.preload='auto';
    }
  }
  function play(){
    load();
    video.play().catch(err=>{
      if(err.name==='NotAllowedError')paused=true;
    });
  }
  function sync(){
    if(!onScreen || document.hidden || (quiet()&&!requested))video.pause();
    else if(!paused)play();
  }
  function state(playing){
    toggle.classList.toggle('playing',playing);
    toggle.setAttribute('aria-label',playing?'Pozastavit řez rajčetem':'Přehrát řez rajčetem');
  }
  toggle.addEventListener('click',()=>{
    if(!video.paused){
      paused=true;requested=false;
      video.pause();
    }else{
      paused=false;requested=true;
      play();
    }
  });
  video.addEventListener('playing',()=>{
    section.classList.add('show-cut');state(true);
  });
  video.addEventListener('pause',()=>state(false));
  video.addEventListener('ended',()=>{
    state(false);
    section.classList.remove('show-cut');
    requested=false;
  });
  video.addEventListener('error',()=>{
    section.classList.remove('show-cut');
    toggle.hidden=true;
  });
  // Only prefetch near the footer. Pause the decoder on background tabs.
  const prefetch=new IntersectionObserver(([entry])=>{
    if(entry.isIntersecting&&!quiet()){
      load();prefetch.disconnect();
    }
  },{rootMargin:'320px 0px'});
  prefetch.observe(section);
  new IntersectionObserver(([entry])=>{
    onScreen=entry.isIntersecting&&entry.intersectionRatio>=.38;
    sync();
  },{threshold:[0,.38]}).observe(video);
  document.addEventListener('visibilitychange',sync);
  reduce.addEventListener('change',()=>{requested=false;sync()});
  connection?.addEventListener?.('change',sync);
})();
