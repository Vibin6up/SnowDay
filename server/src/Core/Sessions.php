<?php
declare(strict_types=1);

namespace SnowDay\Core;

/** Sign-in as the rest of the server sees it. P-05 builds the real one; the offline edition can bring its own (D61). */
interface Sessions
{
    /** The signed-in caller, or null when there is no session, or it has ended, or the account may not be used. */
    public function current(Request $request): ?Caller;

    /** Does the X-SD-CSRF header belong to this session? Asked for every call that changes something. */
    public function csrfIsGood(Request $request, Caller $caller): bool;
}
