<?php
use Cut\Core\{App, View}; use Cut\Http\Front;
echo View::render('parts/head', ['title' => 'Pricing, ' . App::name(), 'desc' => Front::content('pricing_text'), 'ga' => $ga, 'px' => $px]);
?>
<section class="plans-wrap is-page"><h1><?= e(Front::content('pricing_title')) ?></h1><p class="sub"><?= e(Front::content('pricing_text')) ?></p><?= View::render('parts/plans', ['plans' => $plans]) ?></section>
<?= View::render('parts/foot') ?>
