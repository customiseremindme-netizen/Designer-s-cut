<?php /* The mat beside the sign-in forms, with a real catalogue on it when there is one. */
$c = \Cut\Http\Front::featured(1)[0] ?? null; $card = $c ? \Cut\Service\Books::card($c[0], $c[1]) : null; ?>
<aside class="door mat" aria-hidden="true"<?= $card && $card['tint'] ? ' style="--mat:' . e($card['tint']) . ';--mat-ink:' . ink_on($card['tint']) . '"' : '' ?>><?php if ($card): ?><span class="tome-box"><span class="tome-book"><img src="<?= e($card['cover']) ?>" alt=""></span></span><?php endif ?></aside>
