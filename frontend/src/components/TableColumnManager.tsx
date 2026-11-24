import {useEffect,useId,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
interface ManagedColumn {key:string;label:string}
export function TableColumnManager({columns,hidden,widths,host,children,onVisibility,onMove,onResize,onFit,onFitAll,onReset}:{
 columns:ManagedColumn[];hidden:string[];widths:Record<string,number>;host:HTMLElement|null;children:ReactNode;
 onVisibility:(key:string,visible:boolean)=>void;onMove:(key:string,index:number)=>void;onResize:(key:string,width:number)=>void;onFit:(key:string)=>void;onFitAll:()=>void;onReset:()=>void;
}){
 const [open,setOpen]=useState(false),[search,setSearch]=useState(''),[dragged,setDragged]=useState<string|null>(null),[announcement,setAnnouncement]=useState('');
 const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null),id=useId();
 function close(){setOpen(false);trigger.current?.focus({preventScroll:true});}
 useEffect(()=>{if(open&&!dialog.current?.open)dialog.current?.showModal();else if(!open&&dialog.current?.open)dialog.current?.close();},[open]);
 const filtered=columns.filter(column=>`${column.label} ${column.key}`.toLowerCase().includes(search.trim().toLowerCase()));
 function move(key:string,index:number){onMove(key,index);setAnnouncement(`${columns.find(column=>column.key===key)?.label} moved to position ${index+1}.`);}
 return <>
  <button ref={trigger} type="button" className="btn btn--ghost" aria-haspopup="dialog" aria-expanded={open} aria-controls={open?id:undefined} onClick={()=>{setSearch('');setOpen(true);}}>Columns</button>
  {open&&createPortal(<dialog ref={dialog} id={id} className="table-column-manager" aria-label="Arrange table columns" onCancel={close} onClose={close}>
   <header><div><h2>Arrange columns</h2><p>Drag to reorder, or choose a position.</p></div><button type="button" className="btn btn--secondary" onClick={close}>Done</button></header>
   <div className="table-column-manager__settings">{children}</div>
   <div className="table-column-manager__tools"><input autoFocus type="search" aria-label="Find a column" placeholder="Find a column…" value={search} onChange={event=>setSearch(event.target.value)}/><button type="button" className="btn btn--secondary" onClick={onFitAll}>Fit all columns</button></div>
   <div className="table-column-manager__list" role="list" aria-label="Column positions">{filtered.map(column=>{
    const index=columns.findIndex(item=>item.key===column.key),visible=!hidden.includes(column.key);
    return <section role="listitem" key={column.key} className={`table-column-manager__item${dragged===column.key?' is-dragging':''}`} data-column-key={column.key}
      onDragOver={event=>{if(dragged){event.preventDefault();event.dataTransfer.dropEffect='move';}}}
      onDrop={event=>{event.preventDefault();if(dragged&&dragged!==column.key)move(dragged,index);setDragged(null);}}>
     <button type="button" draggable className="table-column-manager__drag" aria-label={`Drag ${column.label} column`} title="Drag to reorder" onDragStart={event=>{event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',column.key);setDragged(column.key);}} onDragEnd={()=>setDragged(null)}>⠿</button>
     <label className="table-column-manager__visibility"><input type="checkbox" checked={visible} disabled={visible&&columns.filter(item=>!hidden.includes(item.key)).length<=1} onChange={event=>onVisibility(column.key,event.target.checked)}/><span>{column.label}</span></label>
     <label className="table-column-manager__position"><span>Position</span><select aria-label={`Position of ${column.label}`} value={index} onChange={event=>move(column.key,Number(event.target.value))}>{columns.map((item,position)=><option key={item.key} value={position}>{position+1} · {item.label}</option>)}</select></label>
     <label className="table-column-manager__width"><span>Width · px</span><input key={widths[column.key]??'auto'} type="number" min={100} max={600} step={10} defaultValue={widths[column.key]??180} aria-label={`${column.label} width`} onBlur={event=>{const value=event.currentTarget.valueAsNumber;if(Number.isFinite(value)&&value>=100&&value<=600)onResize(column.key,value);else event.currentTarget.value=String(widths[column.key]??180);}} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();event.currentTarget.blur();}}}/></label>
     <button type="button" className="btn btn--ghost" aria-label={`Fit ${column.label} column`} onClick={()=>onFit(column.key)}>Fit</button>
    </section>;
   })}{!filtered.length&&<p role="status">No columns match. Try another name.</p>}</div>
   <footer><span>{columns.filter(item=>!hidden.includes(item.key)).length} of {columns.length} visible</span><button type="button" className="btn btn--ghost" onClick={onReset}>Reset table</button></footer><span className="sr-only" role="status">{announcement}</span>
  </dialog>,host??document.body)}
 </>;
}
