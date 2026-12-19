// Test suite for the quiz. Usage: node suite.js <dir containing index.html and words.js>
const {JSDOM}=require('jsdom');const fs=require('fs');const path=require('path');
const dir=process.argv[2]||'/mnt/project-files/quiz';
const html=fs.readFileSync(path.join(dir,'index.html'),'utf8');
const words=fs.readFileSync(path.join(dir,'words.js'),'utf8');
let pass=0,fail=[];
const t=(name,cond,info='')=>{if(cond)pass++;else fail.push(name+(info?' :: '+info:''))};
function boot(seed=1){
  const h=html.replace('<script src="words.js"></script>','<script>'+words+'</script>').replace(/start\("quiz"\);\s*\}\s*<\/script>/,'window.__T={get S(){return S},SIGNS};start("quiz");\n}</script>');
  if(!h.includes('__T'))throw new Error('hook not injected');
  const errs=[];let timers=[],tid=0,s=seed;
  const dom=new JSDOM(h,{runScripts:'dangerously',url:'https://example.test/',beforeParse(w){
    w.addEventListener('error',e=>errs.push(e.message));
    w.setInterval=(f,ms)=>{timers.push({id:++tid,f,ms});return tid};
    w.clearInterval=id=>{timers=timers.filter(x=>x.id!==id)};
    w.Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646};
  }});
  const w=dom.window,d=w.document;
  const tick=(n=1)=>{for(let i=0;i<n;i++)for(const x of timers.slice())if(timers.includes(x))x.f()};
  return {w,d,$:i=>d.getElementById(i),errs,tick,timers:()=>timers.length,W:w.eval('WORDS')};
}
// ---------- data checks ----------
{
  const {W}=boot();
  const wset=new Map(),rset=new Set(W.map(x=>x[1]));
  W.forEach((x,i)=>{
    t('row shape '+i,Array.isArray(x)&&x.length===4,JSON.stringify(x));
    t('nonempty '+x[0],x[0]&&x[1]);
    t('w!=r '+x[0],x[0]!==x[1]);
    t('no stray brackets/dots '+x[0]+'|'+x[1],!/[\[\]]|\.\.|^[\s.,;:!-]|\s$/.test(x[0]+'|'+x[1]),x[0]+'|'+x[1]);
    t('source valid '+x[0],[0,1,2].includes(x[3]));
    if(wset.has(x[0]))t('dup wrong form '+x[0],false);wset.set(x[0],i);
  });
  const conflicts=W.filter(x=>rset.has(x[0])).map(x=>x[0]);
  t('wrong forms that are also correct forms elsewhere (ambiguous)',conflicts.length===0,conflicts.join(', '));
}
// ---------- quiz levels ----------
function answerAll(env,correct,max=40){
  const {d,$}=env;let n=0;
  while(n++<max){
    if(d.querySelector('.res'))break;
    const ta=$('ta');
    if(ta&&!ta.disabled){
      const q=env.w.__T.S.qs[env.w.__T.S.i];const r=env.W[q.i][1];
      ta.value=correct?'  '+r+' ':'xxxx';$('tf').dispatchEvent(new env.w.Event('submit',{cancelable:true}));
    }else{
      const opts=[...d.querySelectorAll('.opt:not([disabled])')];
      if(opts.length){const q=env.w.__T.S.qs[env.w.__T.S.i];const k=q.opts.findIndex(o=>correct?o.ok:!o.ok);opts[k].click()}
    }
    const nx=$('next');if(nx)nx.click();
  }
}
for(const lvl of [0,1,2]){
  for(const seed of [1,7,42]){
    const env=boot(seed);const {d,$,w}=env;
    $('l-'+lvl).click();
    const qs=w.__T.S.qs;const exp=[10,15,20][lvl];
    t(`L${lvl} question count`,qs.length===exp,qs.length);
    qs.forEach((q,qi)=>{
      if(q.k==='type'){t(`L${lvl} type only on hard`,lvl===2);return}
      const texts=q.opts.map(o=>o.t);
      t(`L${lvl} s${seed} q${qi} option count`,texts.length===(lvl===0?2:4));
      t(`L${lvl} s${seed} q${qi} unique options`,new Set(texts).size===texts.length,texts.join(' / '));
      t(`L${lvl} s${seed} q${qi} exactly one answer`,q.opts.filter(o=>o.ok).length===1);
      const R=new Set(env.W.map(x=>x[1])),Wf=new Set(env.W.map(x=>x[0]));
      if(q.k==='right')t(`right-q distractors are never correct forms`,q.opts.filter(o=>!o.ok).every(o=>!R.has(o.t)),texts.join(' / '));
      if(q.k==='wrong')t(`wrong-q distractors are never wrong forms`,q.opts.filter(o=>!o.ok).every(o=>!Wf.has(o.t)),texts.join(' / '));
    });
    answerAll(env,true);
    t(`L${lvl} s${seed} all-correct score`,d.querySelector('.res .big')?.textContent===`${exp}/${exp}`,d.querySelector('.res .big')?.textContent);
    t(`L${lvl} all-correct title`,d.querySelector('.res h2')?.textContent==='ენის მცველი');
    t(`L${lvl} no mistakes list when perfect`,!d.querySelector('.mist'));
    t(`L${lvl} no js errors`,env.errs.length===0,env.errs.join(';'));
  }
}
// all wrong
{
  const env=boot(3);env.$('l-1').click();answerAll(env,false);
  t('all-wrong score',env.d.querySelector('.res .big')?.textContent==='0/15');
  t('all-wrong title',env.d.querySelector('.res h2')?.textContent==='დამწყები');
  t('mistakes list shown',env.d.querySelectorAll('.mist div').length>0);
}
// hard: per-question timer
{
  const env=boot(5);const {d,$,w,tick}=env;$('l-2').click();
  t('hard has timer bar',!!d.querySelector('.qt'));
  tick(10);
  t('timeout reveals answer',/დრო ამოიწურა/.test(d.querySelector('.exp')?.textContent||''),d.querySelector('.exp')?.textContent);
  t('timeout counted as miss',w.__T.S.miss.length===1);
  t('no timer running after timeout',env.timers()===0,env.timers());
  $('next').click();t('timer restarts on next',env.timers()===1);
  // switching mode must stop question timer
  $('m-sign').click();t('switching mode clears timers',env.timers()===0,env.timers());
  // type question timeout message
  const env2=boot(5);env2.$('l-2').click();
  for(let k=0;k<3;k++){const o=env2.d.querySelector('.opt:not([disabled])');o.click();env2.$('next').click()}
  t('4th hard question is type',env2.w.__T.S.qs[env2.w.__T.S.i].k==='type');
  env2.tick(10);
  t('type question timeout says time is up',/დრო ამოიწურა/.test(env2.d.querySelector('.exp')?.textContent||''),env2.d.querySelector('.exp')?.textContent);
  for(const bad of ['xxxx','-1']){const e3=boot(5);e3.$('l-2').click();
   for(let k=0;k<3;k++){e3.d.querySelector('.opt:not([disabled])').click();e3.$('next').click()}
   e3.$('ta').value=bad;e3.$('tf').dispatchEvent(new e3.w.Event('submit',{cancelable:true}));
   t('wrong typed answer says wrong: '+bad,/^არასწორია\./.test(e3.d.querySelector('.exp b')?.textContent||''),e3.d.querySelector('.exp')?.textContent);}
}
// type mode
{
  const env=boot(9);const {d,$,w}=env;$('m-type').click();
  t('type mode 12 questions',w.__T.S.qs.length===12);
  t('level picker hidden outside quiz',$('lvl').hidden===true);
  const r=env.W[w.__T.S.qs[0].i][1];
  $('ta').value=' '+r.replace(' ','  ')+'. ';$('tf').dispatchEvent(new w.Event('submit',{cancelable:true}));
  t('typed answer tolerant of spaces/punct',w.__T.S.score===1,r);
  $('next').click();$('ta').value='';$('tf').dispatchEvent(new w.Event('submit',{cancelable:true}));
  t('empty typed answer counts wrong',w.__T.S.score===1&&w.__T.S.miss.length===1);
  $('next').click();
  answerAll(env,true);t('type mode finishes',!!d.querySelector('.res'));
}
// fast mode
{
  const env=boot(11);const {d,$,w,tick}=env;$('m-fast').click();
  t('fast timer starts at 60',d.querySelector('.timer')?.textContent==='60');
  tick(5);t('fast timer counts down',d.querySelector('.timer')?.textContent==='55');
  const clickAns=ok=>{const q=w.__T.S.qs[w.__T.S.i];const k=q.opts.findIndex(o=>ok?o.ok:!o.ok);d.querySelectorAll('.opt')[k].click()};
  clickAns(true);clickAns(true);t('fast score counts',w.__T.S.score===2);
  clickAns(false);t('fast wrong costs a life',w.__T.S.lives===2);
  t('fast shows correction',/სწორი ფორმაა/.test(d.body.textContent));
  clickAns(true);t('fast correction clears after correct',!/სწორი ფორმაა/.test(d.querySelector('.stage').textContent));
  clickAns(false);clickAns(false);
  t('fast ends after 3 lives',!!d.querySelector('.res'));
  t('fast timer stopped at end',env.timers()===0);
  t('fast result total = answered',d.querySelector('.res .big')?.textContent==='3/6',d.querySelector('.res .big')?.textContent);
  {const env3=boot(15);env3.$('m-fast').click();const o=env3.d.querySelectorAll('.opt')[1];o.focus();env3.tick(1);
   t('fast timer tick keeps keyboard focus on option',env3.d.activeElement===o&&o.isConnected);
   t('fast timer tick still updates display',env3.d.querySelector('.timer')?.textContent==='59');}
  const env2=boot(12);env2.$('m-fast').click();{const q=env2.w.__T.S.qs[env2.w.__T.S.i];env2.d.querySelectorAll('.opt')[q.opts.findIndex(o=>o.ok)].click()}env2.tick(61);
  t('fast ends on time',!!env2.d.querySelector('.res'));
  t('fast timer not negative',env2.w.__T.S.left===0);
  t('fast best saved',env2.w.localStorage.getItem('ka-quiz-fast')!==null);
}
// sign mode
{
  const env=boot(13);const {d,$,w}=env;$('m-sign').click();
  const S=w.__T.SIGNS;t('signs loaded (all keys exist)',S.length===18,S.length);
  S.forEach(s=>t('sign target word present: '+s.t,s.t.split(' ').some(x=>x.replace(/[,!.]/g,'')===s.b)));
  for(let k=0;k<8;k++){const s=w.__T.S.qs[w.__T.S.i];const sp=[...d.querySelectorAll('.sign span')].find(x=>x.textContent.replace(/[,!.]/g,'')===s.b);sp.click();t('sign fix text shown',/სწორია/.test(d.querySelector('.exp').textContent));$('next').click()}
  t('sign all correct',d.querySelector('.res .big')?.textContent==='8/8');
  const env2=boot(14);env2.$('m-sign').click();
  const sp=env2.d.querySelector('.sign span');sp.dispatchEvent(new env2.w.KeyboardEvent('keydown',{key:'Enter'}));
  t('sign keyboard works',!!env2.d.querySelector('.exp'));
}
// localStorage failure resilience
{
  const h=html.replace('<script src="words.js"></script>','<script>'+words+'</script>');
  const errs=[];new JSDOM(h,{runScripts:'dangerously',url:'https://example.test/',beforeParse(w){w.addEventListener('error',e=>errs.push(e.message));Object.defineProperty(w,'localStorage',{get(){throw new Error('blocked')}})}});
  t('works with storage blocked',errs.length===0,errs.join(';'));
}
// word of the day
{const env=boot();t('word of the day shown',env.$('wod').textContent.includes('→'))}
console.log('PASS',pass,'FAIL',fail.length);fail.slice(0,60).forEach(f=>console.log(' -',f));
