// Only copy completed, user-initiated selections, never programmatic selection changes.
export function installAutoCopy(){
  function copy(event:Event){
    if(!event.isTrusted||!navigator.clipboard?.writeText)return;
    const active=document.activeElement;
    const selection=window.getSelection();
    const sensitive='[data-no-copy],input[type=password],[autocomplete*=password],[autocomplete=one-time-code]';
    if(active?.closest(sensitive))return;
    let text='';
    if(active instanceof HTMLInputElement||active instanceof HTMLTextAreaElement){
      if(/password|secret|token|api.?key/i.test([active.name,active.id,active.placeholder,active.getAttribute('aria-label')].join(' ')))return;
      text=active.value.slice(active.selectionStart??0,active.selectionEnd??0);
    }else if(selection&&!selection.isCollapsed){
      const range=selection.getRangeAt(0);
      if(Array.from(document.querySelectorAll(sensitive)).some(node=>range.intersectsNode(node)))return;
      text=selection.toString();
    }
    if(text.trim())void navigator.clipboard.writeText(text).catch(()=>{/* Manual copy remains available. */});
  }
  document.addEventListener('mouseup',event=>{if(event.button===0)copy(event);},true);
  document.addEventListener('keyup',event=>{
    if(event.shiftKey||event.key==='Shift'||((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='a'))copy(event);
  },true);
}
