# Project memory

## Product intent & audience

- Chat workspace application with role-based messaging (officers, citizens, admins)
- Departments are first-class entities with short codes (e.g., "RE" for Records) and accent colors
- Civic/government-adjacent context: department officers, citizens, account recovery, role transfer, SMTP/webpush config
- National ID verification flow: account verification via ID number; optional ID photo at citizen signup can auto-verify at registration

## Brand personality & voice

- Discord-inspired UX patterns (right-click context menus, role badges, lightbox)
- Practical, task-focused communication; ships incremental feature clusters

## Visual design & UX direction

- Discord-style context menus for messages (includes "Download media")
- Photo lightbox: image on dark background, single close button with blurred backdrop, no header bar
- Role badges: department officers show two-letter short code filled with department accent color (not generic "Officer" tag)
- Custom voice-note player: play/pause, seekable progress bar, elapsed/total time (no native audio controls)
- Per-conversation draft persistence across reloads via `usePersistedInput` hook (sessionStorage, debounced writes)
- JSX template-literal classNames must keep closing backtick on same line as content to avoid parser errors

## Decisions, constraints & rationale

- Framework: vite-react
- Build verification required after edits (npm install if deps missing, then build); typecheck too when server code touched
- Batch related edits when possible; verify hook return shapes before relying on methods
- `setDraft('')` triggers debounced storage write of empty string — acceptable for clearing
- Face capture/face matching removed from ID verification; verification is ID-number-only (compare against uploaded card photo). Mismatch or unreadable photo rejected with clear message
- Citizen signup has optional ID photo upload under the ID field: reads number to auto-fill, verifies match at signup → account created pre-verified with ID photo stored encrypted on the account
- ID photos and sensitive data stored encrypted/secured; never hardcode credentials or recovery values in code or memory
- Dev server can't start in sandbox (native-library restriction); verify via build + typecheck instead, flag manual testing to user
- Remaining planned work (not yet done): admin setup field ordering, unique field validation, department-to-user attachment, account recovery for all account types, delete account with role transfer, citizen right-click to leave departments, admin SMTP/webpush config, dark mode, masking personal details, removal of registration number field

## Open questions & assumptions

- Remaining items to be tackled as separate focused passes; user has not yet selected next priority
- Manual test still pending: registration ID upload flow and verification page (sandbox limited to build/typecheck)
- Assume sessionStorage (not localStorage) is intended for drafts based on hook behavior
- Dark mode implementation approach unspecified