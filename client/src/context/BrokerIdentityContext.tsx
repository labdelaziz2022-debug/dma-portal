import {useMemo,type ReactNode} from 'react';
import {useQuery} from '@tanstack/react-query';
import {useAuth} from './AuthContext';
import {apiRequest} from '../api/client';
import {canAccessScreen} from '../lib/permissions';
import {BrokerIdentityContext,createBrokerDirectory,type BrokerIdentity} from '../lib/useBrokerIdentities';
export function BrokerIdentityProvider({children}:{children:ReactNode}){
 const {user}=useAuth(),enabled=!!user&&(['orders','analysis','b2broker','router','local-brokers','monitoring','fix-parser','atdl-analysis','access-control'] as const).some(screen=>canAccessScreen(user.role,screen));
 const query=useQuery({queryKey:['broker-identities',user?.id,user?.role],enabled,queryFn:async({signal})=>{const result=await apiRequest<{data:BrokerIdentity[]}>('/api/screens/broker-identities',{signal});if(!Array.isArray(result.data)||result.data.some(row=>typeof row.code!=='string'||(row.internationalBrokerName!=null&&typeof row.internationalBrokerName!=='string')||(row.adviserName!=null&&typeof row.adviserName!=='string')))throw Error('Broker reference data is invalid.');return result;},staleTime:300000,refetchInterval:300000,refetchIntervalInBackground:false,retry:false});
 const directory=useMemo(()=>createBrokerDirectory(enabled?query.data?.data??[]:[]),[enabled,query.data?.data]);
 return <BrokerIdentityContext.Provider value={directory}>{children}</BrokerIdentityContext.Provider>;
}
