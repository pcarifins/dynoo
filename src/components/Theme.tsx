import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import {Moon,Sun} from 'lucide-react';

type Theme='classic'|'carbon';
const storageKey='dynodyn-ui-theme';
const ThemeContext=createContext<{theme:Theme;toggle:()=>void}>({theme:'classic',toggle:()=>{}});
export function ThemeProvider({children}:{children:ReactNode}){
  const [theme,setTheme]=useState<Theme>(()=>{try{return localStorage.getItem(storageKey)==='carbon'?'carbon':'classic';}catch{return 'classic';}});
  useEffect(()=>{try{localStorage.setItem(storageKey,theme);}catch{}},[theme]);
  return <ThemeContext.Provider value={{theme,toggle:()=>setTheme(v=>v==='carbon'?'classic':'carbon')}}><div data-dynodyn-theme={theme}>{children}</div></ThemeContext.Provider>;
}
export function ThemeToggle(){
  const {theme,toggle}=useContext(ThemeContext);
  const carbon=theme==='carbon';
  return <button type="button" className="theme-toggle" aria-label={carbon?'Switch to Classic Navy':'Switch to Carbon Black'} aria-pressed={carbon} title={carbon?'Classic Navy':'Carbon Black Edition'} onClick={toggle}>{carbon?<Sun size={15} aria-hidden="true"/>:<Moon size={15} aria-hidden="true"/>}<span>{carbon?'Classic Navy':'Carbon Black'}</span></button>;
}
