import {useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {useAuth} from '../context/AuthContext';
import {useExperience} from '../context/ExperienceContext';
import {canAccessScreen} from '../lib/permissions';

export function PortalOnboarding(){
 const {user}=useAuth(),{showOnboarding,completeOnboarding}=useExperience(),navigate=useNavigate(),[step,setStep]=useState(0);
 if(!showOnboarding||!user)return null;
 const role=user.role.replaceAll('_',' '),steps=[
  {title:`Welcome, ${role}`,body:'This workspace keeps operational work, alerts and investigations together. Your permissions and desk scope continue to control every result.'},
  {title:'Find anything quickly',body:'Press Ctrl or Command + K to open a screen, order, broker or security. Recent searches and useful commands stay in the palette.'},
  {title:'Keep your workspace',body:'Save filtered views, pin evidence to a case, and use Compact mode for dense tables. These preferences follow your user or browser.'},
  {title:'Start with attention',body:'The notification bell is your unified work inbox for monitoring events, task follow-ups, performance alerts and code coverage.'},
 ];
 const last=step===steps.length-1;
 return <div className="portal-onboarding" role="dialog" aria-modal="true" aria-labelledby="portal-onboarding-title"><div><span>DMA PORTAL · {step+1}/{steps.length}</span><h2 id="portal-onboarding-title">{steps[step].title}</h2><p>{steps[step].body}</p><div className="portal-onboarding__progress">{steps.map((_,index)=><i className={index<=step?'is-active':''} key={index}/>)}</div><footer><button className="btn btn--ghost" onClick={completeOnboarding}>Skip</button>{step>0&&<button className="btn btn--secondary" onClick={()=>setStep(value=>value-1)}>Back</button>}<button className="btn btn--primary" onClick={()=>{if(last){completeOnboarding();const path=canAccessScreen(user.role,'monitoring')?'/monitoring':'/';navigate(path);}else setStep(value=>value+1);}}>{last?'Open my workspace':'Next'}</button></footer></div></div>;
}
