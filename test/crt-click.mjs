import { visualPoint } from '../data-card/crt-geometry.js';

// Playwright locators use the unfiltered DOM box. Interact at the actually
// rendered point, with trusted browser input, not synthetic element.click().
export async function crtClick(locator) {
  await locator.click({trial:true});
  const point=await locator.evaluate(e=>{
    const box=e.getBoundingClientRect(),surface=e.closest('dialog[open]')||e.closest('.app,#startup');
    const rect=surface?.getBoundingClientRect();
    const left=Math.max(0,box.left),right=Math.min(innerWidth,box.right);
    const top=Math.max(0,box.top),bottom=Math.min(innerHeight,box.bottom);
    return {x:(left+right)/2,y:(top+bottom)/2,rect:rect?{left:rect.left,top:rect.top,width:rect.width,height:rect.height}:null,
      curved:surface&&getComputedStyle(surface).filter.includes('crt-glass-curve')};
  });
  const p=point.curved?visualPoint(point.x,point.y,point.rect):point;
  await locator.page().mouse.click(p.x,p.y);
}
