<?php
use Cut\Core\App; use Cut\Http\Front;
$mail = App::setting('contact_email'); $phone = App::setting('contact_phone'); $note = Front::content('footer_text'); $plain ??= false;
?>
</main>
<?php if (!$plain): ?>
<footer class="foot">
<div class="foot-in">
<p class="foot-name"><?= \Cut\Core\View::render('mark', ['size' => 26]) ?> <?= e(App::name()) ?></p>
<p class="foot-links">
<?php if (App::setting('show_library')): ?><a href="/library">Library</a><?php endif ?>
<?php if (App::setting('show_pricing')): ?><a href="/pricing">Pricing</a><?php endif ?>
<a href="/login">Sign in</a>
<?php foreach (['terms' => 'Terms', 'privacy' => 'Privacy'] as $k => $l): if (trim((string) App::setting($k)) !== ''): ?><a href="/<?= $k ?>"><?= $l ?></a><?php endif; endforeach ?>
<?php if ($mail): ?><a href="mailto:<?= e($mail) ?>"><?= e($mail) ?></a><?php endif ?>
<?php if ($phone): ?><a href="tel:<?= e(preg_replace('/[^\d+]/', '', $phone)) ?>"><?= e($phone) ?></a><?php endif ?>
</p>
<?php if ($note): ?><p class="foot-note"><?= nl2br(e($note)) ?></p><?php endif ?>
</div>
</footer>
<?php endif ?>
<script src="<?= asset('build/site.js') ?>" defer></script>
</body>
</html>
