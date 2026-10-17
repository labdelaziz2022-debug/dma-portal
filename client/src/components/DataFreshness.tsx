import { useEffect, useState } from 'react';
import { dataFreshness, type FreshnessInput } from '../lib/dataFreshness';
import { AUTO_REFRESH_SCREENS, getScreenAutoRefreshConfig, isWithinActiveWindow } from '../lib/autoRefresh';
import type { ScreenKey } from '../api/types';

const TITLES:Record<string,ScreenKey>={'Overview':'overview','DMA Orders':'orders','DMA Trade Analysis':'analysis','DMA Performance':'performance','Inbound Router':'router','B2Broker Workspace':'b2broker','DMA Securities':'securities'};
export function DataFreshness({screenTitle,...input}:FreshnessInput&{screenTitle?:string}){
 const [now,setNow]=useState(Date.now);const [offline,setOffline]=useState(()=>typeof navigator!=='undefined'&&navigator.onLine===false);
 useEffect(()=>{const tick=window.setInterval(()=>setNow(Date.now()),5000);const status=()=>setOffline(navigator.onLine===false);window.addEventListener('online',status);window.addEventListener('offline',status);return()=>{window.clearInterval(tick);window.removeEventListener('online',status);window.removeEventListener('offline',status);};},[]);
 const screen=screenTitle?TITLES[screenTitle]:undefined;
 const config=screen&&AUTO_REFRESH_SCREENS.includes(screen)?getScreenAutoRefreshConfig(screen):undefined;
 const state=dataFreshness({...config?{enabled:config.enabled,intervalMs:config.intervalMinutes*60000,withinWindow:isWithinActiveWindow(config)}:{},...input,now,offline:input.offline??offline});
 return <span className={`data-freshness data-freshness--${state.tone}`} title={state.detail}><i aria-hidden="true"/>{state.label}{input.updatedAtUtc&&Number.isFinite(Date.parse(input.updatedAtUtc))&&<small> · {new Date(input.updatedAtUtc).toLocaleTimeString()}</small>}</span>;
}
