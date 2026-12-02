import aiohttp

def api_headers(key):
    key=key.strip()
    if key.startswith('sb_secret_'):
        return {'apikey':key}
    if key.startswith('eyJ') and key.count('.')==2:
        return {'apikey':key,'Authorization':f'Bearer {key}'}
    raise ValueError('SUPABASE_SERVICE_ROLE_KEY muss ein sb_secret_ Key oder ein Legacy service_role JWT sein. Kein Publishable Key.')

class Database:
    def __init__(self,url,key):
        self.url=url.rstrip('/');self.key=key;self.session=None
    async def start(self):
        self.session=aiohttp.ClientSession(headers=api_headers(self.key),timeout=aiohttp.ClientTimeout(total=25))
    async def request(self,method,path,data=None,headers=None):
        async with self.session.request(method,f'{self.url}{path}',json=data,headers=headers) as r:
            if r.status==401:
                raise RuntimeError('Datenbankfehler HTTP 401: SUPABASE_SERVICE_ROLE_KEY und SUPABASE_URL pruefen (gleiches Projekt, aktiver Secret Key).')
            if r.status>=400: raise RuntimeError(f'Datenbankfehler HTTP {r.status}')
            if r.status==204: return None
            return await r.json()
    async def get(self,table,query=''):
        return await self.request('GET',f'/rest/v1/{table}?{query}')
    async def insert(self,table,data,upsert=False):
        return await self.request('POST',f'/rest/v1/{table}',data,{'Prefer':'return=representation'+(',resolution=merge-duplicates' if upsert else '')})
    async def patch(self,table,query,data):
        return await self.request('PATCH',f'/rest/v1/{table}?{query}',data,{'Prefer':'return=representation'})
    async def rpc(self,name,data=None):
        return await self.request('POST',f'/rest/v1/rpc/{name}',data or {})
