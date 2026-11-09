import {useQuery} from '@tanstack/react-query';
import {apiRequest} from '../api/client';
import type {ApiResponse} from '../api/types';
interface Connection {server:string;database:string;windowsIdentity:string;authentication:string;objects?:string}
export function DatabaseConnectionPanel(){
  const query=useQuery({queryKey:['database-connection'],enabled:false,retry:false,queryFn:({signal})=>apiRequest<ApiResponse<Connection>>('/api/screens/access-control/database/connection',{signal})});
  const atdlQuery=useQuery({queryKey:['database-connection','atdl'],enabled:false,retry:false,queryFn:({signal})=>apiRequest<ApiResponse<Connection>>('/api/screens/access-control/database/atdl-connection',{signal})});
  const result=query.data?.data[0];
  const atdl=atdlQuery.data?.data[0];
  return <section className="access-panel"><h2>Database connection</h2><p>The database uses the Windows account running the API. When you start the portal on your machine, this is your Windows account. On IIS, it is the app-pool/service account.</p><p>For local SQL testing, start with <code>npm.cmd run dev:sql</code>. The default listener is EFGDMADB-AG and database is DMA; set SQL_SERVER / SQL_DATABASE before starting to use another configuration.</p>
    <button className="btn btn--primary" disabled={query.isFetching} onClick={()=>void query.refetch()}>{query.isFetching?'Checking…':'Test Windows database connection'}</button>
    {query.isError&&<p role="alert">{query.error.message}</p>}
    {result&&!query.isError&&<dl><dt>Server</dt><dd>{result.server}</dd><dt>Database</dt><dd>{result.database}</dd><dt>Windows identity reported by SQL</dt><dd>{result.windowsIdentity}</dd><dt>Authentication</dt><dd>{result.authentication}</dd></dl>}
    <hr/><h3>ATDL · PostTrade</h3><p>Tests the dedicated ATDL server, PostTrade database, required PTI tables and report columns using the same Windows identity and connection path as ATDL Analysis.</p>
    <button className="btn btn--secondary" disabled={atdlQuery.isFetching} onClick={()=>void atdlQuery.refetch()}>{atdlQuery.isFetching?'Checking PostTrade…':'Test ATDL PostTrade connection'}</button>
    {atdlQuery.isError&&<p role="alert">{atdlQuery.error.message}</p>}
    {atdl&&!atdlQuery.isError&&<dl><dt>ATDL server</dt><dd>{atdl.server}</dd><dt>Database</dt><dd>{atdl.database}</dd><dt>Required objects</dt><dd>{atdl.objects}</dd><dt>Windows identity reported by SQL</dt><dd>{atdl.windowsIdentity}</dd><dt>Authentication</dt><dd>{atdl.authentication}</dd></dl>}
  </section>;
}
