---
name: MAJU Intelligence
colors:
  background: '#f6f7f9'
  on-background: '#0f172a'
  surface: '#ffffff'
  surface-container-low: '#f8fafc'
  surface-container: '#f1f5f9'
  on-surface: '#0f172a'
  on-surface-variant: '#475569'
  outline: '#e2e8f0'
  outline-variant: '#f1f5f9'
  primary: '#0f766e'
  on-primary: '#ffffff'
  primary-container: '#f0fdfa'
  on-primary-container: '#115e59'
  secondary: '#475569'
  on-secondary: '#ffffff'
  secondary-container: '#f1f5f9'
  on-secondary-container: '#0f172a'
  tertiary: '#92400e'
  tertiary-container: '#fffbeb'
  on-tertiary-container: '#92400e'
  error: '#be123c'
  on-error: '#ffffff'
  error-container: '#fff1f2'
  on-error-container: '#be123c'
  success: '#047857'
  success-container: '#ecfdf5'
  sidebar: '#111827'
typography:
  headline-md:
    fontFamily: Noto Sans KR
    fontSize: 20px
    fontWeight: '700'
    lineHeight: 28px
  section-title:
    fontFamily: Noto Sans KR
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 24px
  body-base:
    fontFamily: Noto Sans KR
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
  table-cell:
    fontFamily: Noto Sans KR
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 20px
  button-label:
    fontFamily: Noto Sans KR
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 20px
  label-small:
    fontFamily: Noto Sans KR
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
rounded:
  DEFAULT: 6px
  lg: 8px
  full: 9999px
spacing:
  unit: 4px
---

# Design System: MAJU Intelligence
**Source of truth:** `docs/design/DESIGN_SYSTEM.md` on `main` (대표 결정 2026-12-07, 고정 규칙). This file restates it for Stitch; if they differ, that document wins. Stitch auto-derives its own `primary` token (`#005c55`) from the seed color and cannot be pinned to `#0f766e`, so treat Stitch's `primary` as approximate and `primary_container` (`#0f766e`) as the real brand teal.

## 1. Visual Theme & Atmosphere
A calm, dense B2B operations tool for food-distribution sales and delivery teams. White cards with hairline slate borders sit on a pale grey canvas (`#f6f7f9`); there are no shadows by default, borders do the separating. One deep teal carries every primary action. Hierarchy comes from size and weight (bold page title, semibold section titles and buttons, regular body), not from decoration.

Three audiences share one language: **고객사 PC** (managers; dark sidebar, tables), **매장(점주) 화면** (store owners; large touch targets, PC and phone), and **MAJU 관리자** (operators; purple admin sidebar, status-heavy).

## 2. Color Palette & Roles
### Primary
- **Deep Teal** (`#0f766e`, tailwind `teal-700`; hover `#115e59` `teal-800`) – the only primary color: primary button, selected tab underline, links, focus ring (`teal-600` at 30%).
- **Mist Teal** (`#f0fdfa` bg, `#99f6e4` border, `#115e59` text) – selected rows and chips, "accent" buttons, in-progress badges.
- Never use blue, purple, indigo or green as a primary button color. No black buttons.
- Allowed exceptions only: purple admin sidebar and logo, the existing lead-screen color themes, Kakao yellow for Kakao login/share buttons.
### Surfaces and text (one grey family: slate)
- **Canvas** `#f6f7f9` page background; **Sidebar** `#111827` (white text).
- **White** cards and tables with `#e2e8f0` borders; table row dividers `#f1f5f9`; table header `#f8fafc`.
- Text: `#0f172a` body and titles, `#475569` secondary, `#64748b` muted (nothing lighter than this).
### Status colors (meaning is fixed)
| Meaning | Text / Background / Border |
| --- | --- |
| Done, normal, profit (emerald) | `#047857` / `#ecfdf5` / `#a7f3d0` |
| Needs attention, pending (amber) | `#92400e` / `#fffbeb` / `#fde68a` |
| Error, loss, return, delete (rose) | `#be123c` / `#fff1f2` / `#fecdd3` |
| In progress, selected (teal) | `#115e59` / `#f0fdfa` / `#99f6e4` |
| Ended, inactive (slate) | `#475569` / `#f8fafc` / `#e2e8f0` |

## 3. Typography Rules
Single family: Noto Sans KR (the app's layout font in `app/layout.tsx`). Never below 12px; phone screens use 15px body and 13px secondary at minimum.
- Page title 20px bold; section and card titles 16px semibold; body, inputs and buttons 14px (buttons semibold); table cells 13px; helper text and badges 12px medium.
- Numbers and money use tabular figures and are right-aligned in tables, with thousands separators and 원.

## 4. Component Stylings
### Buttons
Radius 6px. Labels say the action ("저장", "주문하기", "배송 완료"), never a bare "확인".
- Primary (`default`): teal fill, white text, **one per screen or dialog**, placed at the right end of a button row.
- Secondary (`outline`): white fill, slate border. Most other buttons.
- Ghost: no background, for small in-table actions and close.
- Accent: mist teal, for selection and filter-like actions.
- Danger: rose border and text, not filled (the last "삭제" in a confirm dialog may be filled red).
- Link: teal text, underline on hover, used inside text lines.
Heights: **PC 40px** default, **36px** small (tables and toolbars); **phone 44px** default, **48px** for the main bottom button. Store and driver screens are a real 44px even on PC. PC screens render with a reduced base font, so on-screen PC sizes look slightly smaller than these numbers.
### Cards & Containers
Cards and tables: radius 8px, white, 1px slate-200 border, no shadow. Only floating things (dialogs, dropdowns, bottom sheets) get a large shadow. Card padding 16px on PC, 12px on phone; 24px between sections. Empty state: one line of text plus a next-action button.
### Tables
One shared table frame: sticky header (`#f8fafc`, 12px semibold slate-600), row height 40px (36px dense), 13px text, `#f1f5f9` row dividers, hover `#f8fafc`, selected row mist teal, checkbox column first, row-number column second. On phones (≤640px) a table becomes a list of cards.
### Chips, tabs and badges
- Chip: pill shape, 44px on phone and 32px on PC; selected is teal.
- Tabs: underline style (44px phone, 40px PC) or segmented (36px PC).
- Badges use the status color table above, radius 6px, 12px text.
### Navigation
Left sidebar on PC (dark `#111827`, white text, active item teal fill); admin sidebar is purple. Phones use a bottom tab bar. The logo is the text "MAJU" (bold, white) at the top of the sidebar; admin shows "MAJU 관리자". Page titles come from the shell header, do not add another title row.
### Inputs & Forms
White, slate border, height equal to buttons (PC 40px, phone 44px), teal border and soft teal focus ring, placeholders in slate-500.
### Domain-Specific Components
- **Customer/transaction table (PC):** the shared table with status badges.
- **Today's delivery course (phone):** one task per screen, one large primary button ("배송 완료", 48px) at the bottom, store cards at least 56px tall with call and map actions.
- **Admin company/account row:** status badge (amber = pending) with right-aligned buttons, primary action ("승인") at the far right.

## 5. Layout Principles
### Grid & Structure
Sidebar plus content shell on PC; centered single card for login and public share links. Spacing only in multiples of 4px (4, 8, 12, 16, 24, 32).
### Corners & Elevation
Only three radii: 6px (buttons, inputs, badges, small chips), 8px (cards, tables, dialogs), full (avatars, dots, toggles). No shadows except floating layers.
### Responsive Behavior & Touch
Phone screens: one thing to do per screen, one big button, no horizontal overflow, every tap target at least 44px.

## 6. Design System Notes for Stitch Generation
### Language to Use
"Calm, dense B2B operations UI. White cards with hairline slate borders on a pale grey canvas, no shadows. One deep teal accent for the primary action, one primary button per screen. Bold 20px page title, 14px body, 13px table text, nothing under 12px. Amber for attention, rose for errors, emerald for done."
### Color References
Deep Teal `#0f766e`, Teal hover `#115e59`, Mist Teal `#f0fdfa`, Canvas `#f6f7f9`, Sidebar `#111827`, Ink `#0f172a`, Slate text `#475569`, Border `#e2e8f0`, Emerald `#047857`, Amber `#92400e`, Rose `#be123c`.
### Component Prompts
1. "Customer table screen: dark sidebar, 40px search field, one teal primary button '거래처 추가', shared table with sticky slate-50 header, 40px rows, status badges (emerald/amber/rose/teal/slate)."
2. "Phone 'today's delivery course': one task per screen, store cards (min 56px) with call and map buttons, a 48px teal '배송 완료' button fixed at the bottom, bottom tab bar."
3. "Admin company list: purple admin sidebar, white card with amber '승인 대기' badge, right-aligned outline buttons '상세' '반려' and one teal primary '승인', empty state with one line and a next-action button."
### Incremental Iteration
Change one area at a time (PC, store/phone, admin) while keeping these tokens fixed. Any new look must be added as a shared component first, not drawn inside a screen.
