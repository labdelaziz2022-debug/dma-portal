import {useBrokerIdentities} from '../lib/useBrokerIdentities';
export function BrokerParentCaption({code}:{code:string}){const directory=useBrokerIdentities(),label=directory.label(code);return label!==code?<small className="broker-parent-caption">{label.slice(code.length+3)}</small>:null;}
