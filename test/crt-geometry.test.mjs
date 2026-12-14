import test from 'node:test';
import assert from 'node:assert/strict';
import { sourcePoint,visualPoint } from '../data-card/crt-geometry.js';
test('classic radial map is invertible and monotone across all reference viewports',()=>{
 for(const [width,height] of [[1100,930],[390,844],[844,390],[768,1024],[1024,768],[320,568]]){
  const rect={left:13,top:17,width,height};
  for(let x=0;x<=width;x+=width/20)for(let y=0;y<=height;y+=height/20){
    const v=visualPoint(rect.left+x,rect.top+y,rect),s=sourcePoint(v.x,v.y,rect);
    assert.ok(Math.abs(s.x-rect.left-x)<.001&&Math.abs(s.y-rect.top-y)<.001);
  }
  const p=visualPoint(rect.left,rect.top,rect);
  assert.ok(p.x>rect.left&&p.y>rect.top);
 }
});
