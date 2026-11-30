import { createHash } from 'crypto';
import sql from 'mssql';
import { getSqlPool, ordersDatabase, dmaEtViewsEnabled } from './sqlServer';
import { AppError, badRequest, notFound } from '../lib/errors';
import { markets } from '../mockData/reference';

interface Field { name:string; column:string; label:string; kind:'id'|'text'|'decimal'|'boolean'; lookup?:string }
interface Section { label:string; table:string; keys:string[]; fields:Field[]; singleton?:boolean }
const field=(name:string,column:string,label:string,kind:Field['kind']='id',lookup?:string):Field=>({name,column,label,kind,lookup});
const market=field('marketId','MarketID','Market','id','markets');
export const brokerSections:Record<string,Section>={
  configuration:{label:'Connection overrides',table:'B2BBrokerConfigurations',keys:['B2BBrokerConfigurationKeyID'],fields:[field('keyId','B2BBrokerConfigurationKeyID','Configuration key','id','configKeys'),field('value','Value','Override value','text')]},
  'market-configuration':{label:'Market settings',table:'B2BBrokerMarketConfigurations',keys:['MarketID','B2BBrokerMarketConfigurationKeyID'],fields:[market,field('keyId','B2BBrokerMarketConfigurationKeyID','Market setting','id','marketKeys')]},
  behavior:{label:'Market behaviours',table:'B2BBrokerMarketCustomBehaviors',keys:['MarketID','B2BBrokerMarketCustomBehaviorKeyID'],fields:[market,field('keyId','B2BBrokerMarketCustomBehaviorKeyID','Behaviour','id','behaviorKeys')]},
  limits:{label:'Market limits',table:'B2BBrokerMarketLimits',keys:['MarketID'],fields:[market,field('maxQuantity','MaxQuantityPerTrade','Maximum quantity per trade','decimal'),field('maxAmount','MaxAmountPerTrade','Maximum amount per trade','decimal'),field('minorCurrency','UseMinorCurrency','Use minor currency','boolean')]},
  'fix-templates':{label:'FIX assignments',table:'B2BBrokerFIXTemplates',keys:['FIXMessageTemplateTypeID','FIXMessageTemplateID'],fields:[field('typeId','FIXMessageTemplateTypeID','Message template type','id','templateTypes'),field('templateId','FIXMessageTemplateID','Assigned template','id','templates')]},
  'market-code-type':{label:'Market identifier code type',table:'B2BBrokers',keys:[],singleton:true,fields:[field('typeId','MarketCodeTypeID','Market identifier code type','id','marketCodeTypes')]}
};
const lookups:Record<string,{table:string;id:string;label:string;where?:string}>={
  markets:{table:'Markets',id:'MarketID',label:'CONVERT(nvarchar(20),MarketID)',where:'IsDMAEnabled=1'},
  configKeys:{table:'B2BBrokerConfigurationKeys',id:'B2BBrokerConfigurationKeyID',label:'[Key]'},
  marketKeys:{table:'B2BBrokerMarketConfigurationKeys',id:'B2BBrokerMarketConfigurationKeyID',label:'[Key]'},
  behaviorKeys:{table:'_B2BBrokerMarketCustomBehaviorKeys',id:'B2BBrokerMarketCustomBehaviorKeyID',label:'Name'},
  templateTypes:{table:'_FIXMessageTemplateTypes',id:'FIXMessageTemplateTypeID',label:'Name'},
  templates:{table:'FIXMessageTemplates',id:'FIXMessageTemplateID',label:'Name'},
  marketCodeTypes:{table:'_MarketCodeTypes',id:'MarketCodeTypeID',label:'Name'}
};
export function brokerSection(name:string):Section { if(!Object.hasOwn(brokerSections,name))throw badRequest('Unknown broker configuration section.');return brokerSections[name]; }
export function brokerInteger(value:unknown):number { if(!/^\d+$/.test(String(value))||!Number.isSafeInteger(Number(value))||Number(value)<1||Number(value)>2147483647)throw badRequest('Choose a valid positive identifier.');return Number(value); }
type Row=Record<string,unknown>;
const revision=(row:Row)=>createHash('sha256').update(JSON.stringify(row)).digest('hex');
const select=(section:Section)=>section.fields.map(f=>`CONVERT(nvarchar(max),[${f.column}]) AS [${f.name}]`).join(',');
export function brokerValues(section:Section,raw:unknown):Record<string,string> {
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw badRequest('Configuration values are required.');
  const values=raw as Row;
  if(Object.keys(values).some(k=>!section.fields.some(f=>f.name===k)))throw badRequest('Unknown configuration field.');
  return Object.fromEntries(section.fields.map(f=>{
    const value=values[f.name];
    if(f.kind==='id')return [f.name,String(brokerInteger(value))];
    if(f.kind==='boolean'){if(!['0','1',false,true].includes(value as never))throw badRequest(`Choose Yes or No for ${f.label}.`);return[f.name,value===true||value==='1'?'1':'0'];}
    if(typeof value!=='string'||value.length>4000)throw badRequest(`Invalid ${f.label}.`);
    if(f.kind==='decimal'&&!/^\d{1,38}(?:\.\d{1,38})?$/.test(value))throw badRequest(`${f.label} must be a non-negative decimal, without exponent notation.`);
    return[f.name,value];
  }));
}
export async function brokerMaintenanceView(brokerId:number,name:string){
  const section=brokerSection(name),pool=await getSqlPool(ordersDatabase());
  const source = name === 'fix-templates' && dmaEtViewsEnabled?.()
    ? 'dbo.ET_vw_B2BBrokerFixAssignment'
    : `DMA.[${section.table}]`;
  const result=await pool.request().input('Broker',sql.Int,brokerId).query<Row>(`SELECT ${select(section)} FROM ${source} WHERE B2BBrokerID=@Broker;`);
  const options:Record<string,Row[]>={};
  for(const key of new Set(section.fields.flatMap(f=>f.lookup?[f.lookup]:[]))){const item=lookups[key];options[key]=(await pool.request().query<Row>(`SELECT [${item.id}] AS id,${item.label} AS label FROM DMA.[${item.table}] ${item.where?`WHERE ${item.where}`:''} ORDER BY ${item.label},[${item.id}]`)).recordset.map(row=>key==='markets'?{...row,label:markets.find(m=>m.marketId===Number(row.id))?.name??`Market ${row.id}`}:row);}
  return{label:section.label,fields:section.fields.map(({name,label,kind,lookup})=>({name,label,kind,lookup})),singleton:!!section.singleton,options,rows:result.recordset.map(row=>({values:row,revision:revision(row)}))};
}

export async function changeBrokerConfiguration(brokerId:number,name:string,operation:string,body:Row){
  const section=brokerSection(name);
  if(!['create','update','delete'].includes(operation)||section.singleton&&operation!=='update')throw badRequest('This broker field supports updates only.');
  const after=operation==='delete'?null:brokerValues(section,body.after);
  if(operation!=='create'&&(typeof body.revision!=='string'||!/^[a-f\d]{64}$/.test(body.revision)))throw badRequest('Refresh and select a current record.');
  const pool=await getSqlPool(ordersDatabase()),tx=pool.transaction();
  await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try{
    const broker=await tx.request().input('Broker',sql.Int,brokerId).query('SELECT B2BBrokerID FROM DMA.B2BBrokers WITH (UPDLOCK,HOLDLOCK) WHERE B2BBrokerID=@Broker');
    if(!broker.recordset.length)throw notFound('Broker connection not found.');
    const rows=(await tx.request().input('Broker',sql.Int,brokerId).query<Row>(`SELECT ${select(section)} FROM DMA.[${section.table}] WITH (UPDLOCK,HOLDLOCK) WHERE B2BBrokerID=@Broker`)).recordset;
    const matches=rows.filter(row=>revision(row)===body.revision);
    if(operation!=='create'&&matches.length!==1)throw new AppError(409,'Configuration changed or is ambiguous. Refresh before saving.');
    const before=matches[0];
    // Validate lookups again inside the transaction; clients cannot invent keys.
    if(after)for(const f of section.fields.filter(f=>f.lookup)){
      const item=lookups[f.lookup!];const valid=await tx.request().input('Value',sql.Int,Number(after[f.name])).query(`SELECT [${item.id}] FROM DMA.[${item.table}] WITH (HOLDLOCK) WHERE [${item.id}]=@Value ${item.where?`AND ${item.where}`:''}`);
      if(valid.recordset.length!==1)throw badRequest(`The selected ${f.label} is no longer available.`);
    }
    if(after){
      const metadata=(await tx.request().input('Table',sql.NVarChar(200),section.table).query<Row>(`SELECT c.name,c.max_length,c.precision,c.scale,t.name AS type FROM sys.columns c JOIN sys.tables tb ON tb.object_id=c.object_id JOIN sys.schemas s ON s.schema_id=tb.schema_id JOIN sys.types t ON t.user_type_id=c.user_type_id WHERE s.name='DMA' AND tb.name=@Table`)).recordset;
      for(const f of section.fields.filter(f=>f.kind==='decimal'||f.kind==='text')){
        const column=metadata.find(c=>c.name===f.column);if(!column)throw badRequest('Database schema could not be verified. No changes saved.');
        const value=after[f.name];
        if(f.kind==='decimal'){
          if(!['decimal','numeric','money','smallmoney','int','bigint','smallint','tinyint'].includes(String(column.type)))throw badRequest('Unsupported limit storage type. No changes saved.');
          const [whole,fraction='']=value.split('.');const scale=Number(column.scale),precision=Number(column.precision);
          if(fraction.length>scale||whole.replace(/^0+/,'').length>precision-scale)throw badRequest(`${f.label} exceeds database precision or scale.`);
        }else if(Number(column.max_length)!==-1){
          const length=String(column.type).startsWith('n')?value.length*2:Buffer.byteLength(value,'utf8');
          if(length>Number(column.max_length))throw badRequest(`${f.label} is too long for this configuration key.`);
        }
      }
      const keyFields=section.fields.filter(f=>section.keys.includes(f.column));
      if(rows.some(row=>row!==before&&keyFields.every(f=>String(row[f.name])===after[f.name])))throw new AppError(409,'An assignment with these keys already exists. Edit the existing record.');
    }
    const request=tx.request().input('Broker',sql.Int,brokerId);
    let where='B2BBrokerID=@Broker';
    if(before)for(const f of section.fields.filter(f=>section.keys.includes(f.column))){request.input(`old_${f.name}`,sql.Int,Number(before[f.name]));where+=` AND [${f.column}]=@old_${f.name}`;}
    if(after)for(const f of section.fields)request.input(`new_${f.name}`,f.kind==='id'?sql.Int:sql.NVarChar(4000),f.kind==='id'?Number(after[f.name]):after[f.name]);
    const statement=operation==='delete'?`DELETE FROM DMA.[${section.table}] WHERE ${where}`:operation==='create'?`INSERT INTO DMA.[${section.table}] (B2BBrokerID,${section.fields.map(f=>`[${f.column}]`).join(',')}) VALUES (@Broker,${section.fields.map(f=>`@new_${f.name}`).join(',')})`:`UPDATE DMA.[${section.table}] SET ${section.fields.map(f=>`[${f.column}]=@new_${f.name}`).join(',')} WHERE ${where}`;
    const changed=await request.query(`${statement}; SELECT @@ROWCOUNT AS changed;`);
    if(Number(changed.recordset[0]?.changed)!==1)throw new AppError(409,'Expected one configuration record. No changes saved.');
    await tx.commit();
  }catch(error){await tx.rollback().catch(()=>undefined);throw error;}
}
