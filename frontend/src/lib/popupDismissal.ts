// Keep inline disclosure sections open. Close menus and native modal backdrops.
export function installPopupDismissal(){
  document.addEventListener('click',event=>{
    const target=event.target;
    if(!(target instanceof Element))return;
    if(target instanceof HTMLDialogElement && target.open){
      const rect=target.getBoundingClientRect();
      if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom){
        if(target.dispatchEvent(new Event('cancel',{cancelable:true}))&&target.open)target.close();
      }
    }
    if(target.closest('.portal-option-picker,dialog'))return;
    for(const menu of document.querySelectorAll<HTMLDetailsElement>('details[open]')){
      if(menu.contains(target))continue;
      const panel=menu.querySelector(':scope > :not(summary)');
      if(panel&&['fixed','absolute'].includes(getComputedStyle(panel).position))menu.open=false;
    }
  },true);
}
