// Session-local recording switches: never persisted or implicitly enabled.
export function createRecordingMode() {
  let f5=false,f6=false,flight=null;
  const listeners=new Set();
  const state=()=>({f5,f6});
  const notify=()=>listeners.forEach(fn=>fn(state()));
  return {
    state,subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn);},
    set(module,on){if(module==='f5')f5=on===true;else if(module==='f6')f6=on===true;else return;notify();},
    flight(id){const changed=flight!==null&&flight!==id;flight=id??null;if(changed){f5=f6=false;notify();}return changed;},
    canPoints:()=>f5||f6,canLog:()=>f5,canSample:()=>f6,
    payload(action,values){
      if(['phase-set','phase-correct'].includes(action)&&!f5&&!f6)throw Error('FLIGHT POINT RECORDING OFF');
      if(['save','factor'].includes(action)&&!f6)throw Error('F6 RECORDING OFF');
      return ['phase-set','phase-correct','save','factor'].includes(action)?{...values,recordingF5:f5,recordingF6:f6}:values;
    }
  };
}
export function bindRecordingControls(document,mode){
  const dialog=document.getElementById('recording-dialog');
  function render(){
    const s=mode.state();
    for(const button of document.querySelectorAll('[data-record-module]')){
      const active=s[button.dataset.recordModule]===true;
      button.setAttribute('aria-pressed',String(active===(button.dataset.recordValue==='on')));
    }
    for(const output of document.querySelectorAll('[data-record-status]')){
      const key=output.dataset.recordStatus;
      output.textContent=key==='both'?'F5 '+(s.f5?'ON':'OFF')+' · F6 '+(s.f6?'ON':'OFF'):
        key.toUpperCase()+' RECORDING '+(s[key]?'ON':'OFF');
    }
  }
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-record-module]');
    if(button)mode.set(button.dataset.recordModule,button.dataset.recordValue==='on');
  });
  dialog.addEventListener('cancel',event=>event.preventDefault());
  document.getElementById('recording-confirm').addEventListener('click',()=>dialog.close());
  mode.subscribe(render);render();
  return {prompt(){if(!dialog.open)dialog.showModal();}};
}
