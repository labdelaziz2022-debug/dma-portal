# Shared table layouts

Every portal table uses the shared grid. Headers use readable sentence case, wrap inside their column and retain sorting, sticky headings and direct resize handles.

Open **Columns** to search the column list. Drag a column's grip, choose a numbered position, enter its width (100–600 px), or use **Fit** / **Fit all columns**. Headers also support drag ordering on desktop. Resize handles support pointer dragging, double-click to fit, Home/End, and arrow keys (Shift adjusts 50 px). Column visibility, order and widths retain the existing browser preference storage and saved-view support. The column dialog works inside table fullscreen and on narrow screens.

**Compact** uses tighter spacing, two-line previews and expandable long text. **Expanded** uses larger spacing and wrapping values. Each table remembers its mode; the workspace density toggle also updates mounted tables. Variable-height virtual tables have a stable scroll viewport and measured rows.

Monitoring's card layout remains independent of individual table density. Compact database cards show their configured preview columns and at most six rows. The Rejected Orders API card shows eight rows and six operational columns (broker, security, side, reason, quantity and time). Expanded cards restore their full columns; the API preview starts with 25 rows. Full rejection details remain available in either mode.
