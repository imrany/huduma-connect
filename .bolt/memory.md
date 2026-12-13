# Project memory

## Product intent & audience

- Chat workspace application with role-based messaging (officers, citizens, admins)
- Departments are first-class entities with short codes (e.g., "RE" for Records) and accent colors
- Civic/government-adjacent context: department officers, citizens, account recovery, role transfer, SMTP/webpush config
- Admin attention system: on sign-in, a briefing popup summarizes what happened since last review (departments awaiting approval, new members, pending ID/phone/export reviews, locked accounts, security events) with jump links; dismissal stores the review point so it only reappears with fresh updates

## Brand personality & voice

- Discord-inspired UX patterns (right-click context menus, role badges, lightbox)
- Practical, task-focused communication; ships incremental feature clusters
- Strong preference for minimal, non-redundant UI; user repeatedly requests removal of unnecessary buttons, links, and duplicate indicators

## Visual design & UX direction

- Discord-style context menus for messages (includes "Download media")
- Photo lightbox: image on dark background, single close button with blurred backdrop, no header bar
- Role badges: department officers show two-letter short code filled with department accent color (not generic "Officer" tag)
- Custom voice-note player: play/pause, seekable progress bar, elapsed/total time (no native audio controls)
- Per-conversation draft persistence across reloads via `usePersistedInput` hook (sessionStorage, debounced writes)
- Attention indicators deliberately minimal: no red badge in the bottom-left account section; admin alerts appear only in the workspace header and admin console button
- Workspace right-click menu no longer contains a room-specific/chatroom section (room header and room actions removed as redundant)
- Admin console single entry point rule: shield button in workspace top bar; account menu is entry point on other pages
- JSX template-literal classNames must keep closing backtick on same line as content to avoid parser errors

## Decisions, constraints & rationale

- Framework: vite-react
- Build verification required after edits (npm install if deps missing, then build); no typecheck command is configured, so build is the verification check
- Batch related edits when possible; verify hook return shapes before relying on methods
- `setDraft('')` triggers debounced storage write of empty string — acceptable for clearing
- Remaining planned work (not yet done): admin setup field ordering, unique field validation, department-to-user attachment, account recovery for all account types, delete account with role transfer, citizen right-click to leave departments, admin SMTP/webpush config, dark mode, masking personal details, removal of registration number field

## Open questions & assumptions

- Remaining items to be tackled as separate focused passes; user has not yet selected next priority
- Assume sessionStorage (not localStorage) is intended for drafts based on hook behavior
- Dark mode implementation approach unspecified