# Finance design system

Use the [IMPULSE suite design guide](https://github.com/amsoccerman05/4418-team-hub/blob/main/docs/IMPULSE-DESIGN-SYSTEM.md) for every Finance UI change. The shared reference draws on [Microsoft Fluent 2 layout](https://fluent2.microsoft.design/layout) and [Atlassian spacing](https://atlassian.design/foundations/spacing/); retain 4418 branding rather than importing external components.

- Keep `src/design-system.css` consistent with the suite. Use existing semantic palette tokens, DM Sans for interface text, Manrope for headings, and existing radii. See [SUITE-COLORS.md](SUITE-COLORS.md).
- Use the shared 4px grid: `--space-1` through `--space-6` are 4, 8, 12, 16, 24 and 32px. Use `--panel-padding` (20px desktop, 16px narrow phones) rather than arbitrary card spacing.
- In PO workflows, keep one prominent primary action per action group. Secondary actions may open details or supporting sheets; destructive controls should remain separate and labeled.
- Primary, secondary and touch-critical controls should have at least 44px hit areas; keep keyboard focus visible, accessible labels, text status indicators, and semantic foreground/background colors. Do not rely on color alone.
- At narrow widths, let forms, filter groups and approval sections become one column. Let long vendor names, status labels, and reference numbers wrap. Preserve received-order table headers for assistive technology when rows switch to cards.
- Rendering changes must not alter role checks, lifecycle transitions, approval requirements, Google Sheet URLs, or financial data.

Before shipping UI updates, exercise empty/list/review/editor states with synthetic fixtures at narrow phone, tablet and desktop widths. Check keyboard focus, accessible controls, no horizontal overflow, and unchanged mutation behavior. Run `npm run build` and `npm test` (with the Playwright Chromium dependency installed).
