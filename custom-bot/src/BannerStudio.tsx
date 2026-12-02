import {useCallback,useEffect,useMemo,useRef,useState,type PointerEvent as RPointerEvent} from 'react';
import {Copy,Download,Eye,EyeOff,ImagePlus,Layers,Lock,Unlock,Palette as PaletteIcon,Plus,Redo2,Save,Shapes,Smile,Sparkles,Trash2,Type,Undo2,Upload,X,ArrowUp,ArrowDown,Image as ImageIcon,Check} from 'lucide-react';
import {db,check} from './api';
import {type Design,type Layer,type Palette,SIZES,FONTS,WEB_FONTS,PALETTES,TEMPLATE_TOPICS,EMOJI_SETS,templateDesign,blankDesign,renderDesign,layerBox,recolor,scaleDesign,uid,discordEmojiUrl,emojiUrl,type ImageCache} from './bannerDesign';

export type BannerRow={id:string;name:string;data:{url:string;path:string;width:number;height:number;tag?:string;design?:Design};version:number;updated_at:string};
export type EmojiRow={id:string;name:string;data:{url:string;path?:string;animated?:boolean;source?:string}};
const INVENTORY='ba5e0000-0000-4000-8000-000000000001';
const TAGS=Array.from(new Set(['Allgemein',...TEMPLATE_TOPICS.map(t=>t.tag)]));
let fontsRequested=false;
function ensureFonts(){if(fontsRequested||typeof document==='undefined')return;fontsRequested=true;const link=document.createElement('link');link.rel='stylesheet';link.href='https://fonts.googleapis.com/css2?'+WEB_FONTS.map(f=>'family='+f).join('&')+'&display=swap';document.head.appendChild(link)}

export async function loadBanners(){if(!db)return [] as BannerRow[];return (check(await db.from('records').select('*').eq('kind','banners').order('updated_at',{ascending:false}).limit(500))||[]) as BannerRow[]}
export async function loadEmojis(){if(!db)return [] as EmojiRow[];return (check(await db.from('records').select('id,name,data').eq('kind','emoji_assets').order('name').limit(500))||[]) as EmojiRow[]}

function Thumb({row,onClick,active}:{row:BannerRow;onClick:()=>void;active?:boolean}){
 return <button type="button" className={'banner-thumb'+(active?' active':'')} onClick={onClick} title={row.name}><img src={row.data.url} alt="" loading="lazy"/><span>{row.name}<small>{row.data.tag||'Allgemein'} · {row.data.width}×{row.data.height}</small></span>{active&&<Check size={16} className="banner-check"/>}</button>
}

/** Auswahlfeld für Panel-Bilder: gespeicherte Banner wählen oder direkt neu gestalten. */
export function BannerPicker({value,onChange,tag,label='Panel-Bild (unter dem Panel)',tell}:{value?:string;onChange:(url:string)=>void;tag?:string;label?:string;tell?:(s:string)=>void}){
 const [open,setOpen]=useState(false),[rows,setRows]=useState<BannerRow[]>([]),[filter,setFilter]=useState(tag||'Alle'),[studio,setStudio]=useState(false),[error,setError]=useState('');
 const load=useCallback(async()=>{try{setRows(await loadBanners());setError('')}catch(e){setError(String(e))}},[]);
 useEffect(()=>{if(open)void load()},[open,load]);
 const shown=rows.filter(r=>filter==='Alle'||(r.data.tag||'Allgemein')===filter);
 return <div className="banner-picker"><span className="banner-picker-label">{label}</span><div className="banner-picker-row">{value?<img src={value} alt="Ausgewähltes Panel-Bild"/>:<div className="banner-empty"><ImageIcon size={22}/>Kein Bild</div>}<div className="toolbar"><button type="button" onClick={()=>setOpen(true)}><ImageIcon size={16}/>Bild wählen</button><button type="button" onClick={()=>{setStudio(true)}}><Sparkles size={16}/>Neu gestalten</button>{value&&<button type="button" className="danger" onClick={()=>onChange('')}>Entfernen</button>}</div></div>
 {open&&<div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)setOpen(false)}}><div className="modal wide"><header><div><span className="eyebrow">BANNER STUDIO</span><h2>Panel-Bild auswählen</h2></div><button type="button" aria-label="Schließen" onClick={()=>setOpen(false)}><X/></button></header><div className="modal-content"><div className="toolbar"><select value={filter} onChange={e=>setFilter(e.target.value)} style={{width:220}}><option>Alle</option>{TAGS.map(t=><option key={t}>{t}</option>)}</select><button type="button" className="primary" onClick={()=>{setOpen(false);setStudio(true)}}><Plus size={16}/>Neuen Banner gestalten</button></div>{error&&<p className="error">{error}</p>}<div className="banner-grid">{shown.map(r=><Thumb key={r.id} row={r} active={r.data.url===value} onClick={()=>{onChange(r.data.url);setOpen(false)}}/>)}</div>{!shown.length&&<p className="muted">Noch keine Banner in dieser Kategorie. Gestalte einen neuen Banner – er steht danach in allen Modulen zur Auswahl.</p>}</div></div></div>}
 {studio&&<div className="modal-backdrop"><div className="modal wide banner-modal"><header><div><span className="eyebrow">BANNER STUDIO</span><h2>Neuen Panel-Banner gestalten</h2></div><button type="button" aria-label="Schließen" onClick={()=>setStudio(false)}><X/></button></header><div className="modal-content"><BannerStudio tell={tell||(()=>{})} defaultTag={tag} onSaved={row=>{onChange(row.data.url);setStudio(false)}}/></div></div></div>}
 </div>
}

/** Galerie + Editor als eigenes Dashboard-Modul. */
export function BannerLibrary({tell}:{tell:(s:string)=>void}){
 const [rows,setRows]=useState<BannerRow[]>([]),[editing,setEditing]=useState<BannerRow|null|'new'>(null),[filter,setFilter]=useState('Alle'),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{try{setRows(await loadBanners())}catch(e){tell(String(e))}},[tell]);
 useEffect(()=>{void load()},[load]);
 if(editing)return <section className="card"><div className="toolbar"><button type="button" onClick={()=>setEditing(null)}>← Zur Bibliothek</button><span className="pill">{editing==='new'?'NEUER BANNER':'BEARBEITEN · '+editing.name}</span></div><BannerStudio tell={tell} existing={editing==='new'?undefined:editing} onSaved={()=>{setEditing(null);void load()}}/></section>;
 const shown=rows.filter(r=>filter==='Alle'||(r.data.tag||'Allgemein')===filter);
 return <section className="card"><div className="section-heading"><div><h2>Banner-Bibliothek</h2><p className="muted">Alle gespeicherten Panel-Bilder. In jedem Modul unter „Panel-Bild“ auswählbar.</p></div><button type="button" className="primary" onClick={()=>setEditing('new')}><Plus size={16}/>Neuer Banner</button></div>
 <div className="toolbar"><select value={filter} onChange={e=>setFilter(e.target.value)} style={{width:220}}><option>Alle</option>{TAGS.map(t=><option key={t}>{t}</option>)}</select><span className="pill">{shown.length} BANNER</span></div>
 <div className="banner-grid">{shown.map(r=><div key={r.id} className="banner-card"><Thumb row={r} onClick={()=>setEditing(r)}/><div className="toolbar"><button type="button" onClick={()=>setEditing(r)}>Bearbeiten</button><button type="button" disabled={busy} onClick={async()=>{setBusy(true);try{check(await db!.from('records').insert({kind:'banners',name:(r.name+' Kopie').slice(0,200),data:{...r.data}}));await load();tell('Banner dupliziert')}catch(e){tell(String(e))}finally{setBusy(false)}}}><Copy size={14}/></button><a className="button" href={r.data.url} target="_blank" rel="noopener" download><Download size={14}/></a><button type="button" className="danger" disabled={busy} onClick={async()=>{if(!confirm('Banner löschen? Panels, die dieses Bild nutzen, zeigen es danach nicht mehr an.'))return;setBusy(true);try{const shared=rows.some(x=>x.id!==r.id&&x.data.path===r.data.path);check(await db!.from('records').delete().eq('id',r.id));if(r.data.path&&!shared)await db!.storage.from('brand-assets').remove([r.data.path]);await load();tell('Banner gelöscht')}catch(e){tell(String(e))}finally{setBusy(false)}}}><Trash2 size={14}/></button></div></div>)}</div>
 {!shown.length&&<div className="empty"><Layers size={30}/><p>Noch keine Banner. Starte mit einer Vorlage.</p></div>}
 </section>
}

type Tab='templates'|'layers'|'emojis'|'background';
export function BannerStudio({tell,existing,onSaved,defaultTag}:{tell:(s:string)=>void;existing?:BannerRow;onSaved?:(r:BannerRow)=>void;defaultTag?:string}){
 ensureFonts();
 const [design,setDesign]=useState<Design>(()=>existing?.data.design?structuredClone(existing.data.design):templateDesign(TEMPLATE_TOPICS.find(t=>t.tag===defaultTag)||TEMPLATE_TOPICS[TEMPLATE_TOPICS.length-1],PALETTES[0]));
 const [name,setName]=useState(existing?.name||(defaultTag?defaultTag+' Banner':'Neuer Banner')),[tag,setTag]=useState(existing?.data.tag||defaultTag||'Allgemein');
 const [selected,setSelected]=useState<string|null>(null),[past,setPast]=useState<Design[]>([]),[future,setFuture]=useState<Design[]>([]),[tab,setTab]=useState<Tab>('templates'),[palette,setPalette]=useState<Palette>(PALETTES[0]),[saving,setSaving]=useState(false),[emojis,setEmojis]=useState<EmojiRow[]>([]),[server,setServer]=useState<{id:string;name:string;animated?:boolean}[]>([]),[emojiInput,setEmojiInput]=useState(''),[tick,setTick]=useState(0),[thumbs]=useState(()=>new Map<string,string>());
 const canvas=useRef<HTMLCanvasElement>(null),cache=useRef<ImageCache>(new Map()),drag=useRef<{id:string;mode:'move'|'scale';sx:number;sy:number;orig:Layer;moved:boolean}|null>(null);
 const redraw=useCallback(()=>setTick(t=>t+1),[]);
 useEffect(()=>{const c=canvas.current;if(!c)return;c.width=design.w;c.height=design.h;const ctx=c.getContext('2d')!;renderDesign(ctx,design,cache.current,redraw);
  const l=design.layers.find(x=>x.id===selected);if(l){const b=layerBox(ctx,l);ctx.save();ctx.translate(l.x,l.y);ctx.rotate(l.rot*Math.PI/180);ctx.translate(-l.x,-l.y);ctx.strokeStyle='#f0abfc';ctx.setLineDash([8,6]);ctx.lineWidth=Math.max(2,design.w/600);ctx.strokeRect(b.x-6,b.y-6,b.w+12,b.h+12);ctx.setLineDash([]);ctx.fillStyle='#ec4899';const hs=Math.max(14,design.w/70);ctx.fillRect(b.x+b.w+6-hs/2,b.y+b.h+6-hs/2,hs,hs);ctx.restore()}
 },[design,selected,tick,redraw]);
 useEffect(()=>{if(!(document as any).fonts)return;let alive=true;(document as any).fonts.ready.then(()=>{if(alive)redraw()});const families=new Set(design.layers.filter(l=>l.type==='text').map(l=>`${l.weight||400} 40px "${l.font}"`));for(const f of families)(document as any).fonts.load(f).then(()=>alive&&redraw()).catch(()=>{});return()=>{alive=false}},[design.layers.map(l=>l.font+':'+l.weight).join('|'),redraw]);
 useEffect(()=>{void (async()=>{try{setEmojis(await loadEmojis());if(db){const inv=check(await db.from('records').select('data').eq('id',INVENTORY).maybeSingle()) as any;setServer(inv?.data?.emojis||[])}}catch{}})()},[]);
 const commit=(next:Design)=>{setPast(p=>[...p.slice(-49),design]);setFuture([]);setDesign(next)};
 const patchLayer=(id:string,p:Partial<Layer>,live=false)=>{const next={...design,layers:design.layers.map(l=>l.id===id?{...l,...p}:l)};if(live)setDesign(next);else commit(next)};
 const sel=design.layers.find(l=>l.id===selected)||null;
 const add=(l:Partial<Layer>)=>{const layer:Layer={id:uid(),type:'text',x:design.w/2,y:design.h/2,w:Math.min(design.w,design.h)*.3,h:Math.min(design.w,design.h)*.3,rot:0,opacity:1,...l} as Layer;commit({...design,layers:[...design.layers,layer]});setSelected(layer.id);setTab('layers')};
 const addText=()=>add({type:'text',text:'Neuer Text',font:'Poppins',size:Math.round(design.h*.14),weight:800,color:'#ffffff',align:'center',glow:palette.accent,glowBlur:18,lineHeight:1.15,spacing:0});
 const addEmoji=(emoji:string,src?:string)=>{const s=Math.round(Math.min(design.w,design.h)*.28);add({type:'emoji',emoji,src,w:s,h:s,name:emoji||'Emoji'})};
 const addShape=(shape:Layer['shape'])=>add({type:'shape',shape,fill:palette.accent,fill2:palette.accent2,fillGradient:true,w:shape==='line'?design.w*.5:Math.round(design.h*.4),h:shape==='line'?4:shape==='pill'?Math.round(design.h*.14):Math.round(design.h*.4),radius:16});
 const point=(e:RPointerEvent<HTMLCanvasElement>)=>{const r=e.currentTarget.getBoundingClientRect();return {x:(e.clientX-r.left)*design.w/r.width,y:(e.clientY-r.top)*design.h/r.height}};
 function onDown(e:RPointerEvent<HTMLCanvasElement>){
  const p=point(e),ctx=canvas.current!.getContext('2d')!;
  if(sel&&!sel.locked){const b=layerBox(ctx,sel),hs=Math.max(14,design.w/70)*1.4;if(Math.abs(p.x-(b.x+b.w+6))<hs&&Math.abs(p.y-(b.y+b.h+6))<hs){drag.current={id:sel.id,mode:'scale',sx:p.x,sy:p.y,orig:structuredClone(sel),moved:false};e.currentTarget.setPointerCapture(e.pointerId);return}}
  const hit=[...design.layers].reverse().find(l=>{if(l.hidden)return false;const b=layerBox(ctx,l);return p.x>=b.x-8&&p.x<=b.x+b.w+8&&p.y>=b.y-8&&p.y<=b.y+b.h+8});
  setSelected(hit?.id||null);if(hit){setTab('layers');if(!hit.locked){drag.current={id:hit.id,mode:'move',sx:p.x,sy:p.y,orig:structuredClone(hit),moved:false};e.currentTarget.setPointerCapture(e.pointerId)}}
 }
 function onMove(e:RPointerEvent<HTMLCanvasElement>){
  const d=drag.current;if(!d)return;const p=point(e),dx=p.x-d.sx,dy=p.y-d.sy;
  if(!d.moved){if(Math.hypot(dx,dy)<3)return;d.moved=true;setPast(x=>[...x.slice(-49),design]);setFuture([])}
  if(d.mode==='move'){let x=d.orig.x+dx,y=d.orig.y+dy;const snap=design.w/120;if(Math.abs(x-design.w/2)<snap)x=design.w/2;if(Math.abs(y-design.h/2)<snap)y=design.h/2;patchLayer(d.id,{x:Math.round(x),y:Math.round(y)},true)}
  else{const ctx=canvas.current!.getContext('2d')!;const b=layerBox(ctx,d.orig);const f=Math.max(.1,Math.min(10,(b.w+dx*2)/Math.max(1,b.w)));
   if(d.orig.type==='text')patchLayer(d.id,{size:Math.max(6,Math.round((d.orig.size||40)*f))},true);else patchLayer(d.id,{w:Math.max(4,Math.round(d.orig.w*f)),h:Math.max(1,Math.round(d.orig.h*(e.shiftKey?Math.max(.1,(b.h+dy*2)/Math.max(1,b.h)):f)))},true)}
 }
 function onUp(){drag.current=null}
 useEffect(()=>{const key=(e:KeyboardEvent)=>{const t=e.target as HTMLElement;if(['INPUT','TEXTAREA','SELECT'].includes(t.tagName))return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo();return}
  if(!sel)return;const step=e.shiftKey?10:1;
  if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();commit({...design,layers:design.layers.filter(l=>l.id!==sel.id)});setSelected(null)}
  const mv:{[k:string]:[number,number]}={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]};if(mv[e.key]){e.preventDefault();patchLayer(sel.id,{x:sel.x+mv[e.key][0],y:sel.y+mv[e.key][1]})}};
  addEventListener('keydown',key);return()=>removeEventListener('keydown',key)});
 function undo(){if(!past.length)return;setFuture(f=>[design,...f]);setDesign(past[past.length-1]);setPast(p=>p.slice(0,-1))}
 function redo(){if(!future.length)return;setPast(p=>[...p,design]);setDesign(future[0]);setFuture(f=>f.slice(1))}
 const move=(id:string,dir:number)=>{const i=design.layers.findIndex(l=>l.id===id),j=i+dir;if(j<0||j>=design.layers.length)return;const layers=[...design.layers];[layers[i],layers[j]]=[layers[j],layers[i]];commit({...design,layers})};
 async function exportBlob():Promise<Blob>{const c=document.createElement('canvas');c.width=design.w;c.height=design.h;const ctx=c.getContext('2d')!;
  // Alle Bilder vorladen, damit das Export-PNG vollständig ist.
  for(let n=0;n<40&&[...cache.current.values()].some(v=>v==='loading');n++)await new Promise(r=>setTimeout(r,100));
  renderDesign(ctx,design,cache.current,()=>{});
  const blob=await new Promise<Blob|null>((res,rej)=>{try{c.toBlob(res,'image/png')}catch(e){rej(e)}}).catch(()=>{throw Error('Export blockiert: ein eingebundenes Bild erlaubt keinen Export (CORS). Bild hochladen statt verlinken.')});
  if(!blob)throw Error('Export fehlgeschlagen');
  if(blob.size<=5_000_000)return blob;
  const webp=await new Promise<Blob|null>(res=>c.toBlob(res,'image/webp',.92));if(!webp||webp.size>5_000_000)throw Error('Bild größer als 5 MB – bitte kleinere Größe wählen');return webp;
 }
 async function download(){try{const b=await exportBlob();const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=(name||'banner').replace(/[^\w-]+/g,'_')+(b.type==='image/png'?'.png':'.webp');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}catch(e){tell(String(e))}}
 async function save(){
  if(!db){tell('Supabase nicht verbunden');return}
  if(!name.trim()){tell('Bitte einen Namen eingeben');return}
  if(!confirm('Der Banner wird als öffentliches Bild gespeichert, damit Discord ihn anzeigen kann. Enthält er nur freigegebene Inhalte?'))return;
  setSaving(true);
  try{const blob=await exportBlob();const ext=blob.type==='image/png'?'png':'webp';const path=`banners/${crypto.randomUUID()}.${ext}`;
   check(await db.storage.from('brand-assets').upload(path,blob,{contentType:blob.type,cacheControl:'31536000',upsert:false}));
   const url=db.storage.from('brand-assets').getPublicUrl(path).data.publicUrl;
   const data={url,path,width:design.w,height:design.h,tag,design};let row:BannerRow;
   if(existing){const changed=check(await db.from('records').update({name:name.trim().slice(0,200),data}).eq('id',existing.id).eq('version',existing.version).select()) as BannerRow[];if(!changed?.length){await db.storage.from('brand-assets').remove([path]);throw Error('Banner wurde inzwischen geändert. Bitte neu öffnen.')}row=changed[0];
    if(existing.data.path&&existing.data.path!==path)await db.storage.from('brand-assets').remove([existing.data.path]);
    tell('Banner aktualisiert. Panels mit dem alten Bild bitte neu auswählen und veröffentlichen.')}
   else{row=(check(await db.from('records').insert({kind:'banners',name:name.trim().slice(0,200),data}).select()) as BannerRow[])[0];tell('Banner gespeichert – jetzt in allen Panels auswählbar.')}
   onSaved?.(row);
  }catch(e){tell(String(e))}finally{setSaving(false)}
 }
 async function importEmojiFile(f:File){
  try{if(!db)throw Error('Supabase nicht verbunden');if(!['image/png','image/webp','image/gif','image/jpeg'].includes(f.type)||f.size>2_000_000)throw Error('PNG, WebP, GIF oder JPEG bis 2 MB');
   const path=`emojis/${crypto.randomUUID()}.${f.type.split('/')[1]}`;check(await db.storage.from('brand-assets').upload(path,f,{contentType:f.type}));
   const url=db.storage.from('brand-assets').getPublicUrl(path).data.publicUrl;const nm=f.name.replace(/\.\w+$/,'').replace(/[^\w-]/g,'_').slice(0,32)||'emoji';
   check(await db.from('records').insert({kind:'emoji_assets',name:nm,data:{url,path,animated:f.type==='image/gif',source:'upload'}}));setEmojis(await loadEmojis());addEmoji('',url);tell('Emoji importiert')}catch(e){tell(String(e))}
 }
 async function importEmojiCode(){
  const parsed=discordEmojiUrl(emojiInput);const url=parsed?.url||(/^https:\/\//.test(emojiInput.trim())?emojiInput.trim():'');
  if(!url){if(emojiInput.trim()){addEmoji(emojiInput.trim());setEmojiInput('')}else tell('Emoji, <:name:id> oder HTTPS-Bild-URL eingeben');return}
  try{if(db){check(await db.from('records').insert({kind:'emoji_assets',name:(parsed?.name||'emoji').slice(0,32),data:{url,animated:!!parsed?.animated,source:parsed?'discord':'url'}}));setEmojis(await loadEmojis())}addEmoji('',url);setEmojiInput('');tell('Emoji importiert')}catch(e){tell(String(e))}
 }
 async function addImage(f:File){
  try{if(!db)throw Error('Supabase nicht verbunden');if(!['image/png','image/jpeg','image/webp','image/gif'].includes(f.type)||f.size>5_000_000)throw Error('PNG, JPEG, WebP oder GIF bis 5 MB');
   const path=`banner-assets/${crypto.randomUUID()}.${f.type.split('/')[1]}`;check(await db.storage.from('brand-assets').upload(path,f,{contentType:f.type}));const url=db.storage.from('brand-assets').getPublicUrl(path).data.publicUrl;
   const img=new Image();img.src=URL.createObjectURL(f);await img.decode().catch(()=>{});const s=Math.min(design.w*.6/(img.width||1),design.h*.8/(img.height||1),1);add({type:'image',src:url,w:Math.round((img.width||400)*s),h:Math.round((img.height||300)*s),radius:0,name:f.name.slice(0,40)})}catch(e){tell(String(e))}
 }
 const tplThumb=(i:number)=>{const key=palette.name+':'+i;if(thumbs.has(key))return thumbs.get(key)!;const c=document.createElement('canvas');const d=scaleDesign(templateDesign(TEMPLATE_TOPICS[i],palette),300,100);c.width=300;c.height=100;renderDesign(c.getContext('2d')!,d,cache.current,redraw);const pending=[...cache.current.values()].some(v=>v==='loading');const url=c.toDataURL();if(!pending)thumbs.set(key,url);return url};
 const sizeKey=SIZES.find(s=>s[1]===design.w&&s[2]===design.h)?.[0]||'Benutzerdefiniert';
 const L=sel;
 return <div className="banner-studio">
  <div className="banner-topbar">
   <input aria-label="Bannername" value={name} maxLength={200} onChange={e=>setName(e.target.value)} style={{maxWidth:260}}/>
   <select aria-label="Kategorie" value={tag} onChange={e=>setTag(e.target.value)} style={{width:170}}>{TAGS.map(t=><option key={t}>{t}</option>)}</select>
   <select aria-label="Größe" value={sizeKey} onChange={e=>{const s=SIZES.find(x=>x[0]===e.target.value);if(s)commit(scaleDesign(design,s[1],s[2]))}} style={{width:190}}>{SIZES.map(s=><option key={s[0]} value={s[0]}>{s[0]} · {s[1]}×{s[2]}</option>)}{sizeKey==='Benutzerdefiniert'&&<option>Benutzerdefiniert</option>}</select>
   <div className="banner-actions"><button type="button" title="Rückgängig (Strg+Z)" disabled={!past.length} onClick={undo}><Undo2 size={16}/></button><button type="button" title="Wiederholen" disabled={!future.length} onClick={redo}><Redo2 size={16}/></button><button type="button" onClick={addText}><Type size={16}/>Text</button><button type="button" onClick={()=>setTab('emojis')}><Smile size={16}/>Emoji</button><button type="button" onClick={()=>addShape('pill')}><Shapes size={16}/>Form</button><label className="button" style={{margin:0,flexDirection:'row'}}><ImagePlus size={16}/>Bild<input hidden type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e=>{const f=e.target.files?.[0];if(f)void addImage(f);e.target.value=''}}/></label><button type="button" onClick={()=>void download()}><Download size={16}/>PNG</button><button type="button" className="primary" disabled={saving} onClick={()=>void save()}><Save size={16}/>{saving?'Speichert …':existing?'Aktualisieren':'Speichern'}</button></div>
  </div>
  <div className="banner-layout">
   <aside className="banner-side">
    <div className="inspector-tabs">{([['templates','Vorlagen'],['emojis','Emojis'],['background','Hintergrund'],['layers','Ebenen']] as [Tab,string][]).map(([id,l])=><button type="button" key={id} className={tab===id?'active':''} onClick={()=>setTab(id)}>{l}</button>)}</div>
    {tab==='templates'&&<div><h4>Farbpalette</h4><div className="palette-grid">{PALETTES.map(p=><button type="button" key={p.name} title={p.name} className={'palette-chip'+(p.name===palette.name?' active':'')} onClick={()=>{setPalette(p);commit(recolor(design,p))}} style={{background:`linear-gradient(120deg,${p.bg[1]},${p.accent},${p.accent2})`}}><span>{p.name}</span></button>)}</div>
     <h4>Vorlagen ({TEMPLATE_TOPICS.length})</h4><p className="muted text-xs">Klick lädt die Vorlage in der gewählten Palette und Größe.</p><div className="template-grid">{TEMPLATE_TOPICS.map((t,i)=><button type="button" key={t.id} className="template-card" onClick={()=>{commit(scaleDesign(templateDesign(t,palette),design.w,design.h));setTag(t.tag);if(!existing&&/^(Neuer Banner|.* Banner)$/.test(name))setName(t.name+' Banner');setSelected(null)}}><img src={tplThumb(i)} alt=""/><span>{t.emoji} {t.name}</span></button>)}</div>
     <button type="button" onClick={()=>commit(blankDesign(design.w,design.h))}>Leere Fläche</button></div>}
    {tab==='emojis'&&<div>
     <div className="button-row"><input placeholder="😀, <:name:id> oder https://…" value={emojiInput} onChange={e=>setEmojiInput(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void importEmojiCode()}}}/><button type="button" onClick={()=>void importEmojiCode()}><Plus size={14}/></button></div>
     <label className="button" style={{flexDirection:'row'}}><Upload size={16}/>Emoji-Datei importieren<input hidden type="file" accept="image/png,image/webp,image/gif,image/jpeg" onChange={e=>{const f=e.target.files?.[0];if(f)void importEmojiFile(f);e.target.value=''}}/></label>
     {emojis.length>0&&<><h4>Importierte Emojis</h4><div className="emoji-grid">{emojis.map(r=><span key={r.id} className="emoji-asset"><button type="button" title={r.name} onClick={()=>addEmoji('',r.data.url)}><img src={r.data.url} alt={r.name}/></button><button type="button" className="emoji-del" aria-label={r.name+' löschen'} onClick={async()=>{if(!confirm('Emoji aus der Bibliothek entfernen?'))return;try{check(await db!.from('records').delete().eq('id',r.id));if(r.data.path)await db!.storage.from('brand-assets').remove([r.data.path]);setEmojis(await loadEmojis())}catch(e){tell(String(e))}}}>×</button></span>)}</div></>}
     {server.length>0&&<><h4>Server-Emojis</h4><div className="emoji-grid">{server.slice(0,120).map(s=><button type="button" key={s.id} title={':'+s.name+':'} onClick={()=>addEmoji('',`https://cdn.discordapp.com/emojis/${s.id}.${s.animated?'gif':'png'}?size=256&quality=lossless`)}><img src={`https://cdn.discordapp.com/emojis/${s.id}.${s.animated?'gif':'png'}?size=64`} alt={s.name} loading="lazy"/></button>)}</div></>}
     {EMOJI_SETS.map(([group,list])=><div key={group}><h4>{group}</h4><div className="emoji-grid">{list.map(e=><button type="button" key={e} title={e} onClick={()=>addEmoji(e)}><img src={emojiUrl(e)} alt={e} loading="lazy" onError={ev=>{(ev.currentTarget as HTMLImageElement).replaceWith(document.createTextNode(e))}}/></button>)}</div></div>)}
    </div>}
    {tab==='background'&&<BackgroundPanel design={design} commit={commit} live={setDesign} tell={tell}/>}
    {tab==='layers'&&<div className="layer-list">{[...design.layers].reverse().map(l=><div key={l.id} className={'layer-item'+(l.id===selected?' active':'')} onClick={()=>setSelected(l.id)}><span>{l.type==='text'?<Type size={14}/>:l.type==='emoji'?<Smile size={14}/>:l.type==='image'?<ImageIcon size={14}/>:<Shapes size={14}/>}</span><b>{(l.name||(l.type==='text'?l.text:l.type==='emoji'?l.emoji||'Emoji':l.shape||'Bild')||'').toString().slice(0,22)}</b><button type="button" aria-label="Nach oben" onClick={e=>{e.stopPropagation();move(l.id,1)}}><ArrowUp size={12}/></button><button type="button" aria-label="Nach unten" onClick={e=>{e.stopPropagation();move(l.id,-1)}}><ArrowDown size={12}/></button><button type="button" aria-label="Sichtbarkeit" onClick={e=>{e.stopPropagation();patchLayer(l.id,{hidden:!l.hidden})}}>{l.hidden?<EyeOff size={12}/>:<Eye size={12}/>}</button><button type="button" aria-label="Sperren" onClick={e=>{e.stopPropagation();patchLayer(l.id,{locked:!l.locked})}}>{l.locked?<Lock size={12}/>:<Unlock size={12}/>}</button></div>)}{!design.layers.length&&<p className="muted">Keine Ebenen.</p>}</div>}
   </aside>
   <div className="banner-canvas-wrap"><canvas ref={canvas} className="banner-canvas" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} aria-label="Banner-Zeichenfläche"/><p className="muted text-xs">Ziehen zum Verschieben · pinkes Quadrat zum Skalieren (Shift = frei) · Pfeiltasten · Entf löscht · Strg+Z. Größe {design.w}×{design.h}px.</p>
    <div className="discord-mini"><span className="pill">DISCORD-VORSCHAU</span><div className="discord-mini-card"><b>🎫 Panel-Titel</b><p>So erscheint der Banner unter deinem Panel.</p><div className="discord-buttons"><span style={{background:'#5865f2'}}>Button</span></div><CanvasPreview design={design}/></div></div>
   </div>
   <aside className="banner-side inspector">{L?<LayerInspector l={L} patch={(p,live)=>patchLayer(L.id,p,live)} remove={()=>{commit({...design,layers:design.layers.filter(x=>x.id!==L.id)});setSelected(null)}} duplicate={()=>{const c={...structuredClone(L),id:uid(),x:L.x+20,y:L.y+20};commit({...design,layers:[...design.layers,c]});setSelected(c.id)}} center={()=>patchLayer(L.id,{x:design.w/2})} palette={palette}/>:<div className="muted"><h4>Eigenschaften</h4><p>Wähle eine Ebene auf der Zeichenfläche oder in „Ebenen“, um Text, Farben, Schrift, Glow und Größe zu bearbeiten.</p><button type="button" onClick={()=>addShape('circle')}>Kreis</button> <button type="button" onClick={()=>addShape('rect')}>Rechteck</button> <button type="button" onClick={()=>addShape('star')}>Stern</button> <button type="button" onClick={()=>addShape('line')}>Linie</button></div>}</aside>
  </div>
 </div>
}
// Kleine Vorschau unter dem Discord-Mock (gleiche Zeichenroutine).
function CanvasPreview({design}:{design:Design}){const ref=useRef<HTMLCanvasElement>(null),cache=useRef<ImageCache>(new Map()),[t,setT]=useState(0);useEffect(()=>{const c=ref.current;if(!c)return;c.width=design.w;c.height=design.h;renderDesign(c.getContext('2d')!,design,cache.current,()=>setT(x=>x+1))},[design,t]);return <canvas ref={ref} className="banner-mini-canvas"/>}

function Num({label,value,onChange,min,max,step=1}:{label:string;value:number;onChange:(v:number,live?:boolean)=>void;min:number;max:number;step?:number}){
 return <label className="range-field">{label}<div><input type="range" min={min} max={max} step={step} value={value} onChange={e=>onChange(Number(e.target.value),true)} onPointerUp={e=>onChange(Number((e.target as HTMLInputElement).value))}/><input type="number" min={min} max={max} step={step} value={Math.round(value*100)/100} onChange={e=>onChange(Number(e.target.value))}/></div></label>
}
function Color({label,value,onChange}:{label:string;value?:string;onChange:(v:string)=>void}){
 return <label className="color-field">{label}<div><input type="color" value={/^#[0-9a-f]{6}$/i.test(value||'')?value:'#ffffff'} onChange={e=>onChange(e.target.value)}/><input value={value||''} onChange={e=>onChange(e.target.value)}/></div></label>
}
function LayerInspector({l,patch,remove,duplicate,center,palette}:{l:Layer;patch:(p:Partial<Layer>,live?:boolean)=>void;remove:()=>void;duplicate:()=>void;center:()=>void;palette:Palette}){
 const quick=Array.from(new Set([palette.text,palette.accent,palette.accent2,palette.soft,'#ffffff','#000000','#fde047','#22d3ee'].map(c=>c.toLowerCase())));
 return <div><div className="toolbar"><span className="pill">{l.type.toUpperCase()}</span><button type="button" title="Duplizieren" onClick={duplicate}><Copy size={14}/></button><button type="button" title="Horizontal zentrieren" onClick={center}>⇔</button><button type="button" className="danger" title="Löschen" onClick={remove}><Trash2 size={14}/></button></div>
  {l.type==='text'&&<>
   <label>Text<textarea rows={2} value={l.text||''} onChange={e=>patch({text:e.target.value},true)} onBlur={e=>patch({text:e.target.value})}/></label>
   <label>Schriftart<select value={l.font} onChange={e=>patch({font:e.target.value})}>{FONTS.map(f=><option key={f} style={{fontFamily:f}}>{f}</option>)}</select></label>
   <div className="form-grid"><label>Stärke<select value={l.weight} onChange={e=>patch({weight:Number(e.target.value)})}>{[300,400,500,600,700,800,900].map(w=><option key={w}>{w}</option>)}</select></label><label>Ausrichtung<select value={l.align} onChange={e=>patch({align:e.target.value as any})}><option value="left">Links</option><option value="center">Mitte</option><option value="right">Rechts</option></select></label></div>
   <Num label="Größe" value={l.size||40} min={6} max={400} onChange={(v,live)=>patch({size:v},live)}/>
   <Num label="Buchstabenabstand" value={l.spacing||0} min={-5} max={40} onChange={(v,live)=>patch({spacing:v},live)}/>
   <Num label="Zeilenhöhe" value={l.lineHeight||1.15} min={.7} max={2.5} step={.05} onChange={(v,live)=>patch({lineHeight:v},live)}/>
   <div className="toolbar"><label className="check"><input type="checkbox" checked={!!l.upper} onChange={e=>patch({upper:e.target.checked})}/>GROSS</label><label className="check"><input type="checkbox" checked={!!l.italic} onChange={e=>patch({italic:e.target.checked})}/>Kursiv</label><label className="check"><input type="checkbox" checked={!!l.gradient} onChange={e=>patch({gradient:e.target.checked})}/>Verlauf</label></div>
   <Color label="Farbe" value={l.color} onChange={v=>patch({color:v})}/>{l.gradient&&<Color label="Verlaufsfarbe" value={l.color2} onChange={v=>patch({color2:v})}/>}
   <div className="quick-colors">{quick.map(c=><button type="button" key={c} style={{background:c}} aria-label={c} onClick={()=>patch({color:c})}/>)}</div>
   <Color label="Kontur" value={l.stroke} onChange={v=>patch({stroke:v})}/><Num label="Konturbreite" value={l.strokeWidth||0} min={0} max={30} onChange={(v,live)=>patch({strokeWidth:v},live)}/>
  </>}
  {l.type==='shape'&&<><label>Form<select value={l.shape} onChange={e=>patch({shape:e.target.value as any})}>{[['rect','Rechteck'],['pill','Pille'],['circle','Kreis'],['ring','Ring'],['triangle','Dreieck'],['star','Stern'],['line','Linie']].map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label><Color label="Füllung" value={l.fill} onChange={v=>patch({fill:v})}/><label className="check"><input type="checkbox" checked={!!l.fillGradient} onChange={e=>patch({fillGradient:e.target.checked})}/>Farbverlauf</label>{l.fillGradient&&<Color label="Verlaufsfarbe" value={l.fill2} onChange={v=>patch({fill2:v})}/>}<div className="quick-colors">{quick.map(c=><button type="button" key={c} style={{background:c}} aria-label={c} onClick={()=>patch({fill:c})}/>)}</div><Num label="Eckenradius" value={l.radius||0} min={0} max={300} onChange={(v,live)=>patch({radius:v},live)}/></>}
  {(l.type==='image'||l.type==='emoji')&&<>{l.type==='emoji'&&!l.src&&<label>Emoji<input value={l.emoji||''} onChange={e=>patch({emoji:e.target.value})}/></label>}<Num label="Eckenradius" value={l.radius||0} min={0} max={500} onChange={(v,live)=>patch({radius:v},live)}/></>}
  {l.type!=='text'&&<div className="form-grid"><Num label="Breite" value={l.w} min={1} max={4000} onChange={(v,live)=>patch(l.type==='emoji'?{w:v,h:v}:{w:v},live)}/><Num label="Höhe" value={l.h} min={1} max={4000} onChange={(v,live)=>patch(l.type==='emoji'?{w:v,h:v}:{h:v},live)}/></div>}
  {l.type!=='text'&&<><Color label="Rahmenfarbe" value={l.borderColor} onChange={v=>patch({borderColor:v})}/><Num label="Rahmenbreite" value={l.borderWidth||0} min={0} max={40} onChange={(v,live)=>patch({borderWidth:v},live)}/></>}
  <Color label="Glow-Farbe" value={l.glow} onChange={v=>patch({glow:v})}/><Num label="Glow-Stärke" value={l.glowBlur||0} min={0} max={120} onChange={(v,live)=>patch({glowBlur:v},live)}/>
  <Num label="Drehung" value={l.rot} min={-180} max={180} onChange={(v,live)=>patch({rot:v},live)}/>
  <Num label="Deckkraft" value={l.opacity} min={0} max={1} step={.05} onChange={(v,live)=>patch({opacity:v},live)}/>
  <div className="form-grid"><Num label="X" value={l.x} min={-2000} max={4000} onChange={(v,live)=>patch({x:v},live)}/><Num label="Y" value={l.y} min={-2000} max={4000} onChange={(v,live)=>patch({y:v},live)}/></div>
 </div>
}
function BackgroundPanel({design,commit,live,tell}:{design:Design;commit:(d:Design)=>void;live:(d:Design)=>void;tell:(s:string)=>void}){
 const bg=design.bg,set=(p:Partial<Design['bg']>,isLive=false)=>(isLive?live:commit)({...design,bg:{...bg,...p}});
 return <div><label>Art<select value={bg.type} onChange={e=>set({type:e.target.value as any})}><option value="solid">Einfarbig</option><option value="linear">Linearer Verlauf</option><option value="radial">Radialer Verlauf</option></select></label>
  <Color label="Farbe 1" value={bg.c1} onChange={v=>set({c1:v})}/>{bg.type!=='solid'&&<><Color label="Farbe 2" value={bg.c2} onChange={v=>set({c2:v})}/><Color label="Farbe 3" value={bg.c3} onChange={v=>set({c3:v})}/></>}
  {bg.type==='linear'&&<Num label="Winkel" value={bg.angle} min={0} max={360} onChange={(v,l)=>set({angle:v},l)}/>}
  <label>Muster<select value={bg.pattern} onChange={e=>set({pattern:e.target.value as any})}>{[['none','Keins'],['grid','Raster'],['dots','Punkte'],['diagonal','Diagonal'],['waves','Wellen'],['stars','Sterne'],['hex','Waben'],['circuit','Platine']].map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>
  <Color label="Musterfarbe" value={bg.patternColor} onChange={v=>set({patternColor:v})}/><Num label="Muster-Deckkraft" value={bg.patternOpacity} min={0} max={1} step={.02} onChange={(v,l)=>set({patternOpacity:v},l)}/>
  <Color label="Leuchten" value={bg.glow} onChange={v=>set({glow:v})}/><Num label="Leuchtstärke" value={bg.glowStrength} min={0} max={1} step={.05} onChange={(v,l)=>set({glowStrength:v},l)}/>
  <Num label="Vignette" value={bg.vignette} min={0} max={1} step={.05} onChange={(v,l)=>set({vignette:v},l)}/>
  <h4>Hintergrundbild</h4>{bg.image&&<><img src={bg.image} alt="" style={{width:'100%',borderRadius:6}}/><Num label="Bild-Deckkraft" value={bg.imageOpacity} min={0} max={1} step={.05} onChange={(v,l)=>set({imageOpacity:v},l)}/><button type="button" className="danger" onClick={()=>set({image:undefined})}>Bild entfernen</button></>}
  <label className="button" style={{flexDirection:'row'}}><Upload size={16}/>Bild hochladen<input hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(!f||!db)return;try{if(f.size>5_000_000)throw Error('Maximal 5 MB');const path=`banner-assets/${crypto.randomUUID()}.${f.type.split('/')[1]}`;check(await db.storage.from('brand-assets').upload(path,f,{contentType:f.type}));set({image:db.storage.from('brand-assets').getPublicUrl(path).data.publicUrl,imageOpacity:.55})}catch(err){tell(String(err))}}}/></label>
 </div>
}
export default BannerStudio;
