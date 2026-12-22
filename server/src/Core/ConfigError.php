<?php
declare(strict_types=1);

namespace SnowDay\Core;

/** The private config is missing, unsafe or unfinished. The message goes to the log and never holds a value from the file. */
final class ConfigError extends \RuntimeException
{
}
