<?php
/** @var string $title */
use Cut\Core\App;
$account ??= null; $button ??= null; $text ??= '';
$accent = $account['brand']['accent'] ?? (App::installed() ? App::setting('accent') : '#0f4d3f');
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title><?= e($title) ?></title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>
@font-face{font-family:Mona;src:url(/assets/fonts/mona-text.woff2) format("woff2");font-weight:200 900;font-display:swap}
*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:24px;background:#eef1ee;color:#10201b;font:17px/1.55 Mona,system-ui,sans-serif}
main{max-width:30rem;text-align:center}img{max-height:56px;max-width:200px;margin-bottom:28px}h1{font-size:clamp(1.6rem,5vw,2.1rem);line-height:1.15;letter-spacing:-.02em;margin:0 0 12px;text-wrap:balance}p{margin:0;color:#4a5a54}
a{display:inline-block;margin-top:28px;padding:13px 22px;border-radius:10px;background:<?= e($accent) ?>;color:<?= ink_on($accent) ?>;text-decoration:none;font-weight:600}a:focus-visible{outline:3px solid <?= e($accent) ?>;outline-offset:3px}
</style>
</head>
<body><main>
<?php if ($account && $account['brand']['logo']): ?><img src="<?= e($account['brand']['logo']) ?>" alt="<?= e($account['name']) ?>"><?php endif ?>
<h1><?= e($title) ?></h1>
<?php if ($text): ?><p><?= e($text) ?></p><?php endif ?>
<?php if ($button): ?><a href="<?= e($button[1]) ?>"><?= e($button[0]) ?></a><?php endif ?>
</main></body>
</html>
