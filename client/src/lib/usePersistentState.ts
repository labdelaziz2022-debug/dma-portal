import {useEffect,useState,type Dispatch,type SetStateAction} from 'react';

/** Restores non-sensitive screen preferences for the signed-in browser session. */
export function usePersistentState<T>(key:string,initial:T|(()=>T),storage:'session'|'local'='session'):[T,Dispatch<SetStateAction<T>>]{
 const store=typeof window==='undefined'?null:storage==='local'?window.localStorage:window.sessionStorage;
 const [value,setValue]=useState<T>(()=>{try{const saved=store?.getItem(key);if(saved!==null&&saved!==undefined)return JSON.parse(saved) as T;}catch{/* Use the current screen defaults. */}return typeof initial==='function'?(initial as ()=>T)():initial;});
 useEffect(()=>{try{store?.setItem(key,JSON.stringify(value));}catch{/* Keep state in memory when storage is unavailable. */}},[key,store,value]);
 return[value,setValue];
}
