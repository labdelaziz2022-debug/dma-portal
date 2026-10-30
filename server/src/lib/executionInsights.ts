interface InsightRecord {date:string;broker:string;security:string;client:string;value:number|null}
/** Concentration is unavailable for incomplete/negative USD, never a ratio of
 * a partial numerator to a complete denominator. Callers label covered data. */
export function executionInsights(rows:InsightRecord[]){
 const days=new Set(rows.map(row=>row.date).filter(Boolean)).size;
 const valid=rows.every(row=>row.value!==null&&Number.isFinite(row.value)&&row.value>=0);
 const total=valid?rows.reduce((sum,row)=>sum+(row.value??0),0):null;
 function share(key:'broker'|'security'|'client'){
  if(total===null||total<=0)return null;
  const groups=new Map<string,number>();for(const row of rows){const label=row[key];if(!label)return null;groups.set(label,(groups.get(label)??0)+(row.value??0));}
  return Math.max(0,...groups.values())/total*100;
 }
 return{activeDays:days,averageDailyUsd:total!==null&&days?total/days:null,topBrokerShare:share('broker'),topSecurityShare:share('security'),topClientShare:share('client')};
}
