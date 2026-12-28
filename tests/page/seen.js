// Plays a whole match and draws it: every number the graphics card gets must be a real one, and every kind of robot, raider and fighter must show its body, not only its shadow.
// node seen.js W H people [last wave to draw]
const ROOT=require('path').join(__dirname,'../..');
const {make}=require('./shot.js');const G=ROOT+'/js/';require(G+'sim.js');require(G+'ai.js');for(const f of['surface','light','models','robots','sculpt','figures','fighters','world','wet','reel','view'])require(G+f+'.js');
const [W,H,who]=[+process.argv[2]||390,+process.argv[3]||780,process.argv[4]||'kiln'],upto=+process.argv[5]||25;
const o=make(W,H),v=new View(o.canvas,{context:o.gl});v.resize(W,H,{x:0,y:62,w:W,h:H*.62},1);v.focus('mine',true);
const S=Sim.solo(42,'easy',who);v.world.dress(S.players.map(p=>p.people));for(const p of S.players)p.ai='hard';
const seen={},bad=new Set(),faint=[];
const shot=()=>{v.draw(S,0,1,{});const b=new Uint8Array(W*H*4);o.gl.readPixels(0,0,W,H,o.gl.RGBA,o.gl.UNSIGNED_BYTE,b);return b};
const look=()=>{for(const k in v.kinds){const K=v.kinds[k];for(const [n,a,s] of[['place',K.a.instanceMatrix.array,16],['movement',K.anim.array,4],['color',K.tint.array,4]])for(let i=0;i<K.n*s;i++)if(!Number.isFinite(a[i])){bad.add(k+' '+n);break}}};
// the same picture with and without the body, shadows off in both
const body=k=>{const K=v.kinds[k];K.a.castShadow=false;const a=shot(),was=K.a.layers.mask;K.a.layers.mask=0;const b=shot();K.a.layers.mask=was;K.a.castShadow=true;let n=0;for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>40)n++;return n};
let waves=0,last=0;while(S.phase!=='over'&&S.wave<=upto){AI.drive(S);Sim.step(S);S.events.length=0;for(const c of S.teams)c.core=2000;
  const t=S.battleT,beat=S.phase==='battle'&&S.wave<=upto&&(Math.abs(t-5)<.026||Math.abs(t-9)<.026);if(!beat)continue;if(S.wave!==last){last=S.wave;waves++}
  v.draw(S,.05,1,{});v.draw(S,.05,1,{});look();
  for(const u of S.units){if(u.lane!==0||u.dead||u.run>0)continue;const l=v.look.get(u.id),k=l&&l.name;if(!k||(seen[k]||0)>24)continue;const p=v.screen(l.p);if(p.x<20||p.x>W-20||p.y<70||p.y>H*.62)continue;seen[k]=Math.max(seen[k]||0,body(k))}
}
for(const k in seen)if(seen[k]<25)faint.push(k+' '+seen[k]);
const missing=[...Object.keys(Sim.FOES)].filter(k=>!(k in seen));
console.log(who,W+'x'+H,'waves',waves,'kinds seen',Object.keys(seen).length,JSON.stringify(seen));
if(missing.length)console.log('never came into view:',missing.join(', '));
if(bad.size||faint.length||missing.length&&upto>24){console.log('FAIL',[...bad].join('; '),faint.length?'bodies that do not show: '+faint.join(', '):'');process.exit(1)}
console.log('every body shows');process.exit(0);
