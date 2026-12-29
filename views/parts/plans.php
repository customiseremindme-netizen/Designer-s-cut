<?php
/** @var array $plans */
use Cut\Core\{App, Defaults};
$cur = App::setting('currency'); $yearly = (bool) array_filter($plans, static fn ($p) => $p['yearly'] > 0);
$gst = App::setting('seller_gstin') !== '' && !App::setting('gst_inclusive');
$size = static fn (?int $mb) => $mb === null ? 'Unlimited storage' : ($mb >= 1024 ? round($mb / 1024, 1) . ' GB storage' : $mb . ' MB storage');
$open = App::setting('signup') !== 'closed';
?>
<div class="plans" data-cycle="monthly">
<?php if ($yearly): ?><div class="seg" role="group" aria-label="Billing period"><button type="button" data-set="monthly" aria-pressed="true">Monthly</button><button type="button" data-set="yearly" aria-pressed="false">Yearly</button></div><?php endif ?>
<div class="plan-list">
<?php $prev = null; foreach ($plans as $p): $l = $p['limits'];
$more = $prev && !array_diff($prev['features'], $p['features']) ? array_diff($p['features'], $prev['features']) : null; /* builds on the plan before it */ ?>
<article class="plan<?= $p['highlight'] ? ' is-top' : '' ?>">
<h3><?= e($p['name']) ?></h3><p class="plan-tag"><?= e($p['tagline']) ?></p>
<p class="plan-price"><span data-for="monthly"><b><?= $p['monthly'] ? money($p['monthly'], $cur) : 'Free' ?></b><?= $p['monthly'] ? ' a month' : '' ?></span><span data-for="yearly"><b><?= $p['yearly'] ? money($p['yearly'], $cur) : ($p['monthly'] ? money($p['monthly'] * 12, $cur) : 'Free') ?></b><?= $p['yearly'] || $p['monthly'] ? ' a year' : '' ?></span><?php if ($gst && $p['monthly']): ?><small>plus GST</small><?php endif ?></p>
<?php if ($open): ?><a class="btn<?= $p['highlight'] ? '' : ' is-quiet' ?>" href="/signup?plan=<?= e($p['uid']) ?>"><?= $p['trial_days'] && $p['monthly'] ? 'Try it for ' . $p['trial_days'] . ' days' : 'Choose ' . e($p['name']) ?></a><?php endif ?>
<ul>
<li><?= $l['books'] === null ? 'Unlimited flipbooks' : $l['books'] . ' flipbook' . ($l['books'] === 1 ? '' : 's') ?></li>
<li><?= $l['pages'] === null ? 'Any number of pages' : 'Up to ' . number_format($l['pages']) . ' pages each' ?></li>
<li><?= $size($l['storage']) ?></li>
<li><?= $l['members'] === null ? 'Any number of people' : ($l['members'] === 1 ? '1 person' : $l['members'] . ' people') ?></li>
<?php if ($more !== null): ?></ul><p class="plan-plus">Everything in <?= e($prev['name']) ?><?= $more ? ', plus' : '' ?></p><ul><?php endif ?>
<?php foreach (Defaults::FEATURES as $k => $n): if (in_array($k, $more ?? $p['features'], true)): ?><li><?= e($n) ?></li><?php endif; endforeach ?>
</ul>
</article>
<?php $prev = $p; endforeach ?>
</div>
</div>
