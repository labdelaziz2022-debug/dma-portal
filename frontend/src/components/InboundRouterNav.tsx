import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
export function InboundRouterNav({children}:{children?:ReactNode}) {
  const {pathname}=useLocation();
  return <nav className="routing-page-links inbound-router-nav" aria-label="Inbound router pages">
    {([['/router','Inbound Router'],['/router/rules','Routing Rules'],['/router/brokers','B2B Brokers']] as const).map(([path,label])=><Link key={path} className="btn btn--secondary" aria-current={pathname===path?'page':undefined} to={path}>{label}</Link>)}
    {children&&<div className="inbound-router-nav__tools">{children}</div>}
  </nav>;
}
