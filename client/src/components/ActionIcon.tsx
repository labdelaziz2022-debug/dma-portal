/** Decorative inline icons keep visible action labels and accessible names intact. */
export function ActionIcon({name}:{name:'refresh'|'search'|'copy'|'download'|'send'|'save'|'filter'|'chevronLeft'|'chevronRight'|'clear'}){
 const paths={refresh:'M20 7v5h-5M4 17v-5h5M6.1 7a7 7 0 0 1 11.6-2L20 8M4 16l2.3 3A7 7 0 0 0 18 17',search:'m21 21-5-5M19 10.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0',copy:'M9 8V3h12v13h-5M3 8h13v13H3z',download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',send:'m3 3 18 9-18 9 4-9-4-9Zm4 9h14',save:'M5 3h12l4 4v14H3V3h2Zm2 0v6h10V3M7 21v-8h10v8',filter:'M4 6h16M7 12h10M10 18h4',chevronLeft:'m15 5-7 7 7 7',chevronRight:'m9 5 7 7-7 7',clear:'m6 6 12 12M18 6 6 18'};
 return <svg className="portal-action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={paths[name]}/></svg>;
}
