<?php use Cut\Core\{App, Auth, View};
echo View::render('parts/head', ['title' => 'Forgot password, ' . App::name(), 'plain' => true, 'body' => 'is-door']); ?>
<div class="gatehouse"><form method="post" class="slip" action="/forgot"><h1>Forgot password</h1>
<?php if ($sent): ?><p>If that email has an account, a link to set a new password is on its way. It works for one hour.</p><p class="slip-foot"><a class="link" href="/login">Back to sign in</a></p>
<?php else: ?><?php if ($err): ?><p class="err is-form" role="alert"><?= e($err) ?></p><?php endif ?>
<input type="hidden" name="_csrf" value="<?= e(Auth::csrf()) ?>">
<?= View::render('parts/field', ['name' => 'email', 'label' => 'Email', 'type' => 'email', 'auto' => 'username', 'required' => true, 'focus' => true]) ?>
<button class="btn is-wide">Send the link</button><p class="slip-foot"><a class="link" href="/login">Back to sign in</a></p><?php endif ?></form>
<?= View::render('parts/door') ?></div>
<?= View::render('parts/foot', ['plain' => true]) ?>
