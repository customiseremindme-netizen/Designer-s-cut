<?php
/** Start of every website page. @var string $title */
use Cut\Core\{App, Request};
$desc ??= App::setting('tagline'); $plain ??= false; $path = Request::path();
$logo = (string) App::setting('logo'); $site = App::name();
$nav = array_filter(['/library' => App::setting('show_library') ? 'Library' : null, '/pricing' => App::setting('show_pricing') ? 'Pricing' : null]);
$n = Request::$nonce;
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title><?= e($title) ?></title>
<meta name="description" content="<?= e($desc) ?>">
<link rel="canonical" href="<?= e(App::url($path)) ?>">
<meta property="og:title" content="<?= e($title) ?>"><meta property="og:description" content="<?= e($desc) ?>"><meta property="og:type" content="website"><meta property="og:url" content="<?= e(App::url($path)) ?>">
<?php if (!empty($share)): ?><meta property="og:image" content="<?= e(App::url($share)) ?>"><meta name="twitter:card" content="summary_large_image"><?php endif ?>

<link rel="icon" href="<?= $logo ? e($logo) : '/favicon.svg' ?>"<?= $logo ? '' : ' type="image/svg+xml"' ?>>
<link rel="manifest" href="/manifest.webmanifest">
<meta name="theme-color" content="#f6f7f5">
<link rel="preload" as="font" type="font/woff2" href="/assets/fonts/mona-wide.woff2" crossorigin>
<link rel="preload" as="font" type="font/woff2" href="/assets/fonts/mona-text.woff2" crossorigin>
<?php if (!empty($preload)): ?><link rel="preload" as="image" href="<?= e($preload) ?>" fetchpriority="high"><?php endif ?>

<link rel="stylesheet" href="<?= asset('build/site.css') ?>">
<style>:root{--accent:<?= e(App::setting('accent')) ?>;--accent-ink:<?= ink_on((string) App::setting('accent')) ?>}</style>
<?php if (!empty($ga)): ?><script async src="https://www.googletagmanager.com/gtag/js?id=<?= e($ga) ?>"></script><script nonce="<?= $n ?>">window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config',<?= jhtml($ga) ?>);</script><?php endif ?>
<?php if (!empty($px)): ?><script nonce="<?= $n ?>">!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',<?= jhtml($px) ?>);fbq('track','PageView');</script><?php endif ?>

</head>
<body class="<?= e($body ?? '') ?>">
<a class="skip" href="#main">Skip to content</a>
<header class="top">
<a class="brand" href="/"><?php if ($logo): ?><img src="<?= e($logo) ?>" alt="<?= e($site) ?>"><?php else: ?><?= \Cut\Core\View::render('mark', ['size' => 30]) ?><span><?= e($site) ?></span><?php endif ?></a>
<?php if (!$plain): ?>
<nav aria-label="Main">
<?php foreach ($nav as $href => $label): ?><a href="<?= $href ?>"<?= $path === $href ? ' aria-current="page"' : '' ?>><?= $label ?></a><?php endforeach ?>
<a href="/login">Sign in</a>
<?php if (App::setting('signup') !== 'closed'): ?><a class="btn is-small" href="/signup"><?= e(\Cut\Http\Front::content('hero_cta')) ?></a><?php endif ?>
</nav>
<?php endif ?>
</header>
<main id="main">
