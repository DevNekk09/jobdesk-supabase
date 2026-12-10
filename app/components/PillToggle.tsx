import Icon from './Icon';
type Props={label:string;pressed:boolean;onChange:(value:boolean)=>void;disabled?:boolean;className?:string;switchRole?:boolean};
/** Shared native pill toggle. Never submits a form or changes persistence semantics. */
export default function PillToggle({label,pressed,onChange,disabled=false,className='',switchRole=false}:Props){
 return <button type="button" className={'pill-toggle'+(className?' '+className:'')} role={switchRole?'switch':undefined} aria-checked={switchRole?pressed:undefined} aria-pressed={switchRole?undefined:pressed} disabled={disabled} data-active={pressed?'true':'false'} onClick={()=>onChange(!pressed)}><span className="pill-toggle-mark" aria-hidden="true">{pressed?<Icon name="check"/>:<i/>}</span><span className="pill-toggle-label">{label}</span></button>;
}
