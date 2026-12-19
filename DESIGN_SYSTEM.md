# Paytm Design System: Research Knowledge Base

> Research done 19 Dec 2026 for the Dukaan Saathi prototype and pitch deck.
> **Confidence tags:** ✅ VERIFIED = pulled directly from Paytm's live CSS (paytm.com, business.paytm.com) · 📰 SOURCED = from articles or interviews · 💡 OUR CHOICE = our decision where Paytm data isn't public.

---

## 0. TL;DR (cheat sheet)

| Token | Value |
|---|---|
| Font | **Inter** (variable, 100–900) ✅ |
| Navy (brand, primary CTA, headings) | **#002970** ✅ |
| Cyan (brand accent, links, highlights) | **#00BAF2** ✅ |
| Text | **#101010** ✅ |
| Secondary text | **#707070** / #505050 ✅ |
| Page background | **#F7F9FC** / #F5F8FA / #FAFAFA ✅ |
| Cyan tint surface | **#E8F8FD** / #E0F5FD ✅ |
| Signature gradient | `linear-gradient(127deg, #0085FE 0%, #00C6F0 100%)` ✅ |
| Success / error | **#27AE60** / **#EB5757** ✅ |
| Button | Navy pill, radius 25–35px, weight 600 ✅ |
| Card radius | 12–24px ✅ |
| Shadow | `0 5px 20px rgba(0,41,112,0.10)` (navy-tinted) ✅ |
| Motion | `all .2–.3s ease-in-out`; enter = fade plus 20px slide ✅ |

---

## 1. Design philosophy 📰

- **Official design system name: PODS** ("Paytm's Official Design System"), built from late 2020 after an audit found inconsistent colours, components and UI copy. It is maintained in **Figma** as a central library that every product vertical uses, mirrored one-to-one in code. *(Source: The Hard Copy, "Under Paytm's Design Hood", 2021.)*
- **Component rule:** customisation of components is limited to **changing their content**; layout and style stay fixed. There is a comprehensive in-house **icon library**.
- **Governance:** designers file change requests, which are benchmarked across major user flows before being merged into PODS.
- **"Unbundle and surface":** put key actions on the home screen instead of hiding them in menus. In CDO Rahul Saini's words, users "want to accomplish their task in the shortest possible time with the least friction".
- **Design for the lowest common denominator:** icon-led interfaces, simple language, many Indian languages. Saini also says Indian users tolerate density ("clutter is a way of life"); the job is to **organise** density, not remove it.
- **Trust is a product feature:** Soundbox exists because merchants needed *payment assurance*. Instant confirmation, clear status and audio feedback are core to the brand.
- **Personalisation:** the UI adapts to the user's lifecycle stage (new, trying, power user) through a customer-lifecycle engine.
- **Brand identity (Liquid Designs):** lowercase wordmark; "pay" in deep blue, "tm" in light blue; **lots of white space**; clean, minimal, "modern and trustworthy"; flat, friendly illustrations.

**What this means for us:** clean white and cool-grey surfaces, navy and cyan only, one bold number per card, icon tiles, instant feedback, vernacular-first copy.

---

## 2. Colour ✅

Measured by frequency in paytm.com and business.paytm.com CSS (Dec 2026).

### Brand
| Name | Hex | Use |
|---|---|---|
| Paytm Navy | `#002970` | Primary buttons, headings, logo "pay", dark sections (most-used colour on paytm.com) |
| Paytm Cyan | `#00BAF2` | Accents, highlights, icons, hover state, logo "tm" (most-used on business.paytm.com) |
| Navy (legacy / logo) | `#002E6E`, `#20336B`, `#1D2F54` | Alternate dark blues seen in CSS |
| Cyan variants | `#00B9F5`, `#00C6F0`, `#00D4FF`, `#66D6FF` | Gradient stops, light accents |
| Link / action blue | `#0085FE` | Gradient start, links |

### Neutrals
| Hex | Use |
|---|---|
| `#101010` | Primary text (near-black, never pure #000) |
| `#1F1F1F`, `#4A4A4A`, `#505050` | Strong secondary text |
| `#707070`, `#7E7E7E` | Secondary text, captions (very common) |
| `#A0A0A0`, `#CACACA` | Disabled, placeholder, borders |
| `#EBEBEB` | Dividers |
| `#F6F6F6`, `#F8F8F8`, `#FAFAFA` | Section backgrounds |
| `#F7F9FC`, `#F5F8FA`, `#F5F7FA` | Cool page backgrounds |
| `#FFFFFF` | Cards |

### Tints (cyan family)
`#E8F8FD`, `#E0F5FD`, `#EEFBFF`, `#F0F9FD`, `#D3F5FF`: chips, selected states, info banners, highlighted rows.

### Semantic
| Role | Hex |
|---|---|
| Success / "New" tag | `#27AE60` |
| Error | `#EB5757` |
| Form-error / warning text | `#FFA27B` (soft orange) |
| Promo gradient (rare) | `linear-gradient(90deg, #F48120 35%, #EC0677 100%)` |

### Gradients
```css
--grad-brand:      linear-gradient(127.11deg, #0085FE 0.45%, #00C6F0 99.14%); /* hero cards, CTAs */
--grad-brand-h:    linear-gradient(to right, #0085FE, #00C6F0);
--grad-fade-cyan:  linear-gradient(90deg, #00BEF2 48%, rgba(0,186,242,0));     /* fading underline / bar */
--grad-skeleton:   linear-gradient(90deg, #F6F7F8, #EDEEF1 20%, #F6F7F8 40%, #F5F8FA);
```

### Accessibility notes
- White on Navy `#002970` = **13.5:1** (AAA). Use navy for text-bearing buttons.
- White on Cyan `#00BAF2` = **2.26:1** (fails). **Never put white body text on cyan**; use cyan for accents and icons, or navy text on cyan.

---

## 3. Typography ✅

- **Typeface: Inter**, self-hosted as a variable font (weights 100–900, `font-display: swap`).
  `@font-face { font-family: Inter; src: url(https://pwebassets.paytm.com/commonwebassets/paytmweb/fonts/Inter/Inter.woff2) }`
  Stack: `font-family: Inter, sans-serif;`
- Older references say the Android app used **Roboto**; the current web uses Inter. **Use Inter.**
- **Indian scripts** 💡: Inter has no Devanagari. Pair with **Noto Sans Devanagari** (or Mukta) for Hindi text. Stack: `Inter, "Noto Sans Devanagari", sans-serif`.

### Weights (by frequency)
500 (most used) > 600 > 700 > 400 > 800.
→ Paytm text is **medium by default**, not regular. Headings 700, buttons and labels 600, body 500, fine print 400.

### Scale (most common px values)
| Role | Size / line-height | Weight |
|---|---|---|
| Display / hero | 40px / 48px | 700–800 |
| H1 | 26px / 32px | 700 |
| H2 | 20px / 26px | 700 |
| H3 / card title | 17–18px / 25px | 600 |
| Body | **15px / 22px** (most used) | 500 |
| Body small | 14px / 19–22px | 500 |
| Caption | 12–13px / 16–17px | 500 |

- Letter-spacing: slight positive tracking, **0.1–0.2px** on body and captions; 0.6px on uppercase buttons.
- Mobile web scales type with vw (for example 4vw ≈ 15px at 375px width).

---

## 4. Shape, spacing and elevation ✅

### Border radius (by frequency)
| Token | Value | Used for |
|---|---|---|
| `--r-xs` | 4–6px | Tags, small chips |
| `--r-sm` | 8px | Inputs, small cards |
| `--r-md` | 12–14px | Cards, tiles |
| `--r-lg` | 18–24px | Large cards, sheets, modals |
| `--r-pill` | 25–35px | **All primary buttons** (pill shape) |
| `--r-full` | 50% | Avatars, icon circles |

### Shadows (navy-tinted, soft)
```css
--shadow-sm: 0 3px 10px rgba(0,0,0,0.10);
--shadow-md: 0 5px 20px rgba(0,41,112,0.10);   /* default card */
--shadow-lg: 0 15px 40px rgba(0,41,112,0.15);  /* hover / floating */
--shadow-glow: 0 16px 54px rgba(184,185,228,0.40), 1px 1px 0 #fff;  /* premium glow card */
--shadow-inset: inset 0 0 30px rgba(217,217,217,0.2);
```

### Spacing 💡 (derived)
Paddings seen: 15–16px vertical by 24–36px horizontal on buttons. Use a **4px base grid**: 4, 8, 12, 16, 24, 32, 48. Card padding 16–24px.

---

## 5. Components ✅ / 📰

### Buttons ✅
```css
.btn-primary { background:#002970; color:#fff; padding:16px 32px; border-radius:35px;
               font-weight:600; letter-spacing:.2px; transition:all .3s ease-in-out; }
.btn-primary:hover { background:#00BAF2; }      /* Paytm hover = shift to cyan */
.btn-secondary { background:#fff; color:#002970; border:1px solid #002970; border-radius:35px; }
.btn-ghost { color:#00BAF2; background:transparent; }
```
- Primary = **navy pill**. Hover = **cyan**. Icon or arrow on the right of the label.

### Cards
White, radius 12–24px, `--shadow-md`, 16–24px padding. Group related services in cards with a section header ("organise density").

### Service / icon tiles 📰
A grid of 4 per row on mobile: a circular or rounded-square icon in a light-cyan tint (`#E8F8FD`) with a navy or cyan glyph, and a 12–13px label below. This is the signature Paytm home-screen pattern.

### Tags and badges ✅
Small 2px × 8px padding, radius 4px, white text on `#27AE60` ("New") or a cyan tint with navy text.

### Inputs ✅
Bottom-border style on forms; error state turns the border `#FFA27B` with a 12px, weight-600 error message.

### Skeleton loaders ✅
Shimmer: the `--grad-skeleton` gradient moving `background-position -468px → 468px` over 1s, infinite.

### Payment status / trust patterns 📰
- Big success state: green check, amount in large bold type, "Paid successfully" plus a timestamp and transaction ID.
- Soundbox: audio confirmation ("₹500 received on Paytm"); AI Soundbox adds a touchscreen and a top display.
- Passbook: transactions grouped, a payment-source identifier per row, filters and search.

---

## 6. Motion ✅

### Transitions (by frequency)
| Pattern | Use |
|---|---|
| `all .2s ease-in-out` | Hovers, small UI changes (most common) |
| `all .3s ease-in-out` | Buttons, cards |
| `opacity .2s linear, transform .2s ease-out` | Fade-in and pop |
| `color .3s ease`, `stroke .3s ease` | Icon and text colour |
| `all 400–600ms linear` | Larger panels, carousels |

### Keyframes in production
```css
@keyframes moveUp    { 0%{opacity:0;transform:translateY(20px)}  100%{opacity:1;transform:translateY(0)} }  /* section reveal */
@keyframes moveRight { 0%{opacity:0;transform:translateX(-20px)} 100%{opacity:1;transform:translateX(0)} }
@keyframes moveLeft  { 0%{opacity:0;transform:translateX(20px)}  100%{opacity:1;transform:translateX(0)} }
@keyframes fadeIn    { 0%{opacity:0} 100%{opacity:1} }
@keyframes sheetUp   { 0%{transform:translateY(100%)} to{transform:translateY(0)} }  /* bottom sheet, .3s cubic-bezier(.22,.61,.36,1) */
@keyframes pulse     { 0%{transform:scale(1)} 50%{transform:scale(1.05)} to{transform:scale(1)} }  /* CTA attention */
@keyframes bounce    { 70%{transform:translateY(0)} 80%{transform:translateY(-15%)} 90%{transform:translateY(0)}
                       95%{transform:translateY(-7%)} 97%{transform:translateY(0)} 99%{transform:translateY(-3%)} 100%{transform:translateY(0)} } /* 2s infinite */
@keyframes ripple    { 0%{transform:scale(0)} 20%{transform:scale(25)} 50%{transform:scale(50)} to{transform:scale(90)} }  /* tap ripple */
@keyframes shimmer   { 0%{background-position:-468px 0} to{background-position:468px 0} }
```
- **Signature easing:** `cubic-bezier(.22,.61,.36,1)` (ease-out-cubic) for bottom sheets.
- **Personality:** quick (200–300ms), subtle (20px offsets, 1.05 scale), functional, never flashy.
- Success moments in the app use **Lottie** animations (green tick, confetti, cashback scratch card). 📰

---

## 7. Iconography and illustration 📰
- An in-house icon library (PODS); flat and simple, navy or cyan, often inside a tinted circle.
- Illustrations: flat, friendly, people-centric (merchants, families), blue-dominant with warm highlights.
- The UPI multicolour mark and a red heart appear in co-branded lockups.

---

## 8. Voice and tone 📰
- Simple, direct, action-first ("Pay", "Send money", "Recharge"); Hinglish is acceptable in marketing.
- 11 Indian languages on Soundbox: English, Hindi, Gujarati, Bangla, Odia, Marathi, Punjabi, Telugu, Malayalam, Tamil, Kannada.
- Money is always formatted `₹8,450` (Indian grouping: ₹1,25,000).

---

## 9. Ready-to-use CSS tokens for our prototype 💡 (built from the verified data)

```css
:root{
  /* brand */
  --navy:#002970; --navy-2:#20336B; --cyan:#00BAF2; --cyan-2:#00C6F0; --blue:#0085FE;
  --grad-brand:linear-gradient(127deg,#0085FE 0%,#00C6F0 100%);
  /* text */
  --text:#101010; --text-2:#505050; --text-3:#707070; --text-disabled:#A0A0A0;
  /* surfaces */
  --bg:#F5F8FA; --bg-2:#FAFAFA; --card:#FFFFFF; --tint:#E8F8FD; --tint-2:#D3F5FF;
  --border:#EBEBEB; --border-2:#CACACA;
  /* semantic */
  --success:#27AE60; --error:#EB5757; --warn:#FFA27B;
  /* type */
  --font:Inter,"Noto Sans Devanagari",sans-serif;
  --fs-display:40px; --fs-h1:26px; --fs-h2:20px; --fs-h3:17px; --fs-body:15px; --fs-sm:14px; --fs-cap:12px;
  /* shape */
  --r-xs:4px; --r-sm:8px; --r-md:12px; --r-lg:24px; --r-pill:35px;
  --shadow-sm:0 3px 10px rgba(0,0,0,.10);
  --shadow-md:0 5px 20px rgba(0,41,112,.10);
  --shadow-lg:0 15px 40px rgba(0,41,112,.15);
  /* motion */
  --ease:ease-in-out; --ease-out:cubic-bezier(.22,.61,.36,1);
  --dur-fast:.2s; --dur:.3s; --dur-slow:.6s;
}
body{font-family:var(--font);font-weight:500;font-size:var(--fs-body);line-height:22px;color:var(--text);background:var(--bg);letter-spacing:.15px}
```

---

## 10. How to use this in the hackathon (do and don't)

**Do**
- Use navy for headings and primary CTAs, cyan for highlights, charts and the "live" or AI accents.
- Show the voice agent with a **cyan pulsing mic orb** (`pulse`, plus a ripple while listening).
- Make one big rupee number per card (Inter 700, navy), with a caption in `#707070` below.
- Show the forecast chart with a navy actual line, a cyan dashed forecast and an `#EB5757` shortfall band.
- Add a Lottie-style success tick on loan consent.
- Reveal cards on load with `moveUp`, staggered 60–80ms.

**Don't**
- Don't put white text on cyan, use pure black, or use more than one accent colour per screen.
- Don't use the real Paytm logo as if this were an official Paytm product. Label it a **"Concept prototype, Paytm Build for India Hackathon"** and use a text wordmark for "Dukaan Saathi".

---

## 11. Strategic finding (affects the pitch) ⚠️

**Paytm already launched the "AI Soundbox"** (GFF, Oct 2025): an Android device with dual displays (touchscreen plus top display), a "Paytm Button" and an AI assistant in **11 languages** that answers questions about collections, trends and performance. It is monetised through subscription and AI-inference fees. Paytm had **13.7M merchant device subscriptions** as of Sept 2025.

→ **"Voice sales summary" alone is NOT novel.** Our differentiation must be:
1. **Predictive, not descriptive:** cash-flow *forecasting* and shortfall detection.
2. **Credit at the right moment:** proactive, right-sized loan offers (LSP and NBFC route) plus KFS explained by voice.
3. **Servicing and collections by voice:** EMI status, deductions, reminders.
4. **Positioning:** "a credit and insurance skill for the AI Soundbox Paytm already ships". This turns AI Soundbox into a lending distribution channel, which helps the "fits Paytm's direction" story and the "monetise AI" story VSS told investors.

---

## Sources
- Live CSS: paytm.com (inline styles), business.paytm.com `assets_v3/css/common1.css`, `payments/payments.css`, `payments/payments-web.css` (fetched 19 Dec 2026)
- The Hard Copy, "Under Paytm's Design Hood" (2021): PODS, unbundling, CLM engine
- Liquid Designs, Paytm visual identity case study
- Brandfetch, BrandColorsHub (brand colours #002970, #00BAF2; font Inter)
- Interview with Rahul Saini, CDO Paytm (Typefully / Rahul Talluri, 2023)
- Samarth Nayyar, Paytm Chat case study (components added to the core design system)
- Paytm press release "India's First AI Soundbox" (7 Oct 2025); AIM; ET; YourStory Q2 FY26 (13.7M devices)
- business.paytm.com blog (11 Soundbox languages)
