<?php
declare(strict_types=1);

namespace SnowDay\Classes;

use SnowDay\Core\{App, Db};

/**
 * Which school somebody belongs to, and the pilot fence that hangs on it (finding A3). The owner says it, in one of two ways: a school has
 * endings for staff and for students (school_endings), or a teacher's row is marked "In the pilot: <school>" (school_people). What the
 * addresses look like decides nothing else, but for one old habit: a teacher's domain that equals a student ending, or stands above it
 * (school.example over student.school.example), counts as that school also without a staff ending, when it fits one school only.
 *
 * Made for one reply or one transaction: the endings are read once.
 */
final class Schools
{
    /** @var list<array{domain: string, outcome: string, ending: bool, school: int}>|null the endings for students and staff */
    private ?array $endings = null;
    /** @var array<int,string> */
    private array $names = [];

    public function __construct(private readonly Db $db)
    {
    }

    /** @return list<array{domain: string, outcome: string, ending: bool, school: int}> */
    private function endings(): array
    {
        if ($this->endings === null) {
            $this->names = array_column($this->db->all('SELECT id, name FROM schools ORDER BY id'), 'name', 'id');
            // An ending nobody put into a school is one of its own, under a number no school has.
            $this->endings = array_map(fn (array $r): array => ['domain' => $r['domain'], 'outcome' => $r['outcome'], 'ending' => $r['local_pattern'] === null, 'school' => (int) ($r['school_id'] ?? -$r['id'])],
                $this->db->all("SELECT r.id, r.domain, r.outcome, r.local_pattern, e.school_id FROM domain_rules r LEFT JOIN school_endings e ON e.rule_id = r.id WHERE r.outcome IN ('student', 'staff') ORDER BY r.id"));
        }
        return $this->endings;
    }

    /** The school the owner or a picture card gave this account, or null. */
    private function marked(int $userId): ?int
    {
        $row = $this->db->one('SELECT school_id FROM school_people WHERE user_id = ?', [$userId]);
        return $row === null ? null : (int) $row['school_id'];
    }

    /**
     * The schools of a grown-up. Only an approved teacher has any: a parent has none, whatever the address says. The owner's mark counts
     * alone; then the staff ending of exactly this address, which must be a school's Google account; then the old habit.
     * @param array<string,mixed> $u id, role, approval, status, hd, email_domain
     * @return list<int>
     */
    public function ofAdult(array $u): array
    {
        if ($u['role'] !== 'teacher' || $u['approval'] !== 'approved' || $u['status'] !== 'active') {
            return [];
        }
        $marked = $this->marked((int) $u['id']);
        if ($marked !== null) {
            return [$marked];
        }
        if ($u['hd'] === null) {
            return [];
        }
        $all = $this->endings();
        $staff = array_filter($all, fn (array $e): bool => $e['outcome'] === 'staff' && $e['ending'] && $e['domain'] === $u['email_domain']);
        if ($staff) {
            return self::ids($staff);
        }
        // A district's office stands above several schools: then the address does not say which, and the owner has to.
        $below = self::ids(array_filter($all, fn (array $e): bool => $e['outcome'] === 'student' && JoinCalls::sameSchool($e['domain'], $u['hd'])));
        return count($below) === 1 ? $below : [];
    }

    /** Is this adult's address exactly one of the staff endings the owner typed? @param array<string,mixed> $u hd, email_domain */
    public function isStaff(array $u): bool
    {
        return $u['hd'] !== null && array_filter($this->endings(), fn (array $e): bool => $e['outcome'] === 'staff' && $e['ending'] && $e['domain'] === $u['email_domain']) !== [];
    }

    /**
     * The schools of a child: the one that came with the picture card, else the one of the student ending that fits the Google account. A card
     * from before schools has the domain of its teacher. Empty: nobody has said, as for a child the owner let in by address.
     * @param array<string,mixed> $u id, auth_type, hd, email_domain
     * @return list<int>
     */
    public function ofChild(array $u): array
    {
        $marked = $this->marked((int) $u['id']);
        if ($marked !== null) {
            return [$marked];
        }
        $at = array_filter([$u['email_domain'], $u['hd']]);
        $own = array_filter($this->endings(), fn (array $e): bool => $e['outcome'] === 'student' && in_array($e['domain'], $at, true));
        return self::ids($own || $u['auth_type'] !== 'roster' || $u['hd'] === null ? $own : array_filter($this->endings(),
            fn (array $e): bool => $e['outcome'] === 'staff' && $e['ending'] ? $e['domain'] === $u['hd'] : JoinCalls::sameSchool($e['domain'], $u['hd'])));
    }

    /** @param array<array{school: int}> $endings @return list<int> */
    private static function ids(array $endings): array
    {
        return array_values(array_unique(array_column($endings, 'school')));
    }

    /** What the owner's page shows on a teacher's row. @return array{id: ?string, names: list<string>} id: only when it was marked by hand */
    public function shown(array $u): array
    {
        $this->endings();
        $marked = $u['role'] === 'teacher' ? $this->marked((int) $u['id']) : null;
        return ['id' => $marked === null ? null : (string) $marked, 'names' => array_values(array_filter(array_map(fn (int $id): ?string => $this->names[$id] ?? null, $marked === null ? $this->ofAdult($u) : [$marked])))];
    }

    // ---------- the fence. It stands while the owner's switch says "pilot" (INTERFACE.md) ----------

    public static function isFenced(App $app): bool
    {
        return $app->flags->get('student_signup') !== 'open';
    }

    /** May children with picture cards be made in a class of this grown-up? */
    public function mayAdd(App $app, array $owner): bool
    {
        return !self::isFenced($app) || $owner['role'] === 'owner' || $this->ofAdult($owner) !== [] || $this->isHome($owner);
    }

    /** A parent for whom the owner opened classes at home (D108), from a school that is in: as before schools had names. Then the parent's agreement decides. */
    private function isHome(array $owner): bool
    {
        return $owner['role'] === 'parent' && ClassCalls::homeIsOpen($this->db, (int) $owner['id'])
            && array_filter($this->endings(), fn (array $e): bool => $e['outcome'] === 'student' && JoinCalls::sameSchool($e['domain'], $owner['hd'])) !== [];
    }

    /**
     * May this child come into a class of this grown-up? A child whose school is known goes only into a class of that school. A class at home
     * is not asked here: there the parent's agreement decides, and a child in a school class cannot come at all (Enrollments, Agreement).
     */
    public function mayTake(App $app, array $owner, array $child): bool
    {
        if (!self::isFenced($app) || $owner['role'] === 'owner' || $owner['role'] === 'parent') {
            return true;
        }
        $of = $this->ofChild($child);
        return $of === [] || array_intersect($of, $this->ofAdult($owner)) !== [];
    }

    /** Is a child of one of the class's own school's other endings, for the lock "only accounts from our school"? */
    public function share(array $owner, array $child): bool
    {
        return array_intersect($this->ofChild($child), $this->ofAdult($owner)) !== [];
    }

    /** One sentence for the teacher who was refused: what to ask the owner for, word for word. $self: the class is the caller's own. */
    public static function whatToAsk(array $owner, bool $self): string
    {
        $ask = 'Ask the owner of Snow Day: ';
        return match (true) {
            $owner['role'] === 'parent' => 'Children cannot be added from a parent account. If you teach at a school of the pilot, ask the owner of Snow Day: “Please make my account a teacher account and put it in our school.”',
            !$self => $ask . '“Please open the row of the teacher this class belongs to under People, and set In the pilot to our school.”',
            $owner['approval'] !== 'approved' => $ask . '“Please approve my account again.”',
            $owner['hd'] !== null => $ask . "“Please add {$owner['hd']} to our school as a teacher ending, or open my row under People and set In the pilot to our school.”",
            default => $ask . '“I use a personal address. Please open my row under People and set In the pilot to our school.”',
        };
    }
}
