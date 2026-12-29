<?php
/** A customer's own bookshelf. @var array $a @var ?array $shelf @var array $books @var array $shelves @var bool $embed */
use Cut\Core\{App, Request, View}; use Cut\Service\Accounts;
$br = $a['brand']; $title = $shelf ? $shelf['title'] . ', ' . $a['name'] : $a['name'];
$desc = trim((string) ($shelf['intro'] ?? '')) ?: ($br['about'] ?: 'Catalogues from ' . $a['name'] . '.');
$url = Accounts::url($a, $shelf ? 'shelf/' . $shelf['slug'] : ''); $wa = preg_replace('/\D/', '', $br['whatsapp']);
$branded = !Accounts::has($a, 'unbranded'); $og = $books ? preg_replace('#[^/]+$#', 'og.jpg', (string) $books[0]['cover']) : '';
$solo = count($books) === 1 && !$shelves;
$put = static function (array $list) use ($embed) { foreach ($list as $c) { echo View::render('parts/cover', ['c' => $c, 'blank' => $embed]); } };
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title><?= e($title) ?></title><meta name="description" content="<?= e(mb_substr($desc, 0, 200)) ?>"><link rel="canonical" href="<?= e($url) ?>">
<meta property="og:title" content="<?= e($title) ?>"><meta property="og:description" content="<?= e(mb_substr($desc, 0, 200)) ?>"><meta property="og:url" content="<?= e($url) ?>"><?php if ($og): ?><meta property="og:image" content="<?= e(App::url($og)) ?>"><meta name="twitter:card" content="summary_large_image"><?php endif ?>

<?php if ($br['logo']): ?><link rel="icon" href="<?= e($br['logo']) ?>"><?php else: ?><link rel="icon" href="/favicon.svg" type="image/svg+xml"><?php endif ?>

<link rel="preload" as="font" type="font/woff2" href="/assets/fonts/mona-text.woff2" crossorigin>
<link rel="stylesheet" href="<?= asset('build/site.css') ?>">
<style>:root{--accent:<?= e($br['accent']) ?>;--accent-ink:<?= ink_on($br['accent']) ?>;--shelf:<?= e($br['tint']) ?>;--shelf-ink:<?= ink_on($br['tint']) ?>}</style>
</head>
<body class="is-shelf<?= $embed ? ' is-embed' : '' ?>">
<?php if (!$embed): ?>
<header class="house">
<a class="house-name" href="<?= e($shelf ? Accounts::url($a) : ($br['website'] ?: $url)) ?>"><?php if ($br['logo']): ?><img src="<?= e($br['logo']) ?>" alt="<?= e($a['name']) ?>"><?php else: ?><?= e($a['name']) ?><?php endif ?></a>
<p class="house-links"><?php if ($br['website']): ?><a href="<?= e($br['website']) ?>"><?= icon('globe-hemisphere-west') ?><span>Website</span></a><?php endif ?><?php if ($br['email']): ?><a href="mailto:<?= e($br['email']) ?>"><?= icon('envelope-simple') ?><span>Email</span></a><?php endif ?><?php if ($wa): ?><a class="is-main" href="https://wa.me/<?= e($wa) ?>"><?= icon('whatsapp-logo') ?><span>WhatsApp</span></a><?php endif ?></p>
</header>
<?php endif ?>
<main id="main"<?= $solo ? ' class="is-solo"' : '' ?>>
<div class="house-intro"><h1><?= e($shelf['title'] ?? $a['name']) ?></h1><?php if (trim((string) ($shelf ? $shelf['intro'] : $br['about'])) !== ''): ?><p><?= nl2br(e($shelf ? $shelf['intro'] : $br['about'])) ?></p><?php endif ?><?php if ($solo): ?><p class="acts"><a class="btn" href="<?= e($books[0]['url']) ?>?s=shelf"<?= $embed ? ' target="_blank" rel="noopener"' : '' ?>>Open the catalogue</a></p><?php endif ?></div>
<?php foreach ($shelves as $s): ?><section class="house-shelf"><h2><a href="<?= e(Accounts::url($a, 'shelf/' . $s['slug'])) ?>"><?= e($s['title']) ?></a></h2><div class="shelf-grid" style="<?= row_size($s['books']) ?>"><?php $put($s['books']) ?></div></section><?php endforeach ?>
<?php if ($books): ?><section class="house-shelf"><?php if ($shelves): ?><h2>All catalogues</h2><?php endif ?><div class="shelf-grid" style="<?= row_size($books) ?>"><?php $put($books) ?></div></section><?php else: ?><p class="empty">New catalogues are on their way.</p><?php endif ?>
</main>
<?php if (!$embed): ?><footer class="house-foot"><p><?= e($a['name']) ?><?= $br['address'] ? ', ' . e($br['address']) : '' ?></p><p><?php foreach (['instagram' => 'Instagram', 'facebook' => 'Facebook', 'linkedin' => 'LinkedIn', 'youtube' => 'YouTube'] as $k => $l): if ($br[$k]): ?><a href="<?= e($br[$k]) ?>" rel="noopener"><?= $l ?></a> <?php endif; endforeach ?><?php if ($branded): ?><a href="<?= e(App::url('/')) ?>">Made with <?= e(App::name()) ?></a><?php endif ?></p></footer><?php endif ?>
<script src="<?= asset('build/site.js') ?>" defer></script>
</body></html>
