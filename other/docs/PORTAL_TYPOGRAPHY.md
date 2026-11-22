# Portal typography and controls

The portal uses bundled Open Sans Latin 400/500/600/700 font files from the locked `@fontsource/open-sans` package. No external font provider is required. The shared reading scale lives in `frontend/client/src/PortalReadability.css`, with workspace controls in `frontend/client/src/WorkspaceModern.css`.

- Body and table values: 16px, medium; headings: 28px bold, sections: 20px bold.
- Table headers: 15px bold; form labels: 15px semibold.
- Labelled SVG icons accompany shared refresh/export actions and Force Cancel actions.
- Primary action buttons: 16px semibold, minimum 44px height; filter inputs: minimum 46px height.
- Major analysis values: 30px bold, with tabular numbers.
- Focus rings, selected filters, hover and disabled states remain distinct. Destructive actions retain red styling.
- Controls wrap within toolbars. Wide tables retain their scroll containers; compact cards retain four desktop columns and their equal-size layout.
- Monospace remains available for FIX messages and technical identifiers.

Typography and icon changes affect presentation only. The Force Cancel filter behavior is documented separately in [Force-cancel preparation](FORCE_CANCEL_PREPARATION.md). Permissions and confirmation rules remain unchanged.
