import {DISCORD_INVITE,defaultPriceGroups,defaultPortfolio} from './pricing';
export type Row={id:string;kind:string;name:string;data:Record<string,any>;version:number;updated_at:string};
// Navigation: verbindliche LiveryLab-Modulliste (Business & Support, Team & Community, Sicherheit),
// danach Studio-Werkzeuge und die bisherigen Rohdaten-Editoren. Bestehende Seiten-IDs bleiben erhalten.
export const modules=[
 ['overview','Übersicht','Arbeitsbereich'],['modules','Modul-Center','Arbeitsbereich'],['live','Live-Statistiken','Arbeitsbereich'],['health','Bot-Status','Arbeitsbereich'],
 ['shop','Store-Zentrale','Store'],['developer_center','Laufende Aufträge','Store'],['shop_orders','Abgeschlossene Käufe','Store'],['customers_revenue','Kunden & Umsatz','Store'],['marketing','Rabatte & Empfehlungen','Store'],['portfolio','Portfolio','Store'],
 ['tickets','Ticketsystem','Support'],['reviews','Kundenbewertungen','Support'],
 ['teamlist','Teamliste','Team & Community'],['applications','Bewerbungen','Team & Community'],['welcome_leave','Welcome & Leave','Team & Community'],['autoroles','Autorollen & Rollenmenüs','Team & Community'],['levels','Level & XP','Team & Community'],['tempvoice','TempVoice','Team & Community'],['suggestions','Vorschläge','Team & Community'],['polls','Umfragen','Team & Community'],['giveaways','Giveaways','Team & Community'],['announcements','Ankündigungen & Planung','Team & Community'],['news','News','Team & Community'],['statistics','Mitglieder- & Serverstatistiken','Team & Community'],['custom_commands','Custom Commands','Team & Community'],['faq','FAQ & Auto-Antworten','Team & Community'],
 ['verification','Verifizierung','Sicherheit'],['honeypot','Honeypot','Sicherheit'],['automod','AutoMod','Sicherheit'],['antiraid','Anti-Raid','Sicherheit'],['antinuke','Anti-Nuke','Sicherheit'],['moderation','Moderation','Sicherheit'],['logs','Logging','Sicherheit'],
 ['banners','Banner Studio','Studio'],['templates','Embed-Designer','Studio'],['panels','Panel-Designer','Studio'],['forms','Formular-Designer','Studio'],['media','Medienbibliothek','Studio'],['website_draft','Website-Editor','Studio'],
 ['welcome','Willkommen · Rohdaten','Erweitert & Verwaltung'],['goodbye','Verlassen · Rohdaten','Erweitert & Verwaltung'],['roles','Reaction Roles','Erweitert & Verwaltung'],['security','Sicherheit · Rohdaten','Erweitert & Verwaltung'],['customers','CRM-Kunden','Erweitert & Verwaltung'],['orders','CRM-Aufträge','Erweitert & Verwaltung'],['backups','Backups','Erweitert & Verwaltung'],['settings','Einstellungen','Erweitert & Verwaltung']
] as const;
export const statuses=['Neue Anfrage','Angebot erstellt','Angenommen','In Bearbeitung','Rückfrage','Bereit zur Abnahme','Abgeschlossen','Storniert'];
export const categoryNames=['Allgemeiner Support','Discord-Server bestellen','Individuelle Anfrage','Bot-Entwicklung','Website-Entwicklung','Technische Probleme','Beschwerde','Partnerschaft','Management'];
export const services=['Discord-Server-Erstellung','Discord-Server-Redesign','Rollen und Berechtigungen','Ticket-Systeme','Bewerbungssysteme','Bot-Konfiguration','Individuelle Discord-Bots','Website-Entwicklung','Individuelle Anfragen'];
export const blankPanel=()=>({channel_id:'',content:'',embeds:[{title:'Dein direkter Draht zu LiveryLab',description:'Wähle den passenden Bereich. Wir kümmern uns um deine Anfrage.',color:9133302}],buttons:[],selects:[]});
export function defaults(kind:string):Record<string,any>{
 if(['announcements','news'].includes(kind))return {...blankPanel(),scheduled_at:'',repeat_minutes:0,schedule_state:'draft'};
 if(['panels','templates'].includes(kind))return blankPanel();
 if(['welcome','goodbye'].includes(kind))return {...blankPanel(),enabled:false,embeds:[{title:kind==='welcome'?'Willkommen bei {server}':'Bis bald, {username}',description:'{user}',color:9133302}],role_ids:[],dm:''};
 const values:Record<string,any>={
 ticket_categories:{enabled:true,category_id:'',claimed_category_id:'',archive_category_id:'',support_roles:[],dashboard_support_ids:[],max_open:1,reminder_hours:0,questions:[],greeting:'Willkommen! Wie können wir dir helfen?'},
 forms:{enabled:false,accepted_role_id:'',questions:[{label:'Warum möchtest du Teil des Teams werden?',type:'long',required:true,min:20,max:2000}]},
 polls:{channel_id:'',options:['Ja','Nein'],multiple:false,anonymous:true,closed:false,role_ids:[],ends_at:''},
 statistics:{enabled:false,interval:600,channels:[]},customers:{discord_id:'',customer_number:'',notes:''},orders:{order_number:'',customer_id:'',service:'',description:'',price_eur:null,payment_status:'Offen',status:statuses[0],due_date:'',assigned_to:'',ticket_id:'',checklist:[],notes:'',request_review:false},reviews:{order_id:'',discord_id:'',stars:5,feedback:'',service:'',consent:false,approved:false},
 roles:{enabled:true,role_id:'',type:'button',channel_id:'',message_id:'',emoji:'⭐',remove_on_unreact:true,notes:''},moderation:{user_id:'',type:'timeout',minutes:10,reason:''},security:{enabled:false,anti_spam:false,anti_link:false,anti_raid:false,raid_window:60,raid_threshold:10,anti_nuke:false,nuke_window:60,nuke_threshold:3,honeypot:false,honeypot_channel_ids:[],alert_channel_id:'',logging_enabled:false,words:[],whitelist_roles:[],protected_roles:[]},settings:{self_role_ids:[],unverified_role_ids:[],activity:'LiveryLab Business',retention_days:90},
 website_draft:{company:'LiveryLab Studios',headline:'LiveryLab\nStudios',description:'Professionelle Discord-Bots, individuelle Server-Setups und moderne Websites – alles passend zu deinem Projekt.',discord_url:DISCORD_INVITE,tiktok_url:'',hero_banner:'',show_services:true,show_prices:true,show_portfolio:true,show_reviews:true,show_about:true,show_faq:true,accent:'#8B5CF6',services:services.map((name,i)=>({name,price:i===0?'Ab 10 €':'Preis auf Anfrage',description:''})),price_groups:structuredClone(defaultPriceGroups),portfolio:structuredClone(defaultPortfolio),portfolio_initialized:true,faq:[{question:'Wie starte ich eine Anfrage?',answer:'Kontaktiere uns über unseren Discord-Server.'}],about:'LiveryLab Studios entwickelt individuelle digitale Erlebnisse.',imprint:'',privacy:'',legal_confirmed:false},backups:{},media:{},logs:{},applications:{}
 };return values[kind]||{};
}
export const panelKinds=['panels','templates','welcome','goodbye','announcements','news'];
export function validatePanel(d:Record<string,any>):string[]{
 const errors:string[]=[];let total=0;
 if((d.content||'').length>2000)errors.push('Nachricht: maximal 2000 Zeichen.');
 if((d.embeds||[]).length>10)errors.push('Maximal 10 Embeds.');
 for(const e of d.embeds||[]){for(const [key,limit] of [['title',256],['description',4096]] as const){total+=(e[key]||'').length;if((e[key]||'').length>limit)errors.push(`${key}: maximal ${limit} Zeichen.`)}
 total+=(e.author?.name||'').length+(e.footer?.text||'').length;
 if((e.fields||[]).length>25)errors.push('Maximal 25 Felder je Embed.');
 for(const f of e.fields||[]){total+=(f.name||'').length+(f.value||'').length;if(!f.name||!f.value||f.name.length>256||f.value.length>1024)errors.push('Feldname 1–256, Wert 1–1024 Zeichen.');}}
 if(total>6000)errors.push('Maximal 6000 Zeichen über alle Embeds.');
 if((d.buttons||[]).length>25)errors.push('Maximal 25 Buttons.');
 for(const b of d.buttons||[]){if(!b.label||b.label.length>80)errors.push('Button-Label: 1–80 Zeichen.');if(b.action==='link'&&!/^https:\/\//.test(b.url||''))errors.push('Button-Link benötigt HTTPS.');}
 const selects=d.selects||[];if(Math.ceil((d.buttons||[]).length/5)+selects.length>5)errors.push('Maximal fünf Komponenten-Zeilen.');
 for(const s of selects){if((s.placeholder||'').length>150)errors.push('Dropdown-Platzhalter zu lang.');if(!s.options?.length||s.options.length>25)errors.push('Dropdown benötigt 1–25 Optionen.');const seen=new Set<string>();for(const o of s.options||[]){const key=o.action+':'+o.target;if(!o.label||o.label.length>100||(o.description||'').length>100||!o.target||key.length>100||seen.has(key))errors.push('Ungültige oder doppelte Dropdown-Option.');seen.add(key);}}
 return errors;
}
