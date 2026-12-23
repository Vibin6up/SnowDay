<?php
declare(strict_types=1);

namespace SnowDay\Auth;

/** Where the public keys that sign Google's tokens come from: Google itself, or a list made by a test. */
interface KeySource
{
    /** The key with this id as PEM text, or null when there is none. */
    public function pem(string $kid): ?string;
}
