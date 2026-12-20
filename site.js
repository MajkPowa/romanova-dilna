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

  const steps=all('.stages details'), products=all('.products img');
  steps.forEach((section,i)=>{
    section.addEventListener('toggle',()=>{
      if(!section.open)return;
      steps.forEach((other,k)=>{if(i!==k)other.open=false});
      products.forEach((img,k)=>img.classList.toggle('active',i===k));
    });
  });
  // Canvas resolution follows the delivery size. Only a few decoded neighbours
  // are retained, and in-flight work is bounded even during a very fast flick.
  const scenes=all('.scene'), chapters=['Kuchyňský nůž','Chlazení vodou','Ostří na kameni'];
  const canvas=$('.screen canvas'), track=$('.track span'), cache=new Map(), pending=new Set();
  const ctx=canvas.getContext('2d',{alpha:false});
  let selected=0, target=0, painted=0, extent=0, requested=-1, running=false;
  let generation=0, phone=false, queue=[], lastDirection=1, manual=false;
  const blocked = new Set();
  const pinDisabled=()=>compact.matches || save() || wrap.classList.contains('loose');
  function paint() {
    if(target===0){canvas.hidden=true;painted=0;return}
    let best=0;
    for(const n of cache.keys())if(Math.abs(n-target)<Math.abs(best-target))best=n;
    if(best===painted||!ctx)return;
    if(!best){canvas.hidden=true;painted=0;return}
    const frame=cache.get(best);
    if(canvas.width!==frame.naturalWidth || canvas.height!==frame.naturalHeight){
      canvas.width=frame.naturalWidth;canvas.height=frame.naturalHeight;
    }
    ctx.drawImage(frame,0,0);
    canvas.hidden=false;painted=best;
  }
  function pump(){
    const version=generation;
    while(queue.length && pending.size < (narrow.matches?2:4)){
      const n=queue.shift();
      if(n<1||n>72||cache.has(n)||pending.has(n)||blocked.has(n))continue;
      const image=new Image();
      pending.add(n);
      image.decoding='async';
      if(n!==target)image.fetchPriority='low';
      const embedded=window.romanFrames;
      image.src=(phone?window.romanPhoneFrames?.[n]:null) || embedded?.[n] ||
        'assets/'+(phone?'phone/':'')+'film/'+String(n).padStart(3,'0')+'.webp';
      image.decode().then(()=>{
        if(generation!==version)return;
        cache.set(n,image);
        if(cache.size>(narrow.matches?6:12)){
          const far=[...cache.keys()].sort((a,b)=>Math.abs(b-target)-Math.abs(a-target))[0];
          cache.delete(far);
        }
        paint();
      }).catch(()=>{if(generation===version)blocked.add(n)}).finally(()=>{
        if(generation===version){pending.delete(n);pump()}
      });
    }
  }
  function gotoFrame(n) {
    n=Math.round(Math.min(72,Math.max(0,n)));
    if(n!==target)lastDirection=Math.sign(n-target);
    target=n;
    const active=n<20?0:n<55?1:2;
    if(active!==selected){
      selected=active;
      scenes.forEach((s,i)=>{
        s.classList.toggle('active',i===selected);
        s.setAttribute('aria-hidden',String(i!==selected));
      });
      $('.chapter').textContent=chapters[selected];
      $('.n').textContent='0'+(selected+1);
    }
    film.style.setProperty('--darken',String(Math.min(1,Math.max(0,(n-8)/24))));
    track.style.transform='scaleX('+(1/3+n/108)+')';
    queue=n?[n]:[];
    if(!manual && n!==0 && n!==72 && !document.hidden){
      for(let j=1;j<=(narrow.matches?2:4);j++)queue.push(n+lastDirection*j);
    }
    paint();pump();
  }
  function update(){
    running=false;
    header.classList.toggle('solid',scrollY>extent+4);
    if(!manual){
      const n=Math.max(0,Math.min(72,Math.round(scrollY/extent*72)));
      if(requested!==n){requested=n;gotoFrame(n)}
    }
  }
  function resize(){
    if(!narrow.matches && menuOpen())showMenu(false);
    const nextPhone=portrait.matches;
    if(nextPhone!==phone){
      phone=nextPhone;generation++;
      cache.clear();pending.clear();blocked.clear();queue=[];painted=0;canvas.hidden=true;
    }
    // If enlarged text or a capacity notice needs more room, release the
    // sticky region and let the page grow instead of clipping the controls.
    const short=matchMedia('(min-width:500px) and (max-height:549px) and (orientation:landscape)').matches;
    const content=$('.film-content');
    const introEnd=parseFloat(getComputedStyle(content).paddingTop)+intro.offsetHeight;
    const base=window.innerHeight;
    const extra=parseFloat(getComputedStyle($('.film-foot')).bottom)||0;
    wrap.classList.toggle('loose',!short && narrow.matches && introEnd+extra+132>base);
    wrap.classList.toggle('save',!!save());
    extent=Math.max(0,wrap.offsetHeight-film.offsetHeight);
    manual=pinDisabled()||extent===0;
    requested=-1;
    if(manual)gotoFrame(selected*36);
    update();
  }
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
  addEventListener('scroll',()=>{if(!running){running=true;requestAnimationFrame(update)}},{passive:true});
  addEventListener('resize',resize);
  addEventListener('pageshow',resize);
  compact.addEventListener('change',resize);
  connection?.addEventListener?.('change',resize);
  new ResizeObserver(resize).observe(intro);
  resize();
})();
