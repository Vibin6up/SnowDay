<?php
declare(strict_types=1);

namespace SnowDay\Owner;

use SnowDay\Auth\Accounts;
use SnowDay\Core\Db;

/**
 * How many accounts there are on email endings. Numbers only: nothing about any one student (D32). All endings are counted
 * together from the indexes ix_users_ending and ix_users_workspace, not one query for each rule.
 */
final class EndingCounts
{
    private const GROWN_UPS = "role IN ('teacher', 'parent', 'owner') AND status <> 'deleted'";
    public const NONE = ['owner' => 0, 'teachers' => 0, 'parents' => 0, 'waiting' => 0, 'denied' => 0, 'students' => 0, 'picture_students' => 0];

    /** @var array<string,array> accounts that are alike, by what they share */
    private array $groups = [];
    /** @var list<array> grown-ups whose address Google does not vouch for. No rule reaches them, but they do use the ending */
    private array $unsure = [];

    /** @param list<string> $domains */
    public function __construct(private readonly Db $db, array $domains)
    {
        $domains = array_values(array_unique($domains));
        if (!$domains) {
            return;
        }
        $marks = implode(', ', array_fill(0, count($domains), '?'));
        foreach (['email_domain', 'hd'] as $column) {
            foreach ($db->all("SELECT email_domain, hd, role, approval, COUNT(*) AS n FROM users WHERE $column IN ($marks) AND status <> 'deleted'
                GROUP BY email_domain, hd, role, approval", $domains) as $g) {
                $this->groups[json_encode([$g['email_domain'], $g['hd'], $g['role'], $g['approval']])] = $g;        // found twice is one group
            }
        }
        $this->unsure = $db->all('SELECT email, hd, role, approval, 1 AS n FROM users WHERE ' . self::GROWN_UPS . ' AND email_domain IS NULL AND email IS NOT NULL');
    }

    /**
     * @param bool $exact the address itself, not the school's Workspace around it
     * @return array<string,int> the keys of NONE. "picture_students" are children without a Google account in a class of that school
     */
    public function on(string $domain, bool $exact): array
    {
        $out = self::NONE;
        foreach ($this->groups as $g) {
            if ($g['role'] === 'student' && $g['email_domain'] === null) {
                $out['picture_students'] += $g['hd'] === $domain ? (int) $g['n'] : 0;
            } elseif ($g['email_domain'] === $domain || (!$exact && $g['hd'] === $domain)) {
                $out[self::kind($g)] += (int) $g['n'];
            }
        }
        foreach ($exact ? [] : $this->unsure as $u) {
            $out[self::kind($u)] += (int) ($u['hd'] !== $domain && str_ends_with($u['email'], "@$domain"));
        }
        return $out;
    }

    /** The grown-ups a pattern fits. Students cannot be counted that way, because their addresses are not kept. */
    public function fitting(string $domain, string $pattern): array
    {
        $out = self::NONE;
        $select = 'SELECT id, email, hd, role, approval FROM users WHERE ' . self::GROWN_UPS;
        $all = $this->db->all("$select AND email_domain = ? UNION $select AND hd = ?", [$domain, $domain]);
        foreach ([...$all, ...array_filter($this->unsure, fn (array $u): bool => $u['hd'] !== $domain && str_ends_with($u['email'], "@$domain"))] as $u) {
            // No address yet: a student until now. Better one too many in the question.
            $out[self::kind($u)] += (int) ($u['email'] === null || Accounts::fits($pattern, $u['email']));
        }
        return $out;
    }

    private static function kind(array $u): string
    {
        return match (true) {
            $u['role'] === 'student' => 'students',
            $u['role'] === 'owner' => 'owner',
            $u['approval'] === 'pending' => 'waiting',
            $u['approval'] === 'revoked' => 'denied',
            default => $u['role'] . 's',
        };
    }
}
