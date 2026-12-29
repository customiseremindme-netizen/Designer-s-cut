<?php use Cut\Core\{App, Auth, View};
echo View::render('parts/head', ['title' => 'Sign in, ' . App::name(), 'plain' => true, 'body' => 'is-door']); ?>
<div class="gatehouse"><form method="post" class="slip" action="/login"><h1>Sign in</h1>
<?php if ($err): ?><p class="err is-form" role="alert"><?= e($err) ?></p><?php endif ?>
<input type="hidden" name="_csrf" value="<?= e(Auth::csrf()) ?>"><input type="hidden" name="next" value="<?= e($next) ?>">
<?= View::render('parts/field', ['name' => 'email', 'label' => 'Email', 'type' => 'email', 'value' => $email, 'auto' => 'username', 'required' => true, 'focus' => !$email]) ?>
<?= View::render('parts/field', ['name' => 'password', 'label' => 'Password', 'type' => 'password', 'auto' => 'current-password', 'required' => true, 'focus' => (bool) $email]) ?>
<button class="btn is-wide">Sign in</button>
<p class="slip-foot"><a class="link" href="/forgot">Forgot password</a><?php if (App::setting('signup') !== 'closed'): ?><a class="link" href="/signup">Create an account</a><?php endif ?></p></form>
<?= View::render('parts/door') ?></div>
<?= View::render('parts/foot', ['plain' => true]) ?>
