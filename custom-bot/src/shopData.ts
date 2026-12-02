import {useEffect,useState} from 'react';
import {db,check} from './api';

export type ShopOrder={source?:string;product?:string;package?:string;package_key?:string;customer_username?:string;developer_id?:string;developer_assigned_at?:string;developer_queue_position?:number;price?:string;offer?:{state?:string;final_cents?:number};payment_requested_at?:string;payment_confirmed_at?:string;payment_method?:string;paid_cents?:number;completed_at?:string;ready_at?:string;started_at?:string;giveaway_id?:string;phase?:string;progress?:number;shop_number?:number;customer_number?:string;customer_role_state?:string;dashboard_deleted_at?:string;support_until?:string;shop_week?:string;delivered_at?:string;coupon_id?:string;internal?:{priority?:string;deadline?:string;checklist?:{text:string;done:boolean}[];notes?:{text:string;at:string}[]}};
export type OrderTicket={id:number;user_id:string;channel_id:string|null;status:string;created_at?:string;closed_at?:string;metadata:{shop_order?:ShopOrder;ticket_answers?:[string,string][]}|null;order:ShopOrder};

export const eur=(c:number)=>new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(c/100);
export const berlinDay=(v:Date)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(v);
export const fmtDate=(v?:string)=>v&&Number.isFinite(Date.parse(v))?new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Berlin'}).format(new Date(v)):'—';
export const orderNumber=(t:OrderTicket)=>'NOVA-'+String(t.id).padStart(4,'0');
export const isPaid=(o:ShopOrder)=>!!o.payment_confirmed_at&&Number.isFinite(Date.parse(o.payment_confirmed_at))&&Number.isSafeInteger(o.paid_cents)&&Number(o.paid_cents)>=0;
/** Nur bestätigte, bezahlte Beträge. Kostenlose Giveaway-Gewinne zählen nie als Umsatz. */
export const revenueCents=(o:ShopOrder)=>isPaid(o)&&!o.giveaway_id?Number(o.paid_cents):0;
export const priceLabel=(o:ShopOrder)=>o.giveaway_id?'Kostenlos (Gewinn)':isPaid(o)?eur(Number(o.paid_cents)):o.offer?.state==='accepted'&&Number.isSafeInteger(o.offer.final_cents)?eur(Number(o.offer.final_cents)):o.offer?.state==='pending'&&Number.isSafeInteger(o.offer.final_cents)?eur(Number(o.offer.final_cents))+' · Angebot offen':o.price||'Auf Anfrage';
export const paymentLabel=(t:OrderTicket)=>{const o=t.order;if(o.giveaway_id)return 'Kostenlos';if(isPaid(o))return o.completed_at||o.delivered_at?'Bezahlt · übergeben':'Bezahlt';if(o.payment_requested_at)return 'Zahlung offen';if(['closed','archived'].includes(t.status)&&!o.completed_at)return 'Storniert';return 'Noch nicht fällig'};
export const stageLabel=(t:OrderTicket)=>{const o=t.order;if(o.completed_at)return 'Abgeschlossen';if(['closed','archived'].includes(t.status))return 'Geschlossen';if(isPaid(o))return 'Zahlung bestätigt';if(o.payment_requested_at)return 'Zahlung offen';if(o.ready_at||o.phase==='ready')return 'Fertig gemeldet';if(o.developer_id)return 'In Bearbeitung';if(o.offer?.state==='pending')return 'Angebot offen';return 'Neu'};
export const wish=(t:OrderTicket)=>String(t.metadata?.ticket_answers?.[0]?.[1]||'');
export const customerNo=(t:OrderTicket)=>/^LL-\d{5,}$/.test(String(t.order.customer_number||''))?String(t.order.customer_number):'wird vergeben';
/** Beendeter Kauf: Kaufabschluss gespeichert (bezahlt bzw. Gewinn bestätigt und übergeben). */
export const finished=(t:OrderTicket)=>!!t.order.completed_at&&(isPaid(t.order)||!!t.order.giveaway_id);
export const active=(t:OrderTicket)=>['open','claimed'].includes(t.status)&&!t.order.completed_at;

export async function loadShopOrders():Promise<OrderTicket[]>{
 if(!db)throw Error('Supabase nicht verbunden');const out:OrderTicket[]=[];
 for(let offset=0;offset<50000;offset+=500){
  const rows=check(await db.from('tickets').select('id,user_id,channel_id,status,created_at,closed_at,metadata').filter('metadata->shop_order->>source','eq','price_panel').order('id',{ascending:false}).range(offset,offset+499)) as any[];
  for(const r of rows||[]){const o=r.metadata?.shop_order;if(o&&o.source==='price_panel'&&!o.dashboard_deleted_at)out.push({...r,order:o})}
  if(!rows||rows.length<500)return out;
 }
 throw Error('Zu viele Bestellungen für eine vollständige Auswertung.');
}
export function useShopOrders(refreshMs=20000){
 const [orders,setOrders]=useState<OrderTicket[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true),[n,setN]=useState(0);
 useEffect(()=>{let alive=true;const run=async()=>{try{const r=await loadShopOrders();if(alive){setOrders(r);setError('')}}catch(e){if(alive)setError(String(e))}finally{if(alive)setLoading(false)}};void run();const t=setInterval(()=>void run(),refreshMs);return()=>{alive=false;clearInterval(t)}},[n,refreshMs]);
 return {orders,error,loading,reload:()=>setN(x=>x+1)};
}
export function revenue(orders:OrderTicket[],now=new Date()){
 const today=berlinDay(now),month=today.slice(0,7),year=today.slice(0,4);let d=0,m=0,y=0,total=0;
 for(const t of orders){const c=revenueCents(t.order);if(!c)continue;const day=berlinDay(new Date(t.order.payment_confirmed_at!));total+=c;if(day===today)d+=c;if(day.startsWith(month))m+=c;if(day.startsWith(year))y+=c}
 return {day:d,month:m,year:y,total};
}
// Spiegel des Bot-Katalogs (bot/studio_shop.py) – nur zur Anzeige; Preise werden nie im Browser erfunden.
export const PRODUCTS:Record<string,{title:string;description:string;packages:{key:'small'|'large';label:string;price:string;description:string}[]}>={
 discord:{title:'🖥️ Discord-Server',description:'Ein individueller Discord-Server für deine Community, dein Projekt oder dein Business. Wähle die passende Größe.',packages:[{key:'small',label:'Discord-Server · Klein',price:'10 €',description:'Kompakte Struktur mit wichtigen Kanälen, Rollen und grundlegender Einrichtung.'},{key:'large',label:'Discord-Server · Groß',price:'25 €',description:'Umfangreichere Struktur mit zusätzlichen Bereichen, Rollen und abgestimmter Bot-Konfiguration.'}]},
 bot:{title:'🤖 Discord-Bot',description:'Ein individueller Bot für deinen Server. Funktionen, Umfang und Hosting klären wir vor Beginn.',packages:[{key:'small',label:'Discord-Bot · Klein',price:'ab 10 €',description:'Wenige Funktionen, kompakter Bot.'},{key:'large',label:'Discord-Bot · Groß',price:'auf Anfrage',description:'Mehrere Module und individuelle Automatisierungen.'}]},
 website:{title:'🌐 Website',description:'Eine individuell gestaltete Website für dein Projekt, Portfolio oder Business.',packages:[{key:'small',label:'Website · Klein',price:'ab 25 €',description:'Kompakte responsive Website oder Landingpage.'},{key:'large',label:'Website · Groß',price:'auf Anfrage',description:'Umfangreiche Website mit mehreren Seiten und individuellen Funktionen.'}]},
};
export const PRIZES:[string,string][]=[['discord:small','Discord-Server · Klein'],['discord:large','Discord-Server · Groß'],['bot:small','Discord-Bot · Klein'],['bot:large','Discord-Bot · Groß'],['website:small','Website · Klein'],['website:large','Website · Groß']];
