import {useEffect,useState} from 'react';
import {Activity,ArrowUpRight,LogOut,RefreshCw,Search,Shield,ShoppingBag,Users,Wallet} from 'lucide-react';
import {db,check} from './api';

type OrderData={source?:string;product?:string;package?:string;customer_username?:string;developer_id?:string;price?:string;offer?:{state?:string;final_cents?:number};payment_requested_at?:string;payment_confirmed_at?:string;payment_method?:string;paid_cents?:number;completed_at?:string;ready_at?:string;giveaway_id?:string};
type TicketRow={id:number;user_id:string;channel_id:string|null;status:string;metadata:{shop_order?:OrderData}|null};
type ShopRow=TicketRow & {order:OrderData};
const eur=(c:number)=>new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(c/100);
const date=(v?:string)=>v&&Number.isFinite(Date.parse(v))?new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Berlin'}).format(new Date(v)):'—';
const day=(v:Date)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(v);
const paid=(o:OrderData)=>!!o.payment_confirmed_at&&Number.isFinite(Date.parse(o.payment_confirmed_at))&&Number.isSafeInteger(o.paid_cents)&&Number(o.paid_cents)>=0;
const cents=(o:OrderData)=>paid(o)&&!o.giveaway_id?Number(o.paid_cents):0;
const state=(r:ShopRow)=>r.order.completed_at?'Abgeschlossen':['closed','archived'].includes(r.status)?'Geschlossen':paid(r.order)?'Zahlung bestätigt':r.order.payment_requested_at?'Zahlung offen':r.order.ready_at?'Fertiggestellt':r.order.developer_id?'In Bearbeitung':'Neue Anfrage';
const price=(o:OrderData)=>paid(o)?eur(Number(o.paid_cents)):o.offer?.state==='accepted'&&Number.isSafeInteger(o.offer.final_cents)?eur(Number(o.offer.final_cents)):o.price||'Auf Anfrage';

export function AdminOrders({role}:{role:string}){
 const [rows,setRows]=useState<ShopRow[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[updated,setUpdated]=useState(''),[query,setQuery]=useState(''),[filter,setFilter]=useState('Alle'),[refresh,setRefresh]=useState(0),[page,setPage]=useState(0);
 useEffect(()=>{
  let active=true,busy=false;
  async function load(){
   if(busy||!db)return;busy=true;
   try{
    const access=check(await db.rpc('my_access'));
    if(access!=='owner'&&access!=='admin')throw Error('Admin-Zugriff nicht mehr vorhanden.');
    const next:ShopRow[]=[];
    for(let offset=0;;offset+=500){
     const result=check(await db.from('tickets').select('id,user_id,channel_id,status,metadata').filter('metadata->shop_order->>source','eq','price_panel').order('id',{ascending:false}).range(offset,offset+499)) as TicketRow[];
     for(const r of result||[]){const o=r.metadata?.shop_order;if(o&&o.source==='price_panel'&&!(o as any).dashboard_deleted_at&&['discord','bot','website','custom'].includes(o.product||'')&&o.package)next.push({...r,order:o});}
     if(!result||result.length<500)break;
     if(offset>=49500)throw Error('Zu viele Bestellungen für vollständige Kennzahlen. Bitte serverseitige Aggregation einrichten.');
    }
    const finalAccess=check(await db.rpc('my_access'));
    if(finalAccess!=='owner'&&finalAccess!=='admin')throw Error('Admin-Zugriff nicht mehr vorhanden.');
    if(active){setRows(next);setUpdated(new Date().toISOString());setError('');}
   }catch(e){if(active){setRows([]);setUpdated('');setError(e instanceof Error?e.message:String(e));}}
   finally{busy=false;if(active)setLoading(false);}
  }
  void load();const timer=setInterval(()=>void load(),15000);
  return()=>{active=false;clearInterval(timer)};
 },[refresh,role]);
 const now=day(new Date()),month=now.slice(0,7);
 const total=rows.reduce((s,r)=>s+cents(r.order),0);
 const monthly=rows.reduce((s,r)=>s+(paid(r.order)&&day(new Date(r.order.payment_confirmed_at!)).startsWith(month)?cents(r.order):0),0);
 const today=rows.reduce((s,r)=>s+(paid(r.order)&&day(new Date(r.order.payment_confirmed_at!))===now?cents(r.order):0),0);
 const open=rows.filter(r=>!r.order.completed_at&&!['closed','archived'].includes(r.status));
 const filtered=rows.filter(r=>(filter==='Alle'||state(r)===filter)&&[r.id,r.user_id,r.order.package,r.order.customer_username,r.order.developer_id].some(v=>String(v||'').toLowerCase().includes(query.toLowerCase().trim())));
 const pages=Math.max(1,Math.ceil(filtered.length/25)),currentPage=Math.min(page,pages-1);
 const stats=[{label:'Bestätigt heute',value:eur(today),Icon:Wallet},{label:'Bestätigt diesen Monat',value:eur(monthly),Icon:Activity},{label:'Offene Bestellungen',value:String(open.length),Icon:ShoppingBag},{label:'Kunden mit Bestellung',value:String(new Set(rows.map(r=>r.user_id)).size),Icon:Users}];
 return <div className="setup-workspace"><header className="setup-workspace-top"><a className="setup-back" href="#/control/dashboard"><ArrowUpRight size={17}/> Bot Control</a><div className="setup-workspace-brand"><Shield size={20}/> NovaLab Admin · Discord Commerce</div><button onClick={()=>void db?.auth.signOut()}><LogOut size={16}/> Abmelden</button></header>
 <main className="content" style={{maxWidth:1500,margin:'0 auto'}}>
 <section className="card" style={{background:'linear-gradient(125deg,#211641,#111b33)',marginBottom:20}}><div className="eyebrow">NOVALAB STUDIOS / PRIVATE BUSINESS</div><h1>Discord Bestellungen</h1><p>Bestellübersicht für Owner und Admins. Dieselben Bestelltickets wie im Discord-Bot – keine Kopie, kein öffentlicher Store.</p><div className="toolbar"><a className="primary" href="#/control/dashboard">Bot verwalten</a>{role==='owner'&&<a href="#/control/setup">Server Setup Studio</a>}<button onClick={()=>setRefresh(x=>x+1)}><RefreshCw size={16}/> Aktualisieren</button></div><p className="muted" role="status">{updated?'Datenstand: '+date(updated)+' · Aktualisierung alle 15 Sekunden':'Noch kein bestätigter Datenstand'}</p></section>
 {error?<div className="error" role="alert">{error}</div>:loading?<p role="status">Bestellungen werden geladen …</p>:<>
 <div className="stats-grid">{stats.map(({label,value,Icon})=><div className="stat-card" key={label}><div className="stat-top"><span>{label}</span><Icon size={20}/></div><strong>{value}</strong></div>)}</div>
 <section className="card"><h2>Bestellbuch</h2><p className="muted">Gesamtwert bestätigter Zahlungen: {eur(total)}. Gift-Card-Gegenwert, kein Bankumsatz. Historische Zahlungsarten bleiben unverändert. Neue Zahlungen nur Gift Card; Bestätigung und Änderungen erfolgen in Discord.</p>
 <div className="toolbar"><label><Search size={16}/> <input aria-label="Bestellungen durchsuchen" placeholder="Bestellnummer, Kunde, Produkt …" value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/></label><select aria-label="Bestellstatus" value={filter} onChange={e=>{setFilter(e.target.value);setPage(0)}}>{['Alle','Neue Anfrage','In Bearbeitung','Fertiggestellt','Zahlung offen','Zahlung bestätigt','Abgeschlossen','Geschlossen'].map(s=><option key={s}>{s}</option>)}</select></div>
 <div className="table-wrap"><table><thead><tr>{['Bestellung','Produkt / Kunde','Status','Betrag','Zahlung','Entwickler','Discord'].map(s=><th key={s}>{s}</th>)}</tr></thead><tbody>{filtered.slice(currentPage*25,currentPage*25+25).map(r=><tr key={r.id}><td>NOVA-{String(r.id).padStart(4,'0')}</td><td><b>{r.order.package}</b><br/>{r.order.customer_username||r.user_id}<br/><small>{(r.order as any).customer_number||r.user_id}</small></td><td><span className="pill">{state(r)}</span></td><td>{price(r.order)}</td><td>{r.order.giveaway_id?'Kostenloser Gewinn':r.order.payment_method||'—'}<br/><small>{date(r.order.payment_confirmed_at)}</small></td><td>{r.order.developer_id||'Nicht zugewiesen'}</td><td>{r.channel_id&&/^\d{17,20}$/.test(String(r.channel_id))?<a href={'https://discord.com/channels/1576411358424203418/'+r.channel_id} target="_blank" rel="noopener noreferrer">Ticket öffnen ↗</a>:'—'}</td></tr>)}</tbody></table></div>
 {!filtered.length&&<p>Keine passenden Bestellungen vorhanden.</p>}<div className="toolbar"><button disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>Zurück</button><span>Seite {currentPage+1} / {pages} · {filtered.length} Bestellungen</span><button disabled={currentPage+1>=pages} onClick={()=>setPage(currentPage+1)}>Weiter</button></div></section></>}
 </main></div>
}
