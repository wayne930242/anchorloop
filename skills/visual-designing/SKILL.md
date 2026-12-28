---
name: visual-designing
description: Use when a person must see and approve how something looks before it is built, such as comparing visual directions for a UI (比稿), mocking up a native app or web screen, flow, or animation, or laying out a purely visual piece such as an icon, poster, slide, or illustration.
---

# Visual Designing

Run the loop in [../anchorloop/SKILL.md](../anchorloop/SKILL.md). Before drawing, set the person's verdict on rendered frames as its todo's `visual` verdict: `pass` once every frame is accepted, `fail` with the comments otherwise, and `unknown` until they answer. The build waits for `pass`; hand `coding` the path to the accepted frames.

Draw every frame as a hand-written SVG file so revisions edit the build reference in place. Motion is animated SVG too ([motion](playbooks/motion.md)); only gesture feel or performance on a real device needs the `coding` prototype playbook.

## Frames

- One file per frame, `NN-<screen>-<state>.svg`, in `/tmp/design-<task>/` unless the project keeps designs elsewhere, so no frame lands in a commit by accident. A flow is a sequence of frames, one per state.
- Size the `viewBox` to the real canvas, from [canvases](references/canvases.md), and draw at that scale, so a frame reads true on a phone as well as a desktop.
- Self-contained: no `<script>`, external `href`, web fonts, or `<foreignObject>`; they break silently in the review sandbox. CSS and SMIL animation play.
- Text uses a system font stack that covers the content's script, such as `-apple-system, "PingFang TC", "Noto Sans TC", "Segoe UI", sans-serif`. SVG does not wrap text: break lines yourself with `<tspan x dy>`, and size every box for its longest real string.
- Use real content (names, numbers, dates, the product's language), because placeholder text hides the line breaks and widths that decide the layout. Content a frame generates (sample data, jitter) comes from a fixed seed, so a revision diff shows only the intended change.
- Define each repeated part once in `<defs>` and place it with `<use>`; set colors and type sizes as a few CSS classes in one `<style>` block, so a direction change is a few edits.

## Self-check

Measure each frame, then look at it. `node <skill dir>/scripts/measure.mjs 01-home.svg 02-detail.svg` loads each frame in a headless browser through `agent-browser`, runs `scripts/measure.js` in the page, and prints, per frame, the defects as numbers; it exits 1 when it finds any. Fix every defect and measure again until it prints `defects 0`.

The frame marks what the measurement needs, as attributes with values (the SVG is XML):

- `data-in="<id>"` on a `<text>`: the id of the shape that holds it. The text box must stay inside that shape; a text without it is checked only against the canvas and against other texts. An id inside a `<defs>` part resolves within each `<use>` instance, through nested `<use>` parts. A `<use>` passes its `id` and `data-*` marks to its placed instance, and a `<use>` of a `<symbol>` measures the symbol's children scaled by its `viewBox` to the `<use>`'s size.
- `data-target="44"` on each tappable shape or group: the minimum side in viewBox units (44 for touch on iOS, 48 on Android, 24 on desktop web); the box must be at least that on both sides.
- `data-states` and `data-state` mark an element state sheet ([refine](playbooks/refine.md)); `data-overlay=""` marks a part drawn outside the layout box, such as a focus ring.

The measurement covers text that exceeds its container or the canvas, text boxes that overlap, targets under the minimum, and state boxes that differ. Then render each frame to PNG at the review width, for example `rsvg-convert -w 780 01-home.svg -o 01-home.png` (or `resvg`, or a headless browser), and look at every PNG for what numbers do not show: misalignment against the grid, balance, and contrast under 4.5:1 for body text.

## Taste log

Where the request, the project's design rules and the accepted frames are silent and the person might choose otherwise (density, emphasis, tone, motion, what an empty screen says), add one line to `choices.md` beside the frames, or in `scratch/` for a build, as you decide: the choice, why, and the alternatives you weighed. Write `none weighed` when that is true, because options recalled afterwards are invented. Hand over at most seven, the ones likeliest to be overturned first. When the person overturns one, offer it once as a project design rule.

## Hand over

Write `/tmp/design-<task>/review.md` as [UAT step 4](../human-feedback/playbooks/uat.md#uat) describes. Set `label` to the direction and state, `body` to the frame's intent, and `image` to the SVG path relative to that page. List the taste log above the block. Set `pick: true` for a choice between directions. Without `show_doc`, attach the PNG renders if the host takes attachments and list each frame with its intent.

A comment on a frame is Detected feedback for `human-feedback`; revise only the frames it touches and open the page again with them.

## Playbooks

- [compare](playbooks/compare.md): two or more directions for the person to choose between.
- [refine](playbooks/refine.md): one direction carried to every screen, state, and size the build needs.
- [motion](playbooks/motion.md): transitions, feedback, and loading states as looping animated SVG.

## References

- [Canvases](references/canvases.md): canvas sizes and platform conventions for native, web, and print frames.
