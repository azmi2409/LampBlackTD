const ROOT=require('path').join(__dirname,'../..');
// node scene.js W H rect(x,y,w,h) spot seconds out [title]
const {make}=require('./shot.js');const G=ROOT+'/js/';require(G+'sim.js');require(G+'ai.js');for(const f of['surface','light','models','robots','sculpt','figures','fighters','world','wet','reel','view'])require(G+f+'.js');
const [,,W,H,rc,spot,sec,out,title]=process.argv;const o=make(+W,+H);const v=new View(o.canvas,{context:o.gl});const R=rc.split(',').map(Number);
v.resize(+W,+H,{x:R[0],y:R[1],w:R[2],h:R[3]},1);v.focus(spot,true);
const S=Sim.solo(42,'normal',process.env.WHO||'night');v.world.dress(S.players.map(p=>p.people));S.players[0].ai='hard';let n=0;const tot=+sec*20;const t0=Date.now();while(n++<tot&&S.phase!=='over'){AI.drive(S);Sim.step(S);if(n>tot-40){for(const e of S.events)v.event(e,S);}S.events.length=0;if(n>tot-40)v.draw(S,.05,1,{title:!!title});}
let ui={title:!!title};if(S.phase==='build'){const used=new Set(Sim.fightersOf(S,0).map(f=>f.c+','+f.r0));ui.free=[];for(let c=0;c<6;c++)for(let r=0;r<7;r++)if(!used.has(c+','+r))ui.free.push({c,r});ui.picked=Sim.fightersOf(S,0)[0]?.id;}
v.draw(S,.05,1,ui);o.save(out);console.log(out,S.phase,S.wave,S.units.length,'calls',v.r.info.render.calls,'tris',v.r.info.render.triangles,'err',o.gl.getError(),Date.now()-t0+'ms',JSON.stringify(v.at));
