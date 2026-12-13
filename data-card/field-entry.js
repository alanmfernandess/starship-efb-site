// Normalize partial edits so the same grammar applies to hardware, paste and terminal keys.
const historicalDate = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(value+'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0,10)===value &&
    value<=new Date().toISOString().slice(0,10);
};
export function normalizeEntry(mode, value) {
  if (mode==='duration') {
    // Accumulated hours are not a UTC clock. Plain digits are HH...HMM, formatted on commit.
    if (/^\d{0,9}$/.test(value)) return value;
    return /^\d{1,7}:(?:[0-5]\d?)?$/.test(value) ? value : null;
  }
  if (mode==='maintenance-hours') return /^\d{0,7}$/.test(value) ? value : null;
  if (mode==='history-date') {
    if (!/^(?:\d{0,8}|\d{4}-\d{0,4}|\d{4}-\d{2}-\d{0,2})$/.test(value)) return null;
    const digits=value.replaceAll('-','');
    if(digits.length>=4&&digits.slice(0,4)==='0000')return null;
    if(digits.length>=5&&Number(digits[4])>1)return null;
    if(digits.length>=6&&(Number(digits.slice(4,6))<1||Number(digits.slice(4,6))>12))return null;
    if(digits.length>=7&&Number(digits[6])>3)return null;
    const formatted=digits.slice(0,4)+(digits.length>4?'-'+digits.slice(4,6):'')+(digits.length>6?'-'+digits.slice(6):'');
    return digits.length===8&&!historicalDate(formatted)?null:formatted;
  }
  if (mode === 'time') {
    if (!/^(?:\d{0,4}|\d{2}:\d{0,2})$/.test(value)) return null;
    const digits = value.replace(':','');
    if (digits.length === 1 && !/^[0-2]$/.test(digits)) return null;
    if (digits.length >= 2 && Number(digits.slice(0,2)) > 23) return null;
    if (digits.length >= 3 && Number(digits[2]) > 5) return null;
    return digits.length > 2 ? digits.slice(0,2)+':'+digits.slice(2) : value;
  }
  if (mode === 'digits') return /^\d*$/.test(value) ? value : null;
  if (mode === 'decimal') return /^[+-]?\d*(?:[.,]\d*)?$/.test(value) ? value : null;
  if (mode === 'wind') {
    const upper = value.toUpperCase();
    return /^(?:V|VR|VRB)$/.test(upper) || (/^\d{0,3}$/.test(upper) && Number(upper)<=360) ? upper : null;
  }
  if (mode === 'runway') {
    const upper = value.toUpperCase();
    return /^(?:\d{0,1}|(?:0[1-9]|[12]\d|3[0-6])[LCR]?)$/.test(upper) ? upper : null;
  }
  return value;
}

// Return null for an incomplete or invalid value; never clamp or invent a value.
export function finalizeEntry(mode,value) {
  if (!value) return '';
  if (mode==='duration') {
    if (normalizeEntry(mode,value)===null) return null;
    const digits=value.includes(':')?null:value.padStart(3,'0');
    const candidate=digits?digits.slice(0,-2)+':'+digits.slice(-2):value;
    if(!/^\d{1,7}:[0-5]\d$/.test(candidate))return null;
    const [h,m]=candidate.split(':');return String(Number(h))+':'+m;
  }
  if(mode==='history-date') {
    const candidate=normalizeEntry(mode,value);
    return candidate&&historicalDate(candidate)?candidate:null;
  }
  if(mode==='maintenance-hours')return /^\d{1,7}$/.test(value)?String(Number(value)):null;
  return completeEntry(mode,value)?value:null;
}
export function completeEntry(mode,value) {
  if (['duration','history-date','maintenance-hours'].includes(mode))return finalizeEntry(mode,value)!==null;
  if (!value) return true;
  if (mode==='time') return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
  if (mode==='decimal') return /\d/.test(value);
  if (mode==='wind') return /^\d+$/.test(value) || value==='VRB';
  if (mode==='runway') return value.length>=2;
  return true;
}

export function bindFieldEntries(root) {
  const previous = new WeakMap();
  const managed = field => field.dataset?.keyboard && field.dataset.keyboard!=='text';
  root.addEventListener('beforeinput',event=>{
    const field=event.target;
    if (!managed(field)) return;
    previous.set(field,field.value);
    if (!event.inputType?.startsWith('insert') || event.data===null) return;
    const start=field.selectionStart ?? field.value.length;
    const end=field.selectionEnd ?? start;
    const candidate=field.value.slice(0,start)+event.data+field.value.slice(end);
    if (normalizeEntry(field.dataset.keyboard,candidate)===null) event.preventDefault();
  },true);
  root.addEventListener('input',event=>{
    const field=event.target;
    if (!managed(field)) return;
    const value=normalizeEntry(field.dataset.keyboard,field.value);
    if (value===null) {
      field.value=previous.get(field) ?? '';
      event.stopImmediatePropagation();
      return;
    }
    if (value!==field.value) {
      const caret=field.selectionStart ?? field.value.length;
      const priorLength=field.value.length;
      field.value=value;
      field.setSelectionRange(caret+Math.max(0,value.length-priorLength),caret+Math.max(0,value.length-priorLength));
    }
    previous.set(field,value);
    if(['duration','history-date','maintenance-hours'].includes(field.dataset.keyboard))field.removeAttribute('aria-invalid');
  },true);
  root.addEventListener('focusout',event=>{
    const field=event.target,mode=field.dataset?.keyboard;
    if(!['duration','history-date','maintenance-hours'].includes(mode))return;
    const value=finalizeEntry(mode,field.value);
    if(value===null){field.setAttribute('aria-invalid','true');return;}
    field.value=value;previous.set(field,value);field.removeAttribute('aria-invalid');
  },true);
}
