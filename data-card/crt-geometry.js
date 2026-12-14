// Display-only geometry. Matches the SVG feDisplacementMap (k=0.045).
export const CRT_CURVATURE = 0.045;
export function sourcePoint(x,y,rect,k=CRT_CURVATURE) {
  const nx=2*(x-rect.left)/rect.width-1, ny=2*(y-rect.top)/rect.height-1;
  const scale=1+k*(nx*nx+ny*ny);
  return {x:rect.left+(1+nx*scale)*rect.width/2,y:rect.top+(1+ny*scale)*rect.height/2};
}
export function visualPoint(x,y,rect,k=CRT_CURVATURE) {
  const sx=2*(x-rect.left)/rect.width-1,sy=2*(y-rect.top)/rect.height-1;
  let nx=sx,ny=sy;
  for(let i=0;i<12;i++){
    const scale=1+k*(nx*nx+ny*ny);nx=sx/scale;ny=sy/scale;
  }
  return {x:rect.left+(1+nx)*rect.width/2,y:rect.top+(1+ny)*rect.height/2};
}
