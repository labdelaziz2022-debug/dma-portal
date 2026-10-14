const countries: Record<number,{name:string;symbol:string}>={1:{name:'Egypt',symbol:'egypt'},3:{name:'United Arab Emirates',symbol:'uae'},4:{name:'United Arab Emirates',symbol:'uae'},9:{name:'United Arab Emirates',symbol:'uae'},14:{name:'Saudi Arabia',symbol:'saudi'},7:{name:'Kuwait',symbol:'kuwait'},11:{name:'Qatar',symbol:'qatar'},10:{name:'Oman',symbol:'oman'}};
const paths: Record<string,string>={
  egypt:'M3 27 13 8 23 27Z M15 27 23 13 30 27Z M13 8 17 27 M2 30H31',
  uae:'M4 29V19H10V29 M13 29V12H19V29 M22 29V6H28V29 M25 6V2 M2 30H31',
  saudi:'M16 5V21 M16 8Q8 1 5 9 M16 8Q24 1 27 9 M16 9Q7 5 7 14 M16 9Q25 5 25 14 M6 24 26 30 M26 24 6 30 M4 23 7 26 M28 23 25 26',
  kuwait:'M9 30V18 M9 8V3 M5 13a4 5 0 1 0 8 0a4 5 0 1 0-8 0 M22 30V22 M22 14V7 M19 18a3 4 0 1 0 6 0a3 4 0 1 0-6 0 M2 30H31',
  qatar:'M10 30V12L23 6V30 M18 8V2 M10 16 23 11 M10 22 23 17 M10 28 23 23 M6 30H28',
  oman:'M4 30V13H10V9H14V13H19V9H23V13H29V30Z M4 13V7 M8 13V7 M25 13V7 M29 13V7 M13 30V23Q17 18 21 23V30'
};
export function MarketCountryIcon({marketId}:{marketId:number}){
  const country=countries[marketId];
  return country?<svg className="market-country-icon" viewBox="0 0 34 34" role="img" aria-label={country.name}><title>{country.name}</title><path d={paths[country.symbol]} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>:null;
}
