import {isValidElement,type ReactNode} from 'react';
/** Search visible cell children without executing components or inspecting hidden props. */
export function tableSearchText(value:ReactNode):string{
 if(typeof value==='string'||typeof value==='number')return String(value);
 if(Array.isArray(value))return value.map(tableSearchText).join(' ');
 if(isValidElement<{children?:ReactNode;hidden?:boolean;'aria-hidden'?:boolean|string}>(value)){
  if(value.props.hidden||value.props['aria-hidden']===true||value.props['aria-hidden']==='true')return '';
  return tableSearchText(value.props.children);
 }
 return '';
}
