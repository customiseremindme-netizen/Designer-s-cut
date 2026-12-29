<?php /** @var string $name @var string $label */ $type ??= 'text'; $value ??= ''; $err ??= null; $id = 'f-' . $name; ?>
<div class="field"><label for="<?= $id ?>"><?= e($label) ?></label>
<?php if (!empty($before)): ?><span class="field-pre"><span><?= e($before) ?></span><?php endif ?>
<input id="<?= $id ?>" name="<?= e($name) ?>" type="<?= $type ?>" value="<?= e($value) ?>"<?= !empty($auto) ? ' autocomplete="' . e($auto) . '"' : '' ?><?= !empty($required) ? ' required' : '' ?><?= !empty($min) ? ' minlength="' . $min . '"' : '' ?><?= $err ? ' aria-invalid="true" aria-describedby="' . $id . '-e"' : (!empty($hint) ? ' aria-describedby="' . $id . '-h"' : '') ?><?= !empty($focus) ? ' autofocus' : '' ?>>
<?php if (!empty($before)): ?></span><?php endif ?>
<?php if ($err): ?><p class="err" id="<?= $id ?>-e"><?= e($err) ?></p><?php elseif (!empty($hint)): ?><p class="hint" id="<?= $id ?>-h"><?= e($hint) ?></p><?php endif ?></div>
