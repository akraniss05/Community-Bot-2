// LiveryLab Banner Studio – Datenmodell, Vorlagen, Paletten und Canvas-Renderer.
export type LayerType='text'|'emoji'|'image'|'shape';
export type Layer={id:string;type:LayerType;x:number;y:number;w:number;h:number;rot:number;opacity:number;hidden?:boolean;locked?:boolean;name?:string;
 text?:string;font?:string;size?:number;weight?:number;italic?:boolean;color?:string;color2?:string;gradient?:boolean;align?:'left'|'center'|'right';stroke?:string;strokeWidth?:number;glow?:string;glowBlur?:number;spacing?:number;upper?:boolean;lineHeight?:number;
 emoji?:string;src?:string;radius?:number;shape?:'rect'|'circle'|'pill'|'line'|'triangle'|'star'|'ring';fill?:string;fill2?:string;fillGradient?:boolean;borderColor?:string;borderWidth?:number};
export type Background={type:'solid'|'linear'|'radial';c1:string;c2:string;c3:string;angle:number;pattern:'none'|'dots'|'grid'|'diagonal'|'waves'|'stars'|'hex'|'circuit';patternColor:string;patternOpacity:number;image?:string;imageOpacity:number;vignette:number;glow:string;glowStrength:number};
export type Design={w:number;h:number;bg:Background;layers:Layer[]};
export type Palette={name:string;bg:[string,string,string];accent:string;accent2:string;text:string;soft:string};

export const SIZES:[string,number,number][]=[['Panel-Banner 3:1',1200,400],['Breit 16:5',1600,500],['Groß 3:1',1920,640],['Schmal 4:1',1200,300],['Willkommen 16:9',1280,720],['Quadrat',1024,1024],['Emoji 1:1',256,256]];
export const FONTS=['Poppins','Montserrat','Bebas Neue','Orbitron','Rubik','Inter','Pacifico','Press Start 2P','Russo One','Arial','Georgia','Impact'];
export const WEB_FONTS=['Poppins:wght@400;600;800','Montserrat:wght@400;700;900','Bebas+Neue','Orbitron:wght@500;800','Rubik:wght@400;700;900','Inter:wght@400;700;900','Pacifico','Press+Start+2P','Russo+One'];
export const PALETTES:Palette[]=[
 {name:'LiveryLab Nacht',bg:['#07050f','#1b0b33','#3b0a45'],accent:'#a855f7',accent2:'#ec4899',text:'#ffffff',soft:'#d8b4fe'},
 {name:'Neon Pink',bg:['#0a0614','#2a0a2e','#5b0d4a'],accent:'#ff4fd8',accent2:'#8b5cf6',text:'#fff7fd',soft:'#ffb3ef'},
 {name:'Galaxy',bg:['#030617','#111a4a','#3b1f7a'],accent:'#60a5fa',accent2:'#c084fc',text:'#f5f7ff',soft:'#bfdbfe'},
 {name:'Ocean',bg:['#021018','#063a4a','#0b6e78'],accent:'#22d3ee',accent2:'#34d399',text:'#ecfeff',soft:'#a5f3fc'},
 {name:'Sunset',bg:['#1a0610','#5b1530','#c2410c'],accent:'#fb923c',accent2:'#f43f5e',text:'#fff7ed',soft:'#fed7aa'},
 {name:'Mint',bg:['#03140e','#064e3b','#0f766e'],accent:'#34d399',accent2:'#a3e635',text:'#f0fdf4',soft:'#bbf7d0'},
 {name:'Gold',bg:['#0c0904','#2b1d06','#5a3a07'],accent:'#fbbf24',accent2:'#f59e0b',text:'#fffbeb',soft:'#fde68a'},
 {name:'Crimson',bg:['#0d0306','#3b0712','#7f1d1d'],accent:'#ef4444',accent2:'#f97316',text:'#fff1f2',soft:'#fecaca'},
 {name:'Monochrom',bg:['#050505','#18181b','#3f3f46'],accent:'#e4e4e7',accent2:'#a1a1aa',text:'#ffffff',soft:'#d4d4d8'},
 {name:'Candy',bg:['#1d0b2e','#7e22ce','#db2777'],accent:'#fde047',accent2:'#ffffff',text:'#ffffff',soft:'#fbcfe8'},
 {name:'Arctic',bg:['#e0f2fe','#c7d2fe','#f5d0fe'],accent:'#6d28d9',accent2:'#db2777',text:'#1e1b4b',soft:'#4c1d95'},
 {name:'Toxic',bg:['#020403','#0a1f0a','#14532d'],accent:'#84cc16',accent2:'#22c55e',text:'#f7fee7',soft:'#d9f99d'},
];
export const uid=()=>Math.random().toString(36).slice(2,10);
const base=(p:Palette,w=1200,h=400):Design=>({w,h,bg:{type:'linear',c1:p.bg[0],c2:p.bg[1],c3:p.bg[2],angle:120,pattern:'grid',patternColor:p.accent,patternOpacity:.08,imageOpacity:.5,vignette:.45,glow:p.accent,glowStrength:.35},layers:[]});
const T=(o:Partial<Layer>):Layer=>({id:uid(),type:'text',x:600,y:200,w:0,h:0,rot:0,opacity:1,font:'Poppins',size:72,weight:800,color:'#ffffff',align:'center',spacing:0,lineHeight:1.15,glowBlur:0,strokeWidth:0,...o});
const E=(o:Partial<Layer>):Layer=>({id:uid(),type:'emoji',x:600,y:200,w:120,h:120,rot:0,opacity:1,emoji:'✨',...o});
const S=(o:Partial<Layer>):Layer=>({id:uid(),type:'shape',x:600,y:200,w:300,h:80,rot:0,opacity:1,shape:'pill',fill:'#ffffff',radius:20,...o});

type Tpl={id:string;name:string;tag:string;emoji:string;title:string;sub:string;style:'center'|'left'|'badge'|'split'|'minimal'};
export const TEMPLATE_TOPICS:Tpl[]=[
 {id:'tickets',name:'Support-Center',tag:'Tickets',emoji:'🎫',title:'SUPPORT CENTER',sub:'Wir helfen dir – öffne ein Ticket',style:'center'},
 {id:'shop',name:'Store',tag:'Shop',emoji:'🛒',title:'LIVERYLAB STORE',sub:'Discord-Server · Bots · Websites',style:'split'},
 {id:'welcome',name:'Willkommen',tag:'Willkommen',emoji:'👋',title:'WILLKOMMEN',sub:'Schön, dass du da bist!',style:'center'},
 {id:'leave',name:'Bis bald',tag:'Leave',emoji:'🚪',title:'BIS BALD',sub:'Danke für deine Zeit bei uns',style:'minimal'},
 {id:'rules',name:'Regelwerk',tag:'Regeln',emoji:'📜',title:'COMMUNITY CODE',sub:'Respektvoll · Fair · Professionell',style:'left'},
 {id:'apply',name:'Bewerbungen',tag:'Bewerbungen',emoji:'📝',title:'JOIN THE TEAM',sub:'Supporter · Developer · Creator · Partner',style:'split'},
 {id:'verify',name:'Verifizierung',tag:'Verifizierung',emoji:'✅',title:'VERIFIZIERUNG',sub:'Ein Klick – voller Zugriff',style:'badge'},
 {id:'giveaway',name:'Giveaway',tag:'Giveaway',emoji:'🎁',title:'GIVEAWAY',sub:'Jetzt teilnehmen und gewinnen',style:'center'},
 {id:'team',name:'Unser Team',tag:'Team',emoji:'👥',title:'UNSER TEAM',sub:'Die Menschen hinter LiveryLab',style:'left'},
 {id:'portfolio',name:'Portfolio',tag:'Portfolio',emoji:'🖼️',title:'PORTFOLIO',sub:'Echte Projekte. Echte Ergebnisse.',style:'split'},
 {id:'reviews',name:'Bewertungen',tag:'Bewertungen',emoji:'⭐',title:'KUNDENSTIMMEN',sub:'★★★★★ Verifizierte Bewertungen',style:'center'},
 {id:'news',name:'Ankündigung',tag:'Ankündigungen',emoji:'📢',title:'NEWS & UPDATES',sub:'Alles Neue rund um LiveryLab',style:'left'},
 {id:'levels',name:'Level-Up',tag:'Level',emoji:'🏆',title:'LEVEL UP!',sub:'Sammle XP und steige auf',style:'badge'},
 {id:'suggestions',name:'Vorschläge',tag:'Vorschläge',emoji:'💡',title:'DEINE IDEE ZÄHLT',sub:'Vorschlag einreichen & abstimmen',style:'split'},
 {id:'faq',name:'FAQ',tag:'FAQ',emoji:'❓',title:'HÄUFIGE FRAGEN',sub:'Schnelle Antworten – rund um die Uhr',style:'minimal'},
 {id:'roles',name:'Rollen',tag:'Rollen',emoji:'🎭',title:'WÄHLE DEINE ROLLEN',sub:'Benachrichtigungen selbst bestimmen',style:'center'},
 {id:'security',name:'Sicherheit',tag:'Sicherheit',emoji:'🛡️',title:'SICHERHEIT',sub:'Geschützt durch LiveryLab',style:'badge'},
 {id:'honeypot',name:'Honeypot',tag:'Sicherheit',emoji:'🍯',title:'NICHT SCHREIBEN',sub:'Dieser Kanal ist eine Falle für Bots',style:'minimal'},
 {id:'polls',name:'Umfrage',tag:'Umfragen',emoji:'📊',title:'UMFRAGE',sub:'Deine Stimme entscheidet',style:'left'},
 {id:'tempvoice',name:'Eigener Talk',tag:'TempVoice',emoji:'🔊',title:'JOIN TO CREATE',sub:'Dein eigener Sprachkanal mit einem Klick',style:'split'},
 {id:'developer',name:'Development',tag:'Developer',emoji:'💻',title:'DEVELOPMENT',sub:'Design • Liveries • Development',style:'left'},
 {id:'stats',name:'Statistiken',tag:'Statistiken',emoji:'📈',title:'SERVER STATS',sub:'Live-Zahlen unserer Community',style:'center'},
 {id:'commands',name:'Befehle',tag:'Custom Commands',emoji:'⌨️',title:'BEFEHLE',sub:'Alle LiveryLab-Commands auf einen Blick',style:'minimal'},
 {id:'brand',name:'LiveryLab Brand',tag:'Allgemein',emoji:'🦝',title:'LIVERYLAB',sub:'Design • Liveries • Development',style:'center'},
];
export function templateDesign(t:Tpl,p:Palette,w=1200,h=400):Design{
 const d=base(p,w,h),sx=w/1200,sy=h/400,s=Math.min(sx,sy),L=d.layers;
 const title=(o:Partial<Layer>)=>T({text:t.title,color:p.text,color2:p.accent2,gradient:false,glow:p.accent,glowBlur:28*s,size:76*s,font:'Montserrat',weight:900,spacing:4*s,...o});
 const sub=(o:Partial<Layer>)=>T({text:t.sub,color:p.soft,size:28*s,font:'Poppins',weight:600,spacing:1*s,...o});
 if(t.style==='center'){
  d.bg.pattern='grid';
  L.push(S({shape:'ring',x:w/2,y:h*.5,w:h*1.4,h:h*1.4,fill:'transparent',borderColor:p.accent,borderWidth:2*s,opacity:.25}));
  L.push(E({emoji:t.emoji,x:w/2,y:h*.24,w:84*s,h:84*s}));
  L.push(title({x:w/2,y:h*.53,gradient:true,color:p.text,color2:p.soft}));
  L.push(S({x:w/2,y:h*.69,w:180*s,h:5*s,shape:'pill',fill:p.accent,fill2:p.accent2,fillGradient:true}));
  L.push(sub({x:w/2,y:h*.81}));
 }else if(t.style==='left'){
  d.bg.type='linear';d.bg.angle=90;d.bg.pattern='diagonal';
  L.push(S({shape:'rect',x:14*sx,y:h/2,w:10*sx,h:h*.62,fill:p.accent,fill2:p.accent2,fillGradient:true,radius:6}));
  L.push(T({text:'LIVERYLAB',x:70*sx,y:h*.25,align:'left',size:22*s,color:p.accent,font:'Poppins',weight:800,spacing:8*s}));
  L.push(title({x:66*sx,y:h*.5,align:'left',size:82*s}));
  L.push(sub({x:70*sx,y:h*.73,align:'left'}));
  L.push(E({emoji:t.emoji,x:w-180*sx,y:h/2,w:190*s,h:190*s,rot:-8,opacity:.95}));
 }else if(t.style==='split'){
  d.bg.type='radial';d.bg.pattern='dots';
  L.push(S({shape:'circle',x:w*.82,y:h*.5,w:h*1.15,h:h*1.15,fill:p.accent,fill2:p.accent2,fillGradient:true,opacity:.22}));
  L.push(E({emoji:t.emoji,x:w*.82,y:h*.5,w:170*s,h:170*s}));
  L.push(S({shape:'pill',x:150*sx,y:h*.22,w:200*s,h:40*s,fill:p.accent,opacity:.95}));
  L.push(T({text:t.tag.toUpperCase(),x:150*sx,y:h*.22,size:18*s,font:'Poppins',weight:800,color:'#ffffff',spacing:3*s}));
  L.push(title({x:60*sx,y:h*.5,align:'left',size:70*s}));
  L.push(sub({x:62*sx,y:h*.72,align:'left'}));
 }else if(t.style==='badge'){
  d.bg.pattern='hex';
  L.push(S({shape:'circle',x:w/2,y:h*.36,w:150*s,h:150*s,fill:p.accent,fill2:p.accent2,fillGradient:true,borderColor:'#ffffff',borderWidth:4*s}));
  L.push(E({emoji:t.emoji,x:w/2,y:h*.36,w:86*s,h:86*s}));
  L.push(title({x:w/2,y:h*.72,size:62*s}));
  L.push(sub({x:w/2,y:h*.88,size:24*s}));
 }else{
  d.bg.type='solid';d.bg.c1=p.bg[0];d.bg.pattern='circuit';d.bg.vignette=.25;
  L.push(T({text:t.emoji+'  '+t.title,x:w/2,y:h*.46,size:66*s,font:'Bebas Neue',weight:400,spacing:6*s,color:p.text,glow:p.accent,glowBlur:18*s}));
  L.push(sub({x:w/2,y:h*.68,color:p.accent}));
  L.push(S({shape:'line',x:w/2,y:h*.84,w:w*.6,h:2*s,fill:p.accent,opacity:.6}));
 }
 return d;
}
export const blankDesign=(w=1200,h=400):Design=>{const d=base(PALETTES[0],w,h);d.layers=[T({text:'LIVERYLAB',x:w/2,y:h/2,size:Math.min(w,h)*.2,glow:'#a855f7',glowBlur:24})];return d};

// ---------- Emojis ----------
export const EMOJI_SETS:[string,string[]][]=[
 ['Beliebt',['✨','🔥','💜','💖','⭐','🌟','🎉','🚀','💎','👑','🦝','🎮','🎨','🛠️','💻','🤖','🌐','📦','🎁','🏆']],
 ['Smileys',['😀','😄','😁','😎','🤩','🥳','😍','😇','🤖','👻','😺','🙌','👍','👋','👀','💪','🤝','🫶','✌️','🙏']],
 ['Business',['🛒','💳','🧾','📈','📊','💼','📝','📌','📢','🔔','📬','🗂️','🗓️','⏱️','🔑','🔒','🛡️','⚖️','🎫','✅']],
 ['Community',['💬','🗳️','💡','❓','🎭','🎙️','🔊','🎧','🎤','📸','🎬','🎵','🏅','🥇','🎯','🧩','🎲','🕹️','📣','🤗']],
 ['Natur & Deko',['🌙','☀️','⚡','❄️','🌈','🌸','🍀','🌊','🔮','🪐','💫','☄️','🌌','🍬','🍭','🧁','🍕','☕','🦋','🐾']],
 ['Symbole',['❤️','🧡','💛','💚','💙','💜','🖤','🤍','➡️','⬅️','⬆️','⬇️','✔️','❌','⚠️','♻️','➕','➖','🔺','🔷']],
];
export function emojiUrl(emoji:string){
 const s=emoji.indexOf('‍')<0?emoji.replace(/️/g,''):emoji;
 const points:string[]=[];for(const ch of s){points.push(ch.codePointAt(0)!.toString(16))}
 return 'https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg/'+points.join('-')+'.svg';
}
export function discordEmojiUrl(raw:string){
 const m=raw.trim().match(/^<(a?):([\w~]{2,32}):(\d{15,22})>$/)||raw.trim().match(/^(a?)()(\d{15,22})$/);
 if(!m)return null;return {url:`https://cdn.discordapp.com/emojis/${m[3]}.${m[1]?'gif':'png'}?size=256&quality=lossless`,name:m[2]||'emoji',animated:!!m[1]};
}

// ---------- Renderer ----------
export type ImageCache=Map<string,HTMLImageElement|'loading'|'error'>;
export function loadImage(cache:ImageCache,src:string,onLoad:()=>void){
 const hit=cache.get(src);if(hit&&hit!=='loading'&&hit!=='error')return hit;if(hit)return null;
 cache.set(src,'loading');const img=new Image();img.crossOrigin='anonymous';img.decoding='async';
 img.onload=()=>{cache.set(src,img);onLoad()};img.onerror=()=>{cache.set(src,'error');onLoad()};img.src=src;return null;
}
function pattern(ctx:CanvasRenderingContext2D,d:Design){
 const {pattern:p,patternColor,patternOpacity}=d.bg;if(p==='none'||patternOpacity<=0)return;
 ctx.save();ctx.globalAlpha=patternOpacity;ctx.strokeStyle=patternColor;ctx.fillStyle=patternColor;ctx.lineWidth=1.2;
 const step=Math.max(18,Math.round(Math.min(d.w,d.h)/12));
 if(p==='grid'){for(let x=0;x<=d.w;x+=step){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,d.h);ctx.stroke()}for(let y=0;y<=d.h;y+=step){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(d.w,y);ctx.stroke()}}
 if(p==='dots'){for(let x=step/2;x<d.w;x+=step)for(let y=step/2;y<d.h;y+=step){ctx.beginPath();ctx.arc(x,y,1.8,0,7);ctx.fill()}}
 if(p==='diagonal'){ctx.lineWidth=2;for(let x=-d.h;x<d.w;x+=step){ctx.beginPath();ctx.moveTo(x,d.h);ctx.lineTo(x+d.h,0);ctx.stroke()}}
 if(p==='waves'){ctx.lineWidth=2;for(let y=step;y<d.h;y+=step){ctx.beginPath();for(let x=0;x<=d.w;x+=8)ctx.lineTo(x,y+Math.sin(x/40)*step*.25);ctx.stroke()}}
 if(p==='stars'){let seed=7;const r=()=>(seed=(seed*16807)%2147483647)/2147483647;for(let i=0;i<Math.round(d.w*d.h/4000);i++){ctx.globalAlpha=patternOpacity*(.3+r()*.9);ctx.beginPath();ctx.arc(r()*d.w,r()*d.h,r()*1.8+.3,0,7);ctx.fill()}}
 if(p==='hex'){const a=step*.6,hh=Math.sqrt(3)*a;for(let row=0,y=0;y<d.h+hh;row++,y+=hh/2)for(let x=(row%2)*a*1.5;x<d.w+a*2;x+=a*3){ctx.beginPath();for(let k=0;k<6;k++){const ang=Math.PI/3*k;ctx.lineTo(x+a*Math.cos(ang),y+a*Math.sin(ang))}ctx.closePath();ctx.stroke()}}
 if(p==='circuit'){let seed=11;const r=()=>(seed=(seed*16807)%2147483647)/2147483647;ctx.lineWidth=1.5;for(let i=0;i<Math.round(d.w/30);i++){let x=r()*d.w,y=r()*d.h;ctx.beginPath();ctx.moveTo(x,y);for(let k=0;k<4;k++){if(r()>.5)x+=(r()-.5)*step*4;else y+=(r()-.5)*step*4;ctx.lineTo(x,y)}ctx.stroke();ctx.beginPath();ctx.arc(x,y,3,0,7);ctx.fill()}}
 ctx.restore();
}
export function textMetrics(ctx:CanvasRenderingContext2D,l:Layer){
 const size=l.size||40;ctx.font=`${l.italic?'italic ':''}${l.weight||400} ${size}px "${l.font||'Poppins'}", sans-serif`;
 if('letterSpacing' in ctx)(ctx as any).letterSpacing=(l.spacing||0)+'px';
 const lines=String((l.upper?(l.text||'').toUpperCase():l.text)||'').split('\n');
 const width=Math.max(1,...lines.map(s=>ctx.measureText(s).width));const lh=size*(l.lineHeight||1.15);
 return {lines,width,height:lh*lines.length,lh,size};
}
export function layerBox(ctx:CanvasRenderingContext2D,l:Layer){
 if(l.type==='text'){const m=textMetrics(ctx,l);const left=l.align==='left'?l.x:l.align==='right'?l.x-m.width:l.x-m.width/2;return {x:left,y:l.y-m.height/2,w:m.width,h:m.height}}
 return {x:l.x-l.w/2,y:l.y-l.h/2,w:l.w,h:l.h};
}
function roundRect(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r:number){r=Math.max(0,Math.min(r,w/2,h/2));ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath()}
export function renderDesign(ctx:CanvasRenderingContext2D,d:Design,cache:ImageCache,redraw:()=>void){
 const {w,h,bg}=d;ctx.save();ctx.clearRect(0,0,w,h);
 if(bg.type==='solid')ctx.fillStyle=bg.c1;else if(bg.type==='linear'){const a=bg.angle*Math.PI/180,cx=w/2,cy=h/2,r=Math.abs(w*Math.cos(a))/2+Math.abs(h*Math.sin(a))/2;const g=ctx.createLinearGradient(cx-Math.cos(a)*r,cy-Math.sin(a)*r,cx+Math.cos(a)*r,cy+Math.sin(a)*r);g.addColorStop(0,bg.c1);g.addColorStop(.55,bg.c2);g.addColorStop(1,bg.c3);ctx.fillStyle=g}else{const g=ctx.createRadialGradient(w*.3,h*.3,0,w*.5,h*.5,Math.max(w,h)*.75);g.addColorStop(0,bg.c2);g.addColorStop(.6,bg.c1);g.addColorStop(1,bg.c3);ctx.fillStyle=g}
 ctx.fillRect(0,0,w,h);
 if(bg.image){const img=loadImage(cache,bg.image,redraw);if(img){ctx.globalAlpha=bg.imageOpacity;const s=Math.max(w/img.width,h/img.height);ctx.drawImage(img,(w-img.width*s)/2,(h-img.height*s)/2,img.width*s,img.height*s);ctx.globalAlpha=1}}
 if(bg.glowStrength>0){ctx.globalAlpha=bg.glowStrength;const g=ctx.createRadialGradient(w*.5,h*.5,0,w*.5,h*.5,Math.max(w,h)*.5);g.addColorStop(0,bg.glow);g.addColorStop(1,'transparent');ctx.fillStyle=g;ctx.fillRect(0,0,w,h);ctx.globalAlpha=1}
 pattern(ctx,d);
 for(const l of d.layers){
  if(l.hidden)continue;ctx.save();ctx.globalAlpha=l.opacity;ctx.translate(l.x,l.y);ctx.rotate(l.rot*Math.PI/180);ctx.translate(-l.x,-l.y);
  if(l.type==='text'){
   const m=textMetrics(ctx,l);ctx.textAlign=l.align||'center';ctx.textBaseline='middle';
   let fill:any=l.color||'#fff';if(l.gradient){const b=layerBox(ctx,l);const g=ctx.createLinearGradient(b.x,b.y,b.x+b.w,b.y+b.h);g.addColorStop(0,l.color||'#fff');g.addColorStop(1,l.color2||'#ec4899');fill=g}
   m.lines.forEach((line,i)=>{const y=l.y-m.height/2+m.lh*(i+.5);
    if(l.glow&&l.glowBlur){ctx.shadowColor=l.glow;ctx.shadowBlur=l.glowBlur}
    if(l.strokeWidth){ctx.lineWidth=l.strokeWidth;ctx.strokeStyle=l.stroke||'#000';ctx.lineJoin='round';ctx.strokeText(line,l.x,y)}
    ctx.fillStyle=fill;ctx.fillText(line,l.x,y);ctx.shadowBlur=0});
  }else if(l.type==='emoji'||l.type==='image'){
   const src=l.type==='emoji'&&!l.src?emojiUrl(l.emoji||'✨'):l.src||'';const img=src?loadImage(cache,src,redraw):null;
   if(l.glow&&l.glowBlur){ctx.shadowColor=l.glow;ctx.shadowBlur=l.glowBlur}
   if(img){if(l.radius){ctx.save();roundRect(ctx,l.x-l.w/2,l.y-l.h/2,l.w,l.h,l.radius);ctx.clip()}ctx.drawImage(img,l.x-l.w/2,l.y-l.h/2,l.w,l.h);if(l.radius)ctx.restore()}
   else if(l.type==='emoji'&&cache.get(src)==='error'){ctx.font=`${l.h*.85}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(l.emoji||'',l.x,l.y)}
   if(l.borderWidth){ctx.shadowBlur=0;ctx.lineWidth=l.borderWidth;ctx.strokeStyle=l.borderColor||'#fff';roundRect(ctx,l.x-l.w/2,l.y-l.h/2,l.w,l.h,l.radius||0);ctx.stroke()}
  }else{
   const x=l.x-l.w/2,y=l.y-l.h/2;let fill:any=l.fill||'#fff';
   if(l.fillGradient){const g=ctx.createLinearGradient(x,y,x+l.w,y+l.h);g.addColorStop(0,l.fill||'#a855f7');g.addColorStop(1,l.fill2||'#ec4899');fill=g}
   ctx.fillStyle=fill;if(l.glow&&l.glowBlur){ctx.shadowColor=l.glow;ctx.shadowBlur=l.glowBlur}
   ctx.beginPath();
   if(l.shape==='circle'||l.shape==='ring')ctx.ellipse(l.x,l.y,l.w/2,l.h/2,0,0,Math.PI*2);
   else if(l.shape==='pill')roundRect(ctx,x,y,l.w,l.h,l.h/2);
   else if(l.shape==='triangle'){ctx.moveTo(l.x,y);ctx.lineTo(x+l.w,y+l.h);ctx.lineTo(x,y+l.h);ctx.closePath()}
   else if(l.shape==='star'){for(let k=0;k<10;k++){const r=k%2?Math.min(l.w,l.h)/4.4:Math.min(l.w,l.h)/2,a=-Math.PI/2+k*Math.PI/5;ctx.lineTo(l.x+Math.cos(a)*r,l.y+Math.sin(a)*r)}ctx.closePath()}
   else if(l.shape==='line')roundRect(ctx,x,y,l.w,Math.max(1,l.h),Math.max(1,l.h)/2);
   else roundRect(ctx,x,y,l.w,l.h,l.radius||0);
   if(l.shape!=='ring'&&l.fill!=='transparent')ctx.fill();
   if(l.borderWidth||l.shape==='ring'){ctx.shadowBlur=0;ctx.lineWidth=l.borderWidth||3;ctx.strokeStyle=l.borderColor||l.fill||'#fff';ctx.stroke()}
  }
  ctx.restore();
 }
 if(bg.vignette>0){const g=ctx.createRadialGradient(w/2,h/2,Math.min(w,h)*.35,w/2,h/2,Math.max(w,h)*.75);g.addColorStop(0,'transparent');g.addColorStop(1,`rgba(0,0,0,${bg.vignette})`);ctx.fillStyle=g;ctx.fillRect(0,0,w,h)}
 ctx.restore();
}
export function recolor(d:Design,p:Palette):Design{
 const n=structuredClone(d);n.bg={...n.bg,c1:p.bg[0],c2:p.bg[1],c3:p.bg[2],patternColor:p.accent,glow:p.accent};
 for(const l of n.layers){if(l.type==='text'){if(l.color&&l.color.toLowerCase()!=='#ffffff')l.color=l.gradient?p.text:p.soft;l.color2=p.accent2;if(l.glow)l.glow=p.accent}if(l.type==='shape'){if(l.fill&&l.fill!=='transparent')l.fill=p.accent;l.fill2=p.accent2;if(l.borderColor&&l.borderColor!=='#ffffff')l.borderColor=p.accent}}
 return n;
}
export function scaleDesign(d:Design,w:number,h:number):Design{
 const n=structuredClone(d),sx=w/d.w,sy=h/d.h,s=Math.min(sx,sy);n.w=w;n.h=h;
 for(const l of n.layers){l.x*=sx;l.y*=sy;if(l.type==='text'){l.size=(l.size||40)*s;l.glowBlur=(l.glowBlur||0)*s;l.spacing=(l.spacing||0)*s}else{l.w*=s;l.h*=s}}
 return n;
}
