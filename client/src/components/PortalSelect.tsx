import {Children,Fragment,isValidElement,useEffect,useId,useRef,useState,type ReactNode,type SelectHTMLAttributes} from 'react';
import {createPortal} from 'react-dom';
interface Choice {value:string;label:string;disabled:boolean;group:string}
function textOf(node:ReactNode):string{return Children.toArray(node).map(item=>isValidElement<{children?:ReactNode}>(item)?textOf(item.props.children):String(item??'')).join('');}
export function selectChoices(children:ReactNode,group='',disabled=false):Choice[]{
 return Children.toArray(children).flatMap(child=>{
  if(!isValidElement<{children?:ReactNode;value?:string|number;disabled?:boolean;label?:string}>(child))return [];
  if(child.type===Fragment)return selectChoices(child.props.children,group,disabled);
  if(child.type==='optgroup')return selectChoices(child.props.children,child.props.label??'',disabled||!!child.props.disabled);
  if(child.type!=='option')return [];
  const label=child.props.label??textOf(child.props.children);
  return [{value:String(child.props.value??label),label,disabled:disabled||!!child.props.disabled,group}];
 });
}
function selectLabel(select:HTMLSelectElement|null,explicit:string|undefined){
 const named=explicit?.trim();if(named)return named;
 const label=select?.labels?.[0];
 return label?.querySelector<HTMLElement>(':scope > span:not(.portal-select)')?.textContent?.trim()||Array.from(label?.childNodes??[]).filter(node=>node.nodeType===3).map(node=>node.textContent??'').join(' ').trim()||'options';
}
/** Keeps native select/form semantics; adds a searchable picker for longer lists. */
export function PortalSelect(props:SelectHTMLAttributes<HTMLSelectElement>){
 const children=props.children,ariaLabel=props['aria-label'];
 const choices=selectChoices(children),searchable=!props.multiple&&!props.size&&choices.length>8;
 const select=useRef<HTMLSelectElement>(null),trigger=useRef<HTMLButtonElement>(null),popup=useRef<HTMLDivElement>(null),search=useRef<HTMLInputElement>(null),id=useId();
 const [open,setOpen]=useState(false),[term,setTerm]=useState(''),[position,setPosition]=useState({left:0,top:0,width:280}),[label,setLabel]=useState(()=>ariaLabel?.trim()||'options');
 useEffect(()=>{const next=selectLabel(select.current,ariaLabel);setLabel(current=>current===next?current:next);},[ariaLabel,children]);
 useEffect(()=>{if(!open)return;search.current?.focus();const close=(event:Event)=>{if(!popup.current?.contains(event.target as Node)&&event.target!==trigger.current)setOpen(false);};const scroll=(event:Event)=>{if(!popup.current?.contains(event.target as Node))setOpen(false);};document.addEventListener('pointerdown',close);document.addEventListener('focusin',close);window.addEventListener('resize',scroll);document.addEventListener('scroll',scroll,true);return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('focusin',close);window.removeEventListener('resize',scroll);document.removeEventListener('scroll',scroll,true);};},[open]);
 useEffect(()=>{if(props.disabled)setOpen(false);},[props.disabled]);
 function show(){const rect=select.current?.getBoundingClientRect();if(!rect)return;setTerm('');const width=Math.min(Math.max(rect.width,280),window.innerWidth-24);setPosition({left:Math.max(12,Math.min(rect.left,window.innerWidth-width-12)),top:Math.max(12,rect.bottom+340>window.innerHeight?rect.top-340:rect.bottom+6),width});setOpen(value=>!value);}
 const matches=choices.filter(choice=>`${choice.label} ${choice.group}`.toLowerCase().includes(term.trim().toLowerCase()));
 function close(){setOpen(false);trigger.current?.focus();}
 function choose(value:string){if(!select.current)return;select.current.value=value;select.current.dispatchEvent(new Event('change',{bubbles:true}));close();}
 const control=<select {...props} ref={select}/>;
 if(!searchable)return control;
 const portalHost=open&&typeof document!=="undefined"?(select.current?.closest('dialog')??select.current?.closest('.v2-shell[data-ui="v2"]')??select.current?.closest('[data-ui="v2"]')??document.body):null;
 return <span className="portal-select">{control}<button type="button" ref={trigger} className="portal-select__find" aria-label={`Search ${label}`} aria-haspopup="dialog" aria-expanded={open} aria-controls={open?id:undefined} disabled={props.disabled} onClick={event=>{event.preventDefault();event.stopPropagation();show();}}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg></button>{open&&portalHost&&createPortal(<div ref={popup} id={id} className="portal-option-picker" role="dialog" aria-label={`Search ${label}`} style={position} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();const items=Array.from(popup.current?.querySelectorAll<HTMLButtonElement>('[data-option]:not(:disabled)')??[]),index=items.indexOf(document.activeElement as HTMLButtonElement);items[(index+(event.key==='ArrowDown'?1:items.length-1)+items.length)%items.length]?.focus();}}}><div className="portal-option-picker__search"><input ref={search} type="search" aria-label={`Find ${label}`} value={term} onChange={event=>setTerm(event.target.value)} placeholder="Type to find an option…"/><button type="button" aria-label="Close option search" onClick={close}>×</button></div><div className="portal-option-picker__list">{matches.slice(0,100).map((choice,index)=><button data-option type="button" key={`${choice.value}:${index}`} disabled={choice.disabled} aria-pressed={select.current?.value===choice.value} onClick={event=>{event.preventDefault();event.stopPropagation();choose(choice.value);}}><span>{choice.label}{choice.group&&<small>{choice.group}</small>}</span><span aria-hidden="true">{select.current?.value===choice.value?'✓':''}</span></button>)}{!matches.length&&<p role="status">No matching options.</p>}</div><small>{matches.length>100?'Showing 100 matches · refine your search':`${matches.length} options`}</small></div>,portalHost)}</span>;
}
