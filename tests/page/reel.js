const ROOT=require('path').join(__dirname,'../..');
// node reel.js W H boss[,boss2] out.png [people]: a contact sheet of one scene, a picture every 0.55 s. FALL=1 for the scene of its end
const {make}=require('./shot.js'),{PNG}=require('pngjs'),fs=require('fs');const G=ROOT+'/js/';require(G+'sim.js');require(G+'ai.js');for(const f of['surface','light','models','robots','sculpt','figures','fighters','world','wet','reel','view'])require(G+f+'.js');
const [,,W,H,who,out,people]=process.argv;const w=+W,h=+H,o=make(w,h),v=new View(o.canvas,{context:o.gl});v.resize(w,h,{x:0,y:60,w,h:h*.6},1);v.focus('mine',true);
const S=Sim.solo(42,'normal',people||'night');v.world.dress(S.players.map(p=>p.people));S.players[0].ai='hard';const types=who.split(','),wave={bailiff:5,eviction:10,auditor:15}[types[0]];
while(!(S.wave===wave&&S.phase==='battle')&&S.phase!=='over'){AI.drive(S);Sim.step(S);S.events.length=0}
const p=process.env.FALL?Reel.end(types):Reel.plan(types,types.length<2),shots=[];let t=p.from,n=0,b=0;const gap=Math.max(1,Math.round((p.len-p.from)/.05/12));
while(t<p.len){const q=Reel.pose(p,t,false,w<h);while(p.beats[b]&&p.beats[b][0]<=t){v.beat(p.beats[b][1],p.beats[b][2],q.cast);b++}v.draw(S,.05,1,{reel:q});if(n++%gap===0){o.save('/tmp/_r'+process.pid+'.png');shots.push(PNG.sync.read(fs.readFileSync('/tmp/_r'+process.pid+'.png')))}t+=.05}
const cols=w>h?4:6,rows=Math.ceil(shots.length/cols),P=new PNG({width:cols*w,height:rows*h});shots.forEach((s,i)=>PNG.bitblt(s,P,0,0,w,h,(i%cols)*w,Math.floor(i/cols)*h));fs.writeFileSync(out,PNG.sync.write(P));v.draw(S,.05,1,{});console.log(who,shots.length,'pictures, err',o.gl.getError(),'back to',v.cam.fov);
