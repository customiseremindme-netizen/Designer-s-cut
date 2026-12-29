<?php
use Cut\Core\{App, View};
$name = $which === 'terms' ? 'Terms' : 'Privacy';
echo View::render('parts/head', ['title' => $name . ', ' . App::name(), 'ga' => $ga, 'px' => $px]);
?>
<article class="legal"><h1><?= $name ?></h1>
<?php foreach (preg_split('/\n\s*\n/', trim((string) App::setting($which))) ?: [] as $p): $p = trim($p); ?>
<?php if (str_starts_with($p, '#')): ?><h2><?= e(ltrim($p, '# ')) ?></h2><?php else: ?><p><?= nl2br(e($p)) ?></p><?php endif ?>
<?php endforeach ?></article>
<?= View::render('parts/foot') ?>
