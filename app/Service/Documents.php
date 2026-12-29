<?php
declare(strict_types=1);

namespace Cut\Service;

use Cut\Core\Crypto;

/** Links to invoices that can be opened without signing in. */
final class Documents
{
    public static function key(string $uid): string
    {
        return substr(Crypto::hash($uid, 'invoice'), 0, 24);
    }
}
