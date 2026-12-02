export const DISCORD_INVITE='https://discord.gg/peA2xXWpJx';
export type PricePackage={name:string;price:string;description:string;features:string[];featured?:boolean};
export type PriceGroup={id:string;name:string;description:string;packages:PricePackage[]};
export const defaultPriceGroups:PriceGroup[]=[
 {id:'server',name:'Discord Server',description:'Individuelle Server-Einrichtung.',packages:[
 {name:'Klein',price:'10 €',description:'Ein kompakter, sauber strukturierter Discord-Server.',features:[]},
 {name:'Groß',price:'25 €',description:'Ein umfangreicher Server mit individueller Struktur und Design.',features:[]}]},
 {id:'web',name:'Website',description:'Individuelle Website-Entwicklung.',packages:[
 {name:'Auf Anfrage',price:'Ab 25 €',description:'Eine moderne Website, passend zu deinem Projekt.',features:[]}]},
 {id:'bot',name:'Discord Bot',description:'Individuelle Bot-Entwicklung.',packages:[
 {name:'Auf Anfrage',price:'Ab 10 €',description:'Ein individueller Discord-Bot nach deinen Wünschen.',features:[]}]}];
export const defaultPortfolio=[
 {name:'NovaLab Code',category:'Lernplattform · Webentwicklung',description:'Interaktive Lernplattform für Programmierung, FiveM und Blender. Mit strukturierten Kursen, Praxisaufgaben, Quiz, XP-System und gespeichertem Lernfortschritt. Zugang nach Freischaltung.',asset:'portfolio-code',url:'https://akraniss05.github.io/NovaLab-Code/',link_label:'Lernwebsite öffnen',image_label:'Gestalteter Projektüberblick',consent:true,published:true},
 {name:'GRIND UNITED™',category:'Gaming-Community · Discord-Setup',description:'Individuelles Neon-Branding und strukturierter Gaming-Discord. Das Designpaket umfasst Willkommen, Regeln, Gaming- und Plattformrollen, Support-Tickets und TempVoice.',image:'https://raw.githubusercontent.com/akraniss05/Grind-United-Assets2/main/01_Willkommen.png',image_label:'Originales Serverbanner',consent:true,published:true}
];
export function priceGroups(value:unknown):PriceGroup[]{return Array.isArray(value)?value.filter(g=>g&&typeof g.name==='string'&&Array.isArray(g.packages)).map((g,i)=>({id:typeof g.id==='string'?g.id:'custom-'+i,name:g.name,description:typeof g.description==='string'?g.description:'',packages:g.packages.filter((p:any)=>p&&typeof p.name==='string').map((p:any)=>({name:p.name,price:typeof p.price==='string'?p.price:'Auf Anfrage',description:typeof p.description==='string'?p.description:'',features:Array.isArray(p.features)?p.features.filter((v:any)=>typeof v==='string'):[],featured:p.featured===true}))})):structuredClone(defaultPriceGroups)}

// Upgrade only the original catalogue / empty initial portfolio; respect custom CMS content.
export function upgradeCatalog(source:any){const next={...(source||{})};const old=next.price_groups;const legacy=Array.isArray(old)&&old.length===3&&old.map((g:any)=>g.id).join(',')==='bot,server,web'&&old.every((g:any)=>g.packages?.length===3)&&old[1]?.packages?.[0]?.price==='Ab 5 €';if(legacy||!Array.isArray(old))next.price_groups=structuredClone(defaultPriceGroups);if(!Array.isArray(next.portfolio)||(!next.portfolio.length&&!next.portfolio_initialized))next.portfolio=structuredClone(defaultPortfolio);next.portfolio_initialized=true;return next;}
