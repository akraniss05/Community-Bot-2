"""German-only compatibility helpers for existing message formatting.
No locale state, translation tables, preference records or remote calls.
"""
def tr(text,lang=None):return text
def ticket_lang(ticket):return 'de'
def localize_view(view,lang=None):return view
def localize_embed(embed,lang=None,fields=True):return embed
