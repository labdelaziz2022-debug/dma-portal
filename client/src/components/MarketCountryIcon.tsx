// Reuse the exact approved mockup artwork. Each SVG viewport clips one landmark.
const logos:Record<number,{country:string;view:string}>={
  1:{country:'Egypt',view:'232 308 100 90'},3:{country:'United Arab Emirates',view:'928 306 100 98'},
  4:{country:'United Arab Emirates',view:'232 465 100 94'},9:{country:'United Arab Emirates',view:'930 462 100 98'},
  14:{country:'Saudi Arabia',view:'232 622 100 95'},7:{country:'Kuwait',view:'930 621 100 98'},
  11:{country:'Qatar',view:'232 779 100 116'},10:{country:'Oman',view:'930 779 100 116'}
};
export function MarketCountryIcon({marketId}:{marketId:number}){
  const logo=logos[marketId];
  return logo?<svg className="market-country-icon" viewBox={logo.view} role="img" aria-label={logo.country} preserveAspectRatio="xMidYMid meet"><title>{logo.country}</title><image href="/assets/market-landmarks.png" width="1672" height="941"/></svg>:null;
}
