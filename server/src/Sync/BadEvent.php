<?php
declare(strict_types=1);

namespace SnowDay\Sync;

/** Thrown while reading one event of a batch: the message is the refusal code. Only that event is refused. */
final class BadEvent extends \RuntimeException
{
}
