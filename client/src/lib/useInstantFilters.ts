import {useEffect,useRef} from 'react';
/** Debounce typing only; query keys and AbortSignal keep superseded searches isolated. */
export function useInstantFilters<T>(draft:T,apply:(value:T)=>void,delay=250){
 const callback=useRef(apply);
 useEffect(()=>{callback.current=apply;},[apply]);
 const signature=JSON.stringify(draft);
 useEffect(()=>{const timer=window.setTimeout(()=>callback.current(JSON.parse(signature) as T),delay);return()=>window.clearTimeout(timer);},[signature,delay]);
}
