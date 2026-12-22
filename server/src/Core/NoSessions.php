<?php
declare(strict_types=1);

namespace SnowDay\Core;

/** Until P-05: nobody is ever signed in, so every call that needs an account answers 401. */
final class NoSessions implements Sessions
{
    public function current(Request $request): ?Caller
    {
        return null;
    }

    public function csrfIsGood(Request $request, Caller $caller): bool
    {
        return false;
    }
}
