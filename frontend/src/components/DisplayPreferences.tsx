import {useEffect,useState} from 'react';
import {readPortalTheme,setPortalTheme} from '../lib/displayTheme';
export function DisplayPreferences(){
 const [density,setDensity]=useState<'comfortable'|'compact'>(()=>{try{return localStorage.getItem('dma.ui.density')==='compact'?'compact':'comfortable';}catch{return 'comfortable';}});
 useEffect(()=>{document.documentElement.dataset.density=density;try{localStorage.setItem('dma.ui.density',density);}catch{/* Session preference remains available. */}},[density]);
 const [dark,setDark]=useState(readPortalTheme);
 function toggleTheme(){
  const next=!dark;
  setDark(next);setPortalTheme(next);
  try{localStorage.setItem('dma.ui.theme',next?'dark':'light');}catch{/* The current tab keeps its preference. */}
 }
 return <><button type="button" className="portal-density-toggle" aria-pressed={dark} onClick={toggleTheme}>
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 13a9 9 0 0 1-10-10 9 9 0 1 0 10 10z"/></svg><span>Dark mode</span>
 </button><button type="button" className="portal-density-toggle" aria-label="Compact table density" aria-pressed={density==='compact'} title={density==='compact'?'Switch to comfortable spacing':'Switch to compact spacing'} onClick={()=>{const next=density==='compact'?'comfortable':'compact';setDensity(next);window.dispatchEvent(new CustomEvent('dma:table-density',{detail:next}));}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span>{density==='compact'?'Compact':'Comfortable'}</span></button></>;
}
