const createGL=require('gl');const fs=require('fs');const {PNG}=require('pngjs');
global.THREE=require('three');
exports.make=(w,h)=>{const gl=createGL(w,h,{preserveDrawingBuffer:true,antialias:true});
 const canvas={width:w,height:h,clientWidth:w,clientHeight:h,style:{},addEventListener(){},removeEventListener(){},getContext:()=>gl};
 return {gl,canvas,save(f){const b=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,b);const p=new PNG({width:w,height:h});for(let y=0;y<h;y++)p.data.set(b.subarray((h-1-y)*w*4,(h-y)*w*4),y*w*4);for(let i=3;i<p.data.length;i+=4)p.data[i]=255;fs.writeFileSync(f,PNG.sync.write(p));}}};
