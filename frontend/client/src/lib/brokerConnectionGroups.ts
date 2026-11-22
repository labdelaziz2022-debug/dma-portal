import type {BrokerIdentity} from './useBrokerIdentities';
/** Group verified parent identities; never guess from connection-code prefixes. */
export function brokerConnectionGroups<T extends {code:string;b2bBrokerId:string;internationalBrokerId?:number|null;adviserId?:number|null;internationalBrokerName?:string|null;adviserName?:string|null}>(connections:readonly T[],identities:readonly BrokerIdentity[]) {
 const groups=new Map<string,{key:string;broker:string;manager:string;connections:T[]}>();
 const directory=new Map<string,BrokerIdentity[]>();
 for(const identity of identities){const matches=directory.get(identity.code)??[];matches.push(identity);directory.set(identity.code,matches);}
 for(const connection of connections){
  const matches=directory.get(connection.code)??[];
  const identity=connection.internationalBrokerId!==undefined||connection.adviserId!==undefined?connection:matches.length===1?matches[0]:null;
  const hasParent=identity&&(identity.internationalBrokerId!=null||identity.adviserId!=null);
  const key=hasParent?JSON.stringify([identity.internationalBrokerId,identity.adviserId]):`connection:${connection.b2bBrokerId}`;
  const group=groups.get(key)??{key,broker:identity?.internationalBrokerName??(identity?.internationalBrokerId!=null?`International broker ${identity.internationalBrokerId}`:'Unassigned international broker'),manager:identity?.adviserName??(identity?.adviserId!=null?`Fund manager ${identity.adviserId}`:'Unassigned fund manager'),connections:[]};
  group.connections.push(connection);groups.set(key,group);
 }
 return [...groups.values()].sort((a,b)=>a.broker.localeCompare(b.broker)||a.manager.localeCompare(b.manager));
}
