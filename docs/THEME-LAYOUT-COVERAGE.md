# Theme layout coverage

This candidate assigns each theme a combination of mobile primary tab order, ordered desktop section jumps, tool order and tool presentation. The catalog test checks the resulting control and tool IDs, not the palette. At desktop width no two themes return the same combination. This is not the same as a separate layout on every page.

## What changes in use

- WhatsApp puts the Inbox first in the tool list. The phone uses a full-width tool list; desktop has Operations and Tools jumps.
- Telegram opens the Guests folder first, uses a desktop folder grid, and puts Folders at the start of the phone bar. Desktop jumps are Reports, Operations and Tools.
- Discord starts with report channels. The phone puts Channels first; desktop uses a channel-list sidebar with Reports, Operations and System jumps.
- Other themes combine four task priorities: Desk (guests, reports, inbox, helpers); Guests (guests, helpers, reports, inbox); Reports (reports, helpers, guests, inbox); Monitor (inbox, reports, guests, helpers). Desktop tool presentation uses card grids, section columns, lists, compact headings alongside tools, or a rail. Desktop section jumps vary in their selection and order.

## What remains shared

- Outside the three named variants, the phone reuses four primary tab orders and the same searchable More drawer, including Favorites and Recent. The 13 available tools do not change for the same role.
- Desktop uses the same complete sidebar, its stored pin and fold state, and the main header; ordered jumps change what is easiest to reach but do not replace the sidebar. In narrow desktop widths, some compact card layouts converge.
- A theme family can share the same list/grid structure, the same entry form, and the same populated report layout. This pass does not redesign all 34 panels per theme or recreate the external apps' behavior.
- Role, property, launch, review and write controls stay the same. Do not replace those controls to make layouts appear different.

Next design pass: visually audit each family across narrow desktop, phone landscape and large display; refine the mobile drawers and populated workflows for the non-named catalog rather than adding arbitrary permutations. Use synthetic data for action reachability tests.
