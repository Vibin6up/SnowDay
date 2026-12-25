<?php
declare(strict_types=1);

namespace SnowDay\Rt;

use SnowDay\Core\{ApiError, PrivateConfig};

/**
 * Ed25519 single-use realtime ticket signer matching server/rt/ticket.js wire format:
 *   base64url(JSON(claims)) . "." . base64url(ed25519_sig)
 * Zero PII: never includes names, emails, IPs, numeric DB user/class IDs, or question levels.
 */
final class TicketSigner
{
    public const MAX_TTL_SEC = 60;
    public const MAX_TICKET_BYTES = 500;
    public const MAX_ROOM_HARD = 40;
    public const MAX_SKEW_SEC = 5;

    /** Ed25519 ASN.1 SPKI DER header preceding a raw 32-byte public key. */
    private const SPKI_PREFIX = "\x30\x2a\x30\x05\x06\x03\x2b\x65\x70\x03\x21\x00";

    private const ALLOWED_SOCIAL = ['on', 'quiet', 'solo'];
    private const FORBIDDEN_PII_KEYS = [
        'display_name', 'displayName', 'name', 'first_name', 'last_name',
        'email', 'ip', 'db_id', 'user_id', 'question_level', 'grade_level',
    ];

    private string $secretKey;
    private string $kid;
    private int $ttlSec;

    public function __construct(string $secretKey, string $kid = 'k1', int $ttlSec = self::MAX_TTL_SEC)
    {
        if (strlen($secretKey) === SODIUM_CRYPTO_SIGN_SEEDBYTES) {
            $pair = sodium_crypto_sign_seed_keypair($secretKey);
            $secretKey = sodium_crypto_sign_secretkey($pair);
        }
        if (strlen($secretKey) !== SODIUM_CRYPTO_SIGN_SECRETKEYBYTES) {
            throw new \InvalidArgumentException('Ed25519 secret key must be 32-byte seed or 64-byte secret key.');
        }
        if (!preg_match('/^[A-Za-z0-9_-]{1,24}$/D', $kid)) {
            throw new \InvalidArgumentException('Invalid key id.');
        }
        if ($ttlSec < 1 || $ttlSec > self::MAX_TTL_SEC) {
            throw new \InvalidArgumentException('Ticket TTL must be between 1 and 60 seconds.');
        }
        $this->secretKey = $secretKey;
        $this->kid = $kid;
        $this->ttlSec = $ttlSec;
    }

    public static function fromConfig(PrivateConfig $config): self
    {
        $raw = $config->get('rt', 'private_key');
        if (!is_string($raw) || trim($raw) === '' || str_contains($raw, 'CHANGE_ME')) {
            throw new ApiError(503, 'rt_not_configured', 'Live neighborhoods are not switched on right now.');
        }
        $key = self::decodeKeyMaterial($raw);
        $kid = $config->get('rt', 'kid');
        $kid = is_string($kid) && $kid !== '' ? $kid : 'k1';
        $ttl = $config->get('rt', 'ttl_s');
        $ttl = is_int($ttl) ? max(1, min(self::MAX_TTL_SEC, $ttl)) : self::MAX_TTL_SEC;
        return new self($key, $kid, $ttl);
    }

    public static function generateKeypair(): array
    {
        $pair = sodium_crypto_sign_keypair();
        return [
            'secret' => sodium_crypto_sign_secretkey($pair),
            'public' => sodium_crypto_sign_publickey($pair),
        ];
    }

    /** Canonical shared EVENT_KIND table (1..15) matching js/net/proto.js, server/rt/proto.js, street_events.js, and teacher_mod.js. */
    public const EVENT_KIND = [
        'SANTA' => 1,
        'SQUALL' => 2,
        'EYES_UP' => 3,
        'RELEASE' => 4,
        'GATHER' => 5,
        'GO_HOME' => 6,
        'TREE' => 7,
        'QUIET' => 8,
        'UNQUIET' => 9,
        'AURORA' => 10,
        'LANTERN_WALK' => 11,
        'GROUP_SNOWMAN' => 12,
        'GAME_ARROW' => 13,
        'GOAL_FIREWORKS' => 14,
        'KICK' => 15,
    ];

    /** Canonical 16-byte truncated HMAC-SHA256 signature for 0x8B EVENT frames ("SD-EVT1" + 20 B LE struct). */
    public static function signEventSig(string $hmacSecret, int $nid, int $k, int $id, int $seed, int $t0, int $dur, int $arg): string
    {
        $payload = 'SD-EVT1' . pack(
            'VCVVVvC',
            $nid & 0xffffffff,
            $k & 0xff,
            $id & 0xffffffff,
            $seed & 0xffffffff,
            $t0 & 0xffffffff,
            $dur & 0xffff,
            $arg & 0xff,
        );
        return substr(hash_hmac('sha256', $payload, $hmacSecret, true), 0, 16);
    }

    /** Raw 32-byte Ed25519 public key derived from this signer's secret key. */
    public function publicKey(): string
    {
        return sodium_crypto_sign_publickey_from_secretkey($this->secretKey);
    }

    /** Base64 SPKI DER string compatible with Node crypto.createPublicKey / ticket.js loadPublicKeys. */
    public static function publicKeySpkiBase64(string $rawPublicKey): string
    {
        if (strlen($rawPublicKey) !== SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES) {
            throw new \InvalidArgumentException('Ed25519 public key must be 32 bytes.');
        }
        return base64_encode(self::SPKI_PREFIX . $rawPublicKey);
    }

    public function ttlSec(): int
    {
        return $this->ttlSec;
    }

    public function kid(): string
    {
        return $this->kid;
    }

    /**
     * Sign a zero-PII ticket. Rejects forbidden PII keys and strictly clamps vis to 0 unless role === 'staff'.
     *
     * @param array<string,mixed> $input Keys: uid, cid, nid, home_lot, cap, role, vis, social, watch, resident?, calm?, jti?, iat?, exp?
     */
    public function sign(array $input, ?int $nowSec = null): string
    {
        foreach (array_keys($input) as $k) {
            if (in_array((string) $k, self::FORBIDDEN_PII_KEYS, true)) {
                throw new \InvalidArgumentException("Forbidden PII key in ticket: $k");
            }
        }
        $uid = (string) ($input['uid'] ?? '');
        $cid = (string) ($input['cid'] ?? '');
        if (!preg_match('/^[A-Za-z0-9_-]{1,12}$/D', $uid)) {
            throw new \InvalidArgumentException('Invalid ticket uid (must be 1..12 ascii public_id chars).');
        }
        if (!preg_match('/^[A-Za-z0-9_-]{1,24}$/D', $cid)) {
            throw new \InvalidArgumentException('Invalid ticket cid.');
        }
        $nid = $input['nid'] ?? null;
        if (!is_int($nid) || $nid < 0 || $nid > 0xffffffff) {
            throw new \InvalidArgumentException('Invalid ticket nid.');
        }
        $homeLot = $input['home_lot'] ?? 0;
        if (!is_int($homeLot) || $homeLot < 0 || $homeLot > 255) {
            throw new \InvalidArgumentException('Invalid ticket home_lot.');
        }
        $cap = $input['cap'] ?? 10;
        if (!is_int($cap) || $cap < 1 || $cap > self::MAX_ROOM_HARD) {
            throw new \InvalidArgumentException('Invalid ticket cap.');
        }
        $role = $input['role'] ?? 'student';
        if ($role !== 'student' && $role !== 'staff') {
            throw new \InvalidArgumentException('Invalid ticket role.');
        }
        $social = $input['social'] ?? 'on';
        if (!in_array($social, self::ALLOWED_SOCIAL, true)) {
            throw new \InvalidArgumentException('Invalid ticket social mode.');
        }
        $rawVis = self::normalizeVis($input['vis'] ?? 0);
        if ($rawVis === -1) {
            throw new \InvalidArgumentException('Invalid ticket vis.');
        }
        // Owner decision: invisible ("ghost") mode is strictly staff-only; always clamp students to visible (0).
        $vis = ($role === 'staff' && $rawVis === 1) ? 1 : 0;
        $watch = $role === 'staff' && !empty($input['watch']);

        $iat = isset($input['iat']) && is_int($input['iat']) ? $input['iat'] : ($nowSec ?? time());
        $exp = isset($input['exp']) && is_int($input['exp']) ? $input['exp'] : ($iat + $this->ttlSec);
        if ($exp <= $iat || ($exp - $iat) > self::MAX_TTL_SEC) {
            throw new \InvalidArgumentException('Ticket TTL must be positive and at most 60 seconds.');
        }

        $jti = isset($input['jti']) && is_string($input['jti']) ? $input['jti'] : self::b64UrlEncode(random_bytes(12));
        if (!preg_match('/^[A-Za-z0-9_-]{8,64}$/D', $jti)) {
            throw new \InvalidArgumentException('Invalid ticket jti.');
        }

        $claims = [
            'kid' => $this->kid,
            'jti' => $jti,
            'iat' => $iat,
            'exp' => $exp,
            'uid' => $uid,
            'cid' => $cid,
            'nid' => $nid,
            'home_lot' => $homeLot,
            'cap' => $cap,
            'role' => $role,
            'vis' => $vis,
            'social' => $social,
            'watch' => $watch,
        ];
        if (!empty($input['resident'])) {
            $claims['resident'] = true;
        }
        if (!empty($input['calm'])) {
            $claims['calm'] = true;
        }

        $payloadB64 = self::b64UrlEncode(json_encode($claims, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES));
        $sig = sodium_crypto_sign_detached($payloadB64, $this->secretKey);
        $ticket = $payloadB64 . '.' . self::b64UrlEncode($sig);
        if (strlen($ticket) > self::MAX_TICKET_BYTES) {
            throw new \RuntimeException('Signed ticket exceeds maximum wire size.');
        }
        return $ticket;
    }

    /**
     * Verify a signed ticket using raw 32-byte Ed25519 public keys keyed by kid.
     *
     * @param array<string,string> $publicKeys kid => raw 32-byte public key
     * @return array{ok:bool, reason?:string, visForced?:bool, claims?:array<string,mixed>}
     */
    public static function verify(string $ticket, array $publicKeys, int $requestedVis = 0, ?int $nowSec = null): array
    {
        $now = $nowSec ?? time();
        $len = strlen($ticket);
        if ($len < 32 || $len > self::MAX_TICKET_BYTES) {
            return ['ok' => false, 'reason' => 'bad_ticket_size'];
        }
        $parts = explode('.', $ticket);
        if (count($parts) !== 2
            || !preg_match('/^[A-Za-z0-9_-]+$/D', $parts[0])
            || !preg_match('/^[A-Za-z0-9_-]+$/D', $parts[1])) {
            return ['ok' => false, 'reason' => 'malformed_ticket'];
        }
        [$payloadB64, $sigB64] = $parts;
        $json = self::b64UrlDecode($payloadB64);
        $sig = self::b64UrlDecode($sigB64);
        if ($json === null || $sig === null || strlen($sig) !== SODIUM_CRYPTO_SIGN_BYTES) {
            return ['ok' => false, 'reason' => 'bad_encoding'];
        }
        try {
            $claims = json_decode($json, true, 16, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return ['ok' => false, 'reason' => 'bad_ticket_json'];
        }
        if (!is_array($claims) || array_is_list($claims)) {
            return ['ok' => false, 'reason' => 'bad_ticket_claims'];
        }
        foreach (array_keys($claims) as $k) {
            if (in_array((string) $k, self::FORBIDDEN_PII_KEYS, true)) {
                return ['ok' => false, 'reason' => 'pii_forbidden'];
            }
        }
        $kid = $claims['kid'] ?? null;
        if (!is_string($kid) || !isset($publicKeys[$kid]) || strlen($publicKeys[$kid]) !== SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES) {
            return ['ok' => false, 'reason' => 'unknown_kid'];
        }
        if (!sodium_crypto_sign_verify_detached($sig, $payloadB64, $publicKeys[$kid])) {
            return ['ok' => false, 'reason' => 'bad_sig'];
        }
        if (!is_string($claims['jti'] ?? null) || !preg_match('/^[A-Za-z0-9_-]{8,64}$/D', $claims['jti'])) {
            return ['ok' => false, 'reason' => 'bad_jti'];
        }
        $iat = $claims['iat'] ?? null;
        $exp = $claims['exp'] ?? null;
        if (!is_int($iat) || !is_int($exp) || $exp <= $iat || ($exp - $iat) > self::MAX_TTL_SEC) {
            return ['ok' => false, 'reason' => 'ttl_exceeded'];
        }
        if ($now < $iat - self::MAX_SKEW_SEC || $now >= $exp) {
            return ['ok' => false, 'reason' => 'expired'];
        }
        if (!is_string($claims['uid'] ?? null) || !preg_match('/^[A-Za-z0-9_-]{1,12}$/D', $claims['uid'])) {
            return ['ok' => false, 'reason' => 'bad_uid'];
        }
        $cid = $claims['cid'] ?? null;
        if (!is_string($cid) || !preg_match('/^[A-Za-z0-9_-]{1,24}$/D', $cid)) {
            return ['ok' => false, 'reason' => 'bad_cid'];
        }
        $nid = $claims['nid'] ?? null;
        if (!is_int($nid) || $nid < 0 || $nid > 0xffffffff) {
            return ['ok' => false, 'reason' => 'bad_nid'];
        }
        $role = $claims['role'] ?? null;
        if ($role !== 'student' && $role !== 'staff') {
            return ['ok' => false, 'reason' => 'bad_role'];
        }
        $claimVis = self::normalizeVis($claims['vis'] ?? 0);
        if ($claimVis === -1) {
            return ['ok' => false, 'reason' => 'bad_vis'];
        }
        $social = $claims['social'] ?? 'on';
        if (!in_array($social, self::ALLOWED_SOCIAL, true)) {
            return ['ok' => false, 'reason' => 'bad_social'];
        }

        $isStaff = $role === 'staff';
        $reqVis = $requestedVis === 1 ? 1 : 0;
        $vis = ($isStaff && $claimVis === 1 && $reqVis === 1) ? 1 : 0;
        $visForced = (!$isStaff && ($claimVis === 1 || $reqVis === 1)) || ($isStaff && $reqVis === 1 && $claimVis === 0);

        return [
            'ok' => true,
            'visForced' => $visForced,
            'claims' => [
                'kid' => $kid,
                'jti' => $claims['jti'],
                'iat' => $iat,
                'exp' => $exp,
                'uid' => $claims['uid'],
                'cid' => $cid,
                'nid' => $nid,
                'home_lot' => (int) ($claims['home_lot'] ?? 0),
                'cap' => (int) ($claims['cap'] ?? 10),
                'role' => $role,
                'vis' => $vis,
                'social' => $social,
                'watch' => $isStaff && !empty($claims['watch']),
                'resident' => !empty($claims['resident']),
                'calm' => !empty($claims['calm']),
            ],
        ];
    }

    public static function normalizeVis(mixed $raw): int
    {
        return match (true) {
            $raw === 1, $raw === '1', $raw === 'invisible', $raw === true => 1,
            $raw === 0, $raw === '0', $raw === 'visible', $raw === false, $raw === null => 0,
            default => -1,
        };
    }

    public static function b64UrlEncode(string $bin): string
    {
        return rtrim(strtr(base64_encode($bin), '+/', '-_'), '=');
    }

    public static function b64UrlDecode(string $b64url): ?string
    {
        if ($b64url === '' || !preg_match('/^[A-Za-z0-9_-]+$/D', $b64url)) {
            return null;
        }
        $pad = (4 - (strlen($b64url) % 4)) % 4;
        $raw = base64_decode(strtr($b64url, '-_', '+/') . str_repeat('=', $pad), true);
        return $raw === false ? null : $raw;
    }

    private static function decodeKeyMaterial(string $raw): string
    {
        $clean = trim($raw);
        if (strlen($clean) === SODIUM_CRYPTO_SIGN_SECRETKEYBYTES || strlen($clean) === SODIUM_CRYPTO_SIGN_SEEDBYTES) {
            return $clean;
        }
        $decoded = self::b64UrlDecode($clean) ?? base64_decode($clean, true);
        if (!is_string($decoded)) {
            throw new \InvalidArgumentException('Invalid Ed25519 key encoding.');
        }
        return $decoded;
    }
}
