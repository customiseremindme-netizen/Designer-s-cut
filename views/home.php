<?php
/** @var array $demos @var array $plans @var array $shelf */
use Cut\Core\{App, View}; use Cut\Http\Front;
$t = static fn (string $k) => e(Front::content($k));
$d = $demos[0] ?? null;
$pages = $d['config']['book']['pages'] ?? [];
echo View::render('parts/head', ['title' => App::name() . ': ' . App::setting('tagline'), 'ga' => $ga, 'px' => $px, 'body' => 'is-home', 'preload' => $pages[0]['m'] ?? null, 'share' => $d ? preg_replace('#[^/]+$#', 'og.jpg', $pages[0]['m']) : null]);
$wa = preg_replace('/\D/', '', (string) App::setting('contact_whatsapp')); $mail = App::setting('contact_email');
?>
<?php $mat = $d['card']['tint'] ?? '' ?: '#0f4d3f'; $on = mat_ink($mat, $d['config']['brand']['accent'] ?? ''); ?>
<section class="hero mat" style="--mat:<?= e($mat) ?>;--mat-ink:<?= e($on) ?>;--mat-on:<?= ink_on($on) ?>">
<div class="mat-rule" aria-hidden="true"><?php for ($i = 1; $i < 24; $i++): ?><i style="left:<?= $i * 120 ?>px"><?= $i ?></i><?php endfor ?></div>
<div class="hero-text">
<h1><?= $t('hero_title') ?></h1>
<p class="lead"><?= $t('hero_text') ?></p>
<p class="acts">
<?php if (App::setting('signup') !== 'closed'): ?><a class="btn" href="/signup"><?= $t('hero_cta') ?></a><?php elseif ($wa || $mail): ?><a class="btn" href="#send"><?= $t('hero_cta') ?></a><?php endif ?>
<?php if (App::setting('show_library')): ?><a class="link" href="/library"><?= $t('hero_second') ?></a><?php endif ?>
</p>
</div>
<?php if ($d): ?>
<div class="hero-book" id="hero" data-engine="<?= asset('build/hero.js') ?>" data-engine-css="<?= asset('build/hero.css') ?>" data-demos="<?= e(jenc(array_map(static fn ($x) => ['config' => $x['config'], 'tint' => $x['card']['tint'], 'title' => $x['card']['title'], 'by' => $x['by'], 'url' => $x['card']['url'], 'trim' => $x['card']['trim'], 'thumb' => $x['card']['thumb']], $demos))) ?>">
<div class="hero-stage"><img class="hero-still" src="<?= e($pages[0]['m']) ?>" alt="<?= e($d['card']['title']) ?>, cover" width="<?= $pages[0]['mw'] ?>" style="aspect-ratio:<?= $d['card']['ratio'] ?>"></div>
<div class="hero-foot"></div>
</div>
<?php endif ?>
</section>

<?php if ($d): $prod = null; $heavy = null; foreach ($demos as $x) { foreach ($x['config']['book']['hotspots'] as $h) { if ($h['type'] === 'product' && !$prod) { $prod = [$h, $x]; } } } ?>
<section class="made">
<h2>Everything a printed catalogue does, and the part it never could.</h2>

<div class="demo is-loupe">
<div class="demo-text"><h3>Sharp enough for the small print</h3><p>Pages are kept at print detail and load only when somebody looks closer. Pinch, scroll or tap to go in.</p></div>
<?php $lp = $pages[min(count($pages) - 1, 5)]; ?>
<div class="loupe" data-large="<?= e($lp['l'] ?? $lp['m']) ?>"><img src="<?= e($lp['m']) ?>" alt="A page from <?= e($d['card']['title']) ?>" loading="lazy"><span class="loupe-glass" aria-hidden="true"></span></div>
</div>

<?php if ($prod): [$h, $x] = $prod; $dd = (array) $h['data']; $pg = $x['config']['book']['pages'][$h['page'] - 1]; ?>
<div class="demo is-shop">
<div class="shop"><img src="<?= e($pg['m']) ?>" alt="" loading="lazy"><span class="shop-pin" style="left:<?= ($h['x'] + $h['w'] / 2) * 100 ?>%;top:<?= ($h['y'] + $h['h'] / 2) * 100 ?>%"></span>
<div class="shop-card"><b><?= e($dd['name'] ?? '') ?></b><span><?= e($dd['code'] ?? '') ?></span><strong><?= e($dd['price'] ?? '') ?></strong><span class="shop-ask"><?= icon('whatsapp-logo') ?> Ask on WhatsApp</span></div></div>
<div class="demo-text"><h3>Point at a product, start a conversation</h3><p>Mark products on the page with a price and a code. Readers collect what they like and send the list to your WhatsApp or inbox.</p></div>
</div>
<?php endif ?>

<div class="demo is-heat">
<div class="demo-text"><h3>See which page held them</h3><p>Reading time for every page, what was tapped, what was searched for. No cookies, so no banner over your cover.</p></div>
<div class="heat" aria-label="Example reading report"><?php $s = [22, 14, 31, 58, 44, 19, 27, 73, 61, 35, 24, 41, 30, 12]; foreach ($s as $i => $v): ?><span style="--v:<?= $v / 73 ?>"<?= $v === 73 ? ' class="is-top"' : '' ?>><i></i><small><?= $i + 1 ?></small></span><?php endforeach ?><p>Example report. Page 8 held readers for 73 seconds.</p></div>
</div>

<div class="demo is-name">
<div class="names" data-names="<?= e(jenc([parse_url(App::baseUrl(), PHP_URL_HOST) . '/' . (parse_url($d['card']['url'], PHP_URL_PATH) ? ltrim((string) parse_url($d['card']['url'], PHP_URL_PATH), '/') : 'yourbrand'), 'catalogue.yourbrand.com', 'yourbrand.com/collection'])) ?>">
<div class="browser"><p class="browser-bar"><?= icon('lock-simple') ?><span class="browser-url"></span></p><div class="browser-page"><img src="<?= e($demos[count($demos) - 1]['card']['cover']) ?>" alt="" loading="lazy"></div></div>
</div>
<div class="demo-text"><h3>Your name on the door</h3><p>Use a link here, your own domain, or place the catalogue inside your website with one line of code. Your logo, your colours, nothing of ours.</p></div>
</div>
</section>
<?php endif ?>

<?php if (count($shelf) > 1): ?>
<section class="row-shelf">
<div class="row-head"><h2><?= $t('library_title') ?></h2><a class="link" href="/library">See all</a></div>
<div class="shelf-line" style="<?= row_size($shelf) ?>"><?php foreach ($shelf as $c) { echo View::render('parts/cover', ['c' => $c, 'from' => 'library']); } ?></div>
</section>
<?php endif ?>

<?php if ($plans): ?><section class="plans-wrap"><h2><?= $t('pricing_title') ?></h2><p class="sub"><?= $t('pricing_text') ?></p><?= View::render('parts/plans', ['plans' => $plans]) ?></section><?php endif ?>

<?php if ($wa || $mail): ?>
<section class="send" id="send"><div><h2><?= $t('send_title') ?></h2><p><?= $t('send_text') ?></p></div>
<p class="acts"><?php if ($wa): ?><a class="btn" href="https://wa.me/<?= e($wa) ?>?text=<?= rawurlencode('Hello, I have a PDF I would like to turn into an online catalogue.') ?>"><?= icon('whatsapp-logo') ?> WhatsApp us</a><?php endif ?><?php if ($mail): ?><a class="<?= $wa ? 'link' : 'btn' ?>" href="mailto:<?= e($mail) ?>?subject=<?= rawurlencode('A catalogue to put online') ?>"><?= $wa ? e($mail) : 'Email the PDF' ?></a><?php endif ?></p></section>
<?php endif ?>
<?= View::render('parts/foot') ?>
