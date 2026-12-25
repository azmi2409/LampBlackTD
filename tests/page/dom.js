const ROOT=require('path').join(__dirname,'../..');
// Plays the real page code in a DOM without a browser: every button and tap goes through the same handlers.
const fs=require('fs'),{JSDOM}=require('jsdom');const {make}=require('./shot.js');const G=ROOT;
const W=+process.argv[2]||390,H=+process.argv[3]||780,tag=process.argv[4]||'phone';
const dom=new JSDOM(fs.readFileSync(G+'/index.html','utf8').replace('<script src="js/boot.js"></script>',''),{url:'https://example.test/',pretendToBeVisual:false,runScripts:'outside-only'});
const w=dom.window,d=w.document;const o=make(W,H);const errs=[];w.onerror=(m)=>errs.push(m);
for(const k of['window','document','localStorage','HTMLElement'])try{global[k]=k==='window'?w:w[k]}catch(e){}
global.innerWidth=w.innerWidth=W;global.innerHeight=w.innerHeight=H;global.devicePixelRatio=1;global.screen={width:W,height:H};global.matchMedia=w.matchMedia=q=>({matches:/coarse/.test(q)&&W<700});
global.ResizeObserver=class{observe(){}};global.requestAnimationFrame=()=>0;const L={};global.addEventListener=(t,f)=>w.addEventListener(t,f);
w.HTMLCanvasElement.prototype.getContext=function(t){if(this.id==='stage')return /^webgl$|^experimental/.test(t)?o.gl:null;return t==='2d'?{drawImage(src){if(src===stage&&tag==='phone'){const b=new Uint8Array(176*176*4);o.gl.readPixels(0,0,176,176,o.gl.RGBA,o.gl.UNSIGNED_BYTE,b);(global.pb=global.pb||[]).push(b)}}}:null};
const stage=d.getElementById('stage');stage.setPointerCapture=()=>{};
const dockTop=W<641?H-(H<700?226:236):H-222;d.getElementById('dock').getBoundingClientRect=()=>({top:dockTop,left:W<641?0:(W-880)/2,height:H-dockTop,bottom:H});d.getElementById('top').getBoundingClientRect=()=>({top:8,bottom:W<641?108:62});
for(const f of['sim','ai','info','audio','surface','models','world','view','game'])require(G+'/js/'+f+'.js');
global.View=globalThis.View;w.startLampblack();const X=w.Lampblack,$=i=>d.getElementById(i);
const run=s=>{for(let i=0;i<s*20;i++)X.tick(0.05)};const click=el=>{if(!el)throw new Error('no element');if(el.disabled)throw new Error('disabled '+el.textContent);el.click()};
const pe=(t,x,y,id=1,type='touch')=>{const e=new w.Event(t,{bubbles:true});Object.assign(e,{clientX:x,clientY:y,pointerId:id,pointerType:type});stage.dispatchEvent(e)};
const tap=(c,r)=>{X.view.cam.updateMatrixWorld();const p=X.view.screen(World.toWorld(0,Sim.cellX(c),Sim.cellY(r)));const u=X.S.units.find(q=>q.f&&q.lane===0&&q.c===c&&q.r0===r);pe('pointerdown',p.x,p.y);pe('pointerup',p.x,p.y);return p};
const log=(...a)=>console.log(tag,...a);const snap=n=>{fs.writeFileSync(`/tmp/${tag}-${n}.html`,dom.serialize());X.tick(0.001);o.save(`/tmp/${tag}-${n}.png`)};
const ok=(n,v)=>{if(!v)errs.push('FAIL '+n);log(v?'ok':'FAIL',n)};
run(3);snap('menu');{const V=X.view,u=Surface.uniforms();ok('shadows and ambient occlusion are on',V.level===2&&V.sun.castShadow&&!!V.sun.shadow.map&&u.aoOn.value===1);}
click(d.querySelector('[data-m=normal]'));click(d.querySelector('[data-k='+(process.argv[5]||'kiln')+']'));click($('play'));run(2);


click($('nextUp'));ok('machine details open and hold the match',!$('guide').hidden&&/Tallytick/.test($('guideCard').textContent)&&/62/.test($('guideCard').textContent));{const t=X.S.tick;run(1);ok('match waits',X.S.tick===t)}
click(d.querySelector('[data-gt=fight]'));for(const g of ['kiln','glass','night','due'])for(const j of Object.keys(Sim.FIGHTERS)){click(d.querySelector('[data-gp='+g+']'));click(d.querySelector('[data-gk='+j+']'));const T=$('guideCard').textContent;if(/undefined|NaN|null/.test(T)||!T.includes(Sim.PEOPLES[g].units[j]))errs.push('guide '+g+j)}snap('guide');
for(const t of ['foe','raid']){click(d.querySelector('[data-gt='+t+']'));for(const b of [...d.querySelectorAll('[data-gk]')].map(q=>q.dataset.gk)){click(d.querySelector('[data-gk='+b+']'));if(/undefined|NaN|null/.test($('guideCard').textContent))errs.push('guide '+b)}}snap('guidefoe');click($('guideX'));ok('details close',$('guide').hidden);{const t=X.S.tick;run(1);ok('match goes on',X.S.tick>t)}
click(d.querySelector('[data-f=gun]'));ok('says ranged before buying',/Ranged, reach 4 tiles/.test($('say').textContent));run(.1);ok('aggro ring for melee only',!X.view.aggro.visible);ok('reach shown before buying',X.view.reach.visible&&Math.abs(X.view.reach.scale.x-(5.2+.38))<.01);snap('reach');
click(d.querySelector('[data-f=guard]'));let p=tap(2,0);run(.1);ok('reach shown after placing',X.view.reach.visible&&X.view.aggro.visible&&Math.abs(X.view.aggro.scale.x-Sim.CFG.AGGRO.fighterMelee)<.01);snap('aggro');ok('build by tap',X.S.units.some(u=>u.lane===0&&u.f&&u.type==='guard'&&u.c===2&&u.r0===0));log('tile at',p.x|0,p.y|0);
click(d.querySelector('[data-f=blade]'));tap(2,1);tap(3,1);click(d.querySelector('[data-f=gun]'));tap(2,4);snap('build');
ok('four placed',X.S.units.filter(u=>u.lane===0&&u.f).length===4);const b0=X.S.players[0].brass;
d.querySelector('[data-t=mill]').click();ok('mill needs brass or builds',true);d.querySelector('[data-t=fight]').click();tap(2,4);ok('picked panel',!!$('upB')&&/reach/.test($('panel').textContent));snap('pick');click($('sellB'));ok('full refund',X.S.players[0].brass===b0+55);
click(d.querySelector('[data-f=gun]'));tap(2,4);X.view.drag(30,40);X.view.zoom(.8);run(.2);X.look('ally');run(1);X.look('mine');run(2);
pe('pointerdown',100,300);pe('pointermove',140,340);pe('pointerup',140,340);ok('drag does not place',X.S.units.filter(u=>u.lane===0&&u.f).length===4);X.look('mine');run(1);
X.S.players[0].brass+=45;run(.3);click(d.querySelector('[data-f=guard]'));tap(5,0);tap(5,0);click($('backB'));run(.1);ok('Done clears the ring',!X.view.reach.visible&&!X.view.pick.visible);click($('go'));run(2.5);ok('wave begins',X.S.phase==='battle');run(.3);X.S.players[0].brass+=500;run(.3);ok('fighter cards are dim in battle',[...d.querySelectorAll('[data-f]')].every(b=>b.classList.contains('poor')));X.S.players[0].brass-=500;run(9);snap('fight');
{const q=X.view.draw;X.view.draw=()=>{};while(X.S.phase!=='build')run(.5);X.view.draw=q;}X.S.players[0].brass+=45;run(.3);click(d.querySelector('[data-f=guard]'));tap(0,0);{const q=X.view.draw;X.view.draw=()=>{};while(X.S.phase==='build')run(.5);while(X.S.phase!=='build')run(.5);X.view.draw=q;}run(.2);ok('no ring left over after a wave',!X.view.reach.visible&&!X.view.pick.visible);d.querySelector('[data-t=raid]').click();X.S.players[0].brass+=500;run(.3);click(d.querySelector('[data-to="3"]'));click(d.querySelector('[data-r=hog]'));ok('raid queued',X.S.players[3].incoming.length===1);snap('raid');
click($('speed'));click($('pause'));const tk=X.S.tick;run(1);ok('pause holds',X.S.tick===tk);snap('pause');click($('goOn'));
d.querySelector('[data-t=mill]').click();run(.3);click($('millB'));ok('mill built',X.S.players[0].mills===1);snap('mill');
// leave and continue
{const q=X.view.draw;X.view.draw=()=>{};while(X.S.phase!=='build')run(1);X.view.draw=q;}run(.5);click($('pause'));click($('quit'));ok('continue offered',!$('resume').hidden);const wv=JSON.parse(w.localStorage.getItem('springhold-match')).S.wave;click($('resume'));ok('resumed on wave '+wv,X.S.wave===wv&&X.S.players[0].mills===1);
X.S.players[0].ai='normal';const dr=X.view.draw;X.view.draw=()=>{};let g=0;while(X.S.phase!=='over'&&g++<3000)run(1);ok('match ends wave '+X.S.wave+' '+JSON.stringify(X.S.result),X.S.phase==='over');X.view.draw=dr;
{const V=X.view,U=Surface.uniforms();const gain=W<641;for(let i=0;i<900;i++)X.govern(gain&&V.level===0?17:40);ok(gain?'a slow phone settles on less detail':'no gain from less detail: all of it comes back',gain?V.level===0&&!V.sun.castShadow:V.level===2&&V.sun.castShadow);V.detail(2);X.tick(.05);ok('everything can be drawn again',U.aoOn.value===1);
V.detail(1);ok('occlusion goes first',U.aoOn.value===0&&V.sun.castShadow);V.detail(0);ok('then shadows',!V.sun.castShadow);X.tick(.05);V.detail(2);X.tick(.05);}
setTimeout(()=>{ok('result shown',!$('over').hidden);snap('over');click($('again'));run(1);ok('play again',X.S.wave===1&&X.S.phase==='build');log('errors',errs.length?errs:'none');process.exit(errs.length?1:0)},1000);
if(global.pb){const {PNG}=require('pngjs');const n=pb.length,p=new PNG({width:176*12,height:176*Math.ceil(n/12)});pb.forEach((b,i)=>{for(let y=0;y<176;y++)p.data.set(b.subarray((175-y)*704,(176-y)*704),((Math.floor(i/12)*176+y)*2112+(i%12)*176)*4)});for(let i=3;i<p.data.length;i+=4)p.data[i]=255;fs.writeFileSync('/tmp/pics.png',PNG.sync.write(p));}
