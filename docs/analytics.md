# Analytics: subscriber and journey tracking

misionessim.org sends GA4 the same variables and event names as
movilicemos.org, so the two properties can be read side by side, and the same
newsletter subscriber is recognised on both. Agreed with David 2026-12-06.

Code: `lib/analytics-*.ts` (pure rules, unit-tested in
`tests/unit/analytics-*.test.ts`), `lib/analytics-client.ts` (gtag queue,
subscriber ID, page_view), `app/_components/SiteTracking.tsx` (clicks,
sections, route changes), `app/_components/PageAnalytics.tsx` (what a page
says about itself). gtag.js still loads `lazyOnload` (Analytics.tsx).

## Subscriber ID

VerticalResponse newsletter links carry `?mid=<subscriber ID>`, a random code
in a custom field of the list (same list and code as movilicemos.org). On the
live hosts only (misionessim.org, www.), the ID from the URL is saved in
localStorage `mid`; without one, the saved ID is used. It is sent as GA4
`user_id`, with user property `subscriber` = `si` / `no`. Links to
movilicemos.org and cursos.movilicemos.org get `?mid=` added at click time.
Blocked storage: the URL's ID counts for that page only.

## Page parameters (on every page_view and event)

| Route | content_group | content_category | mission_content |
|---|---|---|---|
| `/` | inicio | '' | no |
| `/revistavamos/<edition>/` | revista | edition title | no |
| `/blog/<yyyy-mm>/<slug>/` | articulo | its edition's title, else '' | no |
| `/blog/category/…`, `/blog/tag/…` | categoria | '' | no |
| `/blog/`, `/revistavamos/`, their `/page/n/`, `/buscar/` | listado | '' | no |
| `/sirve-con-sim/…`, `/ora/…`, `/dar/…` | pagina | '' | **si** |
| other fixed pages (`/hermosos-pies/`, `/nosotros/`…) | pagina | '' | no |
| 404 and anything else | otro | '' | no |

`resource_format` is always '' (parity only); `course` is never sent (no
course pages). Mission content is `MISSION_PATHS` in `lib/analytics-mission.ts`.

page_view is sent by SiteTracking (`send_page_view: false` on config), on the
first load and every SPA route change. The parameters are added to each
event's own (`eventParams`), page_view included, not set with
`gtag('set', …)`: gtag.js no longer sends custom parameters set that way
(found 2026-12-16; GA4 had none of them until then).

## Events

| Event | Parameters | When |
|---|---|---|
| `view_search_results` | search_term | a new term on `/buscar/` |
| `section_view` | section | a `data-track-section` section is 20% visible (or fills 20% of the screen), once |
| `section_click` | section, link_url, link_text | a link in such a section |
| `share` | method, content_type (`pagina`, `articulo`, `revista`), item_id | WhatsApp share button (Hermosos Pies, every article, every edition); shared link has `utm_medium=share` |
| `mission_step` | step_from | arriving on mission content from a non-mission page, same tab (sessionStorage `mov_mision`, `mov_ruta`) |
| `course_start` | course = `cursos-movilicemos` | click to cursos.movilicemos.org |
| `generate_lead` | lead_type | `sirve_con_sim` (the goal: message sent), `hermosos_pies` (signup), `email` (mailto: click), `donar` (click to the giving page); no-JS form posts count on their `/gracias/` page |

Sections: `ultimos_articulos` (home), `edicion` and `related` (article),
`articulos` (edition), `recursos_oracion` (/ora). Any element can send an
event with `data-track="<event>"` plus `data-track-<param>` attributes
(snake-cased). Existing `revista_*` and `page_not_found` events are unchanged.

Rungs: reading (0) → mission content (1) → course (2) → contact (3).

## GA4 Admin settings

- **Enhanced measurement → Page views → "Page changes based on browser history
  events": OFF.** The site sends its own page_view on route changes; leaving
  this on counts each SPA navigation twice.
- Custom dimensions, event-scoped: content_group, content_category,
  resource_format, mission_content, course, section, lead_type, method,
  step_from. User-scoped: subscriber.
- Key events: generate_lead, course_start, mission_step.
- Reporting identity: Blended (default), so user_id joins a subscriber's
  devices.

## Testing locally

`.claude/launch.json` → `next-analytics-test`: `yarn dev -p 3011` with a fake
`NEXT_PUBLIC_GA_ID=G-TEST000000` and `NEXT_PUBLIC_ANALYTICS_HOSTS=localhost`
(so `?mid=` is read). Inspect `window.dataLayer`. gtag.js loads and reports to
the non-existent property, so nothing reaches the real one.
