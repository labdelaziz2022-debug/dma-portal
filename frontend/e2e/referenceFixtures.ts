import type {B2BrokerSearchResult,SecurityRow,RouterMappingRow} from '../src/api/types';
const timestamp='2026-11-13T08:00:00.000Z';
const envelope=(data:unknown[])=>({data,totalCount:data.length,lastUpdatedUtc:timestamp,hasMore:false,nextCursor:null,appliedScope:{},warnings:[]});
const brokers:B2BrokerSearchResult[]=Array.from({length:24},(_,index)=>({b2bBrokerId:String(102000+index),code:`DEMO-BROKER-${index+1}`,hubId:'1',hub:'Synthetic DMA hub',hubCode:'DMA',marketCodeType:'Bloomberg',fixProtocolVersion:'FIX 4.4',replyWithCurrencyIsoCode:true,suspended:false}));
const securities:SecurityRow[]=Array.from({length:35},(_,index)=>({securityId:String(800001+index),marketId:'1',market:'EGX',price:25.5+index,minPrice:20,maxPrice:100,currency:'EGP',suspended:false,allowSellOnly:false,allowSellShort:true,sedol:`B000${index}`,isin:`EG000000${index}`,ric:`DEMO${index}.CA`,exchangeSymbol:`DEMO${index}`,bloombergCode:`DEMO${index} EY`,bourseMarketCode:'EGX',ordersIdentifier:`DEMO-${index}`,other:null}));
const mappings:RouterMappingRow[]=brokers.map(broker=>({router:'RorIn',b2bBrokerCode:broker.code,b2bBrokerId:broker.b2bBrokerId,marketCode:'EGX',marketId:'1',marketCodeType:'Bloomberg',securityCode:'-1',handleInstruction:'DMA',accountCode:'-1',targetSystem:'DMA System',marketCodeValidationWithB2BBroker:'Matched'}));
export function referenceFixture(url:URL):unknown|undefined{
 const path=url.pathname;
 if(path==='/api/screens/b2broker/reference')return envelope([{hubs:[{id:'1',name:'Synthetic DMA hub',code:'DMA'}],marketCodeTypes:[{id:'1',name:'Bloomberg'}],total:brokers.length,active:brokers.length,suspended:0}]);
 if(path==='/api/screens/b2broker/search')return envelope(brokers);
 if(/^\/api\/screens\/b2broker\/\d+$/.test(path)){const profile=brokers.find(row=>row.b2bBrokerId===path.split('/').at(-1));return envelope(profile?[{profile,configKeys:[],marketBehaviors:[],matchingCriteria:[],routingMappings:[],marketLimits:[],marketConfig:[],fixTemplates:[]}]:[]);}
 if(path==='/api/screens/securities/reference')return envelope([{markets:[{id:'1',code:'EGX'}],currencies:['EGP'],total:securities.length,active:securities.length,suspended:0}]);
 if(path==='/api/screens/securities')return envelope(securities);
 if(path==='/api/screens/router/reference')return envelope([{routers:['RorIn','BlpIn','FdsIn'],sources:[],brokers:brokers.map(row=>({id:row.b2bBrokerId,code:row.code})),marketCodeTypes:['Bloomberg'],orderStatuses:['Matched']}]);
 if(path==='/api/screens/router/mappings')return envelope(mappings);
 if(path==='/api/screens/router/messages')return envelope([]);
 if(path==='/api/screens/router/configuration/reference')return envelope([{brokers:brokers.map(row=>({id:Number(row.b2bBrokerId),code:row.code})),markets:[{id:1,name:'EGX'}],writesEnabled:false}]);
 if(path==='/api/screens/router/configuration/rules')return envelope(brokers.map(row=>({brokerCode:row.code,marketCode:'EGX',securityCode:'-1',handleInstruction:1,targetSystemId:2,accountCode:'-1'})));
 if(path==='/api/screens/router/configuration/brokers')return envelope(brokers.map(row=>({brokerId:Number(row.b2bBrokerId),brokerCode:row.code,marketIdentifierTypeId:1,securityIdentifierTypeId:1})));
 if(path==='/api/screens/local-brokers/reference')return envelope([{localBrokers:[],b2bBrokers:[],markets:[{id:1,name:'EGX'}],writesEnabled:false}]);
 if(path==='/api/screens/account-codes/duplicate-alert')return envelope([{duplicateGroups:0,extraRows:0,fingerprint:'empty'}]);
 return undefined;
}
