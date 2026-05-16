# Mobile Sidebar and Dashboard UX Fix

## Sidebar fixes
- Added a fixed, touch-friendly mobile hamburger button for dashboard and admin.
- Animated the hamburger into a close icon while the sidebar is open.
- Reduced mobile sidebar width to `min(78vw, 320px)`.
- Kept closed sidebars fully offscreen with transform-only motion.
- Lowered overlay opacity below 0.45 and removed heavy overlay blur for better visibility and Android Chrome performance.
- Added overlay click close, ESC close, and background scroll locking while open.
- Softened drawer borders and shadows with smoother spring-style transitions.

## Topbar redesign
- Added compact sticky mobile topbars for dashboard and admin.
- Kept the mobile brand/logo, menu button, refresh, and upload shortcut visible.
- Moved secondary dashboard/admin actions into mobile dropdown menus.
- Raised the mobile menu above all drawer and overlay layers so it remains usable.

## Mobile hierarchy improvements
- Moved the upload section back near the top on small screens.
- Kept stats before the toolbar and file grid.
- Tightened file grid spacing, card sizing, and stacking on phones.
- Collapsed the upload queue on mobile behind a queue toggle.

## Floating actions
- Added mobile floating upload action.
- Added mobile floating refresh action.
- Added admin floating upload shortcut back to the user dashboard.

## Performance optimizations
- Drawer motion uses `transform` with `will-change`.
- Removed repaint-heavy overlay blur in the mobile drawer layer.
- Reduced shadows and avoided layout-affecting drawer animations.
- Preserved horizontal overflow clipping to prevent double scrolling and sideways page movement.
