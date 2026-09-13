# School Manager

<!-- impeccable:product-schema 1 -->

## Platform

web

Electron desktop application for Windows x64 and macOS Apple Silicon/Intel. Both platforms are distribution targets; installed-app acceptance is tracked separately.

## Users

Thai school administrators, academic staff, teachers, finance staff and HR working on one local computer. Student and parent roles are reserved; no self-service portal in this release.

## Product Purpose

Manage the school lifecycle locally: setup, academics, students and guardians, enrollment, teaching, attendance, grades, invoices, payments and backups. Every shipped workflow must persist through secured IPC to SQLite.

## Operating Context

One school per database, one application instance, no network database or REST server. Thai-first interface, Thai and English names, Buddhist academic-year labels, Gregorian business dates and UTC timestamps. Minimum window 1280×720.

## Capabilities and Constraints

Electron/Svelte/TypeScript/Vite/Tailwind, Drizzle/better-sqlite3, Zod, Yarn only. Session lives in main-process memory. Main enforces permissions. Reports are exports only. Deliver unsigned Windows NSIS and unsigned macOS DMG/ZIP packages. macOS distribution was explicitly added by the user; Developer ID signing/notarization, cloud sync and payment gateways remain outside the current implementation scope.

## Brand Commitments

GitHub / Primer-inspired original Svelte + Tailwind interface, without copying GitHub source. Compact neutral chrome, subtle borders, small radii, readable Thai system typography, keyboard-oriented dense tables, underline tabs and semantic status labels. Light/dark themes use centralized semantic tokens. No gradients, glass, heavy shadows or oversized SaaS cards. See DESIGN.md for the visual specification; architecture and functional requirements are unchanged.

## Evidence on Hand

Greenfield repository. No existing production data or branding assets. Development seed must be clearly synthetic and separate from production.

## Product Principles

- Local-first and usable offline.
- Preserve business history and transactional integrity.
- Least-privilege access enforced outside the UI.
- Native, keyboard-friendly controls before custom complexity.

## Accessibility & Inclusion

Thai-readable system fonts, explicit labels, visible focus, keyboard navigation, non-color status indicators, reduced motion and usable desktop resizing.
