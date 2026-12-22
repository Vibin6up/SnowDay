<?php
declare(strict_types=1);

namespace SnowDay\Core;

final class Router
{
    /** @var array<string,Route> */
    private array $routes = [];

    /** @param iterable<Route> $routes */
    public function __construct(iterable $routes)
    {
        foreach ($routes as $route) {
            $name = "$route->method $route->pattern";
            if (isset($this->routes[$name])) {
                throw new \LogicException("$name is there twice.");
            }
            $this->routes[$name] = $route;
        }
    }

    /** Every src/<Folder>/routes.php returns a list of Route, so packages add calls without editing a shared file. */
    public static function fromFolders(string $src): self
    {
        $all = [];
        foreach (glob("$src/*/routes.php") ?: [] as $file) {
            array_push($all, ...require $file);
        }
        return new self($all);
    }

    /** @return array<string,Route> */
    public function all(): array
    {
        return $this->routes;
    }

    /** @return array{Route, array<string,string>}|null the route and the ids in the address */
    public function find(string $method, string $path): ?array
    {
        foreach ($this->routes as $route) {
            if ($route->method === $method && preg_match($route->regex, $path, $m)) {
                return [$route, array_filter($m, is_string(...), ARRAY_FILTER_USE_KEY)];
            }
        }
        return null;
    }
}
