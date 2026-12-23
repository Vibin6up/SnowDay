<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Core\PrivateConfig;

/**
 * The person Google vouches for. The email address is here in memory only: Accounts writes it for adults and never for a
 * student (D32). toArray(), the part that waits in the database, has only its keyed fingerprint and its domain.
 */
final class Identity
{
    private const GMAIL = ['gmail.com', 'googlemail.com'];
    private const DOMAIN = '/^(?=.{4,190}$)[a-z0-9-]+(\.[a-z0-9-]+)+$/D';

    private function __construct(
        public readonly string $sub,          // Google's number for the account: the identity
        public readonly string $fingerprint,  // 32 bytes
        public readonly ?string $domain,      // null when Google does not vouch for it, see fromClaims()
        public readonly ?string $hd,          // the school's Google Workspace
        public readonly string $name,
        public readonly string $nameSource,
        public readonly string $email,        // "" after fromArray() without one
        public readonly bool $nameIsMail = false,       // the profile's first name is what stands before the @: never show it to children
    ) {
    }

    /** @param array<string,mixed> $claims checked by IdToken */
    public static function fromClaims(array $claims, PrivateConfig $config): self
    {
        $email = is_string($claims['email'] ?? null) ? self::tidy($claims['email']) : '';
        $at = strrpos($email, '@');
        if (!$at || strlen($email) > 254) {
            throw AuthError::of('bad_token');
        }
        $hd = is_string($claims['hd'] ?? null) ? strtolower($claims['hd']) : '';
        $hd = preg_match(self::DOMAIN, $hd) ? $hd : null;
        $domain = substr($email, $at + 1);
        // Anyone can make a Google account with some other address. Only for Workspace and Gmail does Google itself run the
        // mailbox; for the rest the domain proves nothing, so it opens no school and gives no role.
        // The signs are counted as they came: turning them into small letters makes a plain "k" of some look-alikes.
        $sure = ($hd !== null || in_array($domain, self::GMAIL, true)) && preg_match(self::DOMAIN, $domain)
            && !preg_match('/[^\x21-\x7E]/', (string) strrchr(trim($claims['email']), '@'));
        [$name, $source] = Names::fromGoogle($claims['given_name'] ?? null, $claims['family_name'] ?? null, $claims['name'] ?? null);
        return new self($claims['sub'], self::fingerprintOf($email, $config), $sure ? $domain : null, $hd, $name, $source, $email,
            Names::isMailName(is_string($claims['given_name'] ?? null) ? $claims['given_name'] : (is_string($claims['name'] ?? null) ? $claims['name'] : ''),
                is_string($claims['family_name'] ?? null) ? $claims['family_name'] : '', $email));
    }

    /** The fingerprint of an address, for finding an account or presetting a role without keeping the address (D32). */
    public static function fingerprintOf(string $email, PrivateConfig $config): string
    {
        return hash_hmac('sha256', self::tidy($email), $config->get('email_pepper'), true);
    }

    /** For sessions.pre_claims, while the role question is open. */
    public function toArray(): array
    {
        return ['sub' => $this->sub, 'fp' => bin2hex($this->fingerprint), 'domain' => $this->domain, 'hd' => $this->hd,
            'name' => $this->name, 'name_source' => $this->nameSource, 'name_is_mail' => $this->nameIsMail];
    }

    public static function fromArray(array $a, string $email = ''): self
    {
        return new self($a['sub'], (string) hex2bin($a['fp']), $a['domain'], $a['hd'], $a['name'], $a['name_source'], $email, $a['name_is_mail'] ?? false);
    }

    private static function tidy(string $email): string
    {
        return mb_strtolower(trim($email));
    }
}
