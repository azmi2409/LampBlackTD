const ROOT=require('path').join(__dirname,'../..');
// node figures.js SIZE out.png names [poses] [level]: fighters and hired creatures close up on their own roof, one row for each pose. Poses: stand, walk, hit, back, side, face, far, play (as seen in a match, from behind and above)
const {make}=require('./shot.js'),{PNG}=require('pngjs'),fs=require('fs');const G=ROOT+'/js/';require(G+'sim.js');require(G+'ai.js');for(const f of['surface','light','models','robots','sculpt','figures','fighters','world','wet','reel','view'])if(fs.existsSync(G+f+'.js'))require(G+f+'.js');
const [,,N,out,who,how,lvl]=process.argv,n=+N,names=who.split(','),poses=(how||'stand').split(','),lv=+(lvl||1);
const o=make(n,n),v=new View(o.canvas,{context:o.gl});v.resize(n,n,{x:0,y:0,w:n,h:n},1);v.focus('mine',true);const S=Sim.solo(42,'normal',process.env.WHO||'kiln');v.world.dress(S.players.map(p=>p.people));
const P=new PNG({width:names.length*n,height:poses.length*n});
poses.forEach((pose,j)=>names.forEach((name,i)=>{
  const h=/^glass/.test(name)?1.5:/bat|hog|rat/.test(name)?.95:1.3,far=pose==='far',face=pose==='face',d=far?11:face?1.5:h*2.7,a=pose==='back'?Math.PI-.6:pose==='side'?1.57:.55,y=11,top=face?h*.84:h*.5,flip=pose==='play'?Math.PI:0;
  const c={name,x:.4,y,ph:pose==='walk'?1.0:0,walk:pose==='walk'?1:0,atk:pose==='hit'?1:pose==='wind'?.5:0,yaw:flip,tilt:name==='bat'?.7:0,lv,clock:1};
  const lift=name==='bat'?.7:0,reel={cast:[c],eye:pose==='play'?[.4,6.6,y+5.7]:[.4+Math.sin(a)*d,far?9:top+h*(face?.12:.45)+lift,y+Math.cos(a)*d],look:[.4,top+lift,y],fov:pose==='play'?13:30,roll:0,shake:0};for(let q=0;q<3;q++)v.draw(S,.05,1,{reel});
  const f='/tmp/_f'+process.pid+'.png';o.save(f);PNG.bitblt(PNG.sync.read(fs.readFileSync(f)),P,0,0,n,n,i*n,j*n);
}));
fs.writeFileSync(out,PNG.sync.write(P));console.log('err',o.gl.getError(),names.map(k=>k+' '+(v.kinds[k].a.geometry.index.count/3)).join(', '));process.exit(0);
