import { sourcePoint } from './crt-geometry.js';

// Only retarget real primary pointer activations when the visible control and
// the original DOM hit differ. No remapping of keyboard, accessibility,
// programmatic clicks, wheel, scrolling or performance/model data.
export function bindCrtPointer(document) {
  const win=document.defaultView;
  const selector='button,input,textarea,select,a,summary,[data-alert-link],label';
  let press=null, suppressTouchClick=null;
  function owner(element) {
    const e=element?.closest?.(selector);
    return e?.matches('label')?(e.control||e):e||null;
  }
  function activeSurface(target) {
    const dialog=target?.closest?.('dialog[open]');
    if(dialog)return dialog;
    return target?.closest?.('.app,#startup')||null;
  }
  function resolve(event) {
    const surface=activeSurface(event.target);
    if(!surface||!win.getComputedStyle(surface).filter.includes('crt-glass-curve'))return null;
    const r=surface.getBoundingClientRect();
    if(!r.width||!r.height||event.clientX<r.left||event.clientX>=r.right||event.clientY<r.top||event.clientY>=r.bottom)return null;
    const p=sourcePoint(event.clientX,event.clientY,r);
    const inside=p.x>=r.left&&p.x<r.right&&p.y>=r.top&&p.y<r.bottom;
    const hit=inside?document.elementFromPoint(p.x,p.y):null;
    const node=hit&&surface.contains(hit)?hit:null;
    return {surface,p,node,action:owner(node),original:owner(event.target)};
  }
  function stop(event,prevent=true) {
    if(prevent&&event.cancelable)event.preventDefault();
    event.stopImmediatePropagation();
  }
  function init(event,p) {
    return {bubbles:true,cancelable:true,composed:true,view:win,clientX:p.x,clientY:p.y,
      screenX:event.screenX,screenY:event.screenY,button:event.button,buttons:event.buttons,
      ctrlKey:event.ctrlKey,shiftKey:event.shiftKey,altKey:event.altKey,metaKey:event.metaKey,
      detail:event.detail||0};
  }
  function forwardPointer(event,r) {
    if(r.action===r.original)return;
    // Keep native scrolling available for non-input touch gestures.
    stop(event,event.pointerType!=='touch'||!!r.original);
    if(!r.node||!r.action||r.action.matches(':disabled'))return;
    const forwarded=new win.PointerEvent(event.type,{...init(event,r.p),
      pointerId:event.pointerId,pointerType:event.pointerType,isPrimary:event.isPrimary,
      width:event.width,height:event.height,pressure:event.pressure});
    if(!r.node.dispatchEvent(forwarded)&&event.cancelable)event.preventDefault();
    if(event.type==='pointerdown'&&event.pointerType!=='touch'&&r.action.matches('input,textarea,select,button,a')){
      r.action.focus({preventScroll:true});
    }
  }
  win.addEventListener('pointerdown',event=>{
    if(!event.isTrusted||!event.isPrimary||event.button!==0)return;
    suppressTouchClick=null;
    const r=resolve(event);
    press=r?{surface:r.surface,action:r.action,id:event.pointerId,x:event.clientX,y:event.clientY,retargeted:r.action!==r.original}:null;
    if(r)forwardPointer(event,r);
  },true);
  win.addEventListener('pointerup',event=>{
    if(!event.isTrusted||!event.isPrimary||event.button!==0)return;
    const r=resolve(event);
    if(r)forwardPointer(event,r);
    if(press?.id!==event.pointerId)return;
    if(Math.hypot(event.clientX-press.x,event.clientY-press.y)>12||r?.action!==press.action||r?.surface!==press.surface)press.invalid=true;
    // WebKit may omit its compatibility click when a displaced touch's
    // pointerdown was cancelled. Deliver that activation once at pointerup.
    if(event.pointerType==='touch'&&(press.retargeted||r?.action!==r?.original)){
      suppressTouchClick={x:event.clientX,y:event.clientY,until:win.performance.now()+750};
      if(!press.invalid&&r?.action&&!r.action.matches(':disabled')&&!r.action.matches('[data-keyboard]')&&r.node?.isConnected){
        r.node.dispatchEvent(new win.MouseEvent('click',{...init(event,r.p),detail:1}));
      }
      press=null;
    }
  },true);
  win.addEventListener('pointercancel',event=>{
    if(event.isTrusted&&press?.id===event.pointerId)press.invalid=true;
  },true);
  win.addEventListener('click',event=>{
    if(!event.isTrusted)return;
    if(suppressTouchClick&&win.performance.now()<=suppressTouchClick.until&&Math.hypot(event.clientX-suppressTouchClick.x,event.clientY-suppressTouchClick.y)<24){
      suppressTouchClick=null;stop(event);return;
    }
    if(event.detail===0||event.button!==0)return;
    const r=resolve(event),down=press;press=null;
    if(down&&(down.invalid||r?.surface!==down.surface||r?.action!==down.action)){stop(event);return;}
    if(!r||r.action===r.original)return;
    stop(event);
    if(!r.node||!r.action||r.action.matches(':disabled'))return;
    r.node.dispatchEvent(new win.MouseEvent('click',init(event,r.p)));
  },true);
}
