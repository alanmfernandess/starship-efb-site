// Normalize partial edits so the same grammar applies to hardware, paste and terminal keys.
export function normalizeEntry(mode, value) {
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

export function completeEntry(mode,value) {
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
  },true);
}
