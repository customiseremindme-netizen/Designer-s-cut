<?php
use Cut\Core\{App, View}; use Cut\Http\Front;
echo View::render('parts/head', ['title' => Front::content('library_title') . ', ' . App::name(), 'desc' => Front::content('library_text'), 'ga' => $ga, 'px' => $px]);
?>
<section class="lib"><h1><?= e(Front::content('library_title')) ?></h1><p class="sub"><?= e(Front::content('library_text')) ?></p>
<?php if ($books): ?><div class="shelf-grid" style="<?= row_size($books) ?>"><?php foreach ($books as $c) { echo View::render('parts/cover', ['c' => $c, 'from' => 'library']); } ?></div><?php else: ?><p class="empty">No catalogues are on show yet.</p><?php endif ?></section>
<?= View::render('parts/foot') ?>
