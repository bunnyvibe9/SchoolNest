# Primer-inspired desktop design contract

## Scope and intent

Replace the former MONO visual direction only. Architecture, Electron security, SQLite, Drizzle, IPC, database design, permissions, business rules and all ten functional milestones remain unchanged. This is an original Svelte + Tailwind implementation inspired by https://primer.style/ and GitHub repository, Issues, PR, Settings and Actions interfaces; do not copy GitHub application source.

School staff operate dense local records using a keyboard and mouse. The interface must feel like a GitHub-style desktop management application: compact, neutral, information-first, clean hierarchy and subtle borders. No glass, gradients, oversized cards, heavy shadows, decorative animation, colorful SaaS dashboard, Material or Bootstrap styling.

## Semantic tokens

All colors live in `src/renderer/styles.css`, never scattered through components. Light is the default; users can choose light, dark or system appearance locally without changing business settings or the database.

| Token           | Light     | Dark    |
| --------------- | --------- | ------- |
| bg-default      | #ffffff   | #0d1117 |
| bg-subtle       | #f6f8fa   | #161b22 |
| bg-muted        | #afb8c133 | #21262d |
| border-default  | #d0d7de   | #30363d |
| border-muted    | #d8dee4   | #21262d |
| fg-default      | #1f2328   | #e6edf3 |
| fg-muted        | #656d76   | #8b949e |
| fg-subtle       | #6e7781   | #8b949e |
| accent-fg       | #0969da   | #58a6ff |
| accent-emphasis | #0969da   | #1f6feb |
| success-fg      | #1a7f37   | #3fb950 |
| danger-fg       | #cf222e   | #f85149 |
| attention-fg    | #9a6700   | #d29922 |

Small 4px/6px radii; round avatars and compact labels are deliberate exceptions. Body 14px, line height 1.5–1.6 for Thai, page headings 24px, section headings 16–20px. Font stack: -apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans Thai, Helvetica, Arial, sans-serif. Monospace only for codes, document numbers, IDs and technical metadata. Controls 32px minimum; spacing 4/8/12/16/24px. Semantic blue focus rings and textual error/status indicators; colors never carry meaning alone.

## Application shell

56px neutral topbar with school identity, academic context, command search, appearance and account actions. Quiet 224px sidebar: small outlined functional icons, labels, subtle hover, stronger active text and a slim selection marker. Independently scrolling workspace, compact page title/count/actions and contextual description. No experimental SCHOOL/ masthead or decorative uppercase section kickers.

Desktop only: minimum 1280×720; verify 1440×900 and 1920×1080. Preserve resizing and local table overflow; no mobile-first redesign.

## Shared components

Generic names in `src/renderer/components/ui`, no Mono prefix: Button (default/primary/danger/invisible), IconButton, DangerButton, LinkButton, TextInput, Textarea, Select, Checkbox, Radio, Switch, DateInput, SearchInput, FormControl, Label, Badge, Box, BorderBox, DataTable, DataList, Tabs, Breadcrumbs, Dialog, Drawer, ActionMenu, ActionList, Pagination, SideNav, TopBar, Avatar, Flash, Toast, Tooltip, EmptyState, Skeleton and CommandPalette. Use small original outlined icons with Octicons-like functional language; no emoji icons.

Primary actions use green; secondary controls neutral; dangerous actions red with explicit confirmation. Inputs have subtle borders and compact padding. Tabs use underline and stronger text, not pills. Tables use a bordered container, separators, hover and sticky headers where useful, not row cards. Labels are compact semantic neutral/success/danger/attention/accent statuses with text. Secondary row actions belong in an accessible ellipsis menu; never invent unsupported actions. Dialogs retain native focus management, compact title/content/footer and clear cancel/confirm actions. Preserve unsaved-change guards and keyboard navigation.

## Module-specific direction (requirements unchanged)

- Students: repository-style breadcrumb/code, name, class/status and underline tabs for Overview, Guardians, Enrollment, Attendance, Grades and Billing. Group fields into sections, not individual cards.
- Attendance: issue-list/review workflow; classroom/course/date filters, mark-all-present and save actions, compact student/status rows optimized for rapid entry.
- Score entry: compact editable data grid; keyboard navigation and fast entry take precedence over decorative styling.
- Billing: issue-style Open/Paid/Overdue filters and compact invoice/student/amount/status tables. Preserve existing invoice/payment cancellation rules.
- Dashboard: restrained information blocks, counts, today's classes and recent activity separated by rules. No oversized floating metrics or invented data.
- Other modules: same shell, forms, tables, tabs, dialogs and status language. Unimplemented modules remain unimplemented; visual examples are not new functionality.

## Verification

Test real setup, login, administrative editing and assigned-teacher workflows after the refactor. Inspect both themes and all three desktop sizes, labels/focus, keyboard menus, dialogs, overflow and persisted appearance. Backend source and migration files must remain unchanged by this design work.
