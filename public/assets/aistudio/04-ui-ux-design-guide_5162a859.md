# Layer Explode Studio: UI/UX design guide (Frost Glass edition)

This guide explains the design: what it looks like, why each choice was made, how it stays user-friendly, and which problems the features solve for people in creative work. Use it to brief collaborators, or to judge what AI Studio builds.

---

## 1. Design concept: "Frost Glass"

**In one sentence:** the interface is soft frosted glass floating over the user's own photo.

- **Ambient backdrop.** Instead of a fixed grey background, the whole app background is the current image, blurred enormously and darkened. Every project gets its own color mood: a sunset project glows plum and amber, and an ocean project glows teal. The glass panels pick up those colors through the blur, so the UI always feels made for the image.
- **Minimal.** Only five floating pieces sit on screen: the brand capsule, the actions capsule, the left glass slab, the Depth Rail, and the Camera Dock. There are no full-width bars, no hard dividers, and no permanent legend.
- **Elegant.** An italic serif wordmark, quiet sentence-case labels, monospace numbers, generous spacing, and rounded capsules.
- **Smooth.** Spring physics on every interaction: a sliding view pill, rows that reflow when reordered, a blur-in on panels, and interruptible camera moves. Smoothness is treated as a feature, not decoration.
- **Two looks, one layout.** **Frost Dark** (default: moody, cinematic) and **Frost Light** (milky white glass, gallery-bright). ⌘⇧D switches between them.

| | Old app | Frost Glass |
|---|---|---|
| Background | Flat charcoal | The project's own image, blurred into an ambient glow |
| Panels | Opaque dark grey with a border | Frosted glass with a specular top edge and deep soft shadow |
| Layout | Top pill bar plus a right inspector | Floating capsules, a left slab, a right Depth Rail, a bottom dock |
| Accent | White | Soft ice-periwinkle (adapts to the image), plus glowing pastel layer colors |
| Sliders | Track and thumb | "Liquid" fields: a soft fill shows the value; drag anywhere |
| Shortcuts | Static legend | Keycaps on the controls, a ? sheet, ⌘K palette |
| Motion | Basic lerps | Springs everywhere, interruptible camera, sliding pills |

---

## 2. Layout map

```
╭ brand capsule ─────────────╮        hint (fades)        ╭ actions capsule ───────────╮
│ ◧ Layer Explode │ ● Project▾│                            │ 🔍 ● Model ☀ [Export | ▾]  │
╰────────────────────────────╯                            ╰────────────────────────────╯
╭ glass slab ───────────────╮                                         ╭ toast ─────╮
│rail│ panel (active tab)   │                                         ╰────────────╯
│ ⊕  │                      │                                                  ╭───╮
│ ▢  │                      │          3D STAGE over the ambient backdrop      │ N │
│ ◈  │                      │                                                  │ ● │ Depth
│ ◎  │                      │                                                  │ ◉ │ Rail
│ ⇩  │                      │                                                  │ F │
│ ·  │                      │   ╭ camera dock ───────────────────────────────╮ ╰───╯
│PRO │                      │   │ (Front)(Exploded)(Orbit)  Spread  Parallax ◎●⤢│
╰───────────────────────────╯   ╰────────────────────────────────────────────╯
```

**Why it's arranged this way**
- **The panel is on the left.** You pick what to work on (left) and see the result (center). It also matches Figma, Framer, and Webflow, so web designers feel at home.
- **One slab holds the rail and the panel.** It's one calm glass object instead of two strips, and ⌘B collapses it to just the rail for a near-empty screen.
- **Export is top-right.** That's where people look for "finish/share" in every modern tool. The main click downloads the layers ZIP right away, and ▾ holds the other formats.
- **The view controls are in the dock under the image.** You never travel to a side panel to change how you're looking.
- **Depth has its own rail on the right edge.** A vertical NEAR/FAR ruler is the most natural way to show depth, and it sits next to the 3D stack it controls.

---

## 3. The glass material

```
fill         rgba(255,255,255,0.075)            Light: rgba(255,255,255,0.50)
blur         backdrop-filter: blur(36px) saturate(175%)
border       1px rgba(255,255,255,0.13)          Light: 1px rgba(255,255,255,0.80)
highlight    inset 0 1px 0 rgba(255,255,255,0.16)   ← the "specular" top edge that makes it feel like glass
shadow       0 30px 70px -24px rgba(0,0,0,0.62)
radius       26px slab · capsules fully round · 16px rows · 12px fields
```

**Rules for good glass**
1. **Never nest blur.** Only the outer surfaces blur. Everything inside uses flat translucent fills. Nested blur looks muddy and is slow.
2. **Legibility first.** The app samples how bright the image is behind each panel. If text contrast would drop below 4.5:1, the glass automatically becomes more opaque.
3. **Reduce transparency** (Settings, or the OS setting) swaps the glass for solid tinted panels, for accessibility and slower computers.
4. **Grain.** A 6% noise layer over the backdrop removes color banding on large and 4K screens and makes the glass feel physical.

---

## 4. Color

| | Frost Dark | Frost Light |
|---|---|---|
| Text | white 94% / 62% / 40% | ink `#10121A` 100% / 60% / 38% |
| Accent | ice periwinkle `#AFC0FF` | indigo `#5164F0` |
| Primary button | solid white, dark text | solid ink, white text |
| Success / record | mint `#6FE3B5` / soft red `#FF7A7A` | `#14A86F` / `#F04D4D` |

- **Adaptive accent:** with "Tint UI from image" on, the accent takes the image's most vivid color (checked for contrast), so the UI harmonizes with every project.
- **Layer identity pastels:** coral `#FF8A7A`, sky `#7CB6FF`, mint `#5EE0B0`, butter `#F7CF6B`, lilac `#C3A3FF`, aqua `#5ED8EC`, silver `#B9BCC6` (background). Each layer's color glows in four places: the thumbnail ring, the 3D card outline, the card label, and the Depth Rail dot. You can tell which card is "Camper Van" at a glance.

---

## 5. Typography
- **Instrument Serif italic:** only the wordmark and the empty-state headline ("Drop an image to pull it apart.").
- **Geist** (13px UI, 17px panel titles): clean and modern, very legible on glass.
- **Geist Mono:** every number and keycap. Values don't jitter while scrubbing.
- Section titles use sentence case ("Depth of field"), not shouty uppercase. It feels calmer and more elegant.

---

## 6. Motion: how "smooth" is defined
| Moment | Behavior |
|---|---|
| Panels appear | Fade in, slide 8px, and go from 8px blur to sharp (240ms spring) |
| View switch | The white pill **slides** between Front, Exploded, and Orbit. The camera glides (700ms) and can be redirected mid-move |
| Reorder layers | Rows reflow with layout animation. The selected row grows open with a spring |
| Hover / press | The glass brightens and lifts 1px / presses to 0.97 |
| Reset / auto-space | Numbers count to their new values. Cards drift to their new depths |
| New project | The ambient backdrop cross-fades over 800ms, so the whole room changes color |
| Toasts | Spring in, with a thin progress line showing auto-dismiss |
| Parallax | Critically damped springs, never jittery, and they settle back softly |

Only transform, opacity, and blur are animated, for a steady 60fps. "Reduce motion" makes everything instant.

---

## 7. User-friendliness
- **It works on the first second.** A sample scene is already open and gently moving, with no API key needed.
- **Three coach marks:** "Drop a photo" → "Press Space to see it in 3D" → "Export for web, PSD, and video". They can be dismissed and are never shown again unless asked for.
- **A calm Basic mode:** Layers, Scene, and Export only. The PRO switch reveals Compose, Optics, Motion, and AI Lab.
- **Hover-reveal:** row icons appear when you need them, so the list stays clean. Hidden layers always show their eye-off icon, so state is never invisible.
- **Explanations on hover** for every control ("Spread: how far apart the layers float in 3D"), and every tooltip shows the shortcut.
- **Liquid fields:** drag anywhere, double-click to type, right-click to reset. Faster and friendlier than tiny slider thumbs.
- **Undo everything.** Deleting shows an "Undo" toast instead of a scary dialog.
- **Clear progress:** layers peel out of the photo as the AI works, with a step checklist and a Cancel button.
- **Errors say what to do:** "API key rejected → Open settings", "Busy, retrying in 8s…".
- **Cost transparency:** the estimated API calls are shown before you run anything.

---

## 8. 4K
- The UI is 100% vector, so it's razor-sharp on 4K and 5K displays. Above 2560px wide, the text and slab grow slightly (clamp rules) so nothing looks tiny.
- **Preview quality:** Balanced / Sharp / Native 4K (full pixel density for strong GPUs).
- **Exports:**
  - full original resolution (up to 8K) for ZIP, PSD, GLB, and the embed
  - **AI Upscale to 2K/4K**
  - **4K UHD video:** 3840×2160 and 2160×3840 vertical, with HEVC/AV1/H.264 auto-selection
  - **4K-aware web embeds:** `srcset` up to 3840px
- The reference mockups in `mockup/` are rendered at **3840×2400**.

---

## 9. States

| State | What the user sees |
|---|---|
| **Empty** | A floating glass drop card, the serif headline, Upload / Paste / From URL, and two sample thumbnails. The backdrop drifts slowly. |
| **Upload** | The Decompose sheet: Auto / Flat / 360°, layer count, Fast vs. Studio, **estimated API calls**, and an optional "What matters most?" |
| **Processing** | A light sweep across the photo. Layers peel forward one by one. A live checklist and Cancel. |
| **Partial failure** | Finished layers stay. The failed step shows "Retry step". |
| **Ready** | The glass toast "6 layers ready · Undo" and the fidelity score. |
| **Recording** | The dock morphs: a pulsing red dot, a timer, a progress ring, and the resolution and codec. Outlines and labels are hidden. |
| **Present** | `Tab` hides all UI, leaving just the image floating over its own glow. |

---

## 10. Features, and the problems they solve

### Web designers and site builders
| Problem | Feature |
|---|---|
| "I want this parallax hero on Webflow, Framer, or WordPress without coding Three.js." | The **Web Embed builder**: a live device preview, a one-file HTML export, a web component, a React component, and copy-paste snippets per platform. |
| "Hover doesn't work on phones." | **Gyro tilt** (with the iOS permission prompt), **scroll-driven** separation, and **autoplay**. |
| "Heavy hero images hurt page speed and SEO." | A **performance budget meter**, AVIF/WebP, `srcset` up to 4K, lazy-load, a reduced-motion poster, and **AI alt text and SEO captions**. |
| "I need brand colors that match." | **Palette → design tokens** (CSS variables, Tailwind, JSON). |
| "Shoppable or annotated scenes." | **Hotspots** that move with the parallax. |

### Social, ads, and marketing
| Problem | Feature |
|---|---|
| "One image, many formats." | **Aspect remix**: AI outpaints the stack to 9:16, 1:1, 4:5, and 16:9, and the parallax still works. |
| "We need A/B variations quickly." | **Variations**: regenerate only the background (dawn, night, winter, rain). |
| "Motion posts need After Effects." | The **Motion recorder**: 8 presets, seamless loops, safe zones, MP4 up to 4K, and GIF for email. |
| "Text-behind-the-subject posters and thumbnails." | **Text layers at any depth**, with Google Fonts and Knockout. |
| "Brand consistency." | The **Brand Kit**. |

### Motion designers
| Problem | Feature |
|---|---|
| "Rebuilding a 2.5D move in After Effects is tedious." | An **AE `.jsx` scene builder**: 3D layers at their depths, a camera, and a parallax control. |
| "I need custom moves." | A **keyframe timeline** with easing. |
| "Recorded video stutters." | **Frame-accurate WebCodecs rendering** at the target resolution (up to 4K). |
| "I need depth passes." | **Depth and normal maps** in the exports. |

### Photographers, retouchers, and art directors
| Problem | Feature |
|---|---|
| "Cutouts have halos." | **Feather, choke, defringe, and clean spill** (non-destructive). |
| "One spot is wrong." | The **AI Brush**: only the painted pixels change. |
| "Is it faithful to my photo?" | **Hold C to compare**, a split wiper, and a **fidelity heat map with a % score**. |
| "Pieces don't share the same air." | **Haze, depth of field with rack focus, and per-layer color** with "Match to background". |
| "Client and team handoff." | **Layered PSD**, a **contact sheet**, and a **.lxs project file**. |

### 3D, game, and XR
| Problem | Feature |
|---|---|
| "I want the layers in Blender, Unity, or Unreal." | **GLB export** with unlit alpha materials and the camera. |
| "Flat cards look like cardboard." | **Relief** displacement from the depth map. |
| "Immersive scenes." | **360° Panorama mode** with depth parallax inside nested spheres. |

---

## 11. Main user flows
**A. A web hero in 2 minutes**
1. Drop a photo.
2. Click Explode.
3. Drag the van's dot on the Depth Rail.
4. Export ▾ → Web Embed, choose Hover + Gyro and AVIF, and check that the budget is green.
5. Copy the Webflow snippet.

**B. A campaign in every format**
1. Explode the image.
2. PRO → Compose → add "WANDER" behind the subject.
3. AI Lab → Aspect remix.
4. Motion → Dolly Push-In, 6s, 4K.
5. Export the PSD for the designer.

**C. Hand off to motion**
1. Explode the image.
2. AI Lab → Depth & Normal maps.
3. Export ▾ → After Effects. The motion designer runs the `.jsx` file and gets a ready 3D comp.

---

## 12. A note on the AI model
I could not confirm a public Gemini model called `gemini-nano-banana-3`. Google documents Nano Banana Pro as `gemini-3-pro-image`, Nano Banana 2 as `gemini-3.1-flash-image`, and also `gemini-nano-banana-2.1`. The build prompt therefore tries your name first, then automatically falls back to whatever your key can use, with a picker in Settings. Nano Banana outputs have **no transparency**, so the app builds transparency itself: AI masks plus AI-filled hidden areas, composited in the browser with pixel-exact alignment.
