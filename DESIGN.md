# DESIGN.md: Article Editor
 
## 1. Purpose
 
A website where people write, edit and publish articles. It should feel calm, clear and quick on a low-end phone as well as a large desktop.
 
**Primary users:** writers, who need focus, and editors, who need to review and comment.
 
**Principles, in priority order**
1. **The text comes first.** Controls stay quiet until needed.
2. **Nothing gets lost.** Saving is automatic and its state is visible.
3. **Speed beats spectacle.** If an effect costs responsiveness, remove it.
4. **Plain language.** A beginner should understand every label.
 
## 2. Visual direction: the editing desk
 
A clean sheet of paper, dark ink, and the editor's blue pencil. Blue marks actions and edits. Yellow is reserved for highlights and comments.
 
### Color tokens
 
| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#EEF1F4` | `#171B21` | App background |
| `--surface` | `#FFFFFF` | `#1F242C` | Writing sheet, panels |
| `--text` | `#1C2430` | `#E6E9EE` | Body text |
| `--muted` | `#566273` | `#A3ADBB` | Secondary text |
| `--accent` | `#2457C5` | `#8AB0FF` | Buttons, links, focus |
| `--on-accent` | `#FFFFFF` | `#101828` | Text on accent |
| `--mark` | `#FFE58A` | `#5C4B12` | Comments, search matches |
| `--danger` | `#B42318` | `#FF9C92` | Errors, deletion |
| `--success` | `#1E7A4F` | `#72D3A4` | Saved, published |
| `--border` | `#D5DBE3` | `#353D49` | Dividers |
 
Never rely on color alone. Pair it with an icon or text. Text contrast must meet WCAG 2.2 AA (4.5:1 for normal text).
 
### Typography
 
| Role | Font | Fallback |
|---|---|---|
| Article text and headings | Source Serif 4 | Georgia, serif |
| Interface | Atkinson Hyperlegible Next | system-ui, sans-serif |
| Code blocks | System monospace | monospace |
 
- Scale: 14, 16, 18, 22, 28, 36 px, defined in `rem`.
- Article body: 18px, line height 1.65, maximum width `68ch`.
- Interface text: 16px for inputs, never below 14px anywhere.
- Self-host WOFF2 subsets with `font-display: swap`. Load no more than four font files up front.
 
### Spacing and shape
 
- Spacing scale: 4, 8, 12, 16, 24, 32, 48 px.
- Radius: 6px for controls, 12px for dialogs, 2px for the writing sheet.
- Shadows only on floating elements (menus, dialogs, toolbars).
- One icon set (e.g. Lucide), imported icon by icon.
 
## 3. Layout
 
```
Desktop (≥1024px)
┌──────────────────────────────────────────────────┐
│ ← Drafts    Title          Saved ✓    [Publish]  │
├──────────┬───────────────────────┬───────────────┤
│ Outline  │     Writing sheet     │ Comments /    │
│ 220px    │     max 68ch          │ Settings 300px│
└──────────┴───────────────────────┴───────────────┘
 
Mobile (<640px)
┌──────────────────────┐
│ ←   Saved ✓  Publish │
│ Writing sheet        │
├──────────────────────┤
│ B  I  H  Link  +     │  stays above the keyboard
└──────────────────────┘
```
 
- **640–1023px:** one column. Outline and comments open as drawers.
- Both side panels can be hidden. Focus mode hides everything but the text and save state.
- Text is left-aligned, never justified.
 
## 4. Pages
 
| Page | Main job | Key elements |
|---|---|---|
| Home / Drafts | Resume writing | "New article" button, search, status filter |
| Editor | Write and revise | Sheet, toolbar, outline, comments |
| Preview | Check before publishing | Reader view, phone/desktop toggle |
| Published article | Read | Title, author, date, reading time, content |
| Settings | Set preferences | Theme, text size, motion |
 
## 5. Editor behavior
 
- **Toolbar:** a small floating toolbar on text selection, plus a `/` menu for inserting blocks. On touch screens, use the fixed bottom bar.
- **Blocks:** paragraph, H2, H3, list, quote, image, code, divider, table.
- **Autosave:** save locally (IndexedDB) within 1 second of a pause, then sync to the server. Show `Saving…`, `Saved`, or `Offline. Saved on this device`.
- **Recovery:** undo/redo and version history. Restoring a version creates a new one.
- **Conflicts:** if two people changed the same draft, never overwrite silently. Show both and let the user choose, unless real-time collaboration is implemented.
- **Paste:** clean formatting from Word and Google Docs, and sanitize all HTML.
- **Images:** require alt text or an explicit "decorative" choice before publishing.
- **Shortcuts:** `Ctrl/⌘ + B`, `I`, `K` (link), `S` (save now), `Z`. List them in a help dialog.
 
### States and messages
 
| Situation | Message |
|---|---|
| No drafts | "No drafts yet. Start your first article." |
| Upload failed | "Image didn't upload. Check your connection and try again." |
| Publish success | "Published" with a "View article" link |
| Delete | "Moved to trash" with "Undo" |
 
## 6. Motion
 
Motion is moderate and only explains a change.
 
| Token | Duration | Use |
|---|---|---|
| `--motion-fast` | 120ms | Hover, press |
| `--motion-base` | 200ms | Menus, toolbar, toast |
| `--motion-slow` | 280ms | Drawers, dialogs |
 
Easing: `cubic-bezier(0.2, 0, 0, 1)`.
 
**Do**
- Animate `transform` and `opacity` only.
- Fade and scale menus from their trigger.
- Slide drawers from their own edge.
- Give the publish button one short confirmation animation.
 
**Don't**
- Animate anything while the user types, including the cursor and text.
- Use parallax, scroll-jacking, looping backgrounds or large blurs.
- Animate `width`, `height`, `top` or `left`.
- Delay an action until an animation finishes.
 
```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```
 
Prefer CSS transitions over an animation library.
 
## 7. Performance budget
 
Measure on a mid-range Android phone over slow 4G, at the 75th percentile once live.
 
| Metric | Target |
|---|---|
| Largest Contentful Paint | ≤ 2.5s |
| Interaction to Next Paint | ≤ 200ms |
| Cumulative Layout Shift | ≤ 0.1 |
| Initial JS, reading pages (gzip) | ≤ 80 KB |
| Initial JS, editor (gzip) | ≤ 250 KB |
 
- Render published articles as static or server-side HTML.
- Load the editor only on editor routes, and lazy-load tables, code highlighting and history.
- Serve responsive AVIF/WebP images with set dimensions. Lazy-load those below the fold.
- Test typing in a 10,000-word article. Debounce word count, outline and saving.
- Fail the build in CI when a bundle budget is exceeded.
 
## 8. Accessibility
 
- Every action works by keyboard, with a visible 2px accent focus ring.
- Touch targets are at least 44 × 44px.
- Use semantic HTML, labeled icon buttons, and `aria-live="polite"` for save status (announce changes only).
- Trap focus in dialogs and return it on close.
- Support 200% zoom and 320px width without horizontal page scrolling.
 
## 9. Suggested stack
 
These are defaults and can be swapped.
 
- **Framework:** Astro or Next.js
- **Editor:** Tiptap (built on ProseMirror) or Lexical
- **Styling:** CSS variables with plain CSS or Tailwind
 
## 10. Release checklist
 
- [ ] Works on a low-end phone, tablet and desktop
- [ ] Light and dark themes pass contrast checks
- [ ] Keyboard-only and screen reader test completed
- [ ] Reduced motion verified
- [ ] Offline typing and reload lose no text
- [ ] Performance budgets met
 