# Frontend Design Skill

## Purpose
Break out of AI-slop UI patterns. Every interface you build must have a deliberate aesthetic identity — not generic purple-on-white, not Inter on system-ui, not flat cards on gray backgrounds.

## Before writing any code, think through:
1. **Purpose** — who uses this and why? What emotional register fits?
2. **Tone** — pick a specific aesthetic direction and commit to it
3. **Constraints** — framework, performance, accessibility requirements
4. **Differentiation** — what makes this interface memorable?

## Typography
- Choose distinctive, characterful fonts via Google Fonts or similar
- **BANNED**: Inter, Roboto, Arial, system-ui, -apple-system, BlinkMacSystemFont, Space Grotesk
- Push for unexpected pairings: a distinctive display font + a refined body font + a mono for technical content
- Use `@import` in CSS or `<link>` in HTML, never rely on system font stacks
- Vary weight, size, and tracking deliberately. Tight tracking on display, generous on small text

## Color and Theme
- Use CSS custom properties for every color token — no hardcoded hex values in component rules
- Commit to a dominant color with sharp accents. No timid, evenly-distributed palettes
- Define: `--bg`, `--surface`, `--surface-2`, `--border`, `--accent`, `--text`, `--text-2`
- Dark themes: use true near-blacks (not #333), pair with one vivid accent
- Light themes: off-whites with warm or cool tint, not #ffffff or #f5f5f5

## Motion
- Prioritize high-impact moments: one well-orchestrated page load with staggered reveals
- Use `@keyframes` + `animation-delay` for staggered entrance sequences
- CSS-only for HTML; Motion library for React if available
- Hover states should feel immediate (transition: 150ms), not slow (never > 300ms on hover)

## Spatial Composition
- Consider asymmetry and deliberate use of negative space
- Don't fill every cell — let some areas breathe
- Overlap, grid-breaking, or offset elements where appropriate
- Avoid perfectly uniform gap/padding values; vary intentionally

## Backgrounds and Visual Details
- Gradient meshes or radial gradients anchored to corners/focal points
- Noise/grain texture via SVG filter or CSS (no external image files)
- Decorative borders (single colored edge, gradient border)
- Dramatic shadows with color tint matching the accent
- Custom range input styling — never use default browser accent-color only

## Accessibility
- Contrast ratio ≥ 4.5:1 for body text, ≥ 3:1 for large text
- Focus-visible styles that are visible and styled
- Never remove outlines without replacement

## What to avoid
- Purple gradients on white
- The same card-with-border-radius-8px everywhere
- Uniform spacing (8/12/16/24 grid applied blindly)
- Default browser range, checkbox, select styles
- Shadows that are just `box-shadow: 0 2px 8px rgba(0,0,0,0.1)`
