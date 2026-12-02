# NovaLab ticket workflow v4
Deploy the latest main and restart the existing bot. The worker provisions exact-name roles (no global administrator permissions granted), updates the existing support and shop panel messages in place and configures category-specific pings. Bot needs Manage Roles, Manage Channels and the role hierarchy above the team. Assign the new roles to staff manually; no staff membership is guessed. Existing ticket channel manual permissions are retained; new category ACLs use assigned team + Administration. Existing open/claimed/closed ticket buttons are refreshed when the original bot message is found in the first 15 messages. New tickets always have claim, release, transfer, close and delete buttons.
Only shop tickets created after deployment have verified price_panel metadata; historical unmarked tickets do not receive reviews. Customers can review once after close, with anonymous publication opt-in. Deletion requires closure and stored transcript, explicit confirmation, and a 24h review opportunity for unreviewed orders. Handoff requests expire after 24h; only the selected eligible recipient can accept/decline and the current assignee remains responsible until acceptance. Dashboard direct assignment is limited to open tickets.
Check settings studio_ticket_v4=ready after restart, then test each role/category and the full order lifecycle on Discord. Existing prices unchanged.

Dashboard claims are attributed to the actual Discord member; claimed tickets cannot be assigned or moved to another category until released or transferred via Discord confirmation. Unreviewed shop tickets also cannot be archived during the 24-hour review window.

## V5
Explicit Admin-only Kauf abgeschlossen action with confirmation, persisted completion and in-ticket customer ping/review. Closing alone never requests a review. Unmarked legacy orders cannot be silently promoted. Bot packages Klein (ab 10 €) and Groß (auf Anfrage); existing Discord and website prices unchanged. V5 startup log identifies deployed version. Status cards update on claim/release/close/reopen and handoff. Single bot instance required. Restart the host on the latest commit and check the log and studio_ticket_v5=ready. Full live Discord test still required.

## V6
No text modal for shop services: package click directly opens a private ticket. Customers describe wishes in chat. Deleted channels are automatically archived and hidden from active ticket list, including offline deletions. Transcripts remain intact. Explicit reset requests apply only to recorded channels, not new tickets. V6 startup log and studio_ticket_v6=ready identify deployment.

## V7
All three products use the same private dropdown panel: choose Klein/Groß, enable Jetzt bestellen, submit one required wish (max 500 chars), then create ticket with package, price and wish. Website large remains quote-only. Previous deletion reconciliation, confirmed handoffs and completed-order-only review remain unchanged. V7 startup log and studio_ticket_v7=ready identify deployment.

## V8
Custom-Anfrage in main shop and each service; one short wish form, no customer price input. Admin-only `/ticket-preis` inside a live order ticket opens private price/discount modal, then private preview and explicit publish. Customer sees final price only and may accept/decline; stale offers cannot be accepted. Custom orders and orders with negotiated offers require accepted offer before completion. No payment processing. V8 restart required.

## V8.1 deployment diagnostics
The heartbeat now reports ticket_version=V8.1 and ticket_setup. The existing shop and support panels synchronize independently of team-role setup, without duplicating messages. A heartbeat lacking ticket_version means the running process has not loaded this build. Stop old instances, synchronize the full repository (not just root main.py), then start main.py. Verify the heartbeat and studio_shop_panel_v81=ready.
