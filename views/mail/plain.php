<?php /** @var string $subject @var array $lines @var ?array $button @var array $rows @var array $as the customer it comes from @var string $code */
use Cut\Core\App; $accent = ($as['accent'] ?? '') ?: App::setting('accent'); ?>
<!doctype html><html lang="en"><head><meta charset="utf-8"><title><?= e($subject) ?></title></head>
<body style="margin:0;background:#eef1ee;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#10201b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px"><tr><td style="padding:32px">
<p style="margin:0 0 24px;font-weight:600;color:<?= e($accent) ?>"><?= e($as['name'] ?? App::name()) ?></p>
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3"><?= e($subject) ?></h1>
<?php if (isset($code)): ?><p style="margin:24px 0;font-size:36px;line-height:1.2;font-weight:700;letter-spacing:6px"><?= e($code) ?></p><?php endif ?>
<?php foreach ($lines as $l): ?><p style="margin:0 0 14px;font-size:16px;line-height:1.55;color:#33433d"><?= e($l) ?></p><?php endforeach ?>
<?php if ($rows): ?><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 14px;font-size:15px"><?php foreach ($rows as [$k, $v]): ?><tr><td style="padding:8px 12px 8px 0;border-top:1px solid #dde3df;color:#4a5a54;vertical-align:top"><?= e($k) ?></td><td style="padding:8px 0;border-top:1px solid #dde3df;vertical-align:top"><?= nl2br(e($v)) ?></td></tr><?php endforeach ?></table><?php endif ?>
<?php if ($button): ?><p style="margin:24px 0 0"><a href="<?= e($button[1]) ?>" style="display:inline-block;background:<?= e($accent) ?>;color:#ffffff;text-decoration:none;font-weight:600;font-size:16px;padding:12px 22px;border-radius:8px"><?= e($button[0]) ?></a></p><?php endif ?>
</td></tr></table></td></tr></table></body></html>
