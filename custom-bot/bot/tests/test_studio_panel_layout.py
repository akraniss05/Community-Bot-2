import unittest,sys,json
from pathlib import Path
from unittest.mock import AsyncMock
from types import SimpleNamespace
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import discord
from studio_panel_layout import panel_layout, StudioPanelLayout, PANEL_KEYS
class LayoutTests(unittest.IsolatedAsyncioTestCase):
    async def test_native_rows_before_banner(self):
        d={'embeds':[{'title':'Rollen','description':'Wähle deine Rollen','color':0x4936A8,'image':{'url':'https://example.com/banner.png'},'footer':{'text':'NovaLab'}}],'buttons':[{'label':str(i),'action':'role','target':str(i),'style':1} for i in range(5)]}
        v=panel_layout(d)
        children=v.children[0].children
        self.assertEqual([len(x.children) for x in children if isinstance(x,discord.ui.ActionRow)],[2,2,1])
        self.assertIsInstance(children[4],discord.ui.MediaGallery)
        self.assertIsInstance(children[5],discord.ui.Separator)
        self.assertEqual([x.custom_id for x in v.walk_children() if isinstance(x,discord.ui.Button)],[f'nova:role:{i}' for i in range(5)])
        self.assertIsInstance(v,discord.ui.LayoutView)
    async def test_existing_presets_fit(self):
        presets=json.loads((Path(__file__).resolve().parents[2]/'setup'/'studio-presets.json').read_text())
        for r in presets:
            if r['kind']=='panels' and r['data'].get('preset_key') in PANEL_KEYS:
                panel_layout(r['data'])
    async def test_edit_clears_legacy_embeds(self):
        d={'embeds':[{'title':'Panel'}]}
        v=panel_layout(d)
        message=SimpleNamespace(attachments=[],flags=SimpleNamespace(components_v2=False),edit=AsyncMock())
        obj=SimpleNamespace(message=lambda d,member:dict(view=v))
        await StudioPanelLayout.edit_panel(obj,message,d)
        message.edit.assert_awaited_once_with(view=v,content=None,embeds=[])

    async def test_edit_native_does_not_clear_legacy_fields(self):
        v=panel_layout({'embeds':[{'title':'Panel'}]})
        message=SimpleNamespace(attachments=[],flags=SimpleNamespace(components_v2=True),edit=AsyncMock())
        obj=SimpleNamespace(message=lambda d,member:dict(view=v))
        await StudioPanelLayout.edit_panel(obj,message,{'embeds':[{'title':'Panel'}]})
        message.edit.assert_awaited_once_with(view=v)
