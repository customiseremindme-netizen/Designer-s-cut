<?php
/** A reading report the studio can send to a client. @var array $b @var array $a @var int $days @var array $data */
use Cut\Core\App;
$br = $a['brand']; $url = $data['url'];
$ends = [7 => '7 days', 30 => '30 days', 90 => '90 days', 365 => '12 months'];
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex">
<title><?= e($b['title']) ?>, reading report</title>
<link rel="icon" href="<?= $br['logo'] ? e($br['logo']) : '/favicon.svg' ?>">
<link rel="preload" as="font" type="font/woff2" href="/assets/fonts/mona-text.woff2" crossorigin>
<link rel="stylesheet" href="<?= asset('build/site.css') ?>"><link rel="stylesheet" href="<?= asset('build/report.css') ?>">
<style>:root{--accent:<?= e($br['accent']) ?>;--accent-ink:<?= ink_on($br['accent']) ?>}</style>
</head>
<body class="is-report">
<header class="rep-top"><?php if ($br['logo']): ?><img src="<?= e($br['logo']) ?>" alt="<?= e($a['name']) ?>"><?php else: ?><b><?= e($a['name']) ?></b><?php endif ?><a class="link" href="<?= e($url) ?>">Open the catalogue</a></header>
<main class="rep" id="main">
<div class="rep-book"><?php if ($data['book']['thumb']): ?><img src="<?= e($data['book']['thumb']) ?>" alt=""><?php endif ?><div><h1><?= e($b['title']) ?></h1><p>Reading report up to <?= e(day_label(time())) ?></p></div></div>
<div class="rep-bar"><nav class="seg" aria-label="Period"><?php foreach ($ends as $d => $l): ?><a href="?days=<?= $d ?>"<?= $d === $days ? ' aria-current="page"' : '' ?>><?= $l ?></a><?php endforeach ?></nav><button type="button" id="print"><?= icon('printer') ?> Print or save as PDF</button></div>
<div id="report"></div>
<noscript><p><?= (int) $data['report']['total']['visits'] ?> visits by <?= (int) $data['report']['total']['readers'] ?> readers in the last <?= e($ends[$days]) ?>.</p></noscript>
</main>
<script type="application/json" id="report-data"><?= jhtml(['report' => $data['report'], 'config' => array_map(static fn ($p) => ['s' => $p['s']], $data['config'])]) ?></script>
<script src="<?= asset('build/report.js') ?>" defer></script>
</body></html>
