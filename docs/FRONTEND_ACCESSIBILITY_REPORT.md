# CRYPTIX — Frontend Accessibility Report (WCAG 2.2 AA Target)

- **Contrast**: Primary Ivory (`#F4F1E8`) on Obsidian/Carbon (`#080808`/`#111111`) exceeds 16:1; Dark Text (`#080808`) on Imperial Gold (`#E5B94E`) exceeds 9.5:1; Secondary Silver (`#A5A5A5`) on Carbon (`#111111`) exceeds 7.4:1.
- **Keyboard & Focus**: Global `:focus-visible` Imperial Gold outline (`2px solid #E5B94E`, `outline-offset: 2px`) and accessible button focus rings (`ring-[#E5B94E]/60`).
- **Semantics & Status**: Explicit `<label htmlFor>` bindings on all login/findings inputs, `aria-expanded` on the Investigation Notebook drawer, `role="alert"` / `role="status"` on error and submission feedback, and icon + text indicators alongside color.
- **Reduced Motion**: `@media (prefers-reduced-motion: reduce)` disables animations and transitions in `apps/web/src/styles/index.css`.
