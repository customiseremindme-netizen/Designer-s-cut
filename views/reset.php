<?php use Cut\Core\{App, Auth, Request, View};
echo View::render('parts/head', ['title' => 'Choose a password, ' . App::name(), 'plain' => true, 'body' => 'is-door']); ?>
<div class="gatehouse">
<?php if (!$user): ?><div class="slip"><h1>This link no longer works</h1><p>It may have been used already or run out. Ask for a new one.</p><p class="slip-foot"><a class="btn" href="/forgot">Send a new link</a></p></div>
<?php else: ?><form method="post" class="slip" action="<?= e(Request::path()) ?>"><h1>Choose a password</h1><p class="sub">For <?= e($user['email']) ?></p>
<input type="hidden" name="_csrf" value="<?= e(Auth::csrf()) ?>"><input type="text" name="username" value="<?= e($user['email']) ?>" autocomplete="username" hidden>
<?= View::render('parts/field', ['name' => 'password', 'label' => 'Password', 'type' => 'password', 'auto' => 'new-password', 'required' => true, 'min' => 10, 'err' => $err, 'hint' => 'At least 10 characters.', 'focus' => true]) ?>
<button class="btn is-wide">Save and sign in</button></form><?php endif ?>
<?= View::render('parts/door') ?></div>
<?= View::render('parts/foot', ['plain' => true]) ?>
