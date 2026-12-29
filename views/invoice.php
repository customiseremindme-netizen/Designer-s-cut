<?php
/** A printable invoice or receipt. @var array $p payment row */
use Cut\Core\Request;
use Cut\Service\Billing;
$o = Billing::paymentOut($p); $s = jdec($p['seller']); $b = jdec($p['buyer']); $c = $o['currency'];
$tax = $o['tax'] !== []; $kind = $tax ? 'Tax invoice' : 'Receipt';
$words = static function (int $minor): string {
    $ones = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
    $tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
    $two = static fn (int $n) => $n < 20 ? $ones[$n] : trim($tens[intdiv($n, 10)] . ' ' . $ones[$n % 10]);
    $say = static function (int $n) use (&$say, $two, $ones): string {
        foreach ([[10000000, 'crore'], [100000, 'lakh'], [1000, 'thousand'], [100, 'hundred']] as [$u, $w]) {
            if ($n >= $u) {
                return trim($say(intdiv($n, $u)) . " $w " . $say($n % $u));
            }
        }
        return $two($n);
    };
    $r = intdiv($minor, 100); $q = $minor % 100;
    return ucfirst(trim(($r ? $say($r) : 'zero') . ' rupees' . ($q ? ' and ' . $two($q) . ' paise' : '') . ' only'));
};
$party = static function (array $x): void { ?>
<strong><?= e($x['name'] ?? '') ?></strong><?php if (!empty($x['address'])): ?><span><?= nl2br(e($x['address'])) ?></span><?php endif ?><?php if (!empty($x['state'])): ?><span><?= e($x['state']) ?></span><?php endif ?><?php if (!empty($x['gstin'])): ?><span>GSTIN <?= e($x['gstin']) ?></span><?php endif ?><?php
};
$n = Request::$nonce;
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title><?= e($kind . ' ' . $o['number']) ?></title><link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>
@font-face{font-family:Mona;src:url(/assets/fonts/mona-text.woff2) format("woff2");font-weight:200 900}@font-face{font-family:Mona;src:url(/assets/fonts/mona-ext.woff2) format("woff2");font-weight:200 900;unicode-range:U+0100-02BA,U+20B9}
*{box-sizing:border-box}body{margin:0;background:#e9edea;color:#10201b;font:400 15px/1.5 Mona,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.sheet{width:min(794px,calc(100% - 24px));margin:24px auto;padding:clamp(24px,7vw,64px);background:#fff;border-radius:6px;box-shadow:0 24px 60px -40px rgb(16 32 27/.6)}
.head{display:flex;justify-content:space-between;gap:32px;flex-wrap:wrap}.head h1{margin:0;font-size:28px;letter-spacing:-.02em;line-height:1.1}.head dl{margin:0;display:grid;grid-template-columns:auto auto;gap:3px 18px;align-content:start}dt{color:#4a5a54}dd{margin:0;text-align:right;font-weight:560;font-feature-settings:"tnum"}
.parties{display:grid;grid-template-columns:1fr 1fr;gap:32px;margin:44px 0}.parties div{display:grid;gap:2px;align-content:start}.parties small{font-size:14px;color:#4a5a54;margin-bottom:4px}.parties strong{font-weight:640}
table{width:100%;border-collapse:collapse;font-feature-settings:"tnum"}th{text-align:left;font-weight:560;color:#4a5a54;padding:0 0 9px;border-bottom:1px solid #10201b}td{padding:14px 0;border-bottom:1px solid #dde3df;vertical-align:top}th:last-child,td:last-child{text-align:right}td small{display:block;color:#4a5a54;font-size:14px}
.sum{margin:18px 0 0 auto;width:min(100%,330px);display:grid;grid-template-columns:1fr auto;gap:7px 24px}.sum .all{font-weight:660;font-size:19px;padding-top:9px;border-top:1px solid #10201b}.sum .all.r{margin-left:-24px;padding-left:24px}.r{text-align:right;font-feature-settings:"tnum"}
.words{margin:26px 0 0}.fine{margin:40px 0 0;color:#4a5a54;font-size:14px}
.bar{display:flex;justify-content:center;padding:22px 0 0}.bar button{font:inherit;font-weight:600;min-height:46px;padding:10px 22px;border:0;border-radius:10px;background:#10201b;color:#fff;cursor:pointer}
@media(max-width:560px){.parties{grid-template-columns:1fr;gap:24px}}@media print{body{background:#fff}.bar{display:none}.sheet{width:auto;margin:0;padding:0;box-shadow:none}@page{size:A4;margin:18mm}}
</style>
</head>
<body>
<p class="bar" style="margin:0"><button type="button" id="p">Print or save as PDF</button></p>
<main class="sheet">
<div class="head"><h1><?= $kind ?></h1><dl><dt>Number</dt><dd><?= e($o['number']) ?></dd><dt>Date</dt><dd><?= e(day_label((int) $o['paid_at'])) ?></dd><dt>Paid by</dt><dd><?= e($o['method']) ?></dd></dl></div>
<div class="parties"><div><small>From</small><?php $party($s) ?></div><div><small>To</small><?php $party($b) ?><?php if ($tax && (($b['state'] ?? '') ?: ($s['state'] ?? ''))): ?><span>Place of supply: <?= e(($b['state'] ?? '') ?: $s['state']) ?></span><?php endif ?></div></div>
<table><thead><tr><th>Description</th><?php if ($tax): ?><th>SAC</th><?php endif ?><th>Amount</th></tr></thead><tbody><tr><td><?= e($o['plan']) ?> plan, <?= $o['cycle'] === 'yearly' ? 'yearly' : 'monthly' ?><small><?= $o['from'] && $o['to'] ? e(day_label($o['from']) . ' to ' . day_label($o['to'])) : '' ?></small></td><?php if ($tax): ?><td><?= e($s['sac'] ?? '') ?></td><?php endif ?><td><?= money($o['net'], $c, true) ?></td></tr></tbody></table>
<div class="sum"><?php if ($tax): ?><span>Taxable value</span><span class="r"><?= money($o['net'], $c, true) ?></span><?php foreach ($o['tax'] as [$l, $v]): ?><span><?= e($l) ?></span><span class="r"><?= money((int) $v, $c, true) ?></span><?php endforeach ?><?php endif ?><span class="all">Total paid</span><span class="all r"><?= money($o['amount'], $c, true) ?></span></div>
<?php if ($c === 'INR'): ?><p class="words"><?= e($words($o['amount'])) ?></p><?php endif ?>
<p class="fine"><?php if ($o['note']): ?>Reference: <?= e($o['note']) ?><br><?php endif ?><?php if ($tax): ?>Tax is not payable on reverse charge. <?php endif ?>This document was made by computer and needs no signature.</p>
</main>
<script nonce="<?= $n ?>">document.getElementById('p').onclick=function(){print()}</script>
</body></html>
