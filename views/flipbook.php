<?php
/** @var array $b @var array $a @var array $config @var string $title @var string $about @var array $text */
use Cut\Core\{App, Request};
use Cut\Service\Books;
$url = Books::url($b, $a);
$first = $config['book']['pages'][0]['m'] ?? null;
$bg = $b['settings']['background'];
$og = App::url('/media/' . $b['token'] . '/og.jpg') . '?v=' . $b['cover_rev'];
$n = Request::$nonce;
?>
<!doctype html>
<html lang="<?= e($b['lang']) ?>">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title><?= e($title) ?></title>
<?php if (!$locked && !$preview): ?>
<meta name="description" content="<?= e($about) ?>">
<link rel="canonical" href="<?= e($url) ?>">
<meta property="og:type" content="website">
<meta property="og:site_name" content="<?= e($a['name']) ?>">
<meta property="og:title" content="<?= e($title) ?>">
<meta property="og:description" content="<?= e($about) ?>">
<meta property="og:url" content="<?= e($url) ?>">
<meta property="og:image" content="<?= e($og) ?>">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="alternate" type="application/json+oembed" href="<?= e(App::url('/oembed') . '?url=' . rawurlencode($url)) ?>" title="<?= e($title) ?>">
<script type="application/ld+json" nonce="<?= $n ?>"><?= jhtml(['@context' => 'https://schema.org', '@type' => 'DigitalDocument', 'name' => $title, 'description' => $about, 'url' => $url, 'inLanguage' => $b['lang'], 'image' => $og, 'dateModified' => date('c', $b['updated_at']), 'publisher' => ['@type' => 'Organization', 'name' => $a['name']] + ($a['brand']['website'] ? ['url' => $a['brand']['website']] : [])]) ?></script>
<?php endif ?>
<meta name="theme-color" content="<?= e($bg['color']) ?>">
<?php if ($a['brand']['logo']): ?><link rel="icon" href="<?= e($a['brand']['logo']) ?>"><?php else: ?><link rel="icon" href="/favicon.svg" type="image/svg+xml"><?php endif ?>

<?php if ($first): ?><link rel="preload" as="image" href="<?= e($first) ?>" fetchpriority="high"><?php endif ?>

<link rel="preload" as="font" type="font/woff2" href="/assets/fonts/mona-text.woff2" crossorigin>
<link rel="stylesheet" href="<?= asset('build/viewer.css') ?>">
<style>body{background:<?= e($bg['color']) ?>}</style>
<?php if ($ga): ?>
<script async src="https://www.googletagmanager.com/gtag/js?id=<?= e($ga) ?>"></script>
<script nonce="<?= $n ?>">window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config',<?= jhtml($ga) ?>);</script>
<?php endif ?>
<?php if ($px): ?>
<script nonce="<?= $n ?>">!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',<?= jhtml($px) ?>);fbq('track','PageView');</script>
<?php endif ?>
</head>
<body>
<div id="flipbook"></div>
<?php if (!$locked && !$preview): ?>
<noscript>
<h1><?= e($title) ?></h1>
<p><?= e($about) ?></p>
<?php foreach ($config['book']['pages'] as $i => $p): if ($i > 59) { break; } ?>
<figure><img src="<?= e($p['m']) ?>" alt="<?= e($title . ', page ' . ($i + 1)) ?>" loading="lazy" width="<?= $p['mw'] ?>"><figcaption><?= e($text[$i + 1] ?? '') ?></figcaption></figure>
<?php endforeach ?>
</noscript>
<?php endif ?>
<script type="application/json" id="flip-data"><?= jhtml($config) ?></script>
<script src="<?= asset('build/viewer.js') ?>" defer></script>
</body>
</html>
