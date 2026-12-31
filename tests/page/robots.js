const ROOT=require('path').join(__dirname,'../..');
// node robots.js SIZE out.png [names] [poses]: every robot close up on the road, one row for each pose. Poses: stand, walk, hit, back, side, far
const {make}=require('./shot.js'),{PNG}=require('pngjs'),fs=require('fs');const G=ROOT+'/js/';require(G+'sim.js');require(G+'ai.js');for(const f of['surface','light','models','robots','sculpt','figures','fighters','world','wet','reel','view'])if(fs.existsSync(G+f+'.js'))require(G+f+'.js');
const [,,N,out,who,how]=process.argv,n=+N,names=(who||'tick,runner,eye,shutter,stamp,courier,clerk,mortar,puller,wrecker,bailiff,eviction,auditor').split(','),poses=(how||'stand,walk').split(',');
const o=make(n,n),v=new View(o.canvas,{context:o.gl});v.resize(n,n,{x:0,y:0,w:n,h:n},1);v.focus('mine',true);const S=Sim.solo(42,'normal',process.env.WHO||'kiln');v.world.dress(S.players.map(p=>p.people));
const H={tick:.62,runner:1.4,eye:1,shutter:.85,stamp:1.05,wrecker:2.2,bailiff:2.3,eviction:2.7,auditor:3.4,bat:1.2,hog:1,rat:1,courier:1.45,clerk:1.45,mortar:1.25,puller:1.8},W={eviction:1.25,shutter:1.35,tick:1.35,eye:1.25,stamp:1.15},P=new PNG({width:names.length*n,height:poses.length*n});
poses.forEach((pose,j)=>names.forEach((name,i)=>{
  const h=H[name]||1.4,d=h*(W[name]||1)*(pose==='far'?6:2.15),a=pose==='back'?2.6:pose==='side'?1.57:.62,y=pose==='back'?8.5:4.4,up=pose==='far'?d*.8:h*.72,lift=name==='eye'||name==='bat'?.7:0;
  const c={name,x:0,y,ph:pose==='walk'?1.1:0,walk:pose==='walk'?1:0,atk:pose==='hit'?1:0,yaw:0,tilt:lift};
  const reel={cast:[c],eye:[Math.sin(a)*d,up+lift,y+Math.cos(a)*d],look:[0,h*.52+lift,y],fov:36,roll:0,shake:0};for(let q=0;q<3;q++)v.draw(S,.05,1,{reel});
  const f='/tmp/_b'+process.pid+'.png';o.save(f);PNG.bitblt(PNG.sync.read(fs.readFileSync(f)),P,0,0,n,n,i*n,j*n);
}));
fs.writeFileSync(out,PNG.sync.write(P));console.log('err',o.gl.getError(),names.map(k=>k+' '+(v.kinds[k].a.geometry.index.count/3)).join(', '));process.exit(0);
