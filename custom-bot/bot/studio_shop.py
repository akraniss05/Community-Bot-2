"""NovaLab shop: persistent entry buttons, private product detail and order routing."""
import logging
import discord
from studio_i18n import tr,localize_embed,localize_view
from studio_pricing import fixed_price
from studio_launch import GUILD, SETTINGS, record_id, RETIRE
log=logging.getLogger('novalab')
SHOP_CHANNEL=1576520845067550841
PRODUCTS={
 'discord':{'title':'🖥️ Discord-Server','description':'Ein individueller Discord-Server für deine Community, dein Projekt oder dein Business. Wähle die passende Größe.','packages':[
  {'key':'small','label':'Discord-Server · Klein','price':'10 €','description':'Kompakte Struktur mit wichtigen Kanälen, Rollen und grundlegender Einrichtung.','emoji':'📦'},
  {'key':'large','label':'Discord-Server · Groß','price':'25 €','description':'Umfangreichere Struktur mit zusätzlichen Bereichen, Rollen und abgestimmter Bot-Konfiguration.','emoji':'💎'}],'category':record_id(11)},
 'bot':{'title':'🤖 Discord-Bot','description':'Ein individueller Bot für deinen Server. Funktionen, Umfang und Hosting klären wir vor Beginn.','packages':[
  {'key':'small','label':'Discord-Bot · Klein','price':'ab 10 €','description':'Wenige Funktionen, kompakter Bot.','emoji':'📦'},
  {'key':'large','label':'Discord-Bot · Groß','price':'auf Anfrage','description':'Mehrere Module und individuelle Automatisierungen.','emoji':'💎'}],'category':record_id(12)},
 'website':{'title':'🌐 Website','description':'Eine individuell gestaltete Website für dein Projekt, Portfolio oder Business.','packages':[
  {'key':'small','label':'Website · Klein','price':'ab 25 €','description':'Kompakte responsive Website oder Landingpage.','emoji':'📦'},
  {'key':'large','label':'Website · Groß','price':'auf Anfrage','description':'Umfangreiche Website mit mehreren Seiten und individuellen Funktionen.','emoji':'💎'}],'category':record_id(13)}
}
PRODUCT_CATEGORIES={p['category']:key for key,p in PRODUCTS.items()}
CUSTOM_CATEGORY=record_id(15)
def order_product(category,package):
    if category in PRODUCT_CATEGORIES:return PRODUCT_CATEGORIES[category]
    if category==CUSTOM_CATEGORY and package and package.get('key')=='custom':return 'custom'
    raise ValueError('Ungültige Bestellkategorie')
EXTRA_RETIRE={38:('1576520843968913448','1576526331343282309'),52:('1576520837715066940','1576526744934944939'),32:('1576520848272003212','1576526239907324005')}
APPLICATION_OPTIONS={
 'Support':('🎧','Kunden helfen und Tickets bearbeiten'),
 'Moderation':('🛡️','Community schützen und Regeln durchsetzen'),
 'Development':('💻','Bots, Websites und Systeme entwickeln'),
 'Design':('🎨','Grafiken und visuelle Gestaltung'),
 'Community':('💬','Community betreuen und Aktionen planen'),
 'Ja':('✅','Ja'), 'Nein':('❌','Nein')
}
def application_option(value):
    pair=APPLICATION_OPTIONS.get(str(value))
    return {'emoji':pair[0],'description':pair[1]} if pair else {}
def get_package(target):
    key,sep,package=target.partition(':')
    if not sep or key not in (*PRODUCTS,'custom'):raise ValueError('Unbekannte Leistung')
    if key=='custom':
        if package!='custom':raise ValueError('Unbekanntes Paket')
        return {'category':CUSTOM_CATEGORY},{'key':'custom','label':'Custom-Anfrage','price':'Noch nicht vereinbart'}
    product=PRODUCTS[key]
    if package=='custom':return product,{'key':'custom','label':product['title'].split(' ',1)[1]+' · Custom','price':'Noch nicht vereinbart'}
    p=next((x for x in product['packages'] if x['key']==package),None)
    if not p:raise ValueError('Unbekanntes Paket')
    return product,p
def product_view(key,overrides=None):
    """Produkt mit Dashboard-Texten (Titel, Beschreibung, Lieferzeit, Supportzeit, Bild). Preise bleiben getrennt."""
    base=PRODUCTS[key];o=(overrides or {}).get(key) or {}
    packs=[{**p,**({'description':o['packages'][p['key']]['description']} if (o.get('packages') or {}).get(p['key'],{}).get('description') else {})} for p in base['packages']]
    return {**base,'title':o.get('title') or base['title'],'description':o.get('description') or base['description'],'delivery':o.get('delivery',''),'support':o.get('support',''),'image':o.get('image') if str(o.get('image','')).startswith('https://') else None,'packages':packs}
def package_panel(key,selected=None,prices=None,overrides=None):
    prices=prices or {}
    product=product_view(key,overrides)
    if selected is not None:get_package(f'{key}:{selected}')
    extra=''.join(f'\n{label}: **{product[k]}**' for k,label in (('delivery','⏱️ Lieferzeit'),('support','🛟 Supportzeit')) if product.get(k))
    embed=discord.Embed(title=product['title'],description='**NOVALAB / SERVICE KONFIGURATOR**\n'+product['description']+extra+'\n\n① Paket wählen  ·  ② Jetzt bestellen  ·  ③ Wunsch senden',color=0x4936A8)
    if product.get('image'):embed.set_image(url=product['image'])
    options=[]
    for original in product['packages']:
        pack={**original,'price':prices.get(key+':'+original['key'],original['price'])}
        size='Klein' if pack['key']=='small' else 'Groß'
        if not fixed_price(pack['price']):pack['price']+=' · Custom'
        embed.add_field(name=f"{pack['emoji']} {size} · {pack['price']}",value=pack['description'],inline=False)
        options.append(discord.SelectOption(label=f"{size} · {pack['price']}",value=pack['key'],description=pack['description'][:100],emoji=pack['emoji'],default=pack['key']==selected))
    if selected:
        _,pack=get_package(f'{key}:{selected}')
        pack={**pack,'price':prices.get(key+':'+selected,pack['price'])}
        embed.add_field(name='✅ Deine Auswahl',value=f"**{pack['label']}** · {pack['price']}"+(' · Custom-Anfrage' if not fixed_price(pack['price']) else ''),inline=False)
    embed.set_footer(text='Feste Paketpreise ohne Angebot · Individuelle Preise nur als Custom-Anfrage')
    view=discord.ui.View(timeout=None)
    view.add_item(discord.ui.Select(custom_id=f'nova:shop_pick:{key}',placeholder='📦 Klein oder Groß auswählen',options=options,row=0))
    view.add_item(discord.ui.Button(label='Jetzt bestellen',emoji='🛒',style=discord.ButtonStyle.success,custom_id=f'nova:shop_order:{key}:{selected or "none"}',disabled=selected is None,row=1))
    view.add_item(discord.ui.Button(label='Custom-Anfrage',emoji='✨',style=discord.ButtonStyle.secondary,custom_id=f'nova:shop_order:{key}:custom',row=1))
    return embed,view
class StudioShop:
    async def shop_detail(self,i,key):
        if self.guild_id!=GUILD or i.guild_id!=GUILD or key not in (*PRODUCTS,'custom'):raise ValueError('Unbekannte Leistung')
        panel=await self.record(record_id(34),'panels')
        if i.channel_id!=SHOP_CHANNEL or not i.message or (str(i.message.id)!=str(panel['data'].get('message_id')) and not (i.message.flags.ephemeral and i.message.author.id==self.user.id)):raise ValueError('Bitte das Preis- & Leistungs-Panel nutzen')
        cfg=await self.store_settings() if hasattr(self,'store_settings') else {'prices':{},'state':'open','disabled':[]}
        if cfg['state']!='open' or key in cfg['disabled']:raise ValueError('Leistung momentan nicht verfügbar')
        if key=='custom':await self.shop_order(i,'custom:custom');return
        embed,view=package_panel(key,prices=cfg['prices'],overrides=cfg.get('products'))
        lang='de'
        await i.response.send_message(embed=localize_embed(embed,lang),view=localize_view(view,lang),ephemeral=True)
    async def shop_pick(self,i,key):
        if self.guild_id!=GUILD or i.guild_id!=GUILD or i.channel_id!=SHOP_CHANNEL or key not in PRODUCTS:raise ValueError('Bitte das Preis- & Leistungs-Panel nutzen')
        values=i.data.get('values',[])
        if len(values)!=1:raise ValueError('Bitte genau ein Paket auswählen')
        cfg=await self.store_settings() if hasattr(self,'store_settings') else {'prices':{},'state':'open','disabled':[]}
        if cfg['state']!='open' or key in cfg['disabled']:raise ValueError('Leistung momentan nicht verfügbar')
        embed,view=package_panel(key,values[0],cfg['prices'],cfg.get('products'))
        lang='de'
        await i.response.edit_message(embed=localize_embed(embed,lang),view=localize_view(view,lang))
    async def shop_order(self,i,target):
        if self.guild_id!=GUILD or i.guild_id!=GUILD or i.channel_id!=SHOP_CHANNEL:raise ValueError('Bitte das Preis- & Leistungs-Panel nutzen')
        product,package=get_package(target)
        r=await self.record(product['category'],'ticket_categories')
        if not r['data'].get('enabled',True):raise ValueError('Bestellungen sind momentan geschlossen')
        lang='de'
        modal=discord.ui.Modal(title=tr(package['label'],lang)[:45],timeout=600)
        wish=discord.ui.TextInput(label=tr('Was möchtest du haben?',lang),placeholder=tr('Beschreibe kurz deinen Wunsch …',lang),style=discord.TextStyle.paragraph,max_length=500,required=True)
        modal.add_item(wish)
        async def submit(interaction):
            await interaction.response.defer(ephemeral=True)
            try:
                if interaction.user.id!=i.user.id or interaction.guild_id!=GUILD or interaction.channel_id!=SHOP_CHANNEL:raise ValueError('Dieses Formular gehört nicht zu deiner Bestellung')
                answer=wish.value.strip()
                if not answer:raise ValueError('Bitte beschreibe kurz deinen Wunsch')
                await self.open_ticket(interaction,product['category'],[('Dein Wunsch',answer)],package=package)
            except Exception as e:
                await interaction.followup.send(str(e)[:500],ephemeral=True)
        modal.on_submit=submit
        await i.response.send_modal(modal)
    async def studio_shop_refresh(self):
        if self.guild_id!=GUILD or not self.config.get('settings',{}).get('studio_shop_v3'):return
        # The published service record is edited in place, never duplicated.
        r=await self.record(record_id(34),'panels');d=r['data']
        if d.get('channel_id')!=str(SHOP_CHANNEL) or not d.get('message_id'):raise ValueError('Shop-Panel nicht eindeutig')
        c=await self.channel(str(SHOP_CHANNEL))
        m=await c.fetch_message(int(d['message_id']))
        if m.author.id!=self.user.id:raise ValueError('Shop-Nachricht gehört einem anderen Bot')
        await self.edit_panel(m,d)
        # Remove exactly known redundant bot messages, including the previous cleanup list.
        # Keep records for audit; never delete arbitrary channel history.
        for n,(cid,mid) in {**RETIRE,**EXTRA_RETIRE}.items():
            r=await self.record(record_id(n));d=r['data']
            if d.get('retired'):continue
            if d.get('channel_id')!=cid or d.get('message_id')!=mid:raise ValueError(f'Info-Panel {n} wurde geändert; nicht gelöscht')
            c=await self.channel(cid)
            try:m=await c.fetch_message(int(mid))
            except discord.NotFound:pass
            else:
                if m.author.id!=self.user.id:raise ValueError('Keine fremden Nachrichten löschen')
                await m.delete()
            patch={**d,'retired':True,'previous_message_id':mid}
            patch.pop('message_id',None)
            if n==39:patch['closed']=True
            if n==38:patch['schedule_state']='draft'
            if not await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':patch}):raise RuntimeError('Info-Panel gleichzeitig geändert')
        r=await self.record(SETTINGS)
        if not await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{r['version']}",{'data':{**r['data'],'studio_shop_v3':False,'studio_shop_status':'ready'}}):raise RuntimeError('Einstellungen gleichzeitig geändert')
        log.info('NovaLab Shop published; redundant info panels removed')
