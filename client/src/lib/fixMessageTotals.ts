import {getFixTagValue,type FixMessage} from './fixParser';
/** Sum the matching messages, without silently deduplicating fills or substituting CumQty. */
export function sumLastShares(messages:readonly FixMessage[]) {
 let units=0n,scale=0,count=0,invalid=0;
 for(const message of messages){
  const raw=getFixTagValue(message.raw,'32').trim();
  if(!raw)continue;
  if(raw.length>64||!/^[-+]?\d+(?:\.\d+)?$/.test(raw)){invalid++;continue;}
  const [whole,fraction='']=raw.split('.');
  const nextScale=fraction.length;
  if(nextScale>scale){units*=10n**BigInt(nextScale-scale);scale=nextScale;}
  const signed=BigInt(whole.replace(/^\+/,''))*10n**BigInt(nextScale)+(raw.startsWith('-')?-1n:1n)*BigInt(fraction||'0');
  units+=signed*10n**BigInt(scale-nextScale);count++;
 }
 const negative=units<0n,absolute=negative?-units:units;
 const digits=absolute.toString().padStart(scale+1,'0');
 const whole=scale?digits.slice(0,-scale):digits,fraction=scale?digits.slice(-scale).replace(/0+$/,''):'';
 const total=`${negative?'-':''}${whole}${fraction?'.'+fraction:''}`;
 const formatted=`${negative?'-':''}${BigInt(whole).toLocaleString('en-US')}${fraction?'.'+fraction:''}`;
 return {total,formatted,count,invalid};
}
