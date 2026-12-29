<?php use Cut\Core\{App, Request}; ?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex">
<title><?= e(App::name()) ?></title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="manifest" href="/manifest.webmanifest"><meta name="theme-color" content="#f6f7f5">
<link rel="preload" as="font" type="font/woff2" href="/assets/fonts/mona-text.woff2" crossorigin>
<link rel="stylesheet" href="<?= asset('build/admin.css') ?>">
<style>:root{--accent:<?= e(App::setting('accent')) ?>;--accent-ink:<?= ink_on((string) App::setting('accent')) ?>}</style>
</head>
<body><div id="app" data-csrf="<?= e($csrf) ?>"></div>
<noscript><p style="padding:2rem">The admin panel needs JavaScript.</p></noscript>
<script src="<?= asset('build/admin.js') ?>" defer></script></body>
</html>
