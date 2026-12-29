<?php use Cut\Core\{App, Auth, View}; use Cut\Http\Front;
echo View::render('parts/head', ['title' => 'Create an account, ' . App::name(), 'plain' => true, 'body' => 'is-door']);
$cur = App::setting('currency'); ?>
<div class="gatehouse">
<?php if ($done): ?><div class="slip"><h1>You are on the list</h1><p><?= e(Front::content('pending_text')) ?></p><p class="slip-foot"><a class="link" href="/">Back to the start</a></p></div>
<?php elseif ($mode === 'closed'): ?><div class="slip"><h1>New accounts are by invitation</h1><p>Contact us and we will set up a space for your brand.</p><p class="slip-foot"><?php if ($m = App::setting('contact_email')): ?><a class="btn" href="mailto:<?= e($m) ?>">Email us</a><?php endif ?></p></div>
<?php else: ?>
<form method="post" class="slip" action="/signup" novalidate><h1><?= e(Front::content('signup_title')) ?></h1><p class="sub"><?= e(Front::content('signup_text')) ?></p>
<?php if (isset($errs['form'])): ?><p class="err is-form" role="alert"><?= e($errs['form']) ?></p><?php endif ?>
<input type="hidden" name="_csrf" value="<?= e(Auth::csrf()) ?>">
<p class="trap" aria-hidden="true"><label>Website <input name="website" tabindex="-1" autocomplete="off"></label></p>
<?= View::render('parts/field', ['name' => 'brand', 'label' => 'Brand or business name', 'value' => $v['brand'], 'auto' => 'organization', 'required' => true, 'err' => $errs['brand'] ?? null, 'focus' => true]) ?>
<?= View::render('parts/field', ['name' => 'handle', 'label' => 'Your link', 'value' => $v['handle'], 'before' => parse_url(App::baseUrl(), PHP_URL_HOST) . '/', 'err' => $errs['handle'] ?? null, 'hint' => 'You can change this later, or use your own domain.']) ?>
<div class="pair"><?= View::render('parts/field', ['name' => 'name', 'label' => 'Your name', 'value' => $v['name'], 'auto' => 'name', 'required' => true, 'err' => $errs['name'] ?? null]) ?>
<?= View::render('parts/field', ['name' => 'email', 'label' => 'Email', 'type' => 'email', 'value' => $v['email'], 'auto' => 'username', 'required' => true, 'err' => $errs['email'] ?? null]) ?></div>
<?= View::render('parts/field', ['name' => 'password', 'label' => 'Password', 'type' => 'password', 'auto' => 'new-password', 'required' => true, 'min' => 10, 'err' => $errs['password'] ?? null, 'hint' => 'At least 10 characters.']) ?>
<?php if (count($plans) > 1): ?><fieldset class="pick"><legend>Plan</legend><?php foreach ($plans as $p): ?><label><input type="radio" name="plan" value="<?= e($p['uid']) ?>"<?= $v['plan'] === $p['uid'] ? ' checked' : '' ?>><span><b><?= e($p['name']) ?></b><small><?= $p['monthly'] ? money($p['monthly'], $cur) . ' a month' . ($p['trial_days'] ? ', first ' . $p['trial_days'] . ' days free' : '') : 'Free' ?></small></span></label><?php endforeach ?></fieldset><?php elseif ($plans): ?><input type="hidden" name="plan" value="<?= e($plans[0]['uid']) ?>"><?php endif ?>
<button class="btn is-wide">Create account</button>
<p class="slip-foot"><span>Already have one? <a class="link" href="/login">Sign in</a></span></p></form>
<?php endif ?>
<?= View::render('parts/door') ?></div>
<?= View::render('parts/foot', ['plain' => true]) ?>
