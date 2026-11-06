import {useQuery} from '@tanstack/react-query';
import {apiRequest} from '../api/client';
import type {ClientListGroup} from '../api/types';
import {PortalSelect} from './PortalSelect';

export function BrokerGroupSelect({value,onChange}:{value:string;onChange:(value:string)=>void}){
 const query=useQuery({queryKey:['broker-groups'],queryFn:({signal})=>apiRequest<{data:ClientListGroup[]}>('/api/screens/broker-groups',{signal}),staleTime:300_000,retry:false});
 const groups=query.data?.data??[];
 return <label>Broker group<PortalSelect value={value} onChange={event=>onChange(event.target.value)} disabled={query.isPending||query.isError}><option value="">All broker groups</option>{groups.map(group=><option key={group.id} value={group.id}>{group.name} · {group.groupingKey}{group.automatic?'':' · Manual'}</option>)}</PortalSelect>{query.isError&&<small>Groups unavailable; use the broker filter.</small>}</label>;
}
