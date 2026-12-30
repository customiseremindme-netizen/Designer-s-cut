<?php /** @var array $checks @var bool $blocked @var array $v @var array $errs */ use Cut\Core\View;
$cover = @file_get_contents(CUT_ROOT . '/resources/samples/ghatam/01_m.webp'); ?>
<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Set up your catalogue platform</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="<?= asset('build/site.css') ?>"></head>
<body class="is-door"><header class="top"><span class="brand"><?= View::render('mark', ['size' => 30]) ?><span>Designer’s Cut</span></span></header>
<main id="main"><div class="gatehouse">
<form method="post" class="slip" action="/install"><h1>Set up your platform</h1><p class="sub">This takes a minute and happens once.</p>
<?php if (isset($errs['form'])): ?><p class="err is-form" role="alert"><?= e($errs['form']) ?></p><?php endif ?>
<ul class="checks"><?php foreach ($checks as $c): if ($c['ok'] && !$blocked) { continue; } ?><li class="<?= $c['ok'] ? 'is-ok' : ($c['must'] ? 'is-bad' : 'is-warn') ?>"><b><?= e($c['name']) ?></b><span><?= $c['ok'] ? 'Ready' : e($c['text']) ?></span></li><?php endforeach ?></ul>
<?php if (!$blocked): ?>
<?= View::render('parts/field', ['name' => 'site', 'label' => 'Website name', 'value' => $v['site'], 'required' => true, 'err' => $errs['site'] ?? null, 'focus' => true]) ?>
<div class="pair"><?= View::render('parts/field', ['name' => 'name', 'label' => 'Your name', 'value' => $v['name'], 'auto' => 'name', 'required' => true, 'err' => $errs['name'] ?? null]) ?>
<?= View::render('parts/field', ['name' => 'email', 'label' => 'Email', 'type' => 'email', 'value' => $v['email'], 'auto' => 'username', 'required' => true, 'err' => $errs['email'] ?? null]) ?></div>
<?= View::render('parts/field', ['name' => 'password', 'label' => 'Password', 'type' => 'password', 'auto' => 'new-password', 'required' => true, 'min' => 10, 'err' => $errs['password'] ?? null, 'hint' => 'At least 10 characters.']) ?>
<details class="more"<?= isset($errs['db']) ? ' open' : '' ?>><summary>Database</summary>
<div class="pick is-row"><label><input type="radio" name="driver" value="sqlite"<?= $v['driver'] === 'sqlite' ? ' checked' : '' ?><?= extension_loaded('pdo_sqlite') ? '' : ' disabled' ?>><span><b>Built in</b><small>Nothing to set up. Right for most studios.</small></span></label><label><input type="radio" name="driver" value="mysql"<?= $v['driver'] === 'mysql' ? ' checked' : '' ?><?= extension_loaded('pdo_mysql') ? '' : ' disabled' ?>><span><b>MySQL</b><small>For very busy sites. Create an empty database first.</small></span></label></div>
<div class="pair"><?= View::render('parts/field', ['name' => 'db', 'label' => 'Database name', 'value' => $v['db'], 'err' => $errs['db'] ?? null]) ?><?= View::render('parts/field', ['name' => 'user', 'label' => 'Database user', 'value' => $v['user']]) ?></div>
<div class="pair"><?= View::render('parts/field', ['name' => 'dbpass', 'label' => 'Database password', 'type' => 'password', 'auto' => 'off']) ?><?= View::render('parts/field', ['name' => 'host', 'label' => 'Server', 'value' => $v['host']]) ?></div><input type="hidden" name="port" value="<?= e($v['port']) ?>">
</details>
<label class="tick"><input type="checkbox" name="samples" value="1"<?= $v['samples'] ? ' checked' : '' ?>><span>Add three sample catalogues. You can remove them in one click.</span></label>
<button class="btn is-wide">Set up</button>
<?php endif ?></form><aside class="door mat" aria-hidden="true"><?php if ($cover): ?><span class="tome-box"><span class="tome-book"><img src="data:image/webp;base64,<?= base64_encode($cover) ?>" alt=""></span></span><?php endif ?></aside></div></main></body></html>
