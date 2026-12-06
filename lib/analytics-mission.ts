/**
 * What counts as mission content, for GA4's `mission_content` page parameter
 * and the `mission_step` event — the same parameter movilicemos.org sends
 * (its modules/custom/recursos_page/analytics_mission.yml), so the two
 * properties read side by side.
 *
 * Agreed 2026-12-06: the pages we want to bring people to. A page is mission
 * content when its path starts with one of these prefixes, so subpages such as
 * /sirve-con-sim/gracias/ count too. Articles never do, whatever their
 * category. Edit the list and redeploy.
 */
export const MISSION_PATHS = ["/sirve-con-sim", "/ora", "/dar"] as const;
