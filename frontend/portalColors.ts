import type {Plugin} from 'postcss';

// Pair legacy page-specific light literals with dark equivalents, including lazy CSS.
export const portalColors:Plugin={
  postcssPlugin:'portal-color-pairs',
  Once(root){
    if(root.source?.input.file?.endsWith('DarkTheme.css'))return;
    root.walkDecls(decl=>{
      const text=decl.prop==='color';
      const border=decl.prop.startsWith('border');
      if(!text&&!border&&!/^background(-color|-image)?$/.test(decl.prop))return;
      if(/url\(|light-dark\(/.test(decl.value))return;
      if(text&&/^var\(--(v2-brand-(800|900|950)|navy-950|portal-(text|muted)|fc-(ink|accent|muted)|workspace-(ink|accent|muted)|fix-ink)[,)]/.test(decl.value)){
        const dark=/brand|accent/.test(decl.value)?'#86edc7':decl.value.includes('muted')?'#c4d3e2':'#f2f6fc';
        decl.value='light-dark('+decl.value+','+dark+')';
        return;
      }
      decl.value=decl.value.replace(/#[a-f\d]{6}\b|#[a-f\d]{3}\b|\bwhite\b|\bblack\b|rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*[.\d]+)?\)/gi,raw=>{
        const hex=raw.length===4?raw.slice(1).split('').map(c=>c+c).join(''):raw.slice(1);
        const [r,g,b,a=1]=raw.startsWith('#')?[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)):
          raw.startsWith('rgb')?raw.slice(raw.indexOf('(')+1,-1).split(',').map(Number):
          raw==='white'?[255,255,255]:[0,0,0];
        const brightness=.21*r+.72*g+.07*b;
        let dark='';
        if(text&&brightness<185)dark=r>g+45?'#ffb5bc':g>r+35&&g>b?'#86edc7':b>r+65?'#a9d8ff':brightness<85?'#f2f6fc':'#c4d3e2';
        if(border&&brightness>165)dark='#435970';
        if(!text&&!border&&brightness>145)dark=brightness>248?'#192736':r>b+24?'#492c30':g>r+14?'#174238':'#223749';
        if(!dark)return raw;
        if(a<1)dark+=Math.round(a*255).toString(16).padStart(2,'0');
        return 'light-dark('+raw+','+dark+')';
      });
    });
  }
};
