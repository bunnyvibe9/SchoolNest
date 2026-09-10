# MONO design contract

## Intent

Operate mode: school staff complete data-heavy tasks in a brightly lit office. Light mode is the default. The user's specified monochrome desktop layout is visual authority, not a generic dashboard template.

## Tokens

- Background #ffffff; foreground #111111; muted #666666; border #d4d4d4; secondary #f5f5f5.
- Dark: background #111111; foreground #ffffff; muted #b5b5b5; border #444444; secondary #1c1c1c.
- System sans: Segoe UI, Leelawadee UI, Thonburi, Tahoma, sans-serif.
- Utility: ui-monospace, SFMono-Regular, Consolas, monospace. Only codes, document numbers, metadata and small Latin navigation accents.
- Body 14px/1.6; labels 13px; section title 24px; page title 32px. Thai headings never letter-spaced.
- Square corners, 1px borders, no shadows or gradients. Spacing 4/8/12/16/24/32/48px.

## Composition

64px topbar, 224px fixed sidebar, independently scrolling main content. School identity and academic context remain visible. Page title and count share a baseline; actions align right. Dense information is organized with whitespace and table rules rather than nested cards.

## Controls and states

Native controls beneath reusable Mono components. Black primary action, outlined secondary action. Focus uses a 2px foreground outline with offset. Error/success use explicit text, not color. Tables have sticky headers and local horizontal scrolling. Modals use native dialog focus management. Motion 150ms, reduced-motion respected.

## Window sizes

Minimum 1280×720. Verify at 1440×900 and 1920×1080; large tables scroll within content. No mobile-first redesign.

## Signature

SCHOOL/ masthead and numbered academic context sit above a quiet, ledger-like workspace. No decorative charts, illustrations or imported reference code.
