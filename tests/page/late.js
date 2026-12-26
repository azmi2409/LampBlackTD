const ROOT=require('path').join(__dirname,'../..');
const {make}=require('./shot.js');const G=ROOT+'/js/';require(G+'sim.js');require(G+'ai.js');for(const f of['surface','light','models','robots','figures','fighters','world','wet','reel','view'])require(G+f+'.js');
const o=make(390,780);const v=new View(o.canvas,{context:o.gl});v.resize(390,780,{x:0,y:62,w:390,h:470},1);v.focus('mine',true);
const S=Sim.solo(42,'easy',process.argv[3]);v.world.dress(S.players.map(p=>p.people));S.players[0].ai='hard';S.players[0].boost=1.3;let want=process.argv[2].split(',').map(Number),seen=0,max=0;
while(S.phase!=='over'&&want.length){AI.drive(S);Sim.step(S);const near=S.wave===want[0]&&S.phase==='battle'&&S.battleT<=9.5&&S.battleT>7;if(near){for(const e of S.events)v.event(e,S);v.draw(S,.05,1,{});}S.events.length=0;if(near&&S.battleT>9.4){o.save('/tmp/w'+want[0]+process.argv[3]+'.png');console.log(want[0],S.units.length,'tris',v.r.info.render.triangles,'calls',v.r.info.render.calls);want.shift();}}
