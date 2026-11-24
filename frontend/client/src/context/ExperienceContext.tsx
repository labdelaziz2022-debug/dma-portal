import {createContext,useCallback,useContext,useEffect,useMemo,useState,type ReactNode} from 'react';
import {useLocation} from 'react-router-dom';

type ToastAction={label:string;run:()=>void|Promise<void>};
interface Toast {id:number;message:string;action?:ToastAction}
interface ExperienceContextValue {announce:(message:string,action?:ToastAction)=>void}
const ExperienceContext=createContext<ExperienceContextValue|null>(null);

export function ExperienceProvider({children}:{children:ReactNode}){
 const location=useLocation();
 const [toasts,setToasts]=useState<Toast[]>([]);
 useEffect(()=>{setToasts([]);},[location.pathname]);
 const announce=useCallback((message:string,action?:ToastAction)=>{const id=Date.now();setToasts(current=>[...current.slice(-2),{id,message,action}]);window.setTimeout(()=>setToasts(current=>current.filter(item=>item.id!==id)),7000);},[]);
 const value=useMemo(()=>({announce}),[announce]);
 return <ExperienceContext.Provider value={value}>{children}<div className="portal-toast-stack" aria-live="polite">{toasts.map(toast=><div className="portal-toast" key={toast.id}><span>{toast.message}</span>{toast.action&&<button type="button" onClick={()=>{void toast.action?.run();setToasts(current=>current.filter(item=>item.id!==toast.id));}}>{toast.action.label}</button>}<button type="button" aria-label="Dismiss message" onClick={()=>setToasts(current=>current.filter(item=>item.id!==toast.id))}>×</button></div>)}</div></ExperienceContext.Provider>;
}
export function useExperience(){const value=useContext(ExperienceContext);if(!value)throw Error('useExperience must be used inside ExperienceProvider');return value;}
