<?php

/**
 * Adds a "Sirve con SIM" call to action, linking to
 * https://misionessim.org/sirve-con-sim/, to the movilicemos.org pages where
 * readers are asking how to become a missionary. Until now no movilicemos page
 * linked there: GA4 shows zero clicks from movilicemos to /sirve-con-sim/ in
 * 12 months (see .notes/ga/us-audience-2026-12-16.md).
 *
 * Run from the Drupal root with drush:
 *
 *   drush php:script add-sirve-cta.php          # dry run, changes nothing
 *   APPLY=1 drush php:script add-sirve-cta.php  # writes
 *
 * Reads sirve-cta.csv (same directory by default, or set CSV=/path/to/file),
 * columns: nid, modo, ruta, nota. `ruta` is checked against the node's alias
 * so a wrong nid shows up in the dry run instead of editing the wrong page.
 *
 * Two modes:
 *   append — a closing paragraph at the end of `body`.
 *   button — one more <a class="ds-button ..."> in the page's first
 *            <p class="ds-actions"> row (used for /acerca-de, which ends in a
 *            styled button band where a loose paragraph would look out of place).
 *
 * Each link carries utm_source=movilicemos.org&utm_campaign=sirve_cta and
 * utm_content=<nid>, so GA4 on misionessim.org shows which page sent the visit.
 *
 * REWRITE=1 strips a CTA written before and writes the current wording, so the
 * text can be changed after the fact.
 *
 * Idempotent: a node whose body already links to misionessim.org/sirve-con-sim/
 * is left alone, so a partial run can simply be repeated.
 *
 * Every write creates a new revision, so any node can be rolled back from the
 * UI, and the whole run can be undone by reverting to the prior revision.
 */

use Drupal\filter\Entity\FilterFormat;
use Drupal\node\NodeInterface;

$apply = (bool) getenv('APPLY');
$rewrite = (bool) getenv('REWRITE');
$csv_path = getenv('CSV') ?: __DIR__ . '/sirve-cta.csv';
if (!is_readable($csv_path) && !getenv('CSV')) {
  // Running from the repo: the CSV lives in data/movilicemos/.
  $csv_path = dirname(__DIR__, 2) . '/data/movilicemos/sirve-cta.csv';
}

$base_url = 'https://misionessim.org/sirve-con-sim/';

// What gets written. %url% is substituted per node. Wording and figures follow
// the /sirve-con-sim/ page itself ("más de 800 puestos", "más de 70 países").
$append_template = '<p><strong>¿Quieres servir en misiones?</strong> SIM tiene más de 800 puestos'
  . ' en más de 70 países y está dispuesta a conversar contigo sobre cómo usar tu llamado,'
  . ' tus dones y tu profesión entre los no alcanzados. <a href="%url%">Conoce cómo servir con SIM</a>.</p>';
$button_template = '<a class="ds-button ds-button--secondary" href="%url%">Servir con SIM</a>';

// Any CTA this script wrote before, under any wording, for REWRITE=1.
$generated_patterns = [
  'append' => '#\s*<p>(?:(?!</p>).)*?misionessim\.org/sirve-con-sim/(?:(?!</p>).)*</p>#us',
  'button' => '#\s*<a class="ds-button[^"]*" href="https://misionessim\.org/sirve-con-sim/[^"]*">[^<]*</a>#u',
];

$marker_pattern = '#misionessim\.org/sirve-con-sim/#';

if (!is_readable($csv_path)) {
  throw new \RuntimeException("Cannot read CSV: $csv_path");
}

/**
 * TRUE if the text format renders <a href> rather than stripping it.
 */
$format_allows_links = function (?string $format_id): bool {
  $format = $format_id ? FilterFormat::load($format_id) : NULL;
  if (!$format) {
    return FALSE;
  }
  $filters = $format->filters();
  if ($filters->has('filter_html_escape') && $filters->get('filter_html_escape')->status) {
    return FALSE;
  }
  if ($filters->has('filter_html') && $filters->get('filter_html')->status) {
    $allowed = $filters->get('filter_html')->settings['allowed_html'] ?? '';
    return (bool) preg_match('/<a[\s>]/', $allowed);
  }
  return TRUE;
};

$storage = \Drupal::entityTypeManager()->getStorage('node');
$aliases = \Drupal::service('path_alias.manager');

$handle = fopen($csv_path, 'r');
$col = array_flip(fgetcsv($handle));
$rows = [];
while (($row = fgetcsv($handle)) !== FALSE) {
  if (count($row) > 1) {
    $rows[] = $row;
  }
}
fclose($handle);

$stats = ['written' => 0, 'already' => 0, 'rewritten' => 0, 'missing_node' => 0, 'alias_mismatch' => 0, 'no_body' => 0, 'bad_format' => 0, 'no_actions_row' => 0];

foreach ($rows as $row) {
  $nid = (int) $row[$col['nid']];
  $mode = trim($row[$col['modo']]) ?: 'append';
  $expected_path = trim($row[$col['ruta']]);

  $node = $storage->load($nid);
  if (!$node instanceof NodeInterface) {
    $stats['missing_node']++;
    printf("  MISSING  %-6d (node not found)\n", $nid);
    continue;
  }

  $alias = $aliases->getAliasByPath('/node/' . $nid);
  if ($expected_path !== '' && $alias !== $expected_path) {
    $stats['alias_mismatch']++;
    printf("  ALIAS    %-6d expected %s, node is %s — skipped\n", $nid, $expected_path, $alias);
    continue;
  }

  if (!$node->hasField('body')) {
    $stats['no_body']++;
    printf("  NOBODY   %-6d %s\n", $nid, $node->label());
    continue;
  }

  $item = $node->get('body')->first();
  $existing = $item ? (string) $item->value : '';
  // An empty body has no format of its own; basic_html is what the recurso
  // nodes use and it allows <a>.
  $format = $item && $item->format ? $item->format : 'basic_html';
  if (!$format_allows_links($format)) {
    $stats['bad_format']++;
    printf("  FORMAT   %-6d %s (format %s strips links)\n", $nid, $node->label(), $format);
    continue;
  }

  if (preg_match($marker_pattern, $existing)) {
    if (!$rewrite) {
      $stats['already']++;
      continue;
    }
    $existing = preg_replace($generated_patterns[$mode], '', $existing);
    $stats['rewritten']++;
  }

  $url = $base_url . '?' . http_build_query([
    'utm_source' => 'movilicemos.org',
    'utm_medium' => 'referral',
    'utm_campaign' => 'sirve_cta',
    'utm_content' => (string) $nid,
  ], '', '&amp;');

  if ($mode === 'button') {
    $button = strtr($button_template, ['%url%' => $url]);
    // Insert before the closing </p> of the first ds-actions row.
    $new = preg_replace(
      '#(<p class="ds-actions">(?:(?!</p>).)*?)(\s*</p>)#us',
      "$1\n    $button$2",
      $existing,
      1,
      $count
    );
    if (!$count) {
      $stats['no_actions_row']++;
      printf("  NOROW    %-6d %s (no <p class=\"ds-actions\"> found)\n", $nid, $node->label());
      continue;
    }
  }
  else {
    $cta = strtr($append_template, ['%url%' => $url]);
    $new = $existing === '' ? $cta : rtrim($existing) . "\n" . $cta;
  }

  printf("  %-6s %-7s %-6d %s\n", $apply ? 'WRITE' : 'would', $mode, $nid, $alias);

  if ($apply) {
    $values = ['value' => $new, 'format' => $format];
    if ($item) {
      $values['summary'] = (string) $item->summary;
    }
    $node->set('body', $values);
    $node->setNewRevision(TRUE);
    $node->setRevisionLogMessage('Llamado a la acción: Sirve con SIM (misionessim.org/sirve-con-sim/)');
    $node->setRevisionCreationTime(\Drupal::time()->getRequestTime());
    $node->setRevisionUserId(\Drupal::currentUser()->id());
    $node->save();
  }
  $stats['written']++;
}

echo "\n", $apply ? "Applied.\n" : "Dry run — nothing was written. Re-run with APPLY=1 to write.\n";
foreach ($stats as $key => $count) {
  printf("  %-16s %d\n", $key, $count);
}
