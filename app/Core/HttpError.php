<?php
declare(strict_types=1);

namespace Cut\Core;

/** Stops the request with a status code and a message that is safe to show. */
final class HttpError extends \RuntimeException
{
    public function __construct(public readonly int $status, string $message = '', public readonly array $extra = [])
    {
        parent::__construct($message !== '' ? $message : (self::TEXT[$status] ?? 'Something went wrong'));
    }

    private const TEXT = [400 => 'That request was not understood', 401 => 'Please sign in', 402 => 'Your plan does not include this', 403 => 'You do not have access to this', 404 => 'Not found', 409 => 'That conflicts with something that already exists', 413 => 'That file is too large', 419 => 'Your session expired. Reload the page and try again', 422 => 'Check the highlighted fields', 429 => 'Too many attempts. Wait a minute and try again', 503 => 'Temporarily unavailable'];
}
