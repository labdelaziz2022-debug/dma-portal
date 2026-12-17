import {useState} from 'react';
import {readPortalTheme,setPortalTheme} from '../lib/displayTheme';
export function DisplayPreferences(){
 const [dark,setDark]=useState(readPortalTheme);
 function toggleTheme(){
  const next=!dark;
  setDark(next);setPortalTheme(next);
  try{localStorage.setItem('dma.ui.theme',next?'dark':'light');}catch{/* The current tab keeps its preference. */}
 }
 return <><button type="button" className="portal-density-toggle" aria-pressed={dark} onClick={toggleTheme}>
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 13a9 9 0 0 1-10-10 9 9 0 1 0 10 10z"/></svg><span>Dark mode</span>
 </button></>;
}
