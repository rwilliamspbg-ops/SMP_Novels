# Walkthrough visual, accessibility, and performance review — 2026-12-15

## Scope

Fresh review of `/walkthrough/` after the 37-lesson/guide expansion:

- **Content:** 40-entry manuscript; 37 authored lesson/guide envelopes for chapters 2–38; chapter 1 remains the proposed pilot fixture; prologue/epilogue guides remain placeholders.
- **States:** desktop 1440×900 prose, line mode, and chapter 2 code studio; mobile 390×844 prose, guide, and line mode; desktop chapter 38 code studio. Seven states total.
- **Tools:** axe-core 4.10.2 with WCAG 2.0/2.1 A/AA tags plus the WCAG 2.2 target-size rule; horizontal overflow; keyboard focus; Escape-to-close; Navigation Timing, LCP/CLS/long-task observers, and resource transfer sizes. The harness starts its own dev server on `:4177` and writes a JSON report plus screenshots.

## Result

**PASS — 7/7 states, 0 axe violations, 0 serious/critical, 0 horizontal overflow, 7/7 focus checks, 0 page errors.**

The first pass found 6 serious/critical axe violations plus a focus failure in the code-studio states:

| Violation | Before | Fix |
|---|---|---|
| `aria-input-field-name` on both CodeMirror contenteditable divs | serious | `aria-label`, `role="textbox"`, and `aria-multiline` on the practice and reference content DOM via `EditorView.contentAttributes` |
| `color-contrast` on CodeMirror line-number gutters | serious (4.41:1 and 3.41:1 vs 4.5:1) | Gutter text raised from `#6f7b72`/`#5d695f` to `#b8c2b8` |
| `scrollable-region-focusable` on `.cm-scroller` | serious | Scroller gets `tabindex="0"`, `role="region"`, and an `aria-label` in both editors |
| Focus check on the code studio | FAIL | Visible `:focus` rings on `.cm-scroller` and `.cm-content` (`2px solid #7dd3fc`) |
| Primary targets under 44px | `Open code studio` 40px, editor `Close` 34px, guide `Close` 34px | 44px min-heights on `.wt-beat-actions button`, `.wt-guide-head button`, and the editor close control |

After the fixes, the same seven states return zero axe violations, zero overflow, and focus passes in every state.

## Metrics

| State | LCP | CLS | Transfer | Long tasks |
|---|---:|---:|---:|---:|
| Desktop chapter 2 prose | 264 ms | 0.19162 | 409 KB | 0 |
| Desktop chapter 2 line mode | 240 ms | 0.19162 | 409 KB | 0 |
| Desktop chapter 2 code studio | 212 ms | 0.19162 | 900 KB | 1 |
| Mobile chapter 2 prose | 108 ms | 0 | 409 KB | 0 |
| Mobile chapter 2 guide | 100 ms | 0 | 409 KB | 0 |
| Mobile chapter 2 line mode | 96 ms | 0 | 409 KB | 0 |
| Desktop chapter 38 code studio | 220 ms | 0.19162 | 895 KB | 1 |

- Base page transfer is ~409 KB. Opening the code studio adds the lazy CodeMirror/worker payload; measured editor-state transfer is ~900 KB, with ~490 KB attributed to the editor script. The build report's gzip sizes are ~166 KB eager core / ~168 KB lazy chunk; the difference is uncompressed resource transfer and worker/chunk loading.
- Long tasks appear only in the code-studio states (1 each), consistent with the lazy CodeMirror mount and initial mount work. Base and mobile states have zero long tasks.
- LCP is strong: 212–264 ms desktop and 96–112 ms mobile.

## Remaining performance finding: desktop CLS 0.19162

Desktop CLS is 0.19162 on all three desktop states; mobile CLS is 0. The layout-shift report attributes the single shift (~181 ms) to:

- `.wt-codebeat` moving from `y=204` to `y=238` with the same 64px height, as the entry/guide content above the code column updates during navigation;
- the reader `.wt-end` and its SVG leaving the layout at that moment.

The desktop `min-height: 64px` on `.wt-codebeat` and `min-width: 162px` on `.wt-progress-text` (at ≥900px) removed the old code-beat height growth (35→64px) and progress-width growth (56→162px), improving CLS from 0.19375 to 0.19162, but the vertical position shift from the entry/guide update remains. This is a client-side entry-navigation layout shift, not an initial-load font or image shift. LCP is unaffected (220–256 ms).

**Follow-up:** stabilize the entry/guide/code-beat column heights across entries, or render/reserve the guide and code-beat columns before navigation. This is tracked, not claimed fixed. The review harness exits 0 because a11y, overflow, and focus are clean; CLS is reported for the next pass.

## Artifacts

- JSON report: `artifacts/walkthrough-review/report.json` (includes layout shifts and per-state metrics).
- Screenshots:
  - `artifacts/walkthrough-review/screenshots/desktop-chapter-2.png`
  - `artifacts/walkthrough-review/screenshots/desktop-chapter-2-line.png`
  - `artifacts/walkthrough-review/screenshots/desktop-chapter-2-editor.png`
  - `artifacts/walkthrough-review/screenshots/mobile-chapter-2.png`
  - `artifacts/walkthrough-review/screenshots/mobile-chapter-2-guide.png`
  - `artifacts/walkthrough-review/screenshots/mobile-chapter-2-line.png`
  - `artifacts/walkthrough-review/screenshots/desktop-chapter-38-editor.png`

## Reproduce

```bash
cd /home/ryan/SMP_Novels
npm run review:walkthrough
```

The harness requires network access for the axe-core CDN and starts its own dev server on `:4177`. It exits nonzero on serious/critical axe violations, horizontal overflow, primary-target failures, page errors, or focus failures; CLS is reported but is not currently a gate.

## Limits of this review

- Automated axe/geometry/focus/metrics review with screenshots; a human visual sign-off is still recommended for release.
- The review covers the walkthrough states listed above, not every route in the application.
- The CLS residual is a known follow-up, not a clean bill of health for desktop layout stability.
