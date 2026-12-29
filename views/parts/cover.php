<?php
/** One catalogue on a shelf, at its true size relative to the others. @var array $c @var float $scale px per mm */
$w = $c['trim'][0] ?? 210; $h = $c['trim'][1] ?? round(210 / max(.2, $c['ratio']));
$mm = $c['trim'] ? round($c['trim'][0]) . ' × ' . round($c['trim'][1]) . ' mm' : '';
?>
<a class="tome" href="<?= e($c['url']) ?>?s=<?= e($from ?? 'shelf') ?>" style="--w:<?= round($w) ?>;--h:<?= round($h) ?>;--tint:<?= e($c['tint'] ?: '#c9d1cc') ?>"<?= !empty($blank) ? ' target="_blank" rel="noopener"' : '' ?>>
<span class="tome-box"><span class="tome-book"><img src="<?= e($c['cover']) ?>" alt="" loading="lazy" decoding="async"></span></span>
<span class="tome-text"><b><?= e($c['title']) ?></b><span><?= e($c['by'] ?? ($c['pages'] . ' pages')) ?></span><?php if ($mm): ?><small><?= $mm ?></small><?php endif ?></span>
</a>
